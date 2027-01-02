import type { SearchPostItem } from '@/utils/search-index'
import { isCoreTag } from '@/taxonomy'
import { loadSharedSearchIndex, TAG_PAGE_SIZE } from '@/utils/search-index'

let cleanupTagPage: (() => void) | undefined

function createTagPostItem(
  post: SearchPostItem,
  currentTag: string,
  postBase: string,
  tagBase: string,
  collectionBase: string,
): HTMLLIElement {
  const li = document.createElement('li')
  li.dataset.slug = post.slug
  li.dataset.category = post.category
  li.className = 'col-row relative scroll-mt-32 pb-7 lg:pb-8'

  const dot = document.createElement('span')
  dot.className = 'col-dot absolute top-[7px] -left-6'
  dot.setAttribute('aria-hidden', 'true')
  li.appendChild(dot)

  const h2 = document.createElement('h2')
  h2.className = 'text-4.25 c-primary font-medium leading-snug lg:text-4.5 cjk:tracking-wide'
  const titleLink = document.createElement('a')
  titleLink.href = `${postBase}/${post.slug}/`
  titleLink.className = 'transition-colors hover:c-primary/75'
  titleLink.textContent = post.title
  h2.appendChild(titleLink)
  li.appendChild(h2)

  const otherTags = post.tags.filter(t => t !== currentTag)
  const meta = document.createElement('div')
  meta.className = 'mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-3.25 c-secondary/65 leading-snug'

  const dateSpan = document.createElement('span')
  dateSpan.className = 'font-time'
  dateSpan.textContent = post.date
  meta.appendChild(dateSpan)

  if (post.category || otherTags.length > 0 || post.collectionSlug) {
    const sep = document.createElement('span')
    sep.className = 'select-none opacity-35'
    sep.setAttribute('aria-hidden', 'true')
    sep.textContent = '·'
    meta.appendChild(sep)
  }

  if (post.category) {
    const catSpan = document.createElement('span')
    catSpan.className = 'c-secondary/90'
    catSpan.textContent = post.category
    meta.appendChild(catSpan)
  }

  if (otherTags.length > 0) {
    const tagsWrap = document.createElement('span')
    tagsWrap.className = 'inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-3 c-secondary/60'
    for (const tg of otherTags) {
      const a = document.createElement('a')
      a.href = `${tagBase}/${encodeURIComponent(tg)}/`
      a.className = 'transition-colors hover:(c-primary underline underline-offset-4)'
      a.textContent = `#${tg}`
      tagsWrap.appendChild(a)
    }
    meta.appendChild(tagsWrap)
  }

  if (post.collectionSlug && post.collectionTitle) {
    const colLink = document.createElement('a')
    colLink.href = `${collectionBase}/${encodeURIComponent(post.collectionSlug)}/`
    colLink.className = 'tl-count-badge inline-flex items-center rounded-full px-2 py-0.5 text-2.75 leading-none transition-opacity hover:opacity-80'
    colLink.textContent = post.collectionTitle
    meta.appendChild(colLink)
  }

  li.appendChild(meta)

  const summary = post.description.trim()
  if (summary) {
    const p = document.createElement('p')
    p.className = 'mt-2 text-pretty text-3.5 c-secondary/82 leading-[1.68] lg:text-3.75 cjk:tracking-wide'
    p.textContent = summary
    li.appendChild(p)
  }

  return li
}

function createRailTagLink(
  itemTag: string,
  count: number,
  tagBase: string,
  isOverflow: boolean,
): HTMLAnchorElement {
  const a = document.createElement('a')
  a.href = `${tagBase}/${encodeURIComponent(itemTag)}/`
  a.dataset.railTag = itemTag
  a.dataset.railKind = 'divergent'
  if (isOverflow) {
    a.dataset.railOverflow = 'true'
  }
  a.className = isOverflow
    ? 'no-heti art-spine-item hidden'
    : 'no-heti art-spine-item'

  const row = document.createElement('span')
  row.className = 'flex items-baseline justify-between gap-2'
  const label = document.createElement('span')
  label.className = 'truncate'
  label.textContent = itemTag
  const num = document.createElement('span')
  num.className = 'shrink-0 text-2.75 font-time opacity-60'
  num.textContent = String(count)
  row.append(label, num)
  a.appendChild(row)
  return a
}

export function initTagPage() {
  cleanupTagPage?.()

  const barEl = document.getElementById('tag-bar')
  const listEl = document.getElementById('tag-post-list')
  if (!barEl || !listEl) {
    return
  }

  const currentTag = listEl.dataset.tag ?? ''
  const totalCount = Number.parseInt(listEl.dataset.totalCount ?? '0', 10) || 0
  const indexUrl = listEl.dataset.indexUrl ?? '/search-index.json'
  const postBase = listEl.dataset.postBase ?? '/posts'
  const tagBase = listEl.dataset.tagBase ?? '/tags'
  const collectionBase = listEl.dataset.collectionBase ?? '/collections'
  const sentinelEl = document.getElementById('tag-sentinel')

  // Keep the active tag pill visible in the mobile/tablet horizontal strip
  const strip = document.getElementById('tag-narrow-strip')
  const activePill = strip?.querySelector<HTMLElement>('[aria-current="page"]')
  if (strip && activePill && strip.scrollWidth > strip.clientWidth) {
    const targetLeft = activePill.offsetLeft - (strip.clientWidth - activePill.offsetWidth) / 2
    strip.scrollLeft = Math.max(0, targetLeft)
  }

  // ---- Desktop rail live filter & lazy hydration for long-tail divergent tags ----
  const railFilterInput = document.getElementById('tag-rail-filter') as HTMLInputElement | null
  const railFilterClear = document.getElementById('tag-rail-filter-clear')
  const railToggleMore = document.getElementById('tag-rail-toggle-more')
  const railCoreGroup = document.getElementById('tag-rail-group-core')
  const railDivergentGroup = document.getElementById('tag-rail-group-divergent')
  const railDivergentList = document.getElementById('tag-rail-divergent-list')
  const railEmpty = document.getElementById('tag-rail-empty')

  let railLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-rail-tag]'))
  const railOverflowInitial = Number.parseInt(railToggleMore?.dataset.overflowCount ?? '0', 10) || 0
  let railHydrated = railOverflowInitial === 0
  let railHydrating: Promise<void> | null = null
  let railExpanded = false

  const hydrateRailTags = async () => {
    if (railHydrated || !railDivergentList) {
      return
    }
    if (!railHydrating) {
      railHydrating = (async () => {
        const allPosts = await loadSharedSearchIndex(indexUrl)
        if (!allPosts || !railDivergentList.isConnected) {
          return
        }
        const counts = new Map<string, number>()
        for (const post of allPosts) {
          for (const tg of post.tags) {
            counts.set(tg, (counts.get(tg) ?? 0) + 1)
          }
        }
        const existingTags = new Set(railLinks.map(el => el.dataset.railTag ?? ''))
        const remaining = Array.from(counts.entries())
          .filter(([tg]) => !isCoreTag(tg) && !existingTags.has(tg))
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))

        const frag = document.createDocumentFragment()
        for (const [tg, cnt] of remaining) {
          frag.appendChild(createRailTagLink(tg, cnt, tagBase, true))
        }
        railDivergentList.appendChild(frag)
        railLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-rail-tag]'))
        railHydrated = true
      })().finally(() => {
        railHydrating = null
      })
    }
    await railHydrating
  }

  const syncRailVisibility = () => {
    const query = (railFilterInput?.value ?? '').trim().toLowerCase()
    railFilterClear?.classList.toggle('hidden', !query)

    let coreVisible = 0
    let divergentVisible = 0
    let hiddenOverflowCount = railHydrated
      ? 0
      : railOverflowInitial

    for (const el of railLinks) {
      const itemTag = el.dataset.railTag ?? ''
      const kind = el.dataset.railKind
      const isOverflow = el.dataset.railOverflow === 'true'
      const matches = !query || itemTag.toLowerCase().includes(query)

      if (kind === 'divergent') {
        const show = matches && (Boolean(query) || railExpanded || !isOverflow)
        el.classList.toggle('hidden', !show)
        if (show) {
          divergentVisible++
        }
        else if (!query && isOverflow && railHydrated) {
          hiddenOverflowCount++
        }
      }
      else {
        el.classList.toggle('hidden', !matches)
        if (matches) {
          coreVisible++
        }
      }
    }

    railCoreGroup?.classList.toggle('hidden', coreVisible === 0)
    railDivergentGroup?.classList.toggle('hidden', divergentVisible === 0)
    railEmpty?.classList.toggle('hidden', coreVisible + divergentVisible > 0)

    if (railToggleMore) {
      const labelExpand = railToggleMore.dataset.labelExpand ?? '展开其余 {n} 个'
      const labelCollapse = railToggleMore.dataset.labelCollapse ?? '收起长尾'
      if (query) {
        railToggleMore.classList.add('hidden')
      }
      else if (railExpanded) {
        railToggleMore.classList.remove('hidden')
        railToggleMore.textContent = labelCollapse
      }
      else if (hiddenOverflowCount > 0) {
        railToggleMore.classList.remove('hidden')
        railToggleMore.textContent = labelExpand.replace('{n}', String(hiddenOverflowCount))
      }
      else {
        railToggleMore.classList.add('hidden')
      }
    }
  }

  const onRailInput = () => {
    const query = (railFilterInput?.value ?? '').trim()
    if (query && !railHydrated) {
      void hydrateRailTags().then(syncRailVisibility)
    }
    syncRailVisibility()
  }

  const onRailClear = () => {
    if (railFilterInput) {
      railFilterInput.value = ''
      railFilterInput.focus()
    }
    syncRailVisibility()
  }

  const onRailToggleMore = () => {
    railExpanded = !railExpanded
    if (railExpanded && !railHydrated) {
      void hydrateRailTags().then(syncRailVisibility)
      return
    }
    syncRailVisibility()
  }

  railFilterInput?.addEventListener('input', onRailInput)
  railFilterClear?.addEventListener('click', onRailClear)
  railToggleMore?.addEventListener('click', onRailToggleMore)

  // ---- Infinite scroll & category filter (uses shared /search-index.json when paginated) ----
  const catFilterEl = document.getElementById('tag-category-filter')
  const countEl = document.getElementById('tag-visible-count')
  const catButtons = catFilterEl
    ? Array.from(catFilterEl.querySelectorAll<HTMLButtonElement>('button[data-tag-cat]'))
    : []
  const ssrItems = Array.from(listEl.querySelectorAll<HTMLLIElement>('li[data-category]'))
  const isPaginated = totalCount > ssrItems.length

  let selectedCat = ''
  let activePosts: SearchPostItem[] | null = null
  let shownCount = ssrItems.length
  let loadingMore = false
  let filterToken = 0
  let moreObserver: IntersectionObserver | undefined

  const syncSentinel = () => {
    moreObserver?.disconnect()
    if (!sentinelEl) {
      return
    }
    const targetTotal = activePosts
      ? activePosts.length
      : totalCount
    if (shownCount < targetTotal) {
      moreObserver?.observe(sentinelEl)
    }
  }

  const loadMoreTagPosts = async () => {
    if (loadingMore) {
      return
    }
    const targetTotal = activePosts
      ? activePosts.length
      : totalCount
    if (shownCount >= targetTotal) {
      return
    }
    loadingMore = true
    const token = filterToken
    try {
      if (!activePosts) {
        const allPosts = await loadSharedSearchIndex(indexUrl)
        if (!allPosts || token !== filterToken || !listEl.isConnected) {
          return
        }
        activePosts = allPosts.filter(
          p => p.tags.includes(currentTag) && (!selectedCat || p.category === selectedCat),
        )
      }
      const batch = activePosts.slice(shownCount, shownCount + TAG_PAGE_SIZE)
      if (batch.length > 0 && token === filterToken && listEl.isConnected) {
        const frag = document.createDocumentFragment()
        for (const post of batch) {
          frag.appendChild(createTagPostItem(post, currentTag, postBase, tagBase, collectionBase))
        }
        listEl.appendChild(frag)
        shownCount += batch.length
      }
      syncSentinel()
    }
    finally {
      loadingMore = false
    }
  }

  if (sentinelEl && 'IntersectionObserver' in window) {
    moreObserver = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        void loadMoreTagPosts()
      }
    }, { rootMargin: '0px 0px 33% 0px' })
    syncSentinel()
  }

  const syncCategoryButtons = (cat: string) => {
    for (const btn of catButtons) {
      const isAct = (btn.dataset.tagCat ?? '') === cat
      btn.classList.toggle('is-active', isAct)
      btn.classList.toggle('border-transparent', isAct)
      btn.classList.toggle('border-secondary/15', !isAct)
      btn.setAttribute('aria-pressed', String(isAct))
    }
  }

  const applyCategoryFilter = async (nextCat: string) => {
    selectedCat = nextCat
    syncCategoryButtons(nextCat)

    // Fast path: all posts for this tag are already SSR-rendered in DOM
    if (!isPaginated) {
      let visible = 0
      for (const li of ssrItems) {
        const match = !nextCat || li.dataset.category === nextCat
        li.classList.toggle('hidden', !match)
        if (match) {
          visible++
        }
      }
      if (countEl) {
        countEl.textContent = `${visible} 篇`
      }
      return
    }

    const token = ++filterToken
    const allPosts = await loadSharedSearchIndex(indexUrl)
    if (!allPosts || token !== filterToken || !listEl.isConnected) {
      return
    }

    activePosts = allPosts.filter(
      p => p.tags.includes(currentTag) && (!nextCat || p.category === nextCat),
    )
    const firstBatch = activePosts.slice(0, TAG_PAGE_SIZE)
    const frag = document.createDocumentFragment()
    for (const post of firstBatch) {
      frag.appendChild(createTagPostItem(post, currentTag, postBase, tagBase, collectionBase))
    }
    listEl.replaceChildren(frag)
    shownCount = firstBatch.length

    if (countEl) {
      countEl.textContent = `${activePosts.length} 篇`
    }
    syncSentinel()
  }

  const onCatClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) {
      return
    }
    const btn = event.target.closest<HTMLButtonElement>('button[data-tag-cat]')
    if (!btn) {
      return
    }
    void applyCategoryFilter(btn.dataset.tagCat ?? '')
  }

  catFilterEl?.addEventListener('click', onCatClick)

  const updateScroll = () => {
    barEl.classList.toggle('is-stuck', window.scrollY > 12)
  }
  updateScroll()
  window.addEventListener('scroll', updateScroll, { passive: true })

  cleanupTagPage = () => {
    filterToken++
    moreObserver?.disconnect()
    moreObserver = undefined
    window.removeEventListener('scroll', updateScroll)
    catFilterEl?.removeEventListener('click', onCatClick)
    railFilterInput?.removeEventListener('input', onRailInput)
    railFilterClear?.removeEventListener('click', onRailClear)
    railToggleMore?.removeEventListener('click', onRailToggleMore)
  }
}

export function teardownTagPage() {
  cleanupTagPage?.()
  cleanupTagPage = undefined
}
