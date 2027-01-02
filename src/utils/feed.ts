import type { CollectionEntry } from 'astro:content'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { getCollection, render } from 'astro:content'
import { Feed } from 'feed'
import { parse } from 'node-html-parser'
import sanitizeHtml from 'sanitize-html'
import { base, themeConfig } from '@/config'
import { memoize } from '@/utils/cache'
import { getPostDescription } from '@/utils/description'

const { title, description, url, author } = themeConfig.site

/**
 * Render a post through the real site pipeline (KaTeX, containers, Shiki, ...)
 * and reduce the result to feed-reader-friendly HTML.
 */
async function renderPostContent(
  container: AstroContainer,
  post: CollectionEntry<'posts'>,
  postUrl: string,
): Promise<string> {
  const { Content } = await render(post)
  const html = await container.renderToString(Content)
  const root = parse(html, {
    // Allow traversing inside <pre> so we can strip Shiki's syntax <span> wrappers
    blockTextElements: {
      script: true,
      noscript: true,
      style: true,
    },
  })

  // Site chrome that is meaningless (or broken) outside the page
  root.querySelectorAll('.heading-anchor-link, .code-copy-button, .code-lang, svg').forEach(el => el.remove())

  // Strip Shiki's per-token <span> wrappers inside code blocks (inline styles are
  // removed by sanitize-html anyway, leaving dozens of empty <span> tags per line)
  root.querySelectorAll('pre code').forEach((code) => {
    const escaped = code.textContent
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
    code.replaceWith(`<code>${escaped}</code>`)
  })

  // Mermaid diagrams render client-side in the browser; show a helpful link in feed readers
  root.querySelectorAll('pre.mermaid').forEach((el) => {
    el.replaceWith(`<blockquote><p>此处包含 Mermaid 交互流程图，请<a href="${postUrl}">前往原文查看</a>。</p></blockquote>`)
  })

  // KaTeX markup needs the site's stylesheet; fall back to the TeX source
  root.querySelectorAll('.katex-display').forEach((el) => {
    const tex = el.querySelector('annotation[encoding="application/x-tex"]')?.innerHTML
    if (tex) {
      el.replaceWith(`<pre><code>${tex}</code></pre>`)
    }
  })
  root.querySelectorAll('.katex').forEach((el) => {
    const tex = el.querySelector('annotation[encoding="application/x-tex"]')?.innerHTML
    if (tex) {
      el.replaceWith(`<code>${tex}</code>`)
    }
  })

  // Absolutize site-root-relative URLs (src/href/poster="/…") on real elements
  // (never inside code-block text) — feed readers resolve relative URLs against
  // their own domain, which breaks inline images and internal links.
  root.querySelectorAll('[src], [href], [poster]').forEach((el) => {
    for (const attr of ['src', 'href', 'poster'] as const) {
      const value = el.getAttribute(attr)
      if (value && value.startsWith('/') && !value.startsWith('//')) {
        el.setAttribute(attr, `${url}${value}`)
      }
    }
  })

  return sanitizeHtml(root.toString(), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      'img',
      'figure',
      'figcaption',
      'details',
      'summary',
      'mark',
      'del',
      'video',
      'audio',
    ]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      video: ['src', 'controls', 'poster'],
      audio: ['src', 'controls'],
      img: ['src', 'alt', 'width', 'height'],
    },
  })
}

/**
 * >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
 * Generate a feed object supporting both RSS and Atom formats
 *
 * @returns A Feed instance ready for RSS or Atom output
 */
async function _generateFeed() {
  const siteURL = `${url}${base}/`

  // Create Feed instance
  const feed = new Feed({
    title,
    description,
    id: siteURL,
    link: siteURL,
    language: 'zh-CN',
    copyright: `Copyright © ${new Date().getFullYear()} ${author}`,
    updated: new Date(),
    generator: `${title} (Astro)`,

    feedLinks: {
      rss: new URL(`${base}/rss.xml`, url).toString(),
      atom: new URL(`${base}/atom.xml`, url).toString(),
    },

    author: {
      name: author,
      link: siteURL,
    },
  })

  const container = await AstroContainer.create()

  // Exclude drafts
  const posts = await getCollection('posts', ({ data }) => !data.draft)

  // Sort posts by published date in descending order and limit to the latest 25
  const recentPosts = [...posts]
    .sort((a, b) => new Date(b.data.published).getTime() - new Date(a.data.published).getTime())
    .slice(0, 25)

  // Add posts to feed
  for (const post of recentPosts) {
    const slug = post.data.abbrlink || post.id
    const link = new URL(`posts/${slug}/`, siteURL).toString()

    const postContent = await renderPostContent(container, post, link)
    const ogImage = new URL(`${base}/og/${post.id}.png`, url).toString()
    // publishDate -> Atom:<published>, RSS:<pubDate>
    const publishDate = new Date(post.data.published)
    // updateDate -> Atom:<updated>, RSS has no update tag
    const updateDate = post.data.updated
      ? new Date(post.data.updated)
      : publishDate

    feed.addItem({
      title: post.data.title,
      id: link,
      link,
      image: ogImage,
      description: getPostDescription(post, 'feed'),
      content: postContent,
      author: [
        {
          name: author,
          link: siteURL,
        },
      ],
      published: publishDate,
      date: updateDate,
      category: [
        ...(post.data.category
          ? [post.data.category]
          : []),
        ...(post.data.tags ?? []),
      ].map(name => ({ name })),
    })
  }

  return feed
}

export const generateFeed = memoize(_generateFeed)

// >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
// Generate RSS 2.0 format feed
export async function generateRSS() {
  const feed = await generateFeed()

  // Add XSLT stylesheet to RSS feed
  let rssXml = feed.rss2()
  rssXml = rssXml.replace(
    '<?xml version="1.0" encoding="utf-8"?>',
    `<?xml version="1.0" encoding="utf-8"?>\n<?xml-stylesheet href="${base}/feeds/rss-style.xsl" type="text/xsl"?>`,
  )

  return new Response(rssXml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
    },
  })
}

// Generate Atom 1.0 format feed
export async function generateAtom() {
  const feed = await generateFeed()

  // Add XSLT stylesheet to Atom feed
  let atomXml = feed.atom1()
  atomXml = atomXml.replace(
    '<?xml version="1.0" encoding="utf-8"?>',
    `<?xml version="1.0" encoding="utf-8"?>\n<?xml-stylesheet href="${base}/feeds/atom-style.xsl" type="text/xsl"?>`,
  )

  return new Response(atomXml, {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
    },
  })
}
