import { isCoreTag } from '@/taxonomy'

export interface PostCardData {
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

export interface PostCardOptions {
  collectionBase: string
  tagBase?: string
  searchBase?: string
  excludeTag?: string
  linkTags?: boolean
  interactiveFacets?: boolean
}

function resolveTagHref(tag: string, tagBase: string, searchBase: string): string {
  return isCoreTag(tag)
    ? `${tagBase}/${encodeURIComponent(tag)}/`
    : `${searchBase}/?tag=${encodeURIComponent(tag)}`
}

/**
 * Shared ink-spine post list card renderer for /search/ and /tags/[tag]/.
 */
export function createInkSpinePostCard(
  card: PostCardData,
  options: PostCardOptions,
): HTMLLIElement {
  const {
    collectionBase,
    tagBase = '/tags',
    searchBase = '/search',
    excludeTag = '',
    linkTags = false,
    interactiveFacets = false,
  } = options

  const li = document.createElement('li')
  if (card.slug) {
    li.dataset.slug = card.slug
  }
  if (card.category) {
    li.dataset.category = card.category
  }
  li.className = 'col-row relative scroll-mt-32 pb-7 lg:pb-8'

  const dot = document.createElement('span')
  dot.className = 'col-dot absolute top-[7px] -left-6'
  dot.setAttribute('aria-hidden', 'true')
  li.appendChild(dot)

  const h2 = document.createElement('h2')
  h2.className = 'text-4.25 c-primary font-medium leading-snug lg:text-4.5 cjk:tracking-wide'
  const link = document.createElement('a')
  link.href = card.href
  link.className = 'transition-colors hover:c-primary/75'
  link.textContent = card.title || card.href
  h2.appendChild(link)
  li.appendChild(h2)

  const displayTags = excludeTag
    ? card.tags.filter(t => t !== excludeTag)
    : card.tags
  const hasMeta = Boolean(card.date || card.category || displayTags.length > 0 || card.collectionTitle)

  if (hasMeta) {
    const meta = document.createElement('div')
    meta.className = 'mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-3.25 c-muted leading-snug'

    if (card.date) {
      const dateSpan = document.createElement('span')
      dateSpan.className = 'font-time'
      dateSpan.textContent = card.date
      meta.appendChild(dateSpan)
    }

    if (card.date && (card.category || displayTags.length > 0 || card.collectionTitle)) {
      const sep = document.createElement('span')
      sep.className = 'select-none opacity-35'
      sep.setAttribute('aria-hidden', 'true')
      sep.textContent = '·'
      meta.appendChild(sep)
    }

    if (card.category) {
      if (interactiveFacets) {
        const catBtn = document.createElement('button')
        catBtn.type = 'button'
        catBtn.dataset.cardCategory = card.category
        catBtn.className = 'cursor-pointer c-secondary transition-colors hover:c-primary hover:underline hover:underline-offset-4'
        catBtn.title = `按「${card.category}」体裁筛选`
        catBtn.textContent = card.category
        meta.appendChild(catBtn)
      }
      else {
        const catSpan = document.createElement('span')
        catSpan.className = 'c-secondary'
        catSpan.textContent = card.category
        meta.appendChild(catSpan)
      }
    }

    if (displayTags.length > 0) {
      const tagsWrap = document.createElement('span')
      tagsWrap.className = 'inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-3 c-muted'
      for (const tg of displayTags) {
        if (interactiveFacets) {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.dataset.addTag = tg
          btn.className = 'cursor-pointer transition-colors hover:c-primary hover:underline hover:underline-offset-4'
          btn.title = `叠加筛选「#${tg}」`
          btn.textContent = `#${tg}`
          tagsWrap.appendChild(btn)
        }
        else if (linkTags) {
          const a = document.createElement('a')
          a.href = resolveTagHref(tg, tagBase, searchBase)
          a.className = 'transition-colors hover:c-primary hover:underline hover:underline-offset-4'
          a.textContent = `#${tg}`
          tagsWrap.appendChild(a)
        }
        else {
          const sp = document.createElement('span')
          sp.textContent = `#${tg}`
          tagsWrap.appendChild(sp)
        }
      }
      meta.appendChild(tagsWrap)
    }

    if (card.collectionTitle) {
      const colLink = document.createElement('a')
      colLink.href = card.collectionSlug
        ? `${collectionBase}/${encodeURIComponent(card.collectionSlug)}/`
        : `${collectionBase}/`
      colLink.className = 'tl-count-badge inline-flex items-center rounded-full px-2 py-0.5 text-3 leading-none transition-opacity hover:opacity-80'
      colLink.textContent = card.collectionTitle
      meta.appendChild(colLink)
    }

    li.appendChild(meta)
  }

  if (card.excerptHtml) {
    const p = document.createElement('p')
    p.className = 'mt-2 text-pretty text-3.5 c-secondary/85 leading-[1.68] lg:text-3.75 cjk:tracking-wide'
    // Pagefind excerpts are sanitized and only contain <mark> tags
    p.innerHTML = card.excerptHtml
    li.appendChild(p)
  }
  else if (card.excerptText) {
    const p = document.createElement('p')
    p.className = 'mt-2 text-pretty text-3.5 c-secondary/85 leading-[1.68] lg:text-3.75 cjk:tracking-wide'
    p.textContent = card.excerptText
    li.appendChild(p)
  }

  return li
}
