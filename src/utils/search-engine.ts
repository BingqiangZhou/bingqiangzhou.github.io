import type { PagefindSearchData, PagefindSearchResult } from '@/utils/pagefind'
import type { PostCardOptions } from '@/utils/post-card'
import type { SearchPostItem } from '@/utils/search-index'
import { extractPostSlug, loadPagefind } from '@/utils/pagefind'
import { createInkSpinePostCard } from '@/utils/post-card'
import { SEARCH_PAGE_SIZE } from '@/utils/search-index'

export const SEARCH_DEBOUNCE_MS = 180

export interface PagedSearchListOptions {
  listEl: HTMLElement
  sentinelEl: HTMLElement
  postBase: string
  cardOptions: PostCardOptions
  pageSize?: number
  onNeedLocalPosts?: () => Promise<SearchPostItem[] | null>
}

export interface PagedSearchListController {
  getShownCount: () => number
  reset: () => void
  disconnect: () => void
  hydrateSsrLocal: (existingCount: number, expectedTotal: number) => void
  updateLocalPool: (posts: SearchPostItem[]) => void
  renderLocal: (posts: SearchPostItem[], initialLimit?: number) => void
  renderPagefind: (
    results: PagefindSearchResult[],
    options: { initialLimit?: number, browse?: boolean, isStale: () => boolean },
  ) => Promise<boolean>
}

export function createPagedSearchList(options: PagedSearchListOptions): PagedSearchListController {
  const {
    listEl,
    sentinelEl,
    postBase,
    cardOptions,
    pageSize = SEARCH_PAGE_SIZE,
    onNeedLocalPosts,
  } = options

  let mode: 'local' | 'pagefind' = 'local'
  let localPosts: SearchPostItem[] = []
  let pagefindResults: PagefindSearchResult[] = []
  let pagefindBrowse = false
  let expectedTotal = 0
  let shownCount = 0
  let loadingMore = false
  let loadGeneration = 0
  let observer: IntersectionObserver | null = null

  function renderLocalCard(post: SearchPostItem): HTMLLIElement {
    return createInkSpinePostCard({
      slug: post.slug,
      href: `${postBase}/${post.slug}/`,
      title: post.title,
      date: post.date,
      category: post.category,
      tags: post.tags,
      collectionTitle: post.collectionTitle,
      collectionSlug: post.collectionSlug,
      excerptText: post.description.trim(),
    }, cardOptions)
  }

  function renderPagefindCard(data: PagefindSearchData): HTMLLIElement {
    const tags = (data.meta.tags ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
    return createInkSpinePostCard({
      slug: extractPostSlug(data.url),
      href: data.url,
      title: data.meta.title || data.url,
      date: data.meta.date ?? '',
      category: data.meta.category ?? '',
      tags,
      collectionTitle: data.meta.collection ?? '',
      collectionSlug: data.meta.collectionSlug ?? '',
      excerptText: pagefindBrowse
        ? (data.meta.description?.trim() ?? '')
        : undefined,
      excerptHtml: pagefindBrowse
        ? undefined
        : data.excerpt,
    }, cardOptions)
  }

  function disconnect() {
    observer?.disconnect()
    observer = null
  }

  function syncObserver() {
    disconnect()
    if (shownCount >= expectedTotal || !('IntersectionObserver' in window)) {
      return
    }
    observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        void loadMore()
      }
    }, { rootMargin: '0px 0px 33% 0px' })
    observer.observe(sentinelEl)
  }

  async function loadMore() {
    if (loadingMore || shownCount >= expectedTotal || !listEl.isConnected) {
      return
    }
    loadingMore = true
    const gen = loadGeneration
    try {
      if (mode === 'local') {
        if (localPosts.length === 0 && onNeedLocalPosts) {
          const loaded = await onNeedLocalPosts()
          if (gen !== loadGeneration || !loaded || !listEl.isConnected) {
            return
          }
          localPosts = loaded
          expectedTotal = loaded.length
        }

        const batch = localPosts.slice(shownCount, shownCount + pageSize)
        if (gen === loadGeneration && batch.length > 0 && listEl.isConnected) {
          shownCount += batch.length
          listEl.append(...batch.map(renderLocalCard))
          syncObserver()
        }
        return
      }

      const batch = await Promise.all(
        pagefindResults.slice(shownCount, shownCount + pageSize).map(result => result.data()),
      )
      if (gen === loadGeneration && batch.length > 0 && listEl.isConnected) {
        shownCount += batch.length
        listEl.append(...batch.map(renderPagefindCard))
        syncObserver()
      }
    }
    finally {
      loadingMore = false
    }
  }

  function reset() {
    loadGeneration++
    localPosts = []
    pagefindResults = []
    expectedTotal = 0
    shownCount = 0
    listEl.replaceChildren()
    disconnect()
  }

  function hydrateSsrLocal(existingCount: number, total: number) {
    loadGeneration++
    mode = 'local'
    localPosts = []
    pagefindResults = []
    expectedTotal = total
    shownCount = existingCount
    syncObserver()
  }

  function updateLocalPool(posts: SearchPostItem[]) {
    localPosts = posts
    expectedTotal = posts.length
    syncObserver()
  }

  function renderLocal(posts: SearchPostItem[], initialLimit?: number) {
    loadGeneration++
    mode = 'local'
    localPosts = posts
    pagefindResults = []
    expectedTotal = posts.length

    const limit = Math.min(Math.max(pageSize, initialLimit ?? pageSize), posts.length)
    const firstPage = posts.slice(0, limit)
    shownCount = firstPage.length
    listEl.replaceChildren(...firstPage.map(renderLocalCard))
    syncObserver()
  }

  async function renderPagefind(
    results: PagefindSearchResult[],
    renderOpts: { initialLimit?: number, browse?: boolean, isStale: () => boolean },
  ): Promise<boolean> {
    const gen = ++loadGeneration
    mode = 'pagefind'
    localPosts = []
    pagefindResults = results
    pagefindBrowse = Boolean(renderOpts.browse)
    expectedTotal = results.length
    shownCount = 0

    const limit = Math.min(Math.max(pageSize, renderOpts.initialLimit ?? pageSize), results.length)
    const firstPage = await Promise.all(
      results.slice(0, limit).map(result => result.data()),
    )
    if (gen !== loadGeneration || renderOpts.isStale() || !listEl.isConnected) {
      return false
    }

    shownCount = firstPage.length
    listEl.replaceChildren(...firstPage.map(renderPagefindCard))
    syncObserver()
    return true
  }

  return {
    getShownCount: () => shownCount,
    reset,
    disconnect,
    hydrateSsrLocal,
    updateLocalPool,
    renderLocal,
    renderPagefind,
  }
}

export interface SearchInputBindingOptions {
  input: HTMLInputElement
  signal: AbortSignal
  debounceMs?: number
  onVisualSync: () => void
  onQueryCommit: () => void
  onWarmup?: () => void
  immediateOnEmpty?: boolean
  immediateOnEnter?: boolean
}

export function bindSearchInput(options: SearchInputBindingOptions): { cancelDebounce: () => void } {
  const {
    input,
    signal,
    debounceMs = SEARCH_DEBOUNCE_MS,
    onVisualSync,
    onQueryCommit,
    onWarmup,
    immediateOnEmpty = false,
    immediateOnEnter = false,
  } = options

  let isComposing = false
  let debounceTimer: ReturnType<typeof setTimeout> | undefined

  const cancelDebounce = () => {
    clearTimeout(debounceTimer)
    debounceTimer = undefined
  }

  const schedule = () => {
    cancelDebounce()
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined
      onQueryCommit()
    }, debounceMs)
  }

  const warmup = () => {
    onWarmup?.()
    void loadPagefind()
  }

  input.addEventListener('focus', warmup, { signal })
  input.addEventListener('pointerdown', warmup, { signal })

  input.addEventListener('compositionstart', () => {
    isComposing = true
  }, { signal })

  input.addEventListener('compositionend', () => {
    isComposing = false
    onVisualSync()
    schedule()
  }, { signal })

  input.addEventListener('input', () => {
    onVisualSync()
    if (isComposing) {
      return
    }
    if (immediateOnEmpty && !input.value.trim()) {
      cancelDebounce()
      onQueryCommit()
      return
    }
    schedule()
  }, { signal })

  if (immediateOnEnter) {
    input.addEventListener('keydown', (event) => {
      if (event.isComposing) {
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        cancelDebounce()
        onQueryCommit()
      }
    }, { signal })
  }

  signal.addEventListener('abort', cancelDebounce, { once: true })

  return { cancelDebounce }
}
