// Lightweight static browse/filter metadata index for /search/.
// First SEARCH_PAGE_SIZE posts are SSR-rendered in /search/index.astro;
// full metadata streams in one compact JSON request from /search-index.json
// to power instant infinite scroll and tag/year facet filtering without
// waiting on Pagefind WASM or full-text .pf_fragment downloads.
export const SEARCH_PAGE_SIZE = 12

export type SearchPostTuple = [
  slug: string,
  title: string,
  date: string, // YYYY-MM-DD (UTC)
  tagIndices: number[], // index into SearchIndexPayload.tags (0 = primary category)
  collectionIndex: number, // index into SearchIndexPayload.collections, or -1
  description: string,
]

export interface SearchIndexPayload {
  tags: string[]
  collections: [slug: string, title: string][]
  posts: SearchPostTuple[]
}

export interface SearchPostItem {
  slug: string
  title: string
  date: string
  year: string
  tags: string[]
  category: string
  collectionSlug: string
  collectionTitle: string
  description: string
}

export interface LocalSearchFilterResult {
  posts: SearchPostItem[]
  tagCounts: Record<string, number>
  yearCounts: Record<string, number>
}

export function decodeSearchIndex(payload: SearchIndexPayload): SearchPostItem[] {
  const { tags, collections, posts } = payload
  return posts.map(([slug, title, date, tagIndices, collectionIndex, description]) => {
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
      tags: resolvedTags,
      category: resolvedTags[0] ?? '',
      collectionSlug: col?.[0] ?? '',
      collectionTitle: col?.[1] ?? '',
      description,
    }
  })
}

export function filterSearchPosts(
  posts: SearchPostItem[],
  activeTags: string[],
  activeYear: string,
): LocalSearchFilterResult {
  const matched: SearchPostItem[] = []
  const tagCounts: Record<string, number> = {}
  const yearCounts: Record<string, number> = {}

  for (const post of posts) {
    // Check tag intersection (AND) first so we can also compute accurate
    // sibling year counts when both activeYear and activeTags are set.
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

    if (post.year) {
      yearCounts[post.year] = (yearCounts[post.year] ?? 0) + 1
    }

    if (activeYear && post.year !== activeYear) {
      continue
    }

    matched.push(post)
    for (const tg of post.tags) {
      tagCounts[tg] = (tagCounts[tg] ?? 0) + 1
    }
  }

  return {
    posts: matched,
    tagCounts,
    yearCounts,
  }
}
