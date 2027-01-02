import type { PagefindSearchOptions } from '@/utils/pagefind'
import { TAG_META_MAP } from '@/taxonomy'
import { isSearchPage, withBase } from '@/utils/page'
import { isPagefindLoaded, loadPagefind, matchLocalSearchPosts } from '@/utils/pagefind'
import { bindSearchInput, createPagedSearchList } from '@/utils/search-engine'
import { filterSearchPosts, loadSharedSearchIndex } from '@/utils/search-index'
import { focusDialogPanel, restoreDialogFocus } from '@/utils/sticky-ui'

const isXlMedia = window.matchMedia('(min-width: 1280px)')

let searchToken = 0
let warmupTimer: ReturnType<typeof setTimeout> | undefined
let warmupIdleId: number | undefined
let cleanupCurrent: (() => void) | undefined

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
  if (isPagefindLoaded()) {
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

function cleanupSearch() {
  cancelPagefindWarmup()
  cleanupCurrent?.()
  cleanupCurrent = undefined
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
  const topicIntroEl = document.getElementById('search-topic-intro')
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
  } = root.dataset

  const totalPostsCount = Number.parseInt(totalPosts, 10) || 0
  const sortButtons = Array.from(sortRoot.querySelectorAll<HTMLButtonElement>('button[data-sort]'))
  const categoryButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-search-category]'))
  const yearButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-search-year]'))
  const tagLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-search-tag]'))

  const snapshotCounts = (
    nodes: readonly HTMLElement[],
    keyAttr: 'searchCategory' | 'searchTag' | 'searchYear',
    countSelector: string,
  ) => {
    const map = new Map<string, number>()
    for (const el of nodes) {
      const key = el.dataset[keyAttr]
      const countNode = el.querySelector<HTMLElement>(countSelector)
      if (key && countNode) {
        map.set(key, Number.parseInt(countNode.textContent ?? '0', 10) || 0)
      }
    }
    return map
  }

  const initialCategoryCounts = snapshotCounts(categoryButtons, 'searchCategory', '[data-category-count]')
  const initialTagCounts = snapshotCounts(tagLinks, 'searchTag', '[data-tag-count]')
  const initialYearCounts = snapshotCounts(yearButtons, 'searchYear', '[data-year-count]')
  const validCategorySet = new Set(initialCategoryCounts.keys())
  const validYearSet = new Set(initialYearCounts.keys())

  let activeCategory = ''
  let activeTags: string[] = []
  let activeYear = ''
  let sortMode: 'relevance' | 'date' = 'relevance'
  let drawerOpen = false

  const ac = new AbortController()
  const { signal } = ac

  const pagedList = createPagedSearchList({
    listEl,
    sentinelEl: sentinel,
    postBase,
    cardOptions: {
      collectionBase,
      searchBase,
      linkTags: false,
      interactiveFacets: true,
    },
    onNeedLocalPosts: async () => {
      const allPosts = await loadSharedSearchIndex(searchIndexUrl)
      if (!allPosts) {
        return null
      }
      return activeCategory || activeTags.length > 0 || activeYear
        ? filterSearchPosts(allPosts, activeCategory, activeTags, activeYear).posts
        : allPosts
    },
  })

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
    filterTrigger?.setAttribute('aria-expanded', String(open))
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
    const showMobile = n !== null && Boolean(
      input.value.trim() || activeCategory || activeTags.length > 0 || activeYear,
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

  const renderTopicIntro = () => {
    if (!topicIntroEl) {
      return
    }
    const soleCoreMeta = activeTags.length === 1 && !input.value.trim() && !activeCategory && !activeYear
      ? TAG_META_MAP.get(activeTags[0])
      : undefined
    if (soleCoreMeta?.description) {
      topicIntroEl.textContent = soleCoreMeta.description
      topicIntroEl.classList.remove('hidden')
    }
    else {
      topicIntroEl.textContent = ''
      topicIntroEl.classList.add('hidden')
    }
  }

  const renderFacetControls = (
    categoryCountsMap?: Record<string, number>,
    tagCountsMap?: Record<string, number>,
    yearCountsMap?: Record<string, number>,
  ) => {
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

    for (const el of tagLinks) {
      const tag = el.dataset.searchTag ?? ''
      const isAct = activeTags.includes(tag)
      const countNode = el.querySelector<HTMLElement>('[data-tag-count]')
      const cnt = tagCountsMap
        ? (tagCountsMap[tag] ?? 0)
        : (initialTagCounts.get(tag) ?? 0)
      if (countNode) {
        countNode.textContent = String(cnt)
      }
      el.classList.toggle('is-active', isAct)
      el.classList.toggle('is-zero', cnt === 0 && !isAct)
      if (isAct) {
        el.setAttribute('aria-current', 'true')
      }
      else {
        el.removeAttribute('aria-current')
      }
    }

    activeFiltersEl.replaceChildren()
    if (activeCount === 0) {
      activeFiltersEl.classList.add('hidden')
      activeFiltersEl.classList.remove('flex')
      renderTopicIntro()
      return
    }

    activeFiltersEl.classList.remove('hidden')
    activeFiltersEl.classList.add('flex')

    const label = document.createElement('span')
    label.className = 'c-muted'
    label.textContent = labelActive
    activeFiltersEl.appendChild(label)

    const appendChip = (attr: 'removeCategory' | 'removeTag' | 'removeYear', val: string, text: string, extraClass = '') => {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.dataset[attr] = val
      chip.className = `tl-count-badge inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-3 transition-opacity hover:opacity-80 ${extraClass}`.trim()
      chip.textContent = text
      activeFiltersEl.appendChild(chip)
    }

    if (activeCategory) {
      appendChip('removeCategory', activeCategory, `${activeCategory} ×`)
    }
    for (const tag of activeTags) {
      appendChip('removeTag', tag, `#${tag} ×`)
    }
    if (activeYear) {
      appendChip('removeYear', activeYear, `${activeYear} 年 ×`, 'font-time')
    }

    const clearBtn = document.createElement('button')
    clearBtn.type = 'button'
    clearBtn.dataset.searchResetFilters = ''
    clearBtn.className = 'ml-1 cursor-pointer c-muted underline underline-offset-4 transition-colors hover:c-primary'
    clearBtn.textContent = labelClearFilters
    activeFiltersEl.appendChild(clearBtn)
    renderTopicIntro()
  }

  const resetOutput = () => {
    delete listEl.dataset.ssrDefault
    pagedList.reset()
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

  const runSearch = async () => {
    const token = ++searchToken
    const query = input.value.trim()
    const browse = !query
    const isUnfilteredBrowse = browse && !activeCategory && activeTags.length === 0 && !activeYear

    syncInputChrome()

    if (browse) {
      if (isUnfilteredBrowse && listEl.dataset.ssrDefault === 'true') {
        setStatus('')
        renderFacetControls(undefined, undefined, undefined)
        renderSortControls(false)
        setCountDisplay(totalPostsCount)
        showEmpty(totalPostsCount === 0)
        pagedList.hydrateSsrLocal(listEl.children.length, totalPostsCount)

        void loadSharedSearchIndex(searchIndexUrl).then((posts) => {
          if (token === searchToken && posts) {
            pagedList.updateLocalPool(posts)
          }
        })
        return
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
          categoryCounts,
          tagCounts,
          yearCounts,
        } = filterSearchPosts(allPosts, activeCategory, activeTags, activeYear)

        renderFacetControls(
          isUnfilteredBrowse ? undefined : categoryCounts,
          isUnfilteredBrowse ? undefined : tagCounts,
          isUnfilteredBrowse ? undefined : yearCounts,
        )
        setCountDisplay(matched.length)
        renderSortControls(false)

        if (matched.length === 0) {
          resetOutput()
          showEmpty(true)
          return
        }

        showEmpty(false)
        pagedList.renderLocal(matched)
        return
      }
    }

    // Full-text keyword search powered by a single Pagefind query (with local metadata fallback in dev)
    delete listEl.dataset.ssrDefault
    cancelPagefindWarmup()
    setStatus(browse ? '' : msgSearching)

    const pagefind = await loadPagefind()
    if (token !== searchToken) {
      return
    }

    if (!pagefind) {
      const allPosts = await loadSharedSearchIndex(searchIndexUrl)
      if (token !== searchToken) {
        return
      }
      if (!allPosts) {
        resetOutput()
        showEmpty(false)
        renderSortControls(false)
        setCountDisplay(null)
        setStatus(msgIndexMissing)
        return
      }
      const { posts: faceted } = filterSearchPosts(allPosts, activeCategory, activeTags, activeYear)
      const matched = matchLocalSearchPosts(faceted, query, sortMode)
      setStatus('')
      setCountDisplay(matched.length)
      if (matched.length === 0) {
        resetOutput()
        renderSortControls(false)
        showEmpty(true, query)
        return
      }
      showEmpty(false)
      renderSortControls(true)
      pagedList.renderLocal(matched)
      return
    }

    const filters: Record<string, unknown> = {}
    if (activeCategory) {
      filters.category = activeCategory
    }
    if (activeTags.length === 1) {
      filters.tag = activeTags[0]
    }
    else if (activeTags.length > 1) {
      filters.tag = { all: activeTags }
    }
    if (activeYear) {
      filters.year = activeYear
    }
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

    const search = await (browse
      ? pagefind.search(null, searchOptions)
      : pagefind.search(query, Object.keys(searchOptions).length > 0
          ? searchOptions
          : undefined))

    if (token !== searchToken) {
      return
    }

    setStatus('')
    renderFacetControls(
      isUnfilteredBrowse
        ? undefined
        : (search.filters?.category ?? {}),
      isUnfilteredBrowse
        ? undefined
        : (search.filters?.tag ?? {}),
      isUnfilteredBrowse
        ? undefined
        : (search.filters?.year ?? {}),
    )
    setCountDisplay(search.results.length)

    if (search.results.length === 0) {
      resetOutput()
      renderSortControls(false)
      showEmpty(true, query)
      return
    }

    showEmpty(false)
    renderSortControls(!browse)
    await pagedList.renderPagefind(search.results, {
      browse,
      isStale: () => token !== searchToken,
    })
  }

  const { cancelDebounce } = bindSearchInput({
    input,
    signal,
    onVisualSync: syncInputChrome,
    onWarmup: cancelPagefindWarmup,
    onQueryCommit: () => {
      syncUrl()
      void runSearch()
    },
  })

  const commitFacetChange = () => {
    cancelDebounce()
    syncUrl()
    void runSearch()
  }

  const toggleCategory = (cat: string) => {
    if (cat && !validCategorySet.has(cat)) {
      return
    }
    activeCategory = activeCategory === cat
      ? ''
      : cat
    commitFacetChange()
  }

  const toggleTag = (tag: string) => {
    if (!tag) {
      return
    }
    activeTags = activeTags.includes(tag)
      ? activeTags.filter(t => t !== tag)
      : [...activeTags, tag]
    commitFacetChange()
  }

  const toggleYear = (yr: string) => {
    if (yr && !validYearSet.has(yr)) {
      return
    }
    activeYear = activeYear === yr
      ? ''
      : yr
    commitFacetChange()
  }

  const resetFilters = () => {
    activeCategory = ''
    activeTags = []
    activeYear = ''
    commitFacetChange()
  }

  const clearAll = () => {
    input.value = ''
    activeCategory = ''
    activeTags = []
    activeYear = ''
    sortMode = 'relevance'
    commitFacetChange()
    input.focus()
  }

  clearInputBtn.addEventListener('click', () => {
    input.value = ''
    commitFacetChange()
    input.focus()
  }, { signal })

  document.addEventListener('click', (event) => {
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
  }, { capture: true, signal })

  document.addEventListener('click', (event) => {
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

    if (event.target.closest('button[data-remove-category]')) {
      toggleCategory('')
      return
    }
    const removeTagBtn = event.target.closest<HTMLButtonElement>('button[data-remove-tag]')
    if (removeTagBtn) {
      toggleTag(removeTagBtn.dataset.removeTag ?? '')
      return
    }
    if (event.target.closest('button[data-remove-year]')) {
      toggleYear('')
      return
    }

    if (event.target.closest('[data-search-reset-filters]')) {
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
  }, { signal })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drawerOpen) {
      event.preventDefault()
      setDrawerOpen(false, true)
    }
  }, { signal })

  window.addEventListener('scroll', updateScrollBorder, { passive: true, signal })
  isXlMedia.addEventListener('change', () => {
    if (isXlMedia.matches && drawerOpen) {
      setDrawerOpen(false)
    }
  }, { signal })

  cleanupCurrent = () => {
    setDrawerOpen(false)
    pagedList.disconnect()
    ac.abort()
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
  setCountDisplay(hasInitialFilter ? null : totalPostsCount)
  renderFacetControls(undefined, undefined, undefined)
  updateScrollBorder()

  if (!input.value.trim()) {
    schedulePagefindWarmup()
  }

  void runSearch()
}

let registered = false

export function registerSearchController() {
  if (registered) {
    return
  }
  registered = true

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
