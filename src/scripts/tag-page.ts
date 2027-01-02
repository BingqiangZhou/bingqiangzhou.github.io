import type { SearchPostItem } from '@/utils/search-index'
import { createInkSpinePostCard } from '@/utils/post-card'
import { loadSharedSearchIndex, TAG_PAGE_SIZE } from '@/utils/search-index'

let cleanupTagPage: (() => void) | undefined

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
  const searchBase = listEl.dataset.searchBase ?? '/search'
  const collectionBase = listEl.dataset.collectionBase ?? '/collections'
  const sentinelEl = document.getElementById('tag-sentinel')

  // Keep the active topic pill visible in the mobile/tablet horizontal strip
  const strip = document.getElementById('tag-narrow-strip')
  const activePill = strip?.querySelector<HTMLElement>('[aria-current="page"]')
  if (strip && activePill && strip.scrollWidth > strip.clientWidth) {
    const targetLeft = activePill.offsetLeft - (strip.clientWidth - activePill.offsetWidth) / 2
    strip.scrollLeft = Math.max(0, targetLeft)
  }

  const catFilterEl = document.getElementById('tag-category-filter')
  const countEl = document.getElementById('tag-visible-count')
  const catButtons = catFilterEl
    ? Array.from(catFilterEl.querySelectorAll<HTMLButtonElement>('button[data-tag-cat]'))
    : []
  const ssrItems = Array.from(listEl.querySelectorAll<HTMLLIElement>('li[data-category]'))
  const isPaginated = totalCount > ssrItems.length

  const cardOptions = {
    collectionBase,
    tagBase,
    searchBase,
    excludeTag: currentTag,
    linkTags: true,
  }

  const buildItem = (post: SearchPostItem) =>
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
          frag.appendChild(buildItem(post))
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
      frag.appendChild(buildItem(post))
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
  }
}

export function teardownTagPage() {
  cleanupTagPage?.()
  cleanupTagPage = undefined
}
