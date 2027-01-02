import type { SearchPostItem } from '@/utils/search-index'
import { withBase } from '@/utils/page'

export interface PagefindSearchData {
  url: string
  excerpt: string
  meta: {
    title?: string
    date?: string
    category?: string
    description?: string
    tags?: string
    collection?: string
    collectionSlug?: string
  }
}

export interface PagefindSearchResult {
  data: () => Promise<PagefindSearchData>
}

export type PagefindFilterCounts = Record<string, Record<string, number>>

export interface PagefindSearchResponse {
  results: PagefindSearchResult[]
  unfilteredResultCount?: number
  filters?: PagefindFilterCounts
  totalFilters?: PagefindFilterCounts
}

export interface PagefindSearchOptions {
  filters?: Record<string, unknown>
  sort?: Record<string, 'asc' | 'desc'>
}

export interface PagefindModule {
  search: (query: string | null, options?: PagefindSearchOptions) => Promise<PagefindSearchResponse>
  options?: (options: Record<string, unknown>) => Promise<void>
  filters?: () => Promise<PagefindFilterCounts>
}

const pagefindUrl = withBase('/pagefind/pagefind.js')
let pagefindPromise: Promise<PagefindModule | null> | null = null

/**
 * Load and initialize Pagefind once per browser session so `/` and `/search/`
 * share the same WASM instance across View Transitions navigations.
 */
export function loadPagefind(): Promise<PagefindModule | null> {
  if (!pagefindPromise) {
    pagefindPromise = import(/* @vite-ignore */ pagefindUrl)
      .then(async (pagefind: PagefindModule) => {
        try {
          await pagefind.options?.({ excerptLength: 28 })
        }
        catch {}
        try {
          await pagefind.filters?.()
        }
        catch {}
        return pagefind
      })
      .catch(() => {
        pagefindPromise = null
        return null
      })
  }
  return pagefindPromise
}

export function isPagefindLoaded(): boolean {
  return pagefindPromise !== null
}

export function extractPostSlug(url: string): string {
  const match = url.match(/\/posts\/([^/?#]+)\/?/)
  return match
    ? decodeURIComponent(match[1])
    : ''
}

/**
 * Client-side fallback search over `/search-index.json` metadata when Pagefind
 * is unavailable (e.g. during `pnpm dev` before a production build).
 */
export function matchLocalSearchPosts(
  posts: readonly SearchPostItem[],
  query: string,
  sortMode: 'relevance' | 'date' = 'relevance',
): SearchPostItem[] {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  if (terms.length === 0) {
    return []
  }

  const scored: { post: SearchPostItem, score: number, idx: number }[] = []

  for (let idx = 0; idx < posts.length; idx++) {
    const post = posts[idx]
    const title = post.title.toLowerCase()
    const desc = post.description.toLowerCase()
    const cat = post.category.toLowerCase()
    const col = post.collectionTitle.toLowerCase()
    const tags = post.tags.map(t => t.toLowerCase())

    let score = 0
    let matchedAll = true

    for (const term of terms) {
      let termScore = 0
      if (title.includes(term)) {
        termScore += title === term
          ? 20
          : 10
      }
      if (tags.some(t => t.includes(term))) {
        termScore += 6
      }
      if (cat.includes(term) || col.includes(term)) {
        termScore += 5
      }
      if (desc.includes(term)) {
        termScore += 3
      }
      if (termScore === 0) {
        matchedAll = false
        break
      }
      score += termScore
    }

    if (matchedAll) {
      scored.push({ post, score, idx })
    }
  }

  if (sortMode === 'relevance') {
    scored.sort((a, b) => b.score - a.score || a.idx - b.idx)
  }

  return scored.map(item => item.post)
}
