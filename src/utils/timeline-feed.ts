import type { TimelinePostEntry } from '@/utils/home-feed'

export type FilterType = 'date' | 'month' | null

export interface TimelineCountMaps {
  yearCounts: Map<string, number>
  monthCounts: Map<string, number>
  dateCounts: Map<string, number>
}

export interface PreparedTimelineIndex extends TimelineCountMaps {
  total: number
  posts: TimelinePostEntry[]
  byDate: Map<string, TimelinePostEntry[]>
  byMonth: Map<string, TimelinePostEntry[]>
  activeDatesDesc: string[]
  activeMonthsDesc: string[]
  activeYearsDesc: string[]
}

export function prepareTimelineIndex(posts: TimelinePostEntry[]): PreparedTimelineIndex {
  const byDate = new Map<string, TimelinePostEntry[]>()
  const byMonth = new Map<string, TimelinePostEntry[]>()
  const dateCounts = new Map<string, number>()
  const monthCounts = new Map<string, number>()
  const yearCounts = new Map<string, number>()

  for (const post of posts) {
    const d = post.date
    const ym = d.slice(0, 7)
    const y = d.slice(0, 4)

    let dateList = byDate.get(d)
    if (!dateList) {
      dateList = []
      byDate.set(d, dateList)
    }
    dateList.push(post)

    let monthList = byMonth.get(ym)
    if (!monthList) {
      monthList = []
      byMonth.set(ym, monthList)
    }
    monthList.push(post)

    dateCounts.set(d, (dateCounts.get(d) ?? 0) + 1)
    monthCounts.set(ym, (monthCounts.get(ym) ?? 0) + 1)
    yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1)
  }

  return {
    total: posts.length,
    posts,
    byDate,
    byMonth,
    dateCounts,
    monthCounts,
    yearCounts,
    activeDatesDesc: Array.from(dateCounts.keys()).sort((a, b) => b.localeCompare(a)),
    activeMonthsDesc: Array.from(monthCounts.keys()).sort((a, b) => b.localeCompare(a)),
    activeYearsDesc: Array.from(yearCounts.keys()).sort((a, b) => b.localeCompare(a)),
  }
}

export function buildTimelineCounts(entries: readonly TimelinePostEntry[]): TimelineCountMaps {
  const yearCounts = new Map<string, number>()
  const monthCounts = new Map<string, number>()
  const dateCounts = new Map<string, number>()

  for (const post of entries) {
    const d = post.date
    const ym = d.slice(0, 7)
    const y = d.slice(0, 4)
    dateCounts.set(d, (dateCounts.get(d) ?? 0) + 1)
    monthCounts.set(ym, (monthCounts.get(ym) ?? 0) + 1)
    yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1)
  }

  return { yearCounts, monthCounts, dateCounts }
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (className) {
    el.className = className
  }
  if (text !== undefined) {
    el.textContent = text
  }
  return el
}

function createTimelinePostLi(
  post: TimelinePostEntry,
  postBase: string,
  searchBase: string,
  withId: boolean,
): HTMLLIElement {
  const li = createEl('li', 'tl-dyn-post-li')
  if (withId) {
    li.id = `post-${post.slug}`
  }
  li.dataset.slug = post.slug

  const h2 = createEl('h2', 'tl-dyn-post-title')
  const link = createEl('a', 'tl-dyn-post-link', post.title)
  link.href = `${postBase}/${post.slug}/`
  h2.append(link)
  if (post.pinned) {
    h2.append(
      createEl('span', 'tl-count-badge ml-2 inline-block align-middle rounded-full px-1.75 py-0.5 text-2.75 font-normal leading-none', '置顶'),
    )
  }

  const meta = createEl('div', 'mt-1.25 flex flex-wrap items-center text-3.25 c-muted leading-snug')
  if (post.category) {
    const catLink = createEl('a', 'inline-flex items-center gap-1.5 tracking-wide transition-colors hover:c-primary hover:underline hover:underline-offset-4')
    catLink.href = `${searchBase}/?category=${encodeURIComponent(post.category)}`
    const tagDot = createEl('span', 'h-1.25 w-1.25 shrink-0 rounded-full bg-current')
    tagDot.setAttribute('aria-hidden', 'true')
    catLink.append(tagDot, createEl('span', undefined, post.category))

    const sep = createEl('span', 'mx-2 select-none opacity-50', '/')
    sep.setAttribute('aria-hidden', 'true')
    meta.append(catLink, sep)
  }

  const timeWrap = createEl('div', 'font-time')
  timeWrap.append(createEl('span', undefined, `${post.minutes} 分钟`))
  meta.append(timeWrap)

  li.append(h2, meta)

  if (post.description) {
    li.append(createEl('p', 'tl-dyn-post-desc', post.description))
  }

  return li
}

export interface AppendTimelineOptions {
  withId?: boolean
  activeDate?: string
}

/**
 * Append timeline rows from shared `/search-index.json` into Year -> Month -> Day structure.
 * Used by both infinite-scroll batch appends (merging seamlessly across day boundaries)
 * and date/month filtered views (`withId: false`).
 */
export function appendTimelineEntries(
  container: HTMLElement,
  entries: readonly TimelinePostEntry[],
  postBase: string,
  searchBase: string,
  counts: TimelineCountMaps,
  options: AppendTimelineOptions = {},
): HTMLElement[] {
  const { withId = true, activeDate } = options
  const createdDayGroups: HTMLElement[] = []

  for (const post of entries) {
    const yearStr = post.date.slice(0, 4)
    const ym = post.date.slice(0, 7)
    const monthNum = Number(post.date.slice(5, 7))
    const md = post.date.slice(5)
    const yearCount = counts.yearCounts.get(yearStr) ?? 1
    const monthCount = counts.monthCounts.get(ym) ?? 1
    const dayCount = counts.dateCounts.get(post.date) ?? 1

    let section = container.lastElementChild as HTMLElement | null
    if (!section || section.dataset.year !== yearStr) {
      section = createEl('section', 'mb-8')
      section.dataset.year = yearStr

      const heading = createEl('div', 'mb-4 flex items-center gap-3')
      heading.append(
        createEl('div', 'h-0.25 w-10 bg-secondary/20 lg:w-11'),
        createEl('span', 'select-none text-3.75 c-primary font-semibold tracking-wider font-time', yearStr),
        createEl('span', 'select-none text-3 c-muted font-time', `${yearCount} 篇`),
      )
      section.append(heading)
      container.append(section)
    }

    let monthBlock = section.lastElementChild as HTMLElement | null
    if (!monthBlock || monthBlock.dataset.month !== ym) {
      monthBlock = createEl('div', 'mb-6')
      monthBlock.dataset.month = ym

      const monthHead = createEl('div', 'mb-4 flex items-center gap-2 text-3.25 c-muted font-time')
      const monthBtn = createEl('button', 'tl-dyn-month-btn', `${monthNum} 月 · ${monthCount} 篇`)
      monthBtn.type = 'button'
      monthBtn.dataset.timelineMonth = ym
      monthBtn.title = `点击查看 ${yearStr} 年 ${monthNum} 月全部文章`
      monthHead.append(monthBtn)

      const spine = createEl('div', 'tl-spine')
      monthBlock.append(monthHead, spine)
      section.append(monthBlock)
    }

    const spine = monthBlock.querySelector<HTMLElement>('.tl-spine')!
    let dayGroup = spine.lastElementChild as HTMLElement | null
    if (!dayGroup || dayGroup.dataset.date !== post.date) {
      dayGroup = createEl('div', 'tl-day-group relative pb-8 pl-7')
      dayGroup.dataset.date = post.date
      dayGroup.dataset.dayCount = String(dayCount)

      const isActive = Boolean(activeDate && activeDate === post.date)
      const dot = createEl('span', `tl-dot absolute left-0 top-1.25${isActive ? ' is-active' : ''}`)
      dot.setAttribute('aria-hidden', 'true')

      const dateRow = createEl('div', 'flex items-center gap-2')
      const dateBtn = createEl('button', 'tl-dyn-date-btn', md)
      dateBtn.type = 'button'
      dateBtn.dataset.timelineDate = post.date
      dateBtn.title = `点击仅查看 ${post.date} 当天文章`
      dateRow.append(dateBtn)

      if (dayCount > 1) {
        dateRow.append(
          createEl('span', 'tl-count-badge rounded-full px-1.75 py-0.5 text-2.75 leading-none font-time', `${dayCount} 篇`),
        )
      }

      dayGroup.append(dot, dateRow, document.createElement('ul'))
      spine.append(dayGroup)
      createdDayGroups.push(dayGroup)
    }

    dayGroup.querySelector('ul')!.append(
      createTimelinePostLi(post, postBase, searchBase, withId),
    )
  }

  return createdDayGroups
}

export function renderFilteredTimeline(
  container: HTMLElement,
  entries: readonly TimelinePostEntry[],
  postBase: string,
  searchBase: string,
  counts: TimelineCountMaps,
  activeDate?: string,
) {
  container.replaceChildren()
  if (entries.length === 0) {
    container.append(createEl('p', 'py-8 text-3.75 c-muted', '该时间范围内暂无文章。'))
    return
  }
  const groups = appendTimelineEntries(container, entries, postBase, searchBase, counts, {
    withId: false,
    activeDate,
  })
  if (groups.length === 1) {
    groups[0].querySelector('.tl-dot')?.classList.add('is-active')
  }
}
