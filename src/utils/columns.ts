import type { Post, PostColumnContext, ResolvedColumn } from '@/types'
import { getCollection } from 'astro:content'
import { memoize } from '@/utils/cache'
import { getPosts } from '@/utils/content'

const SLUG_RE = /^[a-z0-9-]+$/

function compareColumnPosts(a: Post, b: Post, sort: 'asc' | 'desc') {
  const aOrder = a.data.columnOrder
  const bOrder = b.data.columnOrder

  if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
    return aOrder - bOrder
  }
  if (aOrder !== undefined && bOrder === undefined) {
    return -1
  }
  if (aOrder === undefined && bOrder !== undefined) {
    return 1
  }

  const timeDiff = sort === 'desc'
    ? b.data.published.valueOf() - a.data.published.valueOf()
    : a.data.published.valueOf() - b.data.published.valueOf()
  if (timeDiff !== 0) {
    return timeDiff
  }

  return a.id.localeCompare(b.id)
}

/**
 * Resolve all columns from `src/content/columns/*.md` and aggregate posts by
 * each post's frontmatter `column` (matching column filename slug or title).
 * Fails the build immediately if a column slug is invalid or a post references
 * a non-existent column.
 */
async function _getColumns(): Promise<ResolvedColumn[]> {
  const [columnEntries, visiblePosts, allRawPosts] = await Promise.all([
    getCollection('columns'),
    getPosts(),
    getCollection('posts'),
  ])

  const slugByKey = new Map<string, string>()
  const entryBySlug = new Map<string, (typeof columnEntries)[number]>()
  const errors: string[] = []

  for (const entry of columnEntries) {
    const slug = entry.id.toLowerCase()
    if (!SLUG_RE.test(slug)) {
      errors.push(`Invalid column filename "${entry.id}": use lowercase letters, numbers, and hyphens only`)
      continue
    }
    entryBySlug.set(slug, entry)
    slugByKey.set(slug, slug)
    slugByKey.set(entry.data.title.trim(), slug)
  }

  // Validate column references across all posts (including drafts) to catch typos early
  for (const post of allRawPosts) {
    const ref = post.data.column?.trim()
    if (!ref) {
      continue
    }
    if (!slugByKey.has(ref.toLowerCase()) && !slugByKey.has(ref)) {
      errors.push(`Post "${post.id}" references unknown column "${ref}" (expected a file in src/content/columns/)`)
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid column configuration:\n${errors.join('\n')}`)
  }

  // Group visible posts (drafts excluded in production) by column slug
  const postsBySlug = new Map<string, Post[]>()
  for (const post of visiblePosts) {
    const ref = post.data.column?.trim()
    if (!ref) {
      continue
    }
    const slug = slugByKey.get(ref.toLowerCase()) ?? slugByKey.get(ref)
    if (!slug) {
      continue
    }
    let list = postsBySlug.get(slug)
    if (!list) {
      list = []
      postsBySlug.set(slug, list)
    }
    list.push(post)
  }

  const resolved: ResolvedColumn[] = []
  for (const [slug, entry] of entryBySlug.entries()) {
    const posts = postsBySlug.get(slug)
    if (!posts || posts.length === 0) {
      continue
    }

    posts.sort((a, b) => compareColumnPosts(a, b, entry.data.sort))

    let totalMinutes = 0
    let latestMs = -Infinity
    let earliestMs = Infinity
    for (const post of posts) {
      totalMinutes += post.remarkPluginFrontmatter.minutes
      const ms = post.data.published.valueOf()
      if (ms > latestMs) {
        latestMs = ms
      }
      if (ms < earliestMs) {
        earliestMs = ms
      }
    }

    resolved.push({
      entry,
      slug,
      title: entry.data.title,
      description: entry.data.description,
      status: entry.data.status,
      sort: entry.data.sort,
      numbered: entry.data.numbered,
      startFromZero: entry.data.startFromZero,
      pin: entry.data.pin,
      posts,
      totalMinutes,
      latestDate: new Date(latestMs),
      earliestDate: new Date(earliestMs),
    })
  }

  // Sort by pin priority descending, then latest updated post date descending
  return resolved.sort((a, b) => {
    if (b.pin !== a.pin) {
      return b.pin - a.pin
    }
    return b.latestDate.valueOf() - a.latestDate.valueOf()
  })
}

export const getColumns = memoize(_getColumns)

export async function getColumnBySlug(slug: string): Promise<ResolvedColumn | undefined> {
  const columns = await getColumns()
  return columns.find(col => col.slug === slug)
}

async function _getPostColumnMap(): Promise<Map<string, PostColumnContext[]>> {
  const columns = await getColumns()
  const map = new Map<string, PostColumnContext[]>()

  for (const column of columns) {
    column.posts.forEach((post, index) => {
      const key = post.id.toLowerCase()
      let contexts = map.get(key)
      if (!contexts) {
        contexts = []
        map.set(key, contexts)
      }
      contexts.push({
        column,
        index,
        prev: index > 0 ? column.posts[index - 1] : null,
        next: index < column.posts.length - 1 ? column.posts[index + 1] : null,
      })
    })
  }

  return map
}

const getPostColumnMap = memoize(_getPostColumnMap)

export async function getPostColumnContexts(postId: string): Promise<PostColumnContext[]> {
  const map = await getPostColumnMap()
  return map.get(postId.toLowerCase()) ?? []
}

export function formatChapterNumber(post: Post, index: number, startFromZero: boolean): string {
  const num = post.data.columnOrder ?? (startFromZero ? index : index + 1)
  return String(num).padStart(2, '0')
}
