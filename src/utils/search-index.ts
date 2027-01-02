// Lightweight static browse/filter/calendar metadata index for /search/, /, and /tags/.
// First SEARCH_PAGE_SIZE posts are SSR-rendered in /search/index.astro;
// full metadata streams in one compact JSON request from /search-index.json
// and is shared in-memory across View Transitions navigations.
export const SEARCH_PAGE_SIZE = 12
export const TAG_PAGE_SIZE = 30

export type SearchPostTuple = [
  slug: string,
  title: string,
  date: string, // YYYY-MM-DD (UTC)
  categoryIndex: number, // index into SearchIndexPayload.categories, or -1
  tagIndices: number[], // index into SearchIndexPayload.tags (pure topic tags)
  collectionIndex: number, // index into SearchIndexPayload.collections, or -1
  description: string,
  minutes: number, // estimated reading time in minutes
  pinned: 0 | 1, // 1 if pinned on home page
]

export interface SearchIndexPayload {
  categories: string[]
  tags: string[]
  collections: [slug: string, title: string][]
  posts: SearchPostTuple[]
}

export interface SearchPostItem {
  slug: string
  title: string
  date: string
  year: string
  category: string
  tags: string[]
  collectionSlug: string
  collectionTitle: string
  description: string
  minutes: number
  pinned: boolean
}

export interface LocalSearchFilterResult {
  posts: SearchPostItem[]
  categoryCounts: Record<string, number>
  tagCounts: Record<string, number>
  yearCounts: Record<string, number>
}

export function decodeSearchIndex(payload: SearchIndexPayload): SearchPostItem[] {
  const { categories, tags, collections, posts } = payload
  return posts.map(([slug, title, date, categoryIndex, tagIndices, collectionIndex, description, minutes, pinned]) => {
    const resolvedTags: string[] = []
    for (const idx of tagIndices) {
      const tag = tags[idx]
      if (tag) {
        resolvedTags.push(tag)
      }
    }
    const col = collectionIndex >= 0
      ? collections[collectionIndex]
      : undefined
    return {
      slug,
      title,
      date,
      year: date.slice(0, 4),
      category: categoryIndex >= 0
        ? (categories[categoryIndex] ?? '')
        : '',
      tags: resolvedTags,
      collectionSlug: col?.[0] ?? '',
      collectionTitle: col?.[1] ?? '',
      description,
      minutes: minutes || 1,
      pinned: pinned === 1,
    }
  })
}

let sharedIndexPromise: Promise<SearchPostItem[] | null> | null = null

/**
 * Fetch and decode `/search-index.json` once per browser session, sharing
 * the decoded result across Home calendar, Search page, and Tag pages.
 */
export function loadSharedSearchIndex(indexUrl: string): Promise<SearchPostItem[] | null> {
  if (!sharedIndexPromise) {
    sharedIndexPromise = fetch(indexUrl)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(String(response.status))
        }
        const payload = await response.json() as SearchIndexPayload
        return decodeSearchIndex(payload)
      })
      .catch(() => {
        sharedIndexPromise = null
        return null
      })
  }
  return sharedIndexPromise
}

export function filterSearchPosts(
  posts: SearchPostItem[],
  activeCategory: string,
  activeTags: string[],
  activeYear: string,
): LocalSearchFilterResult {
  const matched: SearchPostItem[] = []
  const categoryCounts: Record<string, number> = {}
  const tagCounts: Record<string, number> = {}
  const yearCounts: Record<string, number> = {}

  for (const post of posts) {
    // 1. Check tag intersection (AND) first so sibling category & year counts
    // stay accurate when switching single-select facets.
    let matchesTags = true
    for (const reqTag of activeTags) {
      if (!post.tags.includes(reqTag)) {
        matchesTags = false
        break
      }
    }
    if (!matchesTags) {
      continue
    }

    const matchesCategory = !activeCategory || post.category === activeCategory
    const matchesYear = !activeYear || post.year === activeYear

    if (matchesYear && post.category) {
      categoryCounts[post.category] = (categoryCounts[post.category] ?? 0) + 1
    }
    if (matchesCategory && post.year) {
      yearCounts[post.year] = (yearCounts[post.year] ?? 0) + 1
    }

    if (!matchesCategory || !matchesYear) {
      continue
    }

    matched.push(post)
    for (const tg of post.tags) {
      tagCounts[tg] = (tagCounts[tg] ?? 0) + 1
    }
  }

  return {
    posts: matched,
    categoryCounts,
    tagCounts,
    yearCounts,
  }
}
