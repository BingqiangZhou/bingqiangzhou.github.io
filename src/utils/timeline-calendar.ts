import type { TimelinePostEntry } from '@/utils/home-feed'

export type FilterType = 'date' | 'month' | null
export type CalendarView = 'month' | 'year' | 'ym-picker'

export interface PreparedTimelineIndex {
  total: number
  posts: TimelinePostEntry[]
  byDate: Map<string, TimelinePostEntry[]>
  byMonth: Map<string, TimelinePostEntry[]>
  dateCounts: Map<string, number>
  monthCounts: Map<string, number>
  yearCounts: Map<string, number>
  activeDatesDesc: string[]
  activeMonthsDesc: string[]
  activeYearsDesc: string[]
}

export interface CalendarLabels {
  monthView: string
  yearView: string
  chooseMonth: string
  backMonth: string
  viewMonth: string
  filteredMonth: string
  randomDay: string
  noPosts: string
  yearHeat: string
  heatHint: string
  less: string
  more: string
  prevMonth: string
  nextMonth: string
}

export interface CalendarRenderState {
  calYear: number
  calMonth: number
  calView: CalendarView
  filterType: FilterType
  filterValue: string | null
  activeDate: string
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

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

export function getHeatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) {
    return 0
  }
  if (count === 1) {
    return 1
  }
  if (count <= 4) {
    return 2
  }
  if (count <= 9) {
    return 3
  }
  return 4
}

export function getMonthHeatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) {
    return 0
  }
  if (count <= 10) {
    return 1
  }
  if (count <= 30) {
    return 2
  }
  if (count <= 60) {
    return 3
  }
  return 4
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

export interface TimelineCountMaps {
  yearCounts: Map<string, number>
  monthCounts: Map<string, number>
  dateCounts: Map<string, number>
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

function createTimelinePostLi(
  post: TimelinePostEntry,
  postBase: string,
  searchBase: string,
  options: { withId: boolean },
): HTMLLIElement {
  const li = createEl('li', 'tl-dyn-post-li')
  if (options.withId) {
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

// Append timeline rows from shared /search-index.json into Year -> Month -> Day structure,
// merging seamlessly when a single day spans across infinite-scroll batch boundaries.
// Returns any newly created `.tl-day-group` nodes so callers can append to a cached list.
export function appendTimelineEntries(
  feed: HTMLElement,
  entries: readonly TimelinePostEntry[],
  postBase: string,
  searchBase: string,
  counts: TimelineCountMaps,
): HTMLElement[] {
  const createdDayGroups: HTMLElement[] = []

  for (const post of entries) {
    const yearStr = post.date.slice(0, 4)
    const ym = post.date.slice(0, 7)
    const monthNum = Number(post.date.slice(5, 7))
    const md = post.date.slice(5)
    const yearCount = counts.yearCounts.get(yearStr) ?? 1
    const monthCount = counts.monthCounts.get(ym) ?? 1
    const dayCount = counts.dateCounts.get(post.date) ?? 1

    let section = feed.lastElementChild as HTMLElement | null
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
      feed.append(section)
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

      const dot = createEl('span', 'tl-dot absolute left-0 top-1.25')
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
      createTimelinePostLi(post, postBase, searchBase, { withId: true }),
    )
  }

  return createdDayGroups
}

// Render filtered posts (by date or month) using safe DOM creation, mirroring TimelineSection + PostItem markup.
export function renderFilteredTimeline(
  container: HTMLElement,
  entries: TimelinePostEntry[],
  postBase: string,
  searchBase: string,
  index: PreparedTimelineIndex,
  activeDate?: string,
) {
  container.replaceChildren()

  if (entries.length === 0) {
    container.append(
      createEl('p', 'py-8 text-3.75 c-muted', '该时间范围内暂无文章。'),
    )
    return
  }

  const byYear: {
    year: string
    months: {
      ym: string
      monthNum: number
      days: { date: string, posts: TimelinePostEntry[] }[]
    }[]
  }[] = []

  for (const entry of entries) {
    const year = entry.date.slice(0, 4)
    const ym = entry.date.slice(0, 7)
    const monthNum = Number(entry.date.slice(5, 7))

    let yg = byYear.at(-1)
    if (!yg || yg.year !== year) {
      yg = { year, months: [] }
      byYear.push(yg)
    }

    let mg = yg.months.at(-1)
    if (!mg || mg.ym !== ym) {
      mg = { ym, monthNum, days: [] }
      yg.months.push(mg)
    }

    let dg = mg.days.at(-1)
    if (!dg || dg.date !== entry.date) {
      dg = { date: entry.date, posts: [] }
      mg.days.push(dg)
    }
    dg.posts.push(entry)
  }

  const fragment = document.createDocumentFragment()

  for (const yg of byYear) {
    const section = createEl('section', 'mb-8')
    const heading = createEl('div', 'mb-4 flex items-center gap-3')
    heading.append(
      createEl('div', 'h-0.25 w-10 bg-secondary/20 lg:w-11'),
      createEl('span', 'select-none text-3.75 c-primary font-semibold tracking-wider font-time', yg.year),
      createEl('span', 'select-none text-3 c-muted font-time', `${index.yearCounts.get(yg.year) ?? 0} 篇`),
    )
    section.append(heading)

    for (const mg of yg.months) {
      const monthBlock = createEl('div', 'mb-6')
      const monthHead = createEl('div', 'mb-4 flex items-center gap-2 text-3.25 c-muted font-time')
      const monthTotal = index.monthCounts.get(mg.ym) ?? mg.days.reduce((n, d) => n + d.posts.length, 0)
      const monthBtn = createEl('button', 'tl-dyn-month-btn', `${mg.monthNum} 月 · ${monthTotal} 篇`)
      monthBtn.type = 'button'
      monthBtn.dataset.timelineMonth = mg.ym
      monthHead.append(monthBtn)
      monthBlock.append(monthHead)

      const spine = createEl('div', 'tl-spine')

      for (const dg of mg.days) {
        const dayGroup = createEl('div', 'tl-day-group relative pb-8 pl-7')
        dayGroup.dataset.date = dg.date
        dayGroup.dataset.dayCount = String(dg.posts.length)

        const isActive = activeDate === dg.date || mg.days.length === 1
        const dot = createEl('span', `tl-dot absolute left-0 top-1.25${isActive ? ' is-active' : ''}`)
        dot.setAttribute('aria-hidden', 'true')

        const dateRow = createEl('div', 'flex items-center gap-2')
        const dateBtn = createEl('button', 'tl-dyn-date-btn', dg.date.slice(5))
        dateBtn.type = 'button'
        dateBtn.dataset.timelineDate = dg.date
        dateRow.append(dateBtn)

        if (dg.posts.length > 1) {
          dateRow.append(
            createEl('span', 'tl-count-badge rounded-full px-1.75 py-0.5 text-2.75 leading-none font-time', `${dg.posts.length} 篇`),
          )
        }

        const ul = document.createElement('ul')
        for (const post of dg.posts) {
          // Omit `id="post-<slug>"` here because `#home-feed` stays mounted (hidden)
          // and already owns those IDs.
          ul.append(createTimelinePostLi(post, postBase, searchBase, { withId: false }))
        }

        dayGroup.append(dot, dateRow, ul)
        spine.append(dayGroup)
      }

      monthBlock.append(spine)
      section.append(monthBlock)
    }

    fragment.append(section)
  }

  container.append(fragment)
}

// Render the calendar body (Month grid / 12-Month picker / 365-day Year Heatmap)
export function renderCalendarContent(
  body: HTMLElement,
  index: PreparedTimelineIndex,
  state: CalendarRenderState,
  labels: CalendarLabels,
) {
  body.replaceChildren()

  const ym = `${state.calYear}-${String(state.calMonth).padStart(2, '0')}`
  const monthCount = index.monthCounts.get(ym) ?? 0
  const hasNewer = index.activeMonthsDesc.some(m => m > ym)
  const hasOlder = index.activeMonthsDesc.some(m => m < ym)

  // 1. Top row: Month/Year-Heatmap tabs on left + ascending single-line year pills on right
  const topRow = createEl('div', 'tl-cal-top')
  const yearPills = createEl('div', 'tl-cal-years')
  const yearsAsc = [...index.activeYearsDesc].reverse()

  for (const yearStr of yearsAsc) {
    const active = Number(yearStr) === state.calYear
    const btn = createEl(
      'button',
      active
        ? 'tl-cal-year-btn is-active highlight-static after:bottom-0.15em'
        : 'tl-cal-year-btn',
    )
    btn.type = 'button'
    btn.dataset.calAction = 'pick-year'
    btn.dataset.year = yearStr
    btn.title = `${yearStr} 年共 ${index.yearCounts.get(yearStr) ?? 0} 篇`
    btn.append(
      document.createTextNode(yearStr),
      createEl('span', 'tl-cal-year-count', String(index.yearCounts.get(yearStr) ?? 0)),
    )
    yearPills.append(btn)
  }

  const viewTabs = createEl('div', 'tl-cal-tabs')
  const monthTab = createEl(
    'button',
    state.calView !== 'year'
      ? 'tl-cal-tab is-active'
      : 'tl-cal-tab',
    labels.monthView,
  )
  monthTab.type = 'button'
  monthTab.dataset.calAction = 'set-view'
  monthTab.dataset.view = 'month'

  const slash = createEl('span', 'tl-cal-sep', '/')
  slash.setAttribute('aria-hidden', 'true')

  const yearTab = createEl(
    'button',
    state.calView === 'year'
      ? 'tl-cal-tab is-active'
      : 'tl-cal-tab',
    labels.yearView,
  )
  yearTab.type = 'button'
  yearTab.dataset.calAction = 'set-view'
  yearTab.dataset.view = 'year'

  viewTabs.append(monthTab, slash, yearTab)
  topRow.append(viewTabs, yearPills)
  body.append(topRow)

  const syncYearScrollMask = () => {
    const maxScroll = yearPills.scrollWidth - yearPills.clientWidth
    const canLeft = yearPills.scrollLeft > 2
    const canRight = maxScroll - yearPills.scrollLeft > 2
    yearPills.classList.toggle('has-left-fade', canLeft)
    yearPills.classList.toggle('has-right-fade', canRight)
  }

  yearPills.addEventListener('scroll', syncYearScrollMask, { passive: true })

  // Allow mouse-wheel vertical scroll to slide the single-line year strip horizontally
  yearPills.addEventListener('wheel', (event) => {
    if (yearPills.scrollWidth <= yearPills.clientWidth) {
      return
    }
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault()
      yearPills.scrollLeft += event.deltaY
    }
  }, { passive: false })

  // Keep the active year pill visible inside the horizontal strip without scrolling the outer page
  const activeYearBtn = yearPills.querySelector<HTMLElement>('.tl-cal-year-btn.is-active')
  window.requestAnimationFrame(() => {
    if (activeYearBtn) {
      const targetLeft = activeYearBtn.offsetLeft - (yearPills.clientWidth - activeYearBtn.offsetWidth) / 2
      yearPills.scrollLeft = Math.max(0, targetLeft)
    }
    syncYearScrollMask()
  })

  // 2. Main calendar view body
  if (state.calView === 'ym-picker') {
    const header = createEl('div', 'tl-hm-header')
    header.append(
      createEl('span', 'c-primary font-medium', labels.chooseMonth.replace('{y}', String(state.calYear))),
    )
    const backBtn = createEl('button', 'tl-cal-tab', labels.backMonth)
    backBtn.type = 'button'
    backBtn.dataset.calAction = 'set-view'
    backBtn.dataset.view = 'month'
    header.append(backBtn)

    const grid = createEl('div', 'tl-cal-grid-4')
    for (let m = 1; m <= 12; m++) {
      const mKey = `${state.calYear}-${String(m).padStart(2, '0')}`
      const cnt = index.monthCounts.get(mKey) ?? 0
      const level = getMonthHeatLevel(cnt)
      const isCur = m === state.calMonth

      const classes = ['tl-cal-day', 'tl-cal-month-cell']
      if (cnt > 0) {
        classes.push(`tl-heat-${level}`, 'has-posts')
      }
      if (isCur) {
        classes.push('is-selected')
      }

      const cell = cnt > 0
        ? createEl('button', classes.join(' '))
        : createEl('span', classes.join(' '))
      if (cell instanceof HTMLButtonElement) {
        cell.type = 'button'
        cell.dataset.calAction = 'goto-month'
        cell.dataset.ym = mKey
      }
      else {
        cell.setAttribute('aria-hidden', 'true')
      }
      cell.append(
        createEl('span', undefined, `${m} 月`),
        createEl('span', 'tl-cal-year-count', cnt > 0
          ? `${cnt} 篇`
          : '—'),
      )
      grid.append(cell)
    }

    body.append(header, grid)
  }
  else if (state.calView === 'year') {
    const header = createEl('div', 'tl-hm-header')
    header.append(
      createEl('span', 'c-primary font-medium', labels.yearHeat.replace('{y}', String(state.calYear))),
      createEl('span', 'c-muted', `${index.yearCounts.get(String(state.calYear)) ?? 0} 篇`),
    )

    const scrollWrap = createEl('div', 'tl-hm-scroll')
    const grid = createEl('div', 'tl-hm-grid')

    const jan1 = new Date(Date.UTC(state.calYear, 0, 1))
    const dec31 = new Date(Date.UTC(state.calYear, 11, 31))
    const startOffset = (jan1.getUTCDay() + 6) % 7 // Monday = 0
    const totalDays = Math.round((dec31.getTime() - jan1.getTime()) / 86_400_000) + 1

    for (let i = 0; i < startOffset; i++) {
      grid.append(createEl('span', 'tl-hm-spacer'))
    }

    for (let d = 0; d < totalDays; d++) {
      const cur = new Date(Date.UTC(state.calYear, 0, 1 + d))
      const iso = cur.toISOString().slice(0, 10)
      const cnt = index.dateCounts.get(iso) ?? 0
      const level = getHeatLevel(cnt)
      const isSelected = state.filterType === 'date' && state.filterValue === iso

      const classes = ['tl-hm-cell']
      if (level > 0) {
        classes.push(`tl-heat-${level}`, 'has-posts')
      }
      if (isSelected) {
        classes.push('is-selected')
      }

      const label = cnt > 0
        ? `${iso} · ${cnt} 篇`
        : `${iso} · ${labels.noPosts}`
      if (cnt > 0) {
        const cell = createEl('button', classes.join(' '))
        cell.type = 'button'
        cell.title = label
        cell.setAttribute('aria-label', label)
        cell.dataset.calAction = 'select-date'
        cell.dataset.date = iso
        grid.append(cell)
      }
      else {
        const cell = createEl('span', classes.join(' '))
        cell.title = label
        cell.setAttribute('aria-hidden', 'true')
        grid.append(cell)
      }
    }

    scrollWrap.append(grid)

    const legendRow = createEl('div', 'tl-hm-legend-row')
    legendRow.append(createEl('span', undefined, labels.heatHint))

    const legend = createEl('div', 'tl-hm-legend')
    legend.append(createEl('span', undefined, labels.less))
    legend.append(createEl('span', 'tl-hm-cell'))
    for (let lvl = 1; lvl <= 4; lvl++) {
      legend.append(createEl('span', `tl-hm-cell tl-heat-${lvl}`))
    }
    legend.append(createEl('span', undefined, labels.more))
    legendRow.append(legend)

    body.append(header, scrollWrap, legendRow)

    // Scroll the year heatmap horizontally so the latest active posts are immediately visible
    const latestActive = scrollWrap.querySelector<HTMLElement>('.tl-hm-cell.is-selected')
      ?? Array.from(scrollWrap.querySelectorAll<HTMLElement>('.tl-hm-cell.has-posts')).at(-1)
    if (latestActive) {
      window.requestAnimationFrame(() => {
        scrollWrap.scrollLeft = Math.max(0, latestActive.offsetLeft - scrollWrap.clientWidth + 40)
      })
    }
  }
  else {
    // Month calendar grid
    const navRow = createEl('div', 'tl-cal-nav')

    const prevBtn = createEl('button', 'tl-cal-nav-btn', '‹')
    prevBtn.type = 'button'
    prevBtn.title = labels.prevMonth
    prevBtn.setAttribute('aria-label', labels.prevMonth)
    if (hasOlder) {
      prevBtn.dataset.calAction = 'prev-month'
    }
    else {
      prevBtn.disabled = true
    }

    const ymBtn = createEl('button', 'tl-cal-ym-btn')
    ymBtn.type = 'button'
    ymBtn.dataset.calAction = 'set-view'
    ymBtn.dataset.view = 'ym-picker'
    ymBtn.append(
      createEl('span', undefined, `${state.calYear} 年 ${String(state.calMonth).padStart(2, '0')} 月`),
      createEl('span', 'tl-cal-year-count', '▾'),
    )

    const nextBtn = createEl('button', 'tl-cal-nav-btn', '›')
    nextBtn.type = 'button'
    nextBtn.title = labels.nextMonth
    nextBtn.setAttribute('aria-label', labels.nextMonth)
    if (hasNewer) {
      nextBtn.dataset.calAction = 'next-month'
    }
    else {
      nextBtn.disabled = true
    }

    navRow.append(prevBtn, ymBtn, nextBtn)

    const weekRow = createEl('div', 'tl-cal-weekdays')
    for (const dayName of WEEKDAYS) {
      weekRow.append(createEl('span', undefined, dayName))
    }

    const firstDay = new Date(Date.UTC(state.calYear, state.calMonth - 1, 1))
    const daysInMonth = new Date(Date.UTC(state.calYear, state.calMonth, 0)).getUTCDate()
    const leadEmpty = (firstDay.getUTCDay() + 6) % 7

    const dayGrid = createEl('div', 'tl-cal-grid-7')
    for (let i = 0; i < leadEmpty; i++) {
      dayGrid.append(document.createElement('span'))
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${ym}-${String(day).padStart(2, '0')}`
      const cnt = index.dateCounts.get(iso) ?? 0
      const level = getHeatLevel(cnt)
      const isSelected = (state.filterType === 'date' && state.filterValue === iso)
        || (!state.filterType && state.activeDate === iso)

      const classes = ['tl-cal-day']
      if (cnt > 0) {
        classes.push(`tl-heat-${level}`, 'has-posts')
      }
      if (isSelected) {
        classes.push('is-selected')
      }

      const label = cnt > 0
        ? `${iso} · 共 ${cnt} 篇`
        : `${iso} · ${labels.noPosts}`
      const cell = cnt > 0
        ? createEl('button', classes.join(' '))
        : createEl('span', classes.join(' '))
      cell.title = label
      if (cell instanceof HTMLButtonElement) {
        cell.type = 'button'
        cell.setAttribute('aria-label', label)
        cell.dataset.calAction = 'select-date'
        cell.dataset.date = iso
      }
      else {
        cell.setAttribute('aria-hidden', 'true')
      }

      cell.append(createEl('span', 'leading-none', String(day)))
      if (cnt >= 5) {
        const dot = createEl('span', 'tl-cal-day-dot')
        dot.setAttribute('aria-hidden', 'true')
        cell.append(dot)
      }

      dayGrid.append(cell)
    }

    body.append(navRow, weekRow, dayGrid)
  }

  // 3. Footer actions: View entire month + Random day
  const footer = createEl('div', 'tl-cal-footer')

  const isFilteredThisMonth = state.filterType === 'month' && state.filterValue === ym
  const viewMonthBtn = createEl(
    'button',
    'tl-cal-footer-btn',
    isFilteredThisMonth
      ? `✓ ${labels.filteredMonth}`
      : labels.viewMonth.replace('{n}', String(monthCount)),
  )
  viewMonthBtn.type = 'button'
  if (monthCount > 0) {
    viewMonthBtn.dataset.calAction = 'select-month'
    viewMonthBtn.dataset.ym = ym
  }
  else {
    viewMonthBtn.disabled = true
  }

  const randomBtn = createEl('button', 'tl-cal-footer-btn', `${labels.randomDay} ↻`)
  randomBtn.type = 'button'
  randomBtn.dataset.calAction = 'random-day'

  footer.append(viewMonthBtn, randomBtn)
  body.append(footer)
}
