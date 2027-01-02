import type { SearchPostItem } from '@/utils/search-index'
import { isSearchPage, withBase } from '@/utils/page'
import {
  filterSearchPosts,
  loadSharedSearchIndex,
  SEARCH_PAGE_SIZE,
} from '@/utils/search-index'
import { focusDialogPanel, restoreDialogFocus } from '@/utils/sticky-ui'

interface PagefindSearchData {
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

interface PagefindSearchResult {
  data: () => Promise<PagefindSearchData>
}

type PagefindFilterCounts = Record<string, Record<string, number>>

interface PagefindSearchResponse {
  results: PagefindSearchResult[]
  unfilteredResultCount?: number
  filters?: PagefindFilterCounts
  totalFilters?: PagefindFilterCounts
}

interface PagefindSearchOptions {
  filters?: Record<string, unknown>
  sort?: Record<string, 'asc' | 'desc'>
}

interface PagefindModule {
  search: (query: string | null, options?: PagefindSearchOptions) => Promise<PagefindSearchResponse>
  options?: (options: Record<string, unknown>) => Promise<void>
  filters?: () => Promise<PagefindFilterCounts>
}

interface SavedSearchState {
  search: string
  shown: number
  y: number
}

interface CardRenderData {
  slug: string
  href: string
  title: string
  date: string
  category: string
  tags: string[]
  collectionTitle: string
  collectionSlug: string
  excerptText?: string
  excerptHtml?: string
}

const DEBOUNCE_MS = 180
const SEARCH_STATE_KEY = 'search-feed-state'
const isXlMedia = window.matchMedia('(min-width: 1280px)')
const pagefindUrl = withBase('/pagefind/pagefind.js')

let pagefindPromise: Promise<PagefindModule | null> | null = null
let searchToken = 0
let debounceTimer: ReturnType<typeof setTimeout> | undefined
let warmupTimer: ReturnType<typeof setTimeout> | undefined
let warmupIdleId: number | undefined
let activeObserver: IntersectionObserver | undefined
let cleanupListeners: (() => void) | undefined
let lastShownCount = 0
let restoreSearchOnNextInit = false

function hasSearchQueryParams(search: string): boolean {
  if (!search) {
    return false
  }
  const params = new URLSearchParams(search)
  return Boolean(
    params.get('q')?.trim()
    || params.get('category')?.trim()
    || params.get('tag')?.trim()
    || params.get('year')?.trim(),
  )
}

function loadPagefind() {
  if (!pagefindPromise) {
    pagefindPromise = import(/* @vite-ignore */ pagefindUrl)
      .then(async (pagefind: PagefindModule) => {
        try {
          await pagefind.options?.({ excerptLength: 28 })
        }
        catch {
          // excerptLength tuning is optional
        }
        try {
          // Preload all tiny filter index chunks (~2.7 KB) once so every query
          // returns accurate dynamic tag & year facet counts in search.filters.
          await pagefind.filters?.()
        }
        catch {
          // filter preloading is optional
        }
        return pagefind
      })
      .catch(() => {
        pagefindPromise = null
        return null
      })
  }
  return pagefindPromise
}

function cancelPagefindWarmup() {
  if (warmupTimer !== undefined) {
    clearTimeout(warmupTimer)
    warmupTimer = undefined
  }
  if (warmupIdleId !== undefined && 'cancelIdleCallback' in window) {
    window.cancelIdleCallback(warmupIdleId)
    warmupIdleId = undefined
  }
}

function schedulePagefindWarmup() {
  if (pagefindPromise) {
    return
  }
  cancelPagefindWarmup()
  const runWarmup = () => {
    warmupTimer = undefined
    warmupIdleId = undefined
    if (document.getElementById('search-root')) {
      void loadPagefind()
    }
  }
  if ('requestIdleCallback' in window) {
    warmupIdleId = window.requestIdleCallback(runWarmup, { timeout: 2500 })
  }
  else {
    warmupTimer = setTimeout(runWarmup, 1200)
  }
}

function extractPostSlug(url: string): string {
  const match = url.match(/\/posts\/([^/?#]+)\/?/)
  return match
    ? decodeURIComponent(match[1])
    : ''
}

function cleanupSearch() {
  clearTimeout(debounceTimer)
  debounceTimer = undefined
  cancelPagefindWarmup()
  activeObserver?.disconnect()
  activeObserver = undefined
  cleanupListeners?.()
  cleanupListeners = undefined
  searchToken++
}

function initSearch() {
  cleanupSearch()

  const root = document.getElementById('search-root')
  const barEl = document.getElementById('search-bar')
  const barIcon = document.getElementById('search-bar-icon')
  const input = document.getElementById('search-input') as HTMLInputElement | null
  const clearInputBtn = document.getElementById('search-clear-btn')
  const countEl = document.getElementById('search-count')
  const mobileCountEl = document.getElementById('search-mobile-count')
  const sortRoot = document.getElementById('search-sort')
  const activeFiltersEl = document.getElementById('search-active-filters')
  const statusEl = document.getElementById('search-status')
  const listEl = document.getElementById('search-results')
  const emptyEl = document.getElementById('search-empty')
  const emptyTitleEl = document.getElementById('search-empty-title')
  const emptyActionsEl = document.getElementById('search-empty-actions')
  const template = document.getElementById('search-result-template') as HTMLTemplateElement | null
  const sentinel = document.getElementById('search-sentinel')

  const filterTrigger = document.getElementById('search-filter-trigger')
  const filterLabel = document.getElementById('search-filter-label')
  const popoverEl = document.getElementById('search-filter-popover')
  const backdropEl = document.getElementById('search-filter-backdrop')
  const railSummaryEl = document.getElementById('search-rail-summary')
  const railResetBtn = document.getElementById('search-rail-reset')
  const drawerResetBtn = document.getElementById('search-drawer-reset')

  if (
    !root || !barEl || !input || !clearInputBtn || !countEl || !mobileCountEl
    || !sortRoot || !activeFiltersEl || !statusEl || !listEl || !emptyEl
    || !emptyTitleEl || !emptyActionsEl || !template || !sentinel
  ) {
    return
  }

  const {
    totalPosts = '0',
    searchIndexUrl = withBase('/search-index.json'),
    msgSearching = '',
    msgNoResults = '',
    msgResultCount = '{n} 篇',
    msgIndexMissing = '',
    labelFilter = '筛选',
    labelReset = '重置',
    labelActive = '已筛选',
    labelClearFilters = '清除筛选',
  } = root.dataset

  const totalPostsCount = Number.parseInt(totalPosts, 10) || 0
  const sortButtons = Array.from(sortRoot.querySelectorAll<HTMLButtonElement>('button[data-sort]'))
  const categoryButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-search-category]'))
  const tagLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-search-tag]'))
  const yearButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-search-year]'))
  const narrowAllBtn = document.querySelector<HTMLButtonElement>('[data-narrow-all]')
  const tagFilterInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-tag-filter-input]'))
  const tagFilterQuery: Record<'rail' | 'drawer', string> = { rail: '', drawer: '' }
  const divergentExpanded: Record<'rail' | 'drawer', boolean> = { rail: false, drawer: false }

  // Snapshot initial SSR counts so unfiltered state restores cleanly
  const initialCategoryCounts = new Map<string, number>()
  for (const btn of categoryButtons) {
    const cat = btn.dataset.searchCategory
    const countNode = btn.querySelector<HTMLElement>('[data-category-count]')
    if (cat && countNode && !initialCategoryCounts.has(cat)) {
      initialCategoryCounts.set(cat, Number.parseInt(countNode.textContent ?? '0', 10) || 0)
    }
  }
  const initialTagCounts = new Map<string, number>()
  for (const el of tagLinks) {
    const tag = el.dataset.searchTag
    const countNode = el.querySelector<HTMLElement>('[data-tag-count]')
    if (tag && countNode && !initialTagCounts.has(tag)) {
      initialTagCounts.set(tag, Number.parseInt(countNode.textContent ?? '0', 10) || 0)
    }
  }
  const initialYearCounts = new Map<string, number>()
  for (const btn of yearButtons) {
    const yr = btn.dataset.searchYear
    const countNode = btn.querySelector<HTMLElement>('[data-year-count]')
    if (yr && countNode && !initialYearCounts.has(yr)) {
      initialYearCounts.set(yr, Number.parseInt(countNode.textContent ?? '0', 10) || 0)
    }
  }
  const validCategorySet = new Set(initialCategoryCounts.keys())
  const validTagSet = new Set(initialTagCounts.keys())
  const validYearSet = new Set(initialYearCounts.keys())

  let activeCategory = ''
  let activeTags: string[] = []
  let activeYear = ''
  let sortMode: 'relevance' | 'date' = 'relevance'
  let drawerOpen = false
  let activeEngine: 'local' | 'pagefind' = 'local'
  let currentLocalPosts: SearchPostItem[] = []
  let currentPagefindResults: PagefindSearchResult[] = []
  let expectedTotal = 0
  let currentBrowse = true
  let shownCount = 0
  let loadingMore = false
  let isComposing = false

  const syncTagSurfaceVisibility = (surface: 'rail' | 'drawer') => {
    const query = tagFilterQuery[surface].trim().toLowerCase()
    const expanded = divergentExpanded[surface]
    const clearBtn = document.querySelector<HTMLButtonElement>(`[data-tag-filter-clear="${surface}"]`)
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', !query)
    }

    let coreVisible = 0
    let divergentVisible = 0
    let hiddenOverflowCount = 0

    for (const el of tagLinks) {
      if (el.dataset.tagSurface !== surface) {
        continue
      }
      const tag = el.dataset.searchTag ?? ''
      const kind = el.dataset.tagKind
      const isOverflow = el.dataset.tagOverflow === 'true'
      const isAct = activeTags.includes(tag)
      const matchesQuery = !query || tag.toLowerCase().includes(query)

      if (kind === 'divergent') {
        const show = matchesQuery && (Boolean(query) || expanded || !isOverflow || isAct)
        el.classList.toggle('hidden', !show)
        if (show) {
          divergentVisible++
        }
        else if (!query && isOverflow && !isAct) {
          hiddenOverflowCount++
        }
      }
      else {
        el.classList.toggle('hidden', !matchesQuery)
        if (matchesQuery) {
          coreVisible++
        }
      }
    }

    const coreGroup = document.querySelector<HTMLElement>(`[data-tag-group="core"][data-tag-group-surface="${surface}"]`)
    if (coreGroup) {
      coreGroup.classList.toggle('hidden', coreVisible === 0)
    }
    const divergentGroup = document.querySelector<HTMLElement>(`[data-tag-group="divergent"][data-tag-group-surface="${surface}"]`)
    if (divergentGroup) {
      divergentGroup.classList.toggle('hidden', divergentVisible === 0)
    }

    const toggleBtn = document.querySelector<HTMLButtonElement>(`[data-toggle-more-tags="${surface}"]`)
    if (toggleBtn) {
      const labelExpand = toggleBtn.dataset.labelExpand ?? '展开其余 {n} 个'
      const labelCollapse = toggleBtn.dataset.labelCollapse ?? '收起长尾'
      if (query) {
        toggleBtn.classList.add('hidden')
      }
      else if (expanded) {
        toggleBtn.classList.remove('hidden')
        toggleBtn.textContent = labelCollapse
      }
      else if (hiddenOverflowCount > 0) {
        toggleBtn.classList.remove('hidden')
        toggleBtn.textContent = labelExpand.replace('{n}', String(hiddenOverflowCount))
      }
      else {
        toggleBtn.classList.add('hidden')
      }
    }

    const emptyNotice = document.querySelector<HTMLElement>(`[data-tag-filter-empty="${surface}"]`)
    if (emptyNotice) {
      emptyNotice.classList.toggle('hidden', coreVisible + divergentVisible > 0)
    }
  }

  const moreObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
        if (entries.some(entry => entry.isIntersecting)) {
          // eslint-disable-next-line ts/no-use-before-define
          void loadMore()
        }
      }, { rootMargin: '0px 0px 33% 0px' })
    : undefined
  activeObserver = moreObserver

  const syncObserver = () => {
    moreObserver?.disconnect()
    if (expectedTotal - shownCount > 0) {
      moreObserver?.observe(sentinel)
    }
  }

  const updateScrollBorder = () => {
    barEl.classList.toggle('is-stuck', window.scrollY > 12)
  }

  const setDrawerOpen = (open: boolean, restoreFocus = false) => {
    if (!popoverEl || !backdropEl) {
      return
    }
    drawerOpen = open
    popoverEl.classList.toggle('hidden', !open)
    popoverEl.classList.toggle('flex', open)
    backdropEl.classList.toggle('hidden', !open)
    filterTrigger?.setAttribute('aria-expanded', open ? 'true' : 'false')
    if (open) {
      focusDialogPanel(popoverEl)
    }
    else if (restoreFocus) {
      restoreDialogFocus(filterTrigger)
    }
  }

  const syncInputChrome = () => {
    const hasText = input.value.trim().length > 0
    clearInputBtn.classList.toggle('hidden', !hasText)
    clearInputBtn.classList.toggle('inline-flex', hasText)
    if (barIcon) {
      barIcon.classList.toggle('c-primary', hasText)
      barIcon.classList.toggle('c-secondary/60', !hasText)
    }
  }

  const setCountDisplay = (n: number | null) => {
    const text = n === null
      ? ''
      : msgResultCount.replace('{n}', String(n))
    countEl.textContent = text
    const showMobile = n !== null && (
      input.value.trim().length > 0
      || Boolean(activeCategory)
      || activeTags.length > 0
      || Boolean(activeYear)
    )
    mobileCountEl.textContent = text
      ? `共 ${text}`
      : ''
    mobileCountEl.classList.toggle('hidden', !showMobile)
  }

  const setStatus = (text: string) => {
    statusEl.textContent = text
    statusEl.classList.toggle('hidden', !text)
  }

  const renderSortControls = (visible: boolean) => {
    sortRoot.classList.toggle('hidden', !visible)
    sortRoot.classList.toggle('inline-flex', visible)
    for (const btn of sortButtons) {
      const isActive = btn.dataset.sort === sortMode
      btn.classList.toggle('is-active', isActive)
      btn.setAttribute('aria-pressed', String(isActive))
    }
  }

  const renderFacetControls = (
    categoryCountsMap?: Record<string, number>,
    tagCountsMap?: Record<string, number>,
    yearCountsMap?: Record<string, number>,
  ) => {
    const activeCount = (activeCategory ? 1 : 0) + activeTags.length + (activeYear ? 1 : 0)

    // Update rail / drawer reset buttons & narrow trigger badge
    if (railSummaryEl && railResetBtn) {
      railSummaryEl.classList.toggle('hidden', activeCount > 0)
      railResetBtn.classList.toggle('hidden', activeCount === 0)
      railResetBtn.textContent = `${labelReset} (${activeCount})`
    }
    if (drawerResetBtn) {
      drawerResetBtn.classList.toggle('hidden', activeCount === 0)
    }
    if (filterLabel && filterTrigger) {
      filterLabel.textContent = activeCount > 0
        ? `${labelFilter} ${activeCount}`
        : labelFilter
      filterTrigger.classList.toggle('tl-count-badge', activeCount > 0)
      filterTrigger.classList.toggle('border-transparent', activeCount > 0)
      filterTrigger.classList.toggle('border-secondary/20', activeCount === 0)
      filterTrigger.classList.toggle('font-semibold', activeCount > 0)
    }
    if (narrowAllBtn) {
      const noneSelected = activeCount === 0
      narrowAllBtn.classList.toggle('is-active', noneSelected)
      narrowAllBtn.classList.toggle('border-transparent', noneSelected)
      narrowAllBtn.classList.toggle('border-secondary/15', !noneSelected)
    }

    // Update year buttons
    for (const btn of yearButtons) {
      const yr = btn.dataset.searchYear ?? ''
      const isAct = yr === activeYear
      btn.classList.toggle('is-active', isAct)
      btn.classList.toggle('border-transparent', isAct)
      btn.classList.toggle('border-secondary/15', !isAct)
      btn.setAttribute('aria-pressed', String(isAct))

      if (yr) {
        const countNode = btn.querySelector<HTMLElement>('[data-year-count]')
        const cnt = yearCountsMap
          ? (yearCountsMap[yr] ?? 0)
          : (initialYearCounts.get(yr) ?? 0)
        if (countNode) {
          countNode.textContent = String(cnt)
        }
        btn.classList.toggle('opacity-35', cnt === 0 && !isAct)
      }
    }

    // Update category buttons
    for (const btn of categoryButtons) {
      const cat = btn.dataset.searchCategory ?? ''
      const isAct = cat === activeCategory
      btn.classList.toggle('is-active', isAct)
      btn.classList.toggle('border-transparent', isAct)
      btn.classList.toggle('border-secondary/15', !isAct)
      btn.setAttribute('aria-pressed', String(isAct))

      if (cat) {
        const countNode = btn.querySelector<HTMLElement>('[data-category-count]')
        const cnt = categoryCountsMap
          ? (categoryCountsMap[cat] ?? 0)
          : (initialCategoryCounts.get(cat) ?? 0)
        if (countNode) {
          countNode.textContent = String(cnt)
        }
        btn.classList.toggle('opacity-35', cnt === 0 && !isAct)
      }
    }

    // Update all tag links across rail, drawer, and narrow strip
    for (const el of tagLinks) {
      const tag = el.dataset.searchTag ?? ''
      const isAct = activeTags.includes(tag)
      const surface = el.dataset.tagSurface
      const countNode = el.querySelector<HTMLElement>('[data-tag-count]')
      const cnt = tagCountsMap
        ? (tagCountsMap[tag] ?? 0)
        : (initialTagCounts.get(tag) ?? 0)

      if (countNode) {
        countNode.textContent = String(cnt)
      }

      el.classList.toggle('is-active', isAct)
      if (isAct) {
        el.setAttribute('aria-current', 'true')
      }
      else {
        el.removeAttribute('aria-current')
      }

      if (surface === 'rail') {
        el.classList.toggle('is-zero', cnt === 0 && !isAct)
      }
      else {
        el.classList.toggle('border-transparent', isAct)
        el.classList.toggle('border-secondary/15', !isAct)
        el.classList.toggle('opacity-35', cnt === 0 && !isAct)
      }
    }

    syncTagSurfaceVisibility('rail')
    syncTagSurfaceVisibility('drawer')

    // Render Active Filter Chips bar above results
    activeFiltersEl.replaceChildren()
    if (activeCount === 0) {
      activeFiltersEl.classList.add('hidden')
      activeFiltersEl.classList.remove('flex')
      return
    }

    activeFiltersEl.classList.remove('hidden')
    activeFiltersEl.classList.add('flex')

    const label = document.createElement('span')
    label.className = 'c-secondary/60'
    label.textContent = labelActive
    activeFiltersEl.appendChild(label)

    if (activeCategory) {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.dataset.removeCategory = activeCategory
      chip.className = 'tl-count-badge inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-3 transition-opacity hover:opacity-80'
      chip.textContent = `${activeCategory} ×`
      activeFiltersEl.appendChild(chip)
    }

    for (const tag of activeTags) {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.dataset.removeTag = tag
      chip.className = 'tl-count-badge inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-3 transition-opacity hover:opacity-80'
      chip.textContent = `#${tag} ×`
      activeFiltersEl.appendChild(chip)
    }

    if (activeYear) {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.dataset.removeYear = activeYear
      chip.className = 'tl-count-badge inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-3 font-time transition-opacity hover:opacity-80'
      chip.textContent = `${activeYear} 年 ×`
      activeFiltersEl.appendChild(chip)
    }

    const clearBtn = document.createElement('button')
    clearBtn.type = 'button'
    clearBtn.dataset.searchResetFilters = ''
    clearBtn.className = 'ml-1 cursor-pointer c-secondary/65 underline underline-offset-4 transition-colors hover:c-primary'
    clearBtn.textContent = labelClearFilters
    activeFiltersEl.appendChild(clearBtn)
  }

  const resetOutput = () => {
    delete listEl.dataset.ssrDefault
    currentLocalPosts = []
    currentPagefindResults = []
    expectedTotal = 0
    shownCount = 0
    lastShownCount = 0
    listEl.replaceChildren()
    syncObserver()
  }

  const showEmpty = (show: boolean, query = '') => {
    emptyEl.classList.toggle('hidden', !show)
    if (!show) {
      return
    }
    emptyTitleEl.textContent = query
      ? `未找到与「${query}」匹配的文章`
      : msgNoResults
    const hasAnyCondition = Boolean(query || activeCategory || activeTags.length > 0 || activeYear)
    emptyActionsEl.classList.toggle('hidden', !hasAnyCondition)
    emptyActionsEl.classList.toggle('flex', hasAnyCondition)
  }

  const renderCard = (card: CardRenderData) => {
    const item = template.content.firstElementChild?.cloneNode(true) as HTMLLIElement
    if (card.slug) {
      item.dataset.slug = card.slug
    }

    const link = item.querySelector<HTMLAnchorElement>('[data-result-link]')
    if (link) {
      link.href = card.href
      link.textContent = card.title || card.href
    }

    const metaEl = item.querySelector<HTMLElement>('[data-result-meta]')
    const dateEl = item.querySelector<HTMLElement>('[data-result-date]')
    const sepEl = item.querySelector<HTMLElement>('[data-result-sep]')
    const categoryEl = item.querySelector<HTMLElement>('[data-result-category]')
    const tagsEl = item.querySelector<HTMLElement>('[data-result-tags]')
    const collectionEl = item.querySelector<HTMLAnchorElement>('[data-result-collection]')

    if (dateEl && card.date) {
      dateEl.textContent = card.date
      dateEl.classList.remove('hidden')
    }
    if (categoryEl && card.category) {
      categoryEl.textContent = card.category
      categoryEl.classList.remove('hidden')
    }
    if (sepEl && card.date && (card.category || card.tags.length > 0 || card.collectionTitle)) {
      sepEl.classList.remove('hidden')
    }
    if (tagsEl && card.tags.length > 0) {
      for (const tg of card.tags) {
        const sp = document.createElement('span')
        sp.textContent = `#${tg}`
        tagsEl.appendChild(sp)
      }
      tagsEl.classList.remove('hidden')
      tagsEl.classList.add('inline-flex')
    }
    if (collectionEl && card.collectionTitle) {
      collectionEl.textContent = card.collectionTitle
      collectionEl.href = card.collectionSlug
        ? withBase(`/collections/${encodeURIComponent(card.collectionSlug)}/`)
        : withBase('/collections/')
      collectionEl.classList.remove('hidden')
      collectionEl.classList.add('inline-flex')
    }
    if (metaEl && !card.date && !card.category && card.tags.length === 0 && !card.collectionTitle) {
      metaEl.classList.add('hidden')
    }

    const excerptEl = item.querySelector<HTMLElement>('[data-result-excerpt]')
    if (excerptEl) {
      if (card.excerptHtml) {
        // Pagefind excerpts are sanitized and only contain <mark> tags
        excerptEl.innerHTML = card.excerptHtml
        excerptEl.classList.remove('hidden')
      }
      else if (card.excerptText) {
        excerptEl.textContent = card.excerptText
        excerptEl.classList.remove('hidden')
      }
    }

    return item
  }

  const renderLocalItem = (post: SearchPostItem) =>
    renderCard({
      slug: post.slug,
      href: withBase(`/posts/${post.slug}/`),
      title: post.title,
      date: post.date,
      category: post.category,
      tags: post.tags,
      collectionTitle: post.collectionTitle,
      collectionSlug: post.collectionSlug,
      excerptText: post.description.trim(),
    })

  const renderPagefindItem = (data: PagefindSearchData) => {
    const categoryVal = data.meta.category ?? ''
    const allTagsList = (data.meta.tags ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
    return renderCard({
      slug: extractPostSlug(data.url),
      href: data.url,
      title: data.meta.title || data.url,
      date: data.meta.date ?? '',
      category: categoryVal,
      tags: allTagsList,
      collectionTitle: data.meta.collection ?? '',
      collectionSlug: data.meta.collectionSlug ?? '',
      excerptText: currentBrowse
        ? (data.meta.description?.trim() ?? '')
        : undefined,
      excerptHtml: currentBrowse
        ? undefined
        : data.excerpt,
    })
  }

  // Keep ?q=, ?category=, ?tag=, ?year=, and ?sort= in the address bar
  const syncUrl = () => {
    const params = new URLSearchParams()
    const query = input.value.trim()
    if (query) {
      params.set('q', query)
    }
    if (activeCategory) {
      params.set('category', activeCategory)
    }
    if (activeTags.length > 0) {
      params.set('tag', activeTags.join(','))
    }
    if (activeYear) {
      params.set('year', activeYear)
    }
    if (query && sortMode === 'date') {
      params.set('sort', 'date')
    }
    const qs = params.toString()
    history.replaceState(history.state, '', `${location.pathname}${qs
      ? `?${qs}`
      : ''}${location.hash}`)
  }

  const restoreScrollPosition = (scrollY?: number) => {
    if (scrollY && scrollY > 0) {
      window.scrollTo({ top: scrollY, behavior: 'instant' })
      updateScrollBorder()
    }
  }

  const runSearch = async (restoreOptions?: { initialLimit?: number, scrollY?: number }) => {
    const token = ++searchToken
    const query = input.value.trim()
    const browse = !query
    const isUnfilteredBrowse = browse && !activeCategory && activeTags.length === 0 && !activeYear

    syncInputChrome()

    // Browse & Category/Tag/Year Filter Mode: powered by SSR + lightweight /search-index.json
    // (0 Pagefind WASM / full-text .pf_fragment requests).
    if (browse) {
      // Fast path: unfiltered initial SSR rows are already painted in the DOM
      if (isUnfilteredBrowse && listEl.dataset.ssrDefault === 'true') {
        const ssrCount = listEl.children.length
        const wantLimit = Math.max(SEARCH_PAGE_SIZE, restoreOptions?.initialLimit ?? SEARCH_PAGE_SIZE)

        setStatus('')
        renderFacetControls(undefined, undefined, undefined)
        renderSortControls(false)
        setCountDisplay(totalPostsCount)
        showEmpty(totalPostsCount === 0)

        activeEngine = 'local'
        currentBrowse = true
        currentPagefindResults = []
        currentLocalPosts = []
        expectedTotal = totalPostsCount
        shownCount = ssrCount
        lastShownCount = ssrCount

        // Warm the compact browse index in the background so scroll & filter clicks are instant
        const idxPromise = loadSharedSearchIndex(searchIndexUrl)

        if (wantLimit <= ssrCount) {
          syncObserver()
          restoreScrollPosition(restoreOptions?.scrollY)
          void idxPromise.then((posts) => {
            if (token === searchToken && posts) {
              currentLocalPosts = posts
              expectedTotal = posts.length
              syncObserver()
            }
          })
          return
        }

        // Back-navigation with deep scroll: preserve SSR items and append only the rest
        const allPosts = await idxPromise
        if (token !== searchToken) {
          return
        }
        if (allPosts) {
          currentLocalPosts = allPosts
          expectedTotal = allPosts.length
          const targetLimit = Math.min(wantLimit, allPosts.length)
          if (targetLimit > ssrCount) {
            const extra = allPosts.slice(ssrCount, targetLimit)
            listEl.append(...extra.map(renderLocalItem))
            shownCount = targetLimit
            lastShownCount = shownCount
          }
          syncObserver()
          restoreScrollPosition(restoreOptions?.scrollY)
          return
        }
      }

      delete listEl.dataset.ssrDefault
      setStatus('')

      const allPosts = await loadSharedSearchIndex(searchIndexUrl)
      if (token !== searchToken) {
        return
      }

      if (allPosts) {
        const {
          posts: matched,
          categoryCounts: nextCategoryCounts,
          tagCounts: nextTagCounts,
          yearCounts: nextYearCounts,
        } = filterSearchPosts(allPosts, activeCategory, activeTags, activeYear)

        if (isUnfilteredBrowse) {
          renderFacetControls(undefined, undefined, undefined)
        }
        else {
          renderFacetControls(nextCategoryCounts, nextTagCounts, nextYearCounts)
        }

        setCountDisplay(matched.length)

        if (matched.length === 0) {
          resetOutput()
          renderSortControls(false)
          showEmpty(true)
          return
        }

        showEmpty(false)
        renderSortControls(false)

        activeEngine = 'local'
        currentBrowse = true
        currentLocalPosts = matched
        currentPagefindResults = []
        expectedTotal = matched.length

        const batchLimit = Math.min(
          Math.max(SEARCH_PAGE_SIZE, restoreOptions?.initialLimit ?? SEARCH_PAGE_SIZE),
          matched.length,
        )
        const firstPage = matched.slice(0, batchLimit)
        shownCount = firstPage.length
        lastShownCount = shownCount
        listEl.replaceChildren(...firstPage.map(renderLocalItem))
        syncObserver()
        restoreScrollPosition(restoreOptions?.scrollY)
        return
      }
      // If /search-index.json failed to load, gracefully fall back to Pagefind below.
    }

    // Full-Text Keyword Search Mode (or fallback): powered by Pagefind
    delete listEl.dataset.ssrDefault
    cancelPagefindWarmup()
    setStatus(browse ? '' : msgSearching)

    const pagefind = await loadPagefind()
    if (token !== searchToken) {
      return
    }

    if (!pagefind) {
      resetOutput()
      showEmpty(false)
      renderSortControls(false)
      setCountDisplay(null)
      setStatus(msgIndexMissing)
      return
    }

    const buildPagefindFilters = (opts: { includeCategory: boolean, includeYear: boolean }) => {
      const f: Record<string, unknown> = {}
      if (opts.includeCategory && activeCategory) {
        f.category = activeCategory
      }
      if (activeTags.length === 1) {
        f.tag = activeTags[0]
      }
      else if (activeTags.length > 1) {
        f.tag = { all: activeTags }
      }
      if (opts.includeYear && activeYear) {
        f.year = activeYear
      }
      return f
    }

    const filters = buildPagefindFilters({ includeCategory: true, includeYear: true })
    if (isUnfilteredBrowse) {
      filters.type = 'post'
    }

    const searchOptions: PagefindSearchOptions = {}
    if (Object.keys(filters).length > 0) {
      searchOptions.filters = filters
    }
    if (browse || sortMode === 'date') {
      searchOptions.sort = { date: 'desc' }
    }

    // Parallel lightweight count probes when single-select facets are active so
    // sibling category / year pills always display accurate switchable counts.
    const categoryProbeFilters = buildPagefindFilters({ includeCategory: false, includeYear: true })
    const categoryCountPromise = activeCategory
      ? pagefind.search(browse ? null : query, Object.keys(categoryProbeFilters).length > 0
          ? { filters: categoryProbeFilters }
          : undefined)
      : null

    const yearProbeFilters = buildPagefindFilters({ includeCategory: true, includeYear: false })
    const yearCountPromise = activeYear && (Boolean(activeCategory) || activeTags.length > 0)
      ? pagefind.search(browse ? null : query, Object.keys(yearProbeFilters).length > 0
          ? { filters: yearProbeFilters }
          : undefined)
      : null

    const [search, categoryProbe, yearProbe] = await Promise.all([
      browse
        ? pagefind.search(null, searchOptions)
        : pagefind.search(query, Object.keys(searchOptions).length > 0
            ? searchOptions
            : undefined),
      categoryCountPromise ?? Promise.resolve(null),
      yearCountPromise ?? Promise.resolve(null),
    ])

    if (token !== searchToken) {
      return
    }

    setStatus('')

    // Update dynamic facet counts from Pagefind
    if (isUnfilteredBrowse) {
      renderFacetControls(undefined, undefined, undefined)
    }
    else {
      const nextCategoryCounts = activeCategory
        ? (categoryProbe?.filters?.category ?? search.totalFilters?.category ?? {})
        : (search.filters?.category ?? {})
      const nextTagCounts = search.filters?.tag ?? {}
      const nextYearCounts = activeYear
        ? (yearProbe?.filters?.year ?? search.totalFilters?.year ?? {})
        : (search.filters?.year ?? {})
      renderFacetControls(nextCategoryCounts, nextTagCounts, nextYearCounts)
    }

    setCountDisplay(search.results.length)

    if (search.results.length === 0) {
      resetOutput()
      renderSortControls(false)
      showEmpty(true, query)
      return
    }

    showEmpty(false)
    renderSortControls(!browse)

    activeEngine = 'pagefind'
    currentBrowse = browse
    currentLocalPosts = []
    currentPagefindResults = search.results
    expectedTotal = search.results.length
    shownCount = 0
    lastShownCount = 0

    const batchLimit = Math.min(
      Math.max(SEARCH_PAGE_SIZE, restoreOptions?.initialLimit ?? SEARCH_PAGE_SIZE),
      currentPagefindResults.length,
    )
    const firstPage = await Promise.all(
      currentPagefindResults.slice(0, batchLimit).map(result => result.data()),
    )
    if (token !== searchToken) {
      return
    }

    shownCount = firstPage.length
    lastShownCount = shownCount
    listEl.replaceChildren(...firstPage.map(renderPagefindItem))
    syncObserver()
    restoreScrollPosition(restoreOptions?.scrollY)
  }

  const loadMore = async () => {
    if (loadingMore || shownCount >= expectedTotal) {
      return
    }
    loadingMore = true
    const token = searchToken
    try {
      if (activeEngine === 'local') {
        if (currentLocalPosts.length === 0) {
          const allPosts = await loadSharedSearchIndex(searchIndexUrl)
          if (token !== searchToken || !allPosts) {
            return
          }
          const filtered = activeCategory || activeTags.length > 0 || activeYear
            ? filterSearchPosts(allPosts, activeCategory, activeTags, activeYear).posts
            : allPosts
          currentLocalPosts = filtered
          expectedTotal = filtered.length
        }

        const batch = currentLocalPosts.slice(shownCount, shownCount + SEARCH_PAGE_SIZE)
        if (token === searchToken && batch.length > 0) {
          shownCount += batch.length
          lastShownCount = shownCount
          listEl.append(...batch.map(renderLocalItem))
          syncObserver()
        }
        return
      }

      const batch = await Promise.all(
        currentPagefindResults.slice(shownCount, shownCount + SEARCH_PAGE_SIZE).map(result => result.data()),
      )
      if (token === searchToken) {
        shownCount += batch.length
        lastShownCount = shownCount
        listEl.append(...batch.map(renderPagefindItem))
        syncObserver()
      }
    }
    finally {
      loadingMore = false
    }
  }

  const toggleCategory = (cat: string) => {
    if (cat && !validCategorySet.has(cat)) {
      return
    }
    activeCategory = activeCategory === cat
      ? ''
      : cat
    clearTimeout(debounceTimer)
    syncUrl()
    void runSearch()
  }

  const toggleTag = (tag: string) => {
    if (!validTagSet.has(tag)) {
      return
    }
    activeTags = activeTags.includes(tag)
      ? activeTags.filter(t => t !== tag)
      : [...activeTags, tag]
    clearTimeout(debounceTimer)
    syncUrl()
    void runSearch()
  }

  const toggleYear = (yr: string) => {
    if (yr && !validYearSet.has(yr)) {
      return
    }
    activeYear = activeYear === yr
      ? ''
      : yr
    clearTimeout(debounceTimer)
    syncUrl()
    void runSearch()
  }

  const resetFilters = () => {
    activeCategory = ''
    activeTags = []
    activeYear = ''
    clearTimeout(debounceTimer)
    syncUrl()
    void runSearch()
  }

  const clearAll = () => {
    input.value = ''
    activeCategory = ''
    activeTags = []
    activeYear = ''
    sortMode = 'relevance'
    clearTimeout(debounceTimer)
    syncUrl()
    void runSearch()
    input.focus()
  }

  const onInput = () => {
    syncInputChrome()
    if (isComposing) {
      return
    }
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      syncUrl()
      void runSearch()
    }, DEBOUNCE_MS)
  }

  const onCompositionStart = () => {
    isComposing = true
  }

  const onCompositionEnd = () => {
    isComposing = false
    onInput()
  }

  const onInputWarmup = () => {
    cancelPagefindWarmup()
    void loadPagefind()
  }

  const onClearInput = () => {
    input.value = ''
    clearTimeout(debounceTimer)
    syncUrl()
    void runSearch()
    input.focus()
  }

  // Capture-phase interceptor for tag links so we run strictly BEFORE Astro's
  // ClientRouter bubbling click listener on `document` and filter in-page.
  const onTagCaptureClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) {
      return
    }
    const tagAnchor = event.target.closest<HTMLAnchorElement>('a[data-search-tag]')
    if (!tagAnchor) {
      return
    }
    // Let modified / middle clicks open the static /tags/<tag>/ page in a new tab
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    toggleTag(tagAnchor.dataset.searchTag ?? '')
  }

  const onDocumentClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) {
      return
    }

    // Drawer toggle & close
    if (event.target.closest('[data-search-filter-toggle]')) {
      setDrawerOpen(!drawerOpen, drawerOpen)
      return
    }
    if (event.target.closest('#search-filter-close') || event.target.closest('#search-filter-backdrop')) {
      setDrawerOpen(false, true)
      return
    }

    // Category buttons
    const categoryBtn = event.target.closest<HTMLButtonElement>('button[data-search-category]')
    if (categoryBtn) {
      toggleCategory(categoryBtn.dataset.searchCategory ?? '')
      return
    }

    // Year buttons
    const yearBtn = event.target.closest<HTMLButtonElement>('button[data-search-year]')
    if (yearBtn) {
      toggleYear(yearBtn.dataset.searchYear ?? '')
      return
    }

    // Active chip removal
    const removeCategoryBtn = event.target.closest<HTMLButtonElement>('button[data-remove-category]')
    if (removeCategoryBtn) {
      toggleCategory('')
      return
    }
    const removeTagBtn = event.target.closest<HTMLButtonElement>('button[data-remove-tag]')
    if (removeTagBtn) {
      toggleTag(removeTagBtn.dataset.removeTag ?? '')
      return
    }
    const removeYearBtn = event.target.closest<HTMLButtonElement>('button[data-remove-year]')
    if (removeYearBtn) {
      toggleYear('')
      return
    }

    // Tag rail / drawer filter clear & expand-more toggles
    const clearTagFilterBtn = event.target.closest<HTMLButtonElement>('[data-tag-filter-clear]')
    if (clearTagFilterBtn) {
      const surface = clearTagFilterBtn.dataset.tagFilterClear as 'rail' | 'drawer'
      if (surface === 'rail' || surface === 'drawer') {
        tagFilterQuery[surface] = ''
        const filterInput = document.querySelector<HTMLInputElement>(`input[data-tag-filter-input="${surface}"]`)
        if (filterInput) {
          filterInput.value = ''
          filterInput.focus()
        }
        syncTagSurfaceVisibility(surface)
      }
      return
    }
    const toggleMoreBtn = event.target.closest<HTMLButtonElement>('[data-toggle-more-tags]')
    if (toggleMoreBtn) {
      const surface = toggleMoreBtn.dataset.toggleMoreTags as 'rail' | 'drawer'
      if (surface === 'rail' || surface === 'drawer') {
        divergentExpanded[surface] = !divergentExpanded[surface]
        syncTagSurfaceVisibility(surface)
      }
      return
    }

    // Reset filters / clear all
    if (event.target.closest('[data-search-reset-filters]') || event.target.closest('[data-search-reset-all-filters]')) {
      resetFilters()
      return
    }
    if (event.target.closest('[data-search-clear-all]')) {
      clearAll()
      return
    }

    // Sort buttons
    const sortBtn = event.target.closest<HTMLButtonElement>('#search-sort button[data-sort]')
    if (sortBtn) {
      const nextSort = sortBtn.dataset.sort === 'date'
        ? 'date'
        : 'relevance'
      if (nextSort !== sortMode) {
        sortMode = nextSort
        syncUrl()
        void runSearch()
      }
    }
  }

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && drawerOpen) {
      event.preventDefault()
      setDrawerOpen(false, true)
    }
  }

  const onViewportChange = () => {
    if (isXlMedia.matches && drawerOpen) {
      setDrawerOpen(false)
    }
  }

  const onTagFilterInput = (event: Event) => {
    const el = event.currentTarget
    if (!(el instanceof HTMLInputElement)) {
      return
    }
    const surface = el.dataset.tagFilterInput as 'rail' | 'drawer'
    if (surface === 'rail' || surface === 'drawer') {
      tagFilterQuery[surface] = el.value
      syncTagSurfaceVisibility(surface)
    }
  }

  for (const filterInput of tagFilterInputs) {
    filterInput.addEventListener('input', onTagFilterInput)
  }

  input.addEventListener('input', onInput)
  input.addEventListener('compositionstart', onCompositionStart)
  input.addEventListener('compositionend', onCompositionEnd)
  input.addEventListener('focus', onInputWarmup)
  input.addEventListener('pointerdown', onInputWarmup)
  clearInputBtn.addEventListener('click', onClearInput)
  document.addEventListener('click', onTagCaptureClick, true)
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', updateScrollBorder, { passive: true })
  isXlMedia.addEventListener('change', onViewportChange)

  cleanupListeners = () => {
    setDrawerOpen(false)
    for (const filterInput of tagFilterInputs) {
      filterInput.removeEventListener('input', onTagFilterInput)
    }
    input.removeEventListener('input', onInput)
    input.removeEventListener('compositionstart', onCompositionStart)
    input.removeEventListener('compositionend', onCompositionEnd)
    input.removeEventListener('focus', onInputWarmup)
    input.removeEventListener('pointerdown', onInputWarmup)
    clearInputBtn.removeEventListener('click', onClearInput)
    document.removeEventListener('click', onTagCaptureClick, true)
    document.removeEventListener('click', onDocumentClick)
    document.removeEventListener('keydown', onKeydown)
    window.removeEventListener('scroll', updateScrollBorder)
    isXlMedia.removeEventListener('change', onViewportChange)
  }

  // Restore Back-navigation loaded count & scroll position if traversing back to same query
  let savedState: SavedSearchState | null = null
  if (restoreSearchOnNextInit) {
    restoreSearchOnNextInit = false
    try {
      const parsed = JSON.parse(sessionStorage.getItem(SEARCH_STATE_KEY) ?? 'null') as SavedSearchState | null
      if (parsed && parsed.search === location.search) {
        savedState = parsed
      }
    }
    catch {}
  }

  // Restore initial state from URL (?q=, ?category=, ?tag=a,b, ?year=, ?sort=)
  const params = new URLSearchParams(location.search)
  input.value = params.get('q') ?? ''

  const categoryParam = params.get('category') ?? ''
  activeCategory = validCategorySet.has(categoryParam)
    ? categoryParam
    : ''

  const rawTagParam = params.get('tag') ?? ''
  activeTags = rawTagParam
    .split(',')
    .map(s => s.trim())
    .filter((t, i, arr) => t && validTagSet.has(t) && arr.indexOf(t) === i)

  const yearParam = params.get('year') ?? ''
  activeYear = validYearSet.has(yearParam)
    ? yearParam
    : ''

  sortMode = params.get('sort') === 'date'
    ? 'date'
    : 'relevance'

  // Only show full-corpus count upfront when unfiltered; avoid flashing total on filtered URLs
  const hasInitialFilter = Boolean(input.value.trim() || activeCategory || activeTags.length > 0 || activeYear)
  setCountDisplay(hasInitialFilter
    ? null
    : totalPostsCount)
  renderFacetControls(undefined, undefined, undefined)
  updateScrollBorder()

  if (!input.value.trim()) {
    // Pre-warm Pagefind lazily during browser idle so typing a keyword later feels instant
    schedulePagefindWarmup()
  }

  void runSearch(savedState
    ? { initialLimit: savedState.shown, scrollY: savedState.y }
    : undefined)
}

let registered = false

export function registerSearchController() {
  if (registered) {
    return
  }
  registered = true

  document.addEventListener('astro:before-preparation', (event) => {
    if (isSearchPage(event.from.pathname)) {
      try {
        const payload: SavedSearchState = {
          search: event.from.search,
          shown: lastShownCount,
          y: window.scrollY,
        }
        sessionStorage.setItem(SEARCH_STATE_KEY, JSON.stringify(payload))
      }
      catch {}
    }
    restoreSearchOnNextInit = event.navigationType === 'traverse' && isSearchPage(event.to.pathname)
    if (!restoreSearchOnNextInit && isSearchPage(event.to.pathname)) {
      try {
        sessionStorage.removeItem(SEARCH_STATE_KEY)
      }
      catch {}
    }
  })

  document.addEventListener('astro:before-swap', (event) => {
    cleanupSearch()
    // Prevent SSR default list from flashing during SPA navigation to filtered /search/?... URLs
    if (isSearchPage(event.to.pathname) && hasSearchQueryParams(event.to.search)) {
      const incomingList = event.newDocument.getElementById('search-results')
      if (incomingList && incomingList.dataset.ssrDefault === 'true') {
        incomingList.replaceChildren()
        delete incomingList.dataset.ssrDefault
      }
    }
  })

  document.addEventListener('astro:page-load', initSearch)
}
