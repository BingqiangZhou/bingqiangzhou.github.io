import type { SearchPostItem } from '@/utils/search-index'
import { isCoreTag, TAG_META_MAP } from '@/taxonomy'
import { getTagHref, isSearchPage, withBase } from '@/utils/page'
import { createInkSpinePostCard } from '@/utils/post-card'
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

function createRailTagAnchor(tag: string, count: number, isOverflow: boolean): HTMLAnchorElement {
  const a = document.createElement('a')
  a.href = getTagHref(tag)
  a.dataset.searchTag = tag
  a.dataset.tagSurface = 'rail'
  a.dataset.tagKind = 'divergent'
  if (isOverflow) {
    a.dataset.tagOverflow = 'true'
  }
  a.className = isOverflow
    ? 'no-heti art-spine-item hidden'
    : 'no-heti art-spine-item'

  const row = document.createElement('span')
  row.className = 'flex items-baseline justify-between gap-2'
  const label = document.createElement('span')
  label.className = 'truncate'
  label.textContent = tag
  const num = document.createElement('span')
  num.className = 'shrink-0 text-2.75 font-time opacity-60'
  num.dataset.tagCount = ''
  num.textContent = String(count)
  row.append(label, num)
  a.appendChild(row)
  return a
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
  const tagContextEl = document.getElementById('search-tag-context')
  const statusEl = document.getElementById('search-status')
  const listEl = document.getElementById('search-results')
  const emptyEl = document.getElementById('search-empty')
  const emptyTitleEl = document.getElementById('search-empty-title')
  const emptyActionsEl = document.getElementById('search-empty-actions')
  const sentinel = document.getElementById('search-sentinel')

  const filterTrigger = document.getElementById('search-filter-trigger')
  const filterLabel = document.getElementById('search-filter-label')
  const popoverEl = document.getElementById('search-filter-popover')
  const backdropEl = document.getElementById('search-filter-backdrop')
  const railSummaryEl = document.getElementById('search-rail-summary')
  const railResetBtn = document.getElementById('search-rail-reset')

  const tagFilterInput = document.getElementById('search-tag-filter') as HTMLInputElement | null
  const tagFilterClear = document.getElementById('search-tag-filter-clear')
  const tagCoreGroup = document.getElementById('search-tag-group-core')
  const tagDivergentGroup = document.getElementById('search-tag-group-divergent')
  const divergentListEl = document.getElementById('search-divergent-list')
  const toggleMoreBtn = document.getElementById('search-tag-toggle-more')
  const tagFilterEmptyEl = document.getElementById('search-tag-filter-empty')

  if (
    !root || !barEl || !input || !clearInputBtn || !countEl || !mobileCountEl
    || !sortRoot || !activeFiltersEl || !statusEl || !listEl || !emptyEl
    || !emptyTitleEl || !emptyActionsEl || !sentinel
  ) {
    return
  }

  const {
    totalPosts = '0',
    searchIndexUrl = withBase('/search-index.json'),
    postBase = withBase('/posts'),
    tagBase = withBase('/tags'),
    searchBase = withBase('/search'),
    collectionBase = withBase('/collections'),
    msgSearching = '',
    msgNoResults = '',
    msgResultCount = '{n} 篇',
    msgIndexMissing = '',
    labelFilter = '筛选',
    labelReset = '重置',
    labelActive = '已筛选',
    labelClearFilters = '清除筛选',
    labelRelated = '相关标签',
  } = root.dataset

  const totalPostsCount = Number.parseInt(totalPosts, 10) || 0
  const sortButtons = Array.from(sortRoot.querySelectorAll<HTMLButtonElement>('button[data-sort]'))
  const categoryButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-search-category]'))
  const yearButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-search-year]'))
  const narrowAllBtn = document.querySelector<HTMLButtonElement>('[data-narrow-all]')
  let tagLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-search-tag]'))

  // Snapshot initial SSR counts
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
  const validYearSet = new Set(initialYearCounts.keys())

  const railOverflowInitial = Number.parseInt(toggleMoreBtn?.dataset.overflowCount ?? '0', 10) || 0
  let railHydrated = railOverflowInitial === 0
  let railHydrating: Promise<void> | null = null
  let divergentExpanded = false
  let tagFilterQuery = ''
  let lastTagCountsMap: Record<string, number> | undefined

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

  const syncRailVisibility = () => {
    const query = tagFilterQuery.trim().toLowerCase()
    tagFilterClear?.classList.toggle('hidden', !query)

    let coreVisible = 0
    let divergentVisible = 0
    let hiddenOverflowCount = railHydrated
      ? 0
      : railOverflowInitial

    for (const el of tagLinks) {
      if (el.dataset.tagSurface !== 'rail') {
        continue
      }
      const tag = el.dataset.searchTag ?? ''
      const kind = el.dataset.tagKind
      const isOverflow = el.dataset.tagOverflow === 'true'
      const isAct = activeTags.includes(tag)
      const matchesQuery = !query || tag.toLowerCase().includes(query)

      if (kind === 'divergent') {
        const show = matchesQuery && (Boolean(query) || divergentExpanded || !isOverflow || isAct)
        el.classList.toggle('hidden', !show)
        if (show) {
          divergentVisible++
        }
        else if (!query && isOverflow && railHydrated && !isAct) {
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

    tagCoreGroup?.classList.toggle('hidden', coreVisible === 0)
    tagDivergentGroup?.classList.toggle('hidden', divergentVisible === 0)
    tagFilterEmptyEl?.classList.toggle('hidden', coreVisible + divergentVisible > 0)

    if (toggleMoreBtn) {
      const labelExpand = toggleMoreBtn.dataset.labelExpand ?? '展开其余 {n} 个'
      const labelCollapse = toggleMoreBtn.dataset.labelCollapse ?? '收起长尾'
      if (query) {
        toggleMoreBtn.classList.add('hidden')
      }
      else if (divergentExpanded) {
        toggleMoreBtn.classList.remove('hidden')
        toggleMoreBtn.textContent = labelCollapse
      }
      else if (hiddenOverflowCount > 0) {
        toggleMoreBtn.classList.remove('hidden')
        toggleMoreBtn.textContent = labelExpand.replace('{n}', String(hiddenOverflowCount))
      }
      else {
        toggleMoreBtn.classList.add('hidden')
      }
    }
  }

  const applyTagLinkStates = (tagCountsMap?: Record<string, number>) => {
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
  }

  // Hydrate long-tail divergent tags once from shared /search-index.json on expand, filter, or deep-link
  const hydrateDivergentTags = async (preloadedPosts?: SearchPostItem[]) => {
    if (railHydrated || !divergentListEl) {
      return
    }
    if (!railHydrating) {
      railHydrating = (async () => {
        const allPosts = preloadedPosts ?? await loadSharedSearchIndex(searchIndexUrl)
        if (!allPosts || !divergentListEl.isConnected) {
          return
        }
        const counts = new Map<string, number>()
        for (const post of allPosts) {
          for (const tg of post.tags) {
            counts.set(tg, (counts.get(tg) ?? 0) + 1)
          }
        }
        const existingRailTags = new Set(
          tagLinks
            .filter(el => el.dataset.tagSurface === 'rail')
            .map(el => el.dataset.searchTag ?? ''),
        )
        const remaining = Array.from(counts.entries())
          .filter(([tg]) => !isCoreTag(tg) && !existingRailTags.has(tg))
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))

        const frag = document.createDocumentFragment()
        for (const [tg, cnt] of remaining) {
          initialTagCounts.set(tg, cnt)
          frag.appendChild(createRailTagAnchor(tg, cnt, true))
        }
        divergentListEl.appendChild(frag)
        tagLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-search-tag]'))
        railHydrated = true
        applyTagLinkStates(lastTagCountsMap)
        syncRailVisibility()
      })().finally(() => {
        railHydrating = null
      })
    }
    await railHydrating
  }

  // Single-tag editorial summary + top co-occurring tags (gives /search/?tag=<divergent> rich hub context)
  const renderTagContext = (matchedPosts: SearchPostItem[] | null, query: string) => {
    if (!tagContextEl) {
      return
    }
    if (query || activeTags.length !== 1 || !matchedPosts || matchedPosts.length === 0) {
      tagContextEl.replaceChildren()
      tagContextEl.classList.add('hidden')
      return
    }

    const soloTag = activeTags[0]
    const desc = TAG_META_MAP.get(soloTag)?.description ?? ''
    const coCounts = new Map<string, number>()
    for (const post of matchedPosts) {
      for (const tg of post.tags) {
        if (tg !== soloTag) {
          coCounts.set(tg, (coCounts.get(tg) ?? 0) + 1)
        }
      }
    }
    const related = Array.from(coCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
      .slice(0, 6)

    if (!desc && related.length === 0) {
      tagContextEl.replaceChildren()
      tagContextEl.classList.add('hidden')
      return
    }

    const frag = document.createDocumentFragment()
    if (desc) {
      const p = document.createElement('p')
      p.className = 'text-pretty text-3.5 c-secondary/85 leading-relaxed cjk:tracking-wide'
      p.textContent = desc
      frag.appendChild(p)
    }

    if (related.length > 0) {
      const row = document.createElement('div')
      row.className = 'flex flex-wrap items-center gap-1.5 text-3'
      const lbl = document.createElement('span')
      lbl.className = 'mr-0.5 text-3 c-muted'
      lbl.textContent = labelRelated
      row.appendChild(lbl)

      for (const [relTag, cnt] of related) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.dataset.addTag = relTag
        btn.className = 'inline-flex cursor-pointer items-center gap-1 border border-secondary/15 rounded-full px-2.25 py-0.5 text-3 c-secondary transition-colors hover:border-secondary/45 hover:bg-highlight/50 hover:c-primary'
        btn.title = `叠加筛选「${soloTag}」+「${relTag}」`
        const nameSpan = document.createElement('span')
        nameSpan.textContent = `#${relTag}`
        const countSpan = document.createElement('span')
        countSpan.className = 'text-2.75 font-time opacity-75'
        countSpan.textContent = String(cnt)
        btn.append(nameSpan, countSpan)
        row.appendChild(btn)
      }
      frag.appendChild(row)
    }

    tagContextEl.replaceChildren(frag)
    tagContextEl.classList.remove('hidden')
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
    popoverEl.classList.toggle('is-open', open)
    backdropEl.classList.toggle('hidden', !open)
    filterTrigger?.setAttribute('aria-expanded', open ? 'true' : 'false')
    if (open && !isXlMedia.matches) {
      popoverEl.setAttribute('role', 'dialog')
      popoverEl.setAttribute('aria-modal', 'true')
      focusDialogPanel(popoverEl)
    }
    else {
      popoverEl.removeAttribute('role')
      popoverEl.removeAttribute('aria-modal')
      if (restoreFocus) {
        restoreDialogFocus(filterTrigger)
      }
    }
  }

  const syncInputChrome = () => {
    const hasText = input.value.trim().length > 0
    clearInputBtn.classList.toggle('hidden', !hasText)
    clearInputBtn.classList.toggle('inline-flex', hasText)
    if (barIcon) {
      barIcon.classList.toggle('c-primary', hasText)
      barIcon.classList.toggle('c-muted', !hasText)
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
    lastTagCountsMap = tagCountsMap
    const activeCount = (activeCategory ? 1 : 0) + activeTags.length + (activeYear ? 1 : 0)

    if (railSummaryEl && railResetBtn) {
      railSummaryEl.classList.toggle('xl:inline', activeCount === 0)
      railResetBtn.classList.toggle('hidden', activeCount === 0)
      railResetBtn.textContent = `${labelReset} (${activeCount})`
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

    applyTagLinkStates(tagCountsMap)
    syncRailVisibility()

    activeFiltersEl.replaceChildren()
    if (activeCount === 0) {
      activeFiltersEl.classList.add('hidden')
      activeFiltersEl.classList.remove('flex')
      return
    }

    activeFiltersEl.classList.remove('hidden')
    activeFiltersEl.classList.add('flex')

    const label = document.createElement('span')
    label.className = 'c-muted'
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
    clearBtn.className = 'ml-1 cursor-pointer c-muted underline underline-offset-4 transition-colors hover:c-primary'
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

  const cardOptions = {
    collectionBase,
    tagBase,
    searchBase,
    linkTags: false,
    interactiveFacets: true,
  }

  const renderLocalItem = (post: SearchPostItem) =>
    createInkSpinePostCard({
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

  const renderPagefindItem = (data: PagefindSearchData) => {
    const allTagsList = (data.meta.tags ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
    return createInkSpinePostCard({
      slug: extractPostSlug(data.url),
      href: data.url,
      title: data.meta.title || data.url,
      date: data.meta.date ?? '',
      category: data.meta.category ?? '',
      tags: allTagsList,
      collectionTitle: data.meta.collection ?? '',
      collectionSlug: data.meta.collectionSlug ?? '',
      excerptText: currentBrowse
        ? (data.meta.description?.trim() ?? '')
        : undefined,
      excerptHtml: currentBrowse
        ? undefined
        : data.excerpt,
    }, cardOptions)
  }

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

    if (browse) {
      if (isUnfilteredBrowse && listEl.dataset.ssrDefault === 'true') {
        const ssrCount = listEl.children.length
        const wantLimit = Math.max(SEARCH_PAGE_SIZE, restoreOptions?.initialLimit ?? SEARCH_PAGE_SIZE)

        setStatus('')
        renderFacetControls(undefined, undefined, undefined)
        renderTagContext(null, '')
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
        // Hydrate long-tail rail entries if an active URL tag isn't in initial SSR set
        if (!railHydrated && activeTags.some(t => !initialTagCounts.has(t))) {
          await hydrateDivergentTags(allPosts)
        }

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
        renderTagContext(matched, '')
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
    }

    // Full-Text Keyword Search Mode (or fallback): powered by Pagefind
    delete listEl.dataset.ssrDefault
    cancelPagefindWarmup()
    renderTagContext(null, query)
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
    if (!tag) {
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

  const onTagCaptureClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) {
      return
    }
    const tagAnchor = event.target.closest<HTMLAnchorElement>('a[data-search-tag]')
    if (!tagAnchor) {
      return
    }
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

    if (event.target.closest('[data-search-filter-toggle]')) {
      setDrawerOpen(!drawerOpen, drawerOpen)
      return
    }
    if (event.target.closest('#search-filter-close') || event.target.closest('#search-filter-backdrop')) {
      setDrawerOpen(false, true)
      return
    }

    const categoryBtn = event.target.closest<HTMLButtonElement>('button[data-search-category]')
    if (categoryBtn) {
      toggleCategory(categoryBtn.dataset.searchCategory ?? '')
      return
    }

    const cardCategoryBtn = event.target.closest<HTMLButtonElement>('button[data-card-category]')
    if (cardCategoryBtn) {
      toggleCategory(cardCategoryBtn.dataset.cardCategory ?? '')
      return
    }

    const yearBtn = event.target.closest<HTMLButtonElement>('button[data-search-year]')
    if (yearBtn) {
      toggleYear(yearBtn.dataset.searchYear ?? '')
      return
    }

    const addTagBtn = event.target.closest<HTMLButtonElement>('button[data-add-tag]')
    if (addTagBtn?.dataset.addTag) {
      toggleTag(addTagBtn.dataset.addTag)
      return
    }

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

    if (event.target.closest('#search-tag-filter-clear')) {
      tagFilterQuery = ''
      if (tagFilterInput) {
        tagFilterInput.value = ''
        tagFilterInput.focus()
      }
      syncRailVisibility()
      return
    }

    if (event.target.closest('#search-tag-toggle-more')) {
      divergentExpanded = !divergentExpanded
      if (divergentExpanded && !railHydrated) {
        void hydrateDivergentTags()
        return
      }
      syncRailVisibility()
      return
    }

    if (event.target.closest('[data-search-reset-filters]') || event.target.closest('[data-search-reset-all-filters]')) {
      resetFilters()
      return
    }
    if (event.target.closest('[data-search-clear-all]')) {
      clearAll()
      return
    }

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

  const onTagFilterInput = () => {
    tagFilterQuery = tagFilterInput?.value ?? ''
    if (tagFilterQuery.trim() && !railHydrated) {
      void hydrateDivergentTags()
    }
    syncRailVisibility()
  }

  tagFilterInput?.addEventListener('input', onTagFilterInput)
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
    tagFilterInput?.removeEventListener('input', onTagFilterInput)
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
    .filter((t, i, arr) => Boolean(t) && arr.indexOf(t) === i)

  const yearParam = params.get('year') ?? ''
  activeYear = validYearSet.has(yearParam)
    ? yearParam
    : ''

  sortMode = params.get('sort') === 'date'
    ? 'date'
    : 'relevance'

  const hasInitialFilter = Boolean(input.value.trim() || activeCategory || activeTags.length > 0 || activeYear)
  setCountDisplay(hasInitialFilter
    ? null
    : totalPostsCount)
  renderFacetControls(undefined, undefined, undefined)
  updateScrollBorder()

  if (!input.value.trim()) {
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
