import type { PagefindSearchData, PagefindSearchResult } from '@/utils/pagefind'
import type { SearchPostItem } from '@/utils/search-index'
import { extractPostSlug, loadPagefind, matchLocalSearchPosts } from '@/utils/pagefind'
import { createInkSpinePostCard } from '@/utils/post-card'
import { loadSharedSearchIndex, SEARCH_PAGE_SIZE } from '@/utils/search-index'

export type HomeSearchSort = 'relevance' | 'date'

export interface HomeSearchSnapshot {
  query: string
  sort: HomeSearchSort
  shown: number
}

export interface HomeSearchOpenOptions {
  focus?: boolean
  query?: string
  sort?: HomeSearchSort
  restoreLimit?: number
  scrollY?: number
  syncUrl?: boolean
}

export interface HomeSearchCloseOptions {
  restoreScroll?: boolean
  restoreFocus?: boolean
  syncUrl?: boolean
}

export interface HomeSearchControllerOptions {
  bar: HTMLElement
  barBrowse: HTMLElement
  feed: HTMLElement
  pinnedSection: HTMLElement | null
  sentinel: HTMLElement | null
  status: HTMLElement | null
  searchFeed: HTMLElement
  indexUrl: string
  postBase: string
  tagBase: string
  searchBase: string
  collectionBase: string
  signal: AbortSignal
  onPrepareOpen?: () => void
  onEnterSearch: () => void
  onExitSearch: () => void
}

export interface HomeSearchController {
  isActive: () => boolean
  hasResultsView: () => boolean
  getSnapshot: () => HomeSearchSnapshot
  open: (options?: HomeSearchOpenOptions) => Promise<void>
  close: (options?: HomeSearchCloseOptions) => void
  destroy: () => void
}

const DEBOUNCE_MS = 180
const SM_MQ = window.matchMedia('(min-width: 640px)')

export function createHomeSearchController(
  options: HomeSearchControllerOptions,
): HomeSearchController | null {
  const {
    bar,
    barBrowse,
    feed,
    pinnedSection,
    sentinel,
    status,
    searchFeed,
    indexUrl,
    postBase,
    tagBase,
    searchBase,
    collectionBase,
    signal,
    onPrepareOpen,
    onEnterSearch,
    onExitSearch,
  } = options

  const input = document.getElementById('home-search-input') as HTMLInputElement | null
  const iconEl = document.getElementById('home-search-icon')
  const clearBtn = document.getElementById('home-search-clear')
  const closeBtn = document.getElementById('home-search-close')
  const mobileTrigger = document.getElementById('home-search-mobile-trigger')
  const countEl = document.getElementById('home-search-count')
  const sortRoot = document.getElementById('home-search-sort')
  const statusEl = document.getElementById('home-search-status')
  const advancedLink = document.getElementById('home-search-advanced-link') as HTMLAnchorElement | null
  const resultsEl = document.getElementById('home-search-results')
  const emptyEl = document.getElementById('home-search-empty')
  const emptyTitleEl = document.getElementById('home-search-empty-title')
  const searchSentinel = document.getElementById('home-search-sentinel')

  if (
    !input || !clearBtn || !closeBtn || !countEl || !sortRoot
    || !statusEl || !advancedLink || !resultsEl || !emptyEl
    || !emptyTitleEl || !searchSentinel
  ) {
    return null
  }

  const sortButtons = Array.from(sortRoot.querySelectorAll<HTMLButtonElement>('button[data-home-sort]'))
  const msgSearching = searchFeed.dataset.msgSearching ?? '检索中…'
  const msgResultCount = searchFeed.dataset.msgResultCount ?? '{n} 篇'
  const msgLocalHint = searchFeed.dataset.msgLocalHint ?? '本地标题与摘要检索'

  const cardOptions = {
    collectionBase,
    tagBase,
    searchBase,
    linkTags: true,
    interactiveFacets: false,
  }

  let mobileExpanded = false
  let resultsVisible = false
  let sortMode: HomeSearchSort = 'relevance'
  let activeEngine: 'pagefind' | 'local' = 'pagefind'
  let pagefindResults: PagefindSearchResult[] = []
  let localResults: SearchPostItem[] = []
  let expectedTotal = 0
  let shownCount = 0
  let loadingMore = false
  let isComposing = false
  let searchToken = 0
  let preSearchScrollY = 0
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let moreObserver: IntersectionObserver | null = null

  function isBarExpanded(): boolean {
    return mobileExpanded || input!.value.trim().length > 0
  }

  function syncUrl(query: string) {
    const params = new URLSearchParams(location.search)
    params.delete('q')
    params.delete('sort')
    if (query) {
      params.delete('date')
      params.delete('month')
      params.set('q', query)
      if (sortMode === 'date') {
        params.set('sort', 'date')
      }
    }
    const qs = params.toString()
    history.replaceState(
      history.state,
      '',
      `${location.pathname}${qs
        ? `?${qs}`
        : ''}${location.hash}`,
    )
  }

  function updateAdvancedLink(query: string) {
    const params = new URLSearchParams()
    if (query) {
      params.set('q', query)
      if (sortMode === 'date') {
        params.set('sort', 'date')
      }
    }
    const qs = params.toString()
    advancedLink!.href = `${searchBase}/${qs
      ? `?${qs}`
      : ''}`
  }

  function renderSortControls(visible: boolean) {
    sortRoot!.classList.toggle('hidden', !visible)
    sortRoot!.classList.toggle('sm:inline-flex', visible)
    for (const btn of sortButtons) {
      const active = btn.dataset.homeSort === sortMode
      btn.classList.toggle('is-active', active)
      btn.setAttribute('aria-pressed', String(active))
    }
  }

  function syncChrome() {
    const hasText = input!.value.trim().length > 0
    const expanded = isBarExpanded()

    barBrowse.classList.toggle('is-searching', expanded)
    mobileTrigger?.setAttribute('aria-expanded', String(expanded))

    clearBtn!.classList.toggle('hidden', !hasText)
    clearBtn!.classList.toggle('inline-flex', hasText)

    if (iconEl) {
      iconEl.classList.toggle('c-primary', hasText)
      iconEl.classList.toggle('c-muted', !hasText)
    }
  }

  function stopSearchObserver() {
    moreObserver?.disconnect()
    moreObserver = null
  }

  function syncSearchObserver() {
    stopSearchObserver()
    if (!resultsVisible || shownCount >= expectedTotal || !('IntersectionObserver' in window)) {
      return
    }
    moreObserver = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        void loadMore()
      }
    }, { rootMargin: '0px 0px 33% 0px' })
    moreObserver.observe(searchSentinel!)
  }

  function resetResultsList() {
    pagefindResults = []
    localResults = []
    expectedTotal = 0
    shownCount = 0
    resultsEl!.replaceChildren()
    stopSearchObserver()
  }

  function showResultsFeed() {
    if (!resultsVisible) {
      preSearchScrollY = window.scrollY
      resultsVisible = true
      onEnterSearch()
      feed.classList.add('hidden')
      pinnedSection?.classList.add('hidden')
      sentinel?.classList.add('hidden')
      status?.classList.add('hidden')
      searchFeed.classList.remove('hidden')
      bar.classList.add('is-stuck')
    }
  }

  function hideResultsFeed(restoreScroll: boolean) {
    if (!resultsVisible) {
      return
    }
    resultsVisible = false
    resetResultsList()
    emptyEl!.classList.add('hidden')
    statusEl!.textContent = ''
    statusEl!.classList.remove('sm:hidden')
    countEl!.textContent = ''
    renderSortControls(false)

    searchFeed.classList.add('hidden')
    feed.classList.remove('hidden')
    pinnedSection?.classList.remove('hidden')
    sentinel?.classList.remove('hidden')

    if (restoreScroll) {
      window.scrollTo({ top: preSearchScrollY, behavior: 'instant' })
    }
    onExitSearch()
  }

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
      excerptHtml: data.excerpt,
    }, cardOptions)
  }

  async function loadMore() {
    if (loadingMore || !resultsVisible || shownCount >= expectedTotal) {
      return
    }
    loadingMore = true
    const token = searchToken
    try {
      if (activeEngine === 'local') {
        const batch = localResults.slice(shownCount, shownCount + SEARCH_PAGE_SIZE)
        if (token === searchToken && batch.length > 0) {
          shownCount += batch.length
          resultsEl!.append(...batch.map(renderLocalCard))
          syncSearchObserver()
        }
        return
      }

      const batch = await Promise.all(
        pagefindResults.slice(shownCount, shownCount + SEARCH_PAGE_SIZE).map(r => r.data()),
      )
      if (token === searchToken && batch.length > 0) {
        shownCount += batch.length
        resultsEl!.append(...batch.map(renderPagefindCard))
        syncSearchObserver()
      }
    }
    finally {
      loadingMore = false
    }
  }

  async function runSearch(opts?: {
    restoreLimit?: number
    scrollY?: number
    syncUrl?: boolean
  }) {
    const token = ++searchToken
    const query = input!.value.trim()
    const shouldSyncUrl = opts?.syncUrl ?? true

    syncChrome()
    updateAdvancedLink(query)

    if (!query) {
      if (shouldSyncUrl) {
        syncUrl('')
      }
      hideResultsFeed(true)
      return
    }

    const wasVisible = resultsVisible
    showResultsFeed()
    if (shouldSyncUrl) {
      syncUrl(query)
    }

    emptyEl!.classList.add('hidden')
    statusEl!.textContent = msgSearching
    statusEl!.classList.remove('sm:hidden')
    countEl!.textContent = ''

    const targetScrollY = opts?.scrollY ?? (wasVisible
      ? undefined
      : 0)

    const pagefind = await loadPagefind()
    if (token !== searchToken || !searchFeed.isConnected) {
      return
    }

    if (pagefind) {
      const searchOptions = sortMode === 'date'
        ? {
            sort: { date: 'desc' as const },
          }
        : undefined
      const response = await pagefind.search(query, searchOptions)
      if (token !== searchToken || !searchFeed.isConnected) {
        return
      }

      const total = response.results.length
      const countText = msgResultCount.replace('{n}', String(total))
      countEl!.textContent = countText
      statusEl!.textContent = `找到 ${countText}`
      statusEl!.classList.add('sm:hidden')

      if (total === 0) {
        resetResultsList()
        renderSortControls(false)
        emptyTitleEl!.textContent = `未找到与「${query}」匹配的文章`
        emptyEl!.classList.remove('hidden')
        if (targetScrollY !== undefined) {
          window.scrollTo({ top: targetScrollY, behavior: 'instant' })
        }
        return
      }

      activeEngine = 'pagefind'
      pagefindResults = response.results
      localResults = []
      expectedTotal = total
      renderSortControls(true)

      const limit = Math.min(Math.max(SEARCH_PAGE_SIZE, opts?.restoreLimit ?? SEARCH_PAGE_SIZE), total)
      const firstPage = await Promise.all(
        pagefindResults.slice(0, limit).map(r => r.data()),
      )
      if (token !== searchToken || !searchFeed.isConnected) {
        return
      }

      shownCount = firstPage.length
      resultsEl!.replaceChildren(...firstPage.map(renderPagefindCard))
      syncSearchObserver()
      if (targetScrollY !== undefined) {
        window.scrollTo({ top: targetScrollY, behavior: 'instant' })
      }
      return
    }

    // Graceful local metadata fallback (e.g. `pnpm dev` without built Pagefind index)
    const allPosts = await loadSharedSearchIndex(indexUrl)
    if (token !== searchToken || !searchFeed.isConnected) {
      return
    }

    const matched = allPosts
      ? matchLocalSearchPosts(allPosts, query, sortMode)
      : []
    const total = matched.length
    const countText = msgResultCount.replace('{n}', String(total))
    countEl!.textContent = countText
    statusEl!.textContent = `${msgLocalHint} · ${countText}`
    statusEl!.classList.remove('sm:hidden')

    if (total === 0) {
      resetResultsList()
      renderSortControls(false)
      emptyTitleEl!.textContent = `未找到与「${query}」匹配的文章`
      emptyEl!.classList.remove('hidden')
      if (targetScrollY !== undefined) {
        window.scrollTo({ top: targetScrollY, behavior: 'instant' })
      }
      return
    }

    activeEngine = 'local'
    localResults = matched
    pagefindResults = []
    expectedTotal = total
    renderSortControls(true)

    const limit = Math.min(Math.max(SEARCH_PAGE_SIZE, opts?.restoreLimit ?? SEARCH_PAGE_SIZE), total)
    const firstPage = matched.slice(0, limit)
    shownCount = firstPage.length
    resultsEl!.replaceChildren(...firstPage.map(renderLocalCard))
    syncSearchObserver()
    if (targetScrollY !== undefined) {
      window.scrollTo({ top: targetScrollY, behavior: 'instant' })
    }
  }

  function warmup() {
    void loadPagefind()
  }

  function scheduleSearch() {
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      void runSearch()
    }, DEBOUNCE_MS)
  }

  async function open(openOpts: HomeSearchOpenOptions = {}) {
    const {
      focus = true,
      query,
      sort,
      restoreLimit,
      scrollY,
      syncUrl: shouldSyncUrl = true,
    } = openOpts

    warmup()
    onPrepareOpen?.()

    if (sort) {
      sortMode = sort
    }
    if (!SM_MQ.matches) {
      mobileExpanded = true
    }
    if (query !== undefined) {
      input!.value = query
    }

    syncChrome()
    updateAdvancedLink(input!.value.trim())

    if (focus) {
      input!.focus()
      if (input!.value) {
        input!.select()
      }
    }

    if (input!.value.trim()) {
      clearTimeout(debounceTimer)
      await runSearch({ restoreLimit, scrollY, syncUrl: shouldSyncUrl })
    }
  }

  function close(closeOpts: HomeSearchCloseOptions = {}) {
    const {
      restoreScroll = true,
      restoreFocus = false,
      syncUrl: shouldSyncUrl = true,
    } = closeOpts

    clearTimeout(debounceTimer)
    debounceTimer = undefined
    searchToken++

    const hadExpanded = isBarExpanded() || resultsVisible
    mobileExpanded = false
    input!.value = ''
    sortMode = 'relevance'

    if (shouldSyncUrl && hadExpanded) {
      syncUrl('')
    }

    hideResultsFeed(restoreScroll)
    syncChrome()
    updateAdvancedLink('')

    if (restoreFocus) {
      if (!SM_MQ.matches && mobileTrigger?.isConnected) {
        mobileTrigger.focus({ preventScroll: true })
      }
      else if (document.activeElement === input) {
        input!.blur()
      }
    }
  }

  function destroy() {
    clearTimeout(debounceTimer)
    debounceTimer = undefined
    stopSearchObserver()
    searchToken++
  }

  // ---- Wire input & UI listeners (cleaned up automatically via AbortSignal) ----
  input.addEventListener('focus', warmup, { signal })
  input.addEventListener('pointerdown', warmup, { signal })
  mobileTrigger?.addEventListener('pointerdown', warmup, { signal })
  mobileTrigger?.addEventListener('mouseenter', warmup, { signal })

  input.addEventListener('compositionstart', () => {
    isComposing = true
  }, { signal })

  input.addEventListener('compositionend', () => {
    isComposing = false
    syncChrome()
    scheduleSearch()
  }, { signal })

  input.addEventListener('input', () => {
    syncChrome()
    if (isComposing) {
      return
    }
    if (!input.value.trim()) {
      clearTimeout(debounceTimer)
      void runSearch()
      return
    }
    scheduleSearch()
  }, { signal })

  input.addEventListener('keydown', (event) => {
    if (event.isComposing) {
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      clearTimeout(debounceTimer)
      void runSearch()
    }
  }, { signal })

  clearBtn.addEventListener('click', () => {
    input.value = ''
    clearTimeout(debounceTimer)
    void runSearch()
    input.focus()
  }, { signal })

  closeBtn.addEventListener('click', () => {
    close({ restoreScroll: true, restoreFocus: true, syncUrl: true })
  }, { signal })

  mobileTrigger?.addEventListener('click', () => {
    void open({ focus: true })
  }, { signal })

  sortRoot.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return
    }
    const btn = event.target.closest<HTMLButtonElement>('button[data-home-sort]')
    if (!btn) {
      return
    }
    const nextSort: HomeSearchSort = btn.dataset.homeSort === 'date'
      ? 'date'
      : 'relevance'
    if (nextSort !== sortMode) {
      sortMode = nextSort
      clearTimeout(debounceTimer)
      void runSearch()
    }
  }, { signal })

  SM_MQ.addEventListener('change', () => {
    if (SM_MQ.matches && mobileExpanded && !input.value.trim()) {
      mobileExpanded = false
      syncChrome()
    }
  }, { signal })

  return {
    isActive: () => isBarExpanded() || resultsVisible,
    hasResultsView: () => resultsVisible,
    getSnapshot: () => ({
      query: input.value.trim(),
      sort: sortMode,
      shown: shownCount,
    }),
    open,
    close,
    destroy,
  }
}
