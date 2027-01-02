import type { APIRoute } from 'astro'
import type { CollectionEntry } from 'astro:content'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { OGImageRoute } from 'astro-og-canvas'
import { getCollection } from 'astro:content'
import sharp from 'sharp'
import { getPostDescription } from '@/utils/description'

const LOGO_PATH = './public/icons/og-logo.png'
const OG_CACHE_DIR = join('.astro', 'og-cache')
const OG_CACHE_VERSION = 'png8-q85-v1'

// Match the post page's draft handling: never publish OG images for drafts
// eslint-disable-next-line antfu/no-top-level-await
const posts = await getCollection('posts', ({ data }) => import.meta.env.DEV || !data.draft)

// Create slug-to-metadata lookup object for blog posts
const pages = Object.fromEntries(
  posts.map((post: CollectionEntry<'posts'>) => [
    post.id,
    {
      title: post.data.title,
      description: getPostDescription(post, 'og'),
    },
  ]),
)

// Include logo fingerprint so swapping public/icons/og-logo.png invalidates cached cards
// eslint-disable-next-line antfu/no-top-level-await
const logoFingerprint = await stat(LOGO_PATH)
  .then(s => `${s.size}-${Math.trunc(s.mtimeMs)}`)
  .catch(() => 'none')

// Configure Open Graph image generation route
// eslint-disable-next-line antfu/no-top-level-await
const ogRoute = await OGImageRoute({
  pages,
  getImageOptions: (_path, page) => ({
    title: page.title,
    description: page.description,
    logo: {
      path: LOGO_PATH, // Required local path and PNG format
      size: [250],
    },
    border: {
      color: [242, 241, 245],
      width: 20,
    },
    font: {
      title: {
        families: ['Noto Sans SC'],
        weight: 'Bold',
        color: [34, 33, 36],
        lineHeight: 1.5,
      },
      description: {
        families: ['Noto Sans SC'],
        color: [72, 71, 74],
        lineHeight: 1.5,
      },
    },
    fonts: [
      './src/assets/fonts/NotoSansSC-Bold.otf',
      './src/assets/fonts/NotoSansSC-Regular.otf',
    ],
    bgGradient: [
      [242, 241, 245],
    ],
  }),
})

export const getStaticPaths = ogRoute.getStaticPaths

let cacheDirReady: Promise<string | undefined> | null = null
function ensureCacheDir() {
  return cacheDirReady ??= mkdir(OG_CACHE_DIR, { recursive: true })
}

// Post-process astro-og-canvas 32-bit PNG into compact 8-bit palette PNG (~76% smaller)
// and cache by content hash under .astro/og-cache/ (reused across CI runs).
export const GET: APIRoute = async (context) => {
  const imageParam = String(context.params.image ?? '')
  const pageKey = imageParam.replace(/\.png$/i, '')
  const page = pages[pageKey]

  if (page) {
    const hash = createHash('sha256')
      .update(JSON.stringify({
        v: OG_CACHE_VERSION,
        logo: logoFingerprint,
        title: page.title,
        description: page.description,
      }))
      .digest('hex')
      .slice(0, 24)
    const cacheFile = join(OG_CACHE_DIR, `${hash}.png`)

    if (existsSync(cacheFile)) {
      const cached = await readFile(cacheFile)
      return new Response(new Uint8Array(cached), {
        headers: {
          'Content-Type': 'image/png',
        },
      })
    }

    const rawResponse = await ogRoute.GET(context)
    const rawBuffer = Buffer.from(await rawResponse.arrayBuffer())
    const optimized = await sharp(rawBuffer)
      .png({
        palette: true,
        quality: 85,
        compressionLevel: 9,
        effort: 8,
      })
      .toBuffer()

    await ensureCacheDir()
    await writeFile(cacheFile, optimized)

    return new Response(new Uint8Array(optimized), {
      headers: {
        'Content-Type': 'image/png',
      },
    })
  }

  return ogRoute.GET(context)
}
