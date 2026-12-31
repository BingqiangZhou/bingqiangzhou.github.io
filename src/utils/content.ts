import type { CollectionEntry } from 'astro:content'
import type { Post, PostTimelineContext } from '@/types'
import { getCollection, render } from 'astro:content'
import { isCoreTag, POST_CATEGORIES } from '@/taxonomy'
import { memoize } from '@/utils/cache'

const metaCache = new Map<string, { minutes: number, words?: number }>()

/**
 * Add metadata including reading time and word count to a post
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
  const meta = remarkPluginFrontmatter as { minutes: number, words?: number }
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
 * Get published year counts sorted descending (newest year first)
 */
async function _getYearCounts() {
  const posts = await getPosts()
  const counts = new Map<string, number>()
  for (const post of posts) {
    const year = post.data.published.toISOString().slice(0, 4)
    counts.set(year, (counts.get(year) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([year, count]) => ({ year, count }))
}

export const getYearCounts = memoize(_getYearCounts)

/**
 * Group posts by their category
 *
 * @returns Map where keys are category names and values are arrays of posts in that category
 */
async function _getPostsGroupByCategories() {
  const posts = await getPosts()
  const categoryMap = new Map<string, Post[]>()

  posts.forEach((post) => {
    const category = post.data.category
    if (!category) {
      return
    }
    let categoryPosts = categoryMap.get(category)
    if (!categoryPosts) {
      categoryPosts = []
      categoryMap.set(category, categoryPosts)
    }
    categoryPosts.push(post)
  })

  return categoryMap
}

export const getPostsGroupByCategories = memoize(_getPostsGroupByCategories)

/**
 * Get all non-empty categories in canonical taxonomy order
 */
async function _getAllCategories() {
  const categoryMap = await getPostsGroupByCategories()
  const ordered: string[] = []
  for (const cat of POST_CATEGORIES) {
    if (categoryMap.has(cat)) {
      ordered.push(cat)
    }
  }
  for (const cat of categoryMap.keys()) {
    if (!ordered.includes(cat)) {
      ordered.push(cat)
    }
  }
  return ordered
}

export const getAllCategories = memoize(_getAllCategories)

/**
 * Get a map of category name to post count
 */
async function _getCategoryCounts() {
  const categoryMap = await getPostsGroupByCategories()
  const counts = new Map<string, number>()
  for (const [category, posts] of categoryMap.entries()) {
    counts.set(category, posts.length)
  }
  return counts
}

export const getCategoryCounts = memoize(_getCategoryCounts)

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

/**
 * Partition tags into recommended core topic anchors and open divergent tags,
 * each sorted by post count descending (then zh-CN locale).
 */
export function partitionTags(
  tags: string[],
  tagCounts: Map<string, number>,
): { coreTags: string[], divergentTags: string[] } {
  const coreTags: string[] = []
  const divergentTags: string[] = []

  for (const tag of tags) {
    if (isCoreTag(tag)) {
      coreTags.push(tag)
    }
    else {
      divergentTags.push(tag)
    }
  }

  const byCountDesc = (a: string, b: string) =>
    (tagCounts.get(b) ?? 0) - (tagCounts.get(a) ?? 0) || a.localeCompare(b, 'zh-CN')

  coreTags.sort(byCountDesc)
  divergentTags.sort(byCountDesc)

  return { coreTags, divergentTags }
}

/**
 * Get top co-occurring tags for a given tag
 */
export async function getRelatedTags(tag: string, limit = 8): Promise<{ tag: string, count: number }[]> {
  const posts = await getPostsByTag(tag)
  const counts = new Map<string, number>()

  for (const post of posts) {
    for (const other of post.data.tags ?? []) {
      if (other !== tag) {
        counts.set(other, (counts.get(other) ?? 0) + 1)
      }
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .slice(0, limit)
    .map(([relatedTag, count]) => ({ tag: relatedTag, count }))
}

async function _getPostTimelineContextMap(): Promise<Map<string, PostTimelineContext>> {
  const posts = await getPosts()
  const dayCounts = new Map<string, number>()

  for (const post of posts) {
    const iso = post.data.published.toISOString().split('T')[0]
    dayCounts.set(iso, (dayCounts.get(iso) ?? 0) + 1)
  }

  const map = new Map<string, PostTimelineContext>()
  posts.forEach((post, index) => {
    const dateIso = post.data.published.toISOString().split('T')[0]
    map.set(post.id.toLowerCase(), {
      dateIso,
      sameDayCount: dayCounts.get(dateIso) ?? 1,
      // Posts are sorted newest-first: older post is index + 1 (prev), newer post is index - 1 (next)
      prev: index < posts.length - 1
        ? posts[index + 1]
        : null,
      next: index > 0
        ? posts[index - 1]
        : null,
    })
  })

  return map
}

const getPostTimelineContextMap = memoize(_getPostTimelineContextMap)

export async function getPostTimelineContext(postId: string): Promise<PostTimelineContext | null> {
  const map = await getPostTimelineContextMap()
  return map.get(postId.toLowerCase()) ?? null
}

export interface SitePostStats {
  totalPosts: number
  totalWords: number
  activeDays: number
  yearCounts: { year: string, count: number }[]
  firstPost: { dateIso: string, slug: string, title: string } | null
  latestPost: { dateIso: string, slug: string, title: string } | null
}

async function _getSitePostStats(): Promise<SitePostStats> {
  const [posts, yearCounts] = await Promise.all([
    getPosts(),
    getYearCounts(),
  ])

  let totalWords = 0
  const daySet = new Set<string>()
  for (const post of posts) {
    totalWords += post.remarkPluginFrontmatter.words ?? 0
    daySet.add(post.data.published.toISOString().split('T')[0])
  }

  const latest = posts[0]
  const first = posts[posts.length - 1]

  return {
    totalPosts: posts.length,
    totalWords,
    activeDays: daySet.size,
    yearCounts,
    firstPost: first
      ? {
          dateIso: first.data.published.toISOString().split('T')[0],
          slug: first.data.abbrlink || first.id,
          title: first.data.title,
        }
      : null,
    latestPost: latest
      ? {
          dateIso: latest.data.published.toISOString().split('T')[0],
          slug: latest.data.abbrlink || latest.id,
          title: latest.data.title,
        }
      : null,
  }
}

export const getSitePostStats = memoize(_getSitePostStats)

export function formatSiteTotalWords(words: number): string {
  if (words >= 100000) {
    return `${Math.round(words / 10000)} 万`
  }
  if (words >= 10000) {
    return `${(words / 10000).toFixed(1)} 万`
  }
  return words.toLocaleString('zh-CN')
}
