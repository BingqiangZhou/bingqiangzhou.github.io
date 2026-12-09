import type { Post, PostColumnContext, ResolvedColumn } from '@/types'
import { getCollection } from 'astro:content'
import { columnDefinitions } from '@/data/columns'
import { memoize } from '@/utils/cache'
import { getPosts } from '@/utils/content'

const SLUG_RE = /^[a-z0-9-]+$/

function normalizeKey(value: string) {
  return value.replace(/\.(?:md|mdx)$/i, '').toLowerCase()
}

/**
 * Resolve all columns against the posts collection with build-time validation.
 * Draft posts are silently skipped in production (matching getPosts()), while
 * genuinely missing post references or duplicate slugs fail the build immediately.
 */
async function _getColumns(): Promise<ResolvedColumn[]> {
  const [visiblePosts, allRawPosts] = await Promise.all([
    getPosts(),
    getCollection('posts'),
  ])

  const visibleById = new Map<string, Post>()
  for (const post of visiblePosts) {
    visibleById.set(post.id.toLowerCase(), post)
  }

  const allExistingIds = new Set(allRawPosts.map(p => p.id.toLowerCase()))
  const seenSlugs = new Set<string>()
  const errors: string[] = []
  const resolved: ResolvedColumn[] = []

  for (const def of columnDefinitions) {
    if (!SLUG_RE.test(def.slug)) {
      errors.push(`Invalid column slug "${def.slug}": use lowercase letters, numbers, and hyphens only`)
      continue
    }
    if (seenSlugs.has(def.slug)) {
      errors.push(`Duplicate column slug "${def.slug}"`)
      continue
    }
    seenSlugs.add(def.slug)

    const matchedPosts: Post[] = []
    const seenPostIds = new Set<string>()

    if (def.posts?.length) {
      for (const ref of def.posts) {
        const key = normalizeKey(ref)
        if (seenPostIds.has(key)) {
          errors.push(`Column "${def.slug}" lists duplicate post "${ref}"`)
          continue
        }
        seenPostIds.add(key)

        if (!allExistingIds.has(key)) {
          errors.push(`Column "${def.slug}" references missing post "${ref}"`)
          continue
        }

        const post = visibleById.get(key)
        if (post) {
          matchedPosts.push(post)
        }
      }
    }
    else if (def.matchPrefix) {
      const prefix = def.matchPrefix.toLowerCase()
      const direction = def.sort ?? 'desc'
      const matched = visiblePosts
        .filter(p => p.id.toLowerCase().startsWith(prefix))
        .sort((a, b) => direction === 'asc'
          ? a.data.published.valueOf() - b.data.published.valueOf()
          : b.data.published.valueOf() - a.data.published.valueOf(),
        )
      matchedPosts.push(...matched)
    }

    if (matchedPosts.length === 0) {
      continue
    }

    let totalMinutes = 0
    let latestMs = -Infinity
    let earliestMs = Infinity
    for (const post of matchedPosts) {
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
      slug: def.slug,
      title: def.title,
      description: def.description,
      status: def.status,
      pin: def.pin ?? 0,
      startFromZero: def.startFromZero ?? false,
      posts: matchedPosts,
      totalMinutes,
      latestDate: new Date(latestMs),
      earliestDate: new Date(earliestMs),
    })
  }

  if (errors.length > 0) {
    throw new Error(`Invalid column configuration:\n${errors.join('\n')}`)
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

export function formatChapterNumber(index: number, startFromZero: boolean): string {
  const num = startFromZero ? index : index + 1
  return String(num).padStart(2, '0')
}
