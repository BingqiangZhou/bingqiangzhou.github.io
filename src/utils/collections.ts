import type { Post, PostCollectionContext, ResolvedCollection } from '@/types'
import { getCollection } from 'astro:content'
import { memoize } from '@/utils/cache'
import { getPosts } from '@/utils/content'

const SLUG_RE = /^[a-z0-9-]+$/

function compareCollectionPosts(a: Post, b: Post, sort: 'asc' | 'desc') {
  const aOrder = a.data.collectionOrder
  const bOrder = b.data.collectionOrder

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
 * Resolve all collections from `src/content/collections/*.md` and aggregate posts by
 * each post's frontmatter `collection` (matching collection filename slug or title).
 * Fails the build immediately if a collection slug is invalid or a post references
 * a non-existent collection.
 */
async function _getCollections(): Promise<ResolvedCollection[]> {
  const [collectionEntries, visiblePosts, allRawPosts] = await Promise.all([
    getCollection('collections'),
    getPosts(),
    getCollection('posts'),
  ])

  const slugByKey = new Map<string, string>()
  const entryBySlug = new Map<string, (typeof collectionEntries)[number]>()
  const errors: string[] = []

  for (const entry of collectionEntries) {
    const slug = entry.id.toLowerCase()
    if (!SLUG_RE.test(slug)) {
      errors.push(`Invalid collection filename "${entry.id}": use lowercase letters, numbers, and hyphens only`)
      continue
    }
    entryBySlug.set(slug, entry)
    slugByKey.set(slug, slug)
    slugByKey.set(entry.data.title.trim(), slug)
  }

  // Validate collection references across all posts (including drafts) to catch typos early
  for (const post of allRawPosts) {
    const ref = post.data.collection?.trim()
    if (!ref) {
      continue
    }
    if (!slugByKey.has(ref.toLowerCase()) && !slugByKey.has(ref)) {
      errors.push(`Post "${post.id}" references unknown collection "${ref}" (expected a file in src/content/collections/)`)
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid collection configuration:\n${errors.join('\n')}`)
  }

  // Group visible posts (drafts excluded in production) by collection slug
  const postsBySlug = new Map<string, Post[]>()
  for (const post of visiblePosts) {
    const ref = post.data.collection?.trim()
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

  const resolved: ResolvedCollection[] = []
  for (const [slug, entry] of entryBySlug.entries()) {
    const posts = postsBySlug.get(slug)
    if (!posts || posts.length === 0) {
      continue
    }

    posts.sort((a, b) => compareCollectionPosts(a, b, entry.data.sort))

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

export const getCollections = memoize(_getCollections)

export async function getCollectionBySlug(slug: string): Promise<ResolvedCollection | undefined> {
  const collections = await getCollections()
  return collections.find(col => col.slug === slug)
}

async function _getPostCollectionMap(): Promise<Map<string, PostCollectionContext[]>> {
  const collections = await getCollections()
  const map = new Map<string, PostCollectionContext[]>()

  for (const collection of collections) {
    collection.posts.forEach((post, index) => {
      const key = post.id.toLowerCase()
      let contexts = map.get(key)
      if (!contexts) {
        contexts = []
        map.set(key, contexts)
      }
      contexts.push({
        collection,
        index,
        prev: index > 0
          ? collection.posts[index - 1]
          : null,
        next: index < collection.posts.length - 1
          ? collection.posts[index + 1]
          : null,
      })
    })
  }

  return map
}

const getPostCollectionMap = memoize(_getPostCollectionMap)

export async function getPostCollectionContexts(postId: string): Promise<PostCollectionContext[]> {
  const map = await getPostCollectionMap()
  return map.get(postId.toLowerCase()) ?? []
}

export function formatChapterNumber(post: Post, index: number, startFromZero: boolean): string {
  const num = post.data.collectionOrder ?? (startFromZero
    ? index
    : index + 1)
  return String(num).padStart(2, '0')
}
