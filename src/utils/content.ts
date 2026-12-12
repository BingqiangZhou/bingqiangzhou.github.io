import type { CollectionEntry } from 'astro:content'
import type { Post } from '@/types'
import { getCollection, render } from 'astro:content'
import { memoize } from '@/utils/cache'

const metaCache = new Map<string, { minutes: number }>()

/**
 * Add metadata including reading time to a post
 *
 * @param post The post to enhance with metadata
 * @returns Enhanced post with reading time information
 */
async function addMetaToPost(post: CollectionEntry<'posts'>): Promise<Post> {
  const cachedMeta = metaCache.get(post.id)
  if (cachedMeta) {
    return {
      ...post,
      remarkPluginFrontmatter: cachedMeta,
    }
  }

  const { remarkPluginFrontmatter } = await render(post)
  const meta = remarkPluginFrontmatter as { minutes: number }
  metaCache.set(post.id, meta)

  return {
    ...post,
    remarkPluginFrontmatter: meta,
  }
}

/**
 * Find duplicate post slugs
 *
 * @param posts Array of blog posts to check
 * @returns Array of descriptive error messages for duplicate slugs
 */
export async function checkPostSlugDuplication(posts: CollectionEntry<'posts'>[]): Promise<string[]> {
  const slugs = new Set<string>()
  const duplicates: string[] = []

  posts.forEach((post) => {
    const slug = post.data.abbrlink || post.id

    if (!slugs.has(slug)) {
      slugs.add(slug)
      return
    }

    duplicates.push(`Duplicate slug "${slug}" found`)
  })

  return duplicates
}

/**
 * Get all posts (including pinned ones, excluding drafts in production)
 *
 * @returns Posts enhanced with metadata, sorted by date
 */
async function _getPosts() {
  const filteredPosts = await getCollection(
    'posts',
    ({ data }: CollectionEntry<'posts'>) => import.meta.env.DEV || !data.draft,
  )

  const enhancedPosts = await Promise.all(filteredPosts.map(addMetaToPost))

  return enhancedPosts.sort((a, b) =>
    b.data.published.valueOf() - a.data.published.valueOf(),
  )
}

export const getPosts = memoize(_getPosts)

/**
 * Get all non-pinned posts
 *
 * @returns Regular posts (non-pinned)
 */
async function _getRegularPosts() {
  const posts = await getPosts()
  return posts.filter(post => !post.data.pin)
}

export const getRegularPosts = memoize(_getRegularPosts)

/**
 * Get pinned posts sorted by pin priority
 *
 * @returns Pinned posts sorted by pin value in descending order
 */
async function _getPinnedPosts() {
  const posts = await getPosts()
  return posts
    .filter(post => post.data.pin && post.data.pin > 0)
    .sort((a, b) => (b.data.pin ?? 0) - (a.data.pin ?? 0))
}

export const getPinnedPosts = memoize(_getPinnedPosts)

/**
 * Group posts by their tags
 *
 * @returns Map where keys are tag names and values are arrays of posts with that tag
 */
async function _getPostsGroupByTags() {
  const posts = await getPosts()
  const tagMap = new Map<string, Post[]>()

  posts.forEach((post) => {
    post.data.tags?.forEach((tag: string) => {
      let tagPosts = tagMap.get(tag)
      if (!tagPosts) {
        tagPosts = []
        tagMap.set(tag, tagPosts)
      }
      tagPosts.push(post)
    })
  })

  return tagMap
}

export const getPostsGroupByTags = memoize(_getPostsGroupByTags)

/**
 * Get all tags sorted by post count
 *
 * @returns Array of tags sorted by popularity (most posts first)
 */
async function _getAllTags() {
  const tagMap = await getPostsGroupByTags()
  const tagsWithCount = Array.from(tagMap.entries())

  tagsWithCount.sort((a, b) => b[1].length - a[1].length)
  return tagsWithCount.map(([tag]) => tag)
}

export const getAllTags = memoize(_getAllTags)

/**
 * Get a map of tag name to post count
 */
async function _getTagCounts() {
  const tagMap = await getPostsGroupByTags()
  const counts = new Map<string, number>()
  for (const [tag, posts] of tagMap.entries()) {
    counts.set(tag, posts.length)
  }
  return counts
}

export const getTagCounts = memoize(_getTagCounts)

/**
 * Find related posts using IDF-weighted tag overlap and publication date proximity.
 * Intended for standalone posts (not belonging to a collection).
 */
export async function getRelatedPosts(
  currentPost: CollectionEntry<'posts'>,
  limit = 4,
): Promise<Post[]> {
  const currentTags = currentPost.data.tags ?? []
  if (currentTags.length === 0) {
    return []
  }

  const [allPosts, tagMap] = await Promise.all([
    getPosts(),
    getPostsGroupByTags(),
  ])
  const totalPosts = allPosts.length
  const currentTagWeights = new Map<string, number>()

  for (const tag of currentTags) {
    const df = tagMap.get(tag)?.length ?? 1
    // IDF weighting: rarer/more specific tags contribute much more than broad tags
    currentTagWeights.set(tag, Math.log(1 + totalPosts / df))
  }

  const currentTime = currentPost.data.published.valueOf()
  const scored: { post: Post, score: number, timeDiff: number }[] = []

  for (const post of allPosts) {
    if (post.id === currentPost.id) {
      continue
    }
    let score = 0
    for (const tag of post.data.tags ?? []) {
      const weight = currentTagWeights.get(tag)
      if (weight !== undefined) {
        score += weight
      }
    }
    if (score > 0) {
      scored.push({
        post,
        score,
        timeDiff: Math.abs(post.data.published.valueOf() - currentTime),
      })
    }
  }

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-6) {
      return b.score - a.score
    }
    return a.timeDiff - b.timeDiff
  })

  return scored.slice(0, limit).map(item => item.post)
}

/**
 * Get all posts that contain a specific tag
 *
 * @param tag The tag name to filter posts by
 * @returns Array of posts that contain the specified tag
 */
async function _getPostsByTag(tag: string) {
  const tagMap = await getPostsGroupByTags()
  return tagMap.get(tag) ?? []
}

export const getPostsByTag = memoize(_getPostsByTag)
