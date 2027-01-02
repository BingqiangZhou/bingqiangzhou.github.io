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

  let activePosts: SearchPostItem[] | null = null
  let shownCount = listEl.children.length
  let loadingMore = false
  let active = true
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
    try {
      if (!activePosts) {
        const allPosts = await loadSharedSearchIndex(indexUrl)
        if (!allPosts || !active || !listEl.isConnected) {
          return
        }
        activePosts = allPosts.filter(p => p.tags.includes(currentTag))
      }
      const batch = activePosts.slice(shownCount, shownCount + TAG_PAGE_SIZE)
      if (batch.length > 0 && active && listEl.isConnected) {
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

  const updateScroll = () => {
    barEl.classList.toggle('is-stuck', window.scrollY > 12)
  }
  updateScroll()
  window.addEventListener('scroll', updateScroll, { passive: true })

  cleanupTagPage = () => {
    active = false
    moreObserver?.disconnect()
    moreObserver = undefined
    window.removeEventListener('scroll', updateScroll)
  }
}

export function teardownTagPage() {
  cleanupTagPage?.()
  cleanupTagPage = undefined
}
