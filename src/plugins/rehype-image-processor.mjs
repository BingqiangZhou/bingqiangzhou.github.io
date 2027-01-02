import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import sharp from 'sharp'
import { visit } from 'unist-util-visit'

function createFigure(imgNode, isInGallery = false) {
  const altText = imgNode.properties?.alt
  const shouldSkipCaption = !altText || altText.startsWith('_')
  if (typeof altText === 'string' && altText.startsWith('_')) {
    imgNode.properties.alt = altText.slice(1).trimStart()
  }
  if (shouldSkipCaption && !isInGallery) {
    return imgNode
  }

  const children = [imgNode]

  if (!shouldSkipCaption) {
    children.push({
      type: 'element',
      tagName: 'figcaption',
      properties: {},
      children: [
        { type: 'text', value: altText },
      ],
    })
  }

  return {
    type: 'element',
    tagName: 'figure',
    properties: isInGallery
      ? {
          className: ['gallery-item'],
        }
      : {},
    children,
  }
}

// Wrap standalone images in <figure>/<figcaption> and unwrap multi-image paragraphs
function transformFigures(tree) {
  visit(tree, 'element', (node, index, parent) => {
    // Skip non-paragraph elements, empty paragraphs, and orphaned nodes
    if (node.tagName !== 'p' || !node.children || node.children.length === 0 || !parent) {
      return
    }

    // Collect images from paragraph
    const imgNodes = []
    for (const child of node.children) {
      if (child.tagName === 'img') {
        imgNodes.push(child)
      }
      else if (child.type !== 'text' || child.value.trim() !== '') {
        return // Skip paragraphs with non-image content
      }
    }

    if (imgNodes.length === 0) {
      return
    }

    const isInGallery = parent?.properties?.className?.includes('gallery-container')

    // Gallery container: convert images to figures
    if (isInGallery) {
      const figures = imgNodes.map(imgNode => createFigure(imgNode, true))
      parent.children.splice(index, 1, ...figures)
      return
    }

    // Single image: convert to figure in non-gallery containers
    if (imgNodes.length === 1) {
      const figure = createFigure(imgNodes[0], false)
      if (figure !== imgNodes[0]) {
        // Only replace if conversion happened
        node.tagName = 'figure'
        node.properties = figure.properties
        node.children = figure.children
      }
      return
    }

    // Multiple images: unwrap in non-gallery containers
    parent.children.splice(index, 1, ...imgNodes)
  })
}

// Intrinsic sizes of local images, read once per build (header-only via sharp)
const sizeCache = new Map()

function getLocalImageSize(src, base) {
  if (!src.startsWith('/') || src.startsWith('//')) {
    return Promise.resolve(null)
  }

  const cleanSrc = src.split(/[?#]/)[0]
  const relative = base && cleanSrc.startsWith(`${base}/`)
    ? cleanSrc.slice(base.length)
    : cleanSrc

  if (!sizeCache.has(relative)) {
    sizeCache.set(relative, (async () => {
      let filePath
      try {
        filePath = path.join(process.cwd(), 'public', decodeURIComponent(relative))
      }
      catch {
        return null
      }
      if (!fs.existsSync(filePath)) {
        return null
      }
      try {
        const meta = await sharp(filePath).metadata()
        const frameHeight = meta.pageHeight ?? meta.height
        // EXIF orientations 5-8 are displayed rotated by 90 degrees
        const rotated = meta.orientation && meta.orientation >= 5
        const width = rotated
          ? frameHeight
          : meta.width
        const height = rotated
          ? meta.width
          : frameHeight
        return width && height
          ? { width, height }
          : null
      }
      catch {
        // Unreadable image: skip dimensions rather than failing the build
        return null
      }
    })())
  }
  return sizeCache.get(relative)
}

/**
 * Add `width`/`height` (prevents layout shift while images load),
 * `decoding="async"`, `loading="lazy"` (for
 * images after the first), `fetchpriority="high"` (for the first image, which
 * may be the LCP element), and `preload="none"` on `<video>`/`<audio>` tags
 * that don't specify a preload policy.
 */
async function applyImageAttributes(tree, base) {
  const tasks = []
  let imageIndex = 0

  visit(tree, (node) => {
    if (node.type === 'element' && node.tagName === 'img' && node.properties?.src) {
      if (typeof node.properties.alt === 'string' && node.properties.alt.startsWith('_')) {
        node.properties.alt = node.properties.alt.slice(1).trimStart()
      }
      const idx = imageIndex++
      tasks.push(async () => {
        const props = node.properties
        props.decoding ??= 'async'
        if (idx === 0) {
          props.fetchPriority ??= 'high'
        }
        else {
          props.loading ??= 'lazy'
        }
        if (props.width === undefined && props.height === undefined) {
          const size = await getLocalImageSize(String(props.src), base)
          if (size) {
            props.width = size.width
            props.height = size.height
          }
        }
      })
    }
    else if (node.type === 'element' && (node.tagName === 'video' || node.tagName === 'audio')) {
      node.properties ??= {}
      node.properties.preload ??= 'none'
    }
    else if (node.type === 'raw' && typeof node.value === 'string') {
      if (/<(?:video|audio)\b/i.test(node.value)) {
        node.value = node.value.replace(/<(video|audio)\b[^>]*>/gi, tag =>
          /\spreload\s*=/i.test(tag)
            ? tag
            : tag.replace(/^<(video|audio)\b/i, '<$1 preload="none"'))
      }

      if (/<img\b/i.test(node.value)) {
        const tags = [
          ...node.value.matchAll(/<img\b[^>]*>/gi),
        ]
        const startIndex = imageIndex
        imageIndex += tags.length
        tasks.push(async () => {
          const replacements = await Promise.all(tags.map(async ([tag], offset) => {
            const extras = []
            if (!/\sdecoding\s*=/i.test(tag)) {
              extras.push('decoding="async"')
            }
            if (startIndex + offset === 0) {
              if (!/\sfetchpriority\s*=/i.test(tag)) {
                extras.push('fetchpriority="high"')
              }
            }
            else if (!/\sloading\s*=/i.test(tag)) {
              extras.push('loading="lazy"')
            }
            const src = tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1]
            if (src && !/\s(?:width|height)\s*=/i.test(tag)) {
              const size = await getLocalImageSize(src, base)
              if (size) {
                extras.push(`width="${size.width}" height="${size.height}"`)
              }
            }
            return extras.length > 0
              ? tag.replace(/^<img\b/i, `<img ${extras.join(' ')}`)
              : tag
          }))

          let index = 0
          node.value = node.value.replace(/<img\b[^>]*>/gi, () => replacements[index++])
        })
      }
    }
  })

  await Promise.all(tasks.map(task => task()))
}

export function rehypeImageProcessor(options = {}) {
  const base = options.base ?? ''

  return async (tree) => {
    transformFigures(tree)
    await applyImageAttributes(tree, base)
  }
}
