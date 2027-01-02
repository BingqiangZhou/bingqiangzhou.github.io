import type { APIRoute } from 'astro'
import { base, themeConfig } from '@/config'
import { CORE_TAG_DEFS } from '@/taxonomy'
import { getCollections } from '@/utils/collections'
import { getPosts, getTagCounts } from '@/utils/content'
import { formatUtcIsoDate } from '@/utils/home-feed'

const { title, subtitle, description, author, url } = themeConfig.site

function absUrl(path: string): string {
  const normalized = path.startsWith('/')
    ? path
    : `/${path}`
  return `${url}${base}${normalized}`
}

function cleanInline(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export const GET: APIRoute = async () => {
  const [posts, collections, tagCounts] = await Promise.all([
    getPosts(),
    getCollections(),
    getTagCounts(),
  ])

  const lines: string[] = [
    `# ${title}`,
    '',
    `> ${description}`,
    '',
    `- Author: ${author}`,
    `- Motto: ${subtitle}`,
    `- Site: ${absUrl('/')}`,
    `- RSS Feed: ${absUrl('/rss.xml')}`,
    `- Atom Feed: ${absUrl('/atom.xml')}`,
    `- Search Metadata Index (JSON): ${absUrl('/search-index.json')}`,
    `- Markdown Convention: Every post at \`/posts/<slug>/\` also provides a clean raw Markdown twin at \`/posts/<slug>.md\`.`,
    '',
    '## Core Topics',
    '',
  ]

  for (const def of CORE_TAG_DEFS) {
    const count = tagCounts.get(def.name) ?? 0
    if (count === 0) {
      continue
    }
    const href = absUrl(`/tags/${encodeURIComponent(def.name)}/`)
    lines.push(`- [${def.name}](${href}) (${count} posts): ${def.description}`)
  }

  if (collections.length > 0) {
    lines.push('', '## Collections', '')
    for (const col of collections) {
      const href = absUrl(`/collections/${col.slug}/`)
      const status = col.status === 'ongoing'
        ? 'ongoing'
        : 'completed'
      lines.push(`- [${col.title}](${href}) (${col.posts.length} posts, ${status}): ${cleanInline(col.description)}`)
    }
  }

  lines.push('', `## All Posts (${posts.length})`, '')

  for (const post of posts) {
    const slug = post.data.abbrlink || post.id
    const mdHref = absUrl(`/posts/${slug}.md`)
    const dateIso = formatUtcIsoDate(post.data.published)
    const meta = [dateIso, post.data.category].filter(Boolean).join(' · ')
    const desc = cleanInline(post.data.description)
    lines.push(`- [${post.data.title}](${mdHref}) (${meta}): ${desc}`)
  }

  lines.push('')

  // Prepend UTF-8 BOM so browsers decode static `text/plain` files as UTF-8
  // even when static servers (e.g. `astro preview` / sirv) omit `charset=utf-8`.
  // WHATWG TextDecoder / fetch().text() strips the leading BOM automatically.
  return new Response(`\uFEFF${lines.join('\n')}`, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  })
}
