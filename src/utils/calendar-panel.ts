import type { FilterType, PreparedTimelineIndex } from '@/utils/timeline-feed'
import { navigate } from 'astro:transitions/client'
import { loadSharedSearchIndex } from '@/utils/search-index'
import { focusDialogPanel, restoreDialogFocus } from '@/utils/sticky-ui'
import { prepareTimelineIndex } from '@/utils/timeline-feed'

export type CalendarView = 'month' | 'year'

export interface CalendarLabels {
  monthView: string
  yearView: string
  viewMonth: string
  filteredMonth: string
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

function getHeatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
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

// Render the calendar body (Month grid / 365-day Year Heatmap)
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
  if (state.calView === 'year') {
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

    const ymLabel = createEl(
      'span',
      'tl-cal-ym-label',
      `${state.calYear} 年 ${String(state.calMonth).padStart(2, '0')} 月`,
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

    navRow.append(prevBtn, ymLabel, nextBtn)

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

  // 3. Footer action: View entire month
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

  footer.append(viewMonthBtn)
  body.append(footer)
}

// ---- Lazy-loaded Global Calendar Controller ----
const POPOVER_MQ = window.matchMedia('(min-width: 640px)')
const DESKTOP_MQ = window.matchMedia('(min-width: 1024px)')

let cachedIndexPromise: Promise<PreparedTimelineIndex> | null = null
let loadedIndex: PreparedTimelineIndex | null = null
let calYear = new Date().getUTCFullYear()
let calMonth = new Date().getUTCMonth() + 1
let calView: CalendarView = 'month'
let calOpen = false
let lastTriggerEl: HTMLElement | null = null
let activeController: AbortController | null = null

function loadTimelineIndex(indexUrl: string): Promise<PreparedTimelineIndex> {
  if (!cachedIndexPromise) {
    cachedIndexPromise = loadSharedSearchIndex(indexUrl)
      .then((posts) => {
        if (!posts) {
          throw new Error('Failed to load shared site index')
        }
        return prepareTimelineIndex(posts)
      })
      .catch((error) => {
        cachedIndexPromise = null
        throw error
      })
  }
  return cachedIndexPromise
}

function readCalendarLabels(panel: HTMLElement): CalendarLabels {
  const ds = panel.dataset
  return {
    monthView: ds.msgMonthView ?? '月历',
    yearView: ds.msgYearView ?? '热力',
    viewMonth: ds.msgViewMonth ?? '查看本月 {n} 篇',
    filteredMonth: ds.msgFilteredMonth ?? '已筛选本月',
    noPosts: ds.msgNoPosts ?? '无文章',
    yearHeat: ds.msgYearHeat ?? '{y} 年写作热力',
    heatHint: ds.msgHeatHint ?? '点击有色方块直达当天',
    less: ds.msgLess ?? '少',
    more: ds.msgMore ?? '多',
    prevMonth: ds.msgPrevMonth ?? '上一个有文章的月份',
    nextMonth: ds.msgNextMonth ?? '下一个有文章的月份',
  }
}

function readHomeBarState(): {
  activeDate: string
  filterType: FilterType
  filterValue: string | null
} {
  const bar = document.getElementById('timeline-bar')
  const activeDate = bar?.dataset.activeDate ?? bar?.dataset.initialDate ?? ''
  const rawType = bar?.dataset.filterType
  const filterType: FilterType = rawType === 'date' || rawType === 'month'
    ? rawType
    : null
  const filterValue = filterType
    ? (bar?.dataset.filterValue || null)
    : null
  return { activeDate, filterType, filterValue }
}

function syncTriggerExpanded(expanded: boolean) {
  document.querySelectorAll<HTMLElement>('[data-cal-toggle]').forEach((el) => {
    el.setAttribute('aria-expanded', String(expanded))
    el.classList.toggle('bg-highlight/70', expanded)
    if (el.dataset.calAnchor === 'sidebar') {
      el.classList.toggle('c-primary', expanded)
    }
  })
}

function positionCalendarPopover(calPanel: HTMLElement) {
  if (!calOpen) {
    return
  }
  if (POPOVER_MQ.matches) {
    const panelWidth = calPanel.offsetWidth || 312
    if (lastTriggerEl?.dataset.calAnchor === 'sidebar' && lastTriggerEl.isConnected) {
      const triggerRect = lastTriggerEl.getBoundingClientRect()
      if (DESKTOP_MQ.matches) {
        const bottomOffset = Math.max(16, window.innerHeight - triggerRect.top + 12)
        const left = Math.max(16, Math.min(32, window.innerWidth - panelWidth - 16))
        calPanel.style.top = 'auto'
        calPanel.style.bottom = `${bottomOffset}px`
        calPanel.style.left = `${left}px`
        calPanel.style.maxHeight = `calc(100dvh - ${bottomOffset + 16}px)`
        calPanel.style.overflowY = 'auto'
      }
      else {
        const top = Math.max(16, Math.min(triggerRect.bottom + 10, window.innerHeight - 160))
        const left = Math.max(16, Math.min(triggerRect.right - panelWidth, window.innerWidth - panelWidth - 16))
        calPanel.style.top = `${top}px`
        calPanel.style.bottom = 'auto'
        calPanel.style.left = `${left}px`
        calPanel.style.maxHeight = `calc(100dvh - ${top + 16}px)`
        calPanel.style.overflowY = 'auto'
      }
    }
    else {
      const bar = document.getElementById('timeline-bar')
      const barRect = bar?.getBoundingClientRect() ?? lastTriggerEl?.getBoundingClientRect()
      if (barRect) {
        const top = Math.max(16, Math.min(barRect.bottom + 8, window.innerHeight - 160))
        const isLeftAnchor = lastTriggerEl?.id === 'timeline-current-date-btn'
        const left = isLeftAnchor
          ? Math.max(16, Math.min(barRect.left + 20, window.innerWidth - panelWidth - 16))
          : Math.max(16, Math.min(barRect.right - 20, window.innerWidth - 16) - panelWidth)
        calPanel.style.top = `${top}px`
        calPanel.style.bottom = 'auto'
        calPanel.style.left = `${left}px`
        calPanel.style.maxHeight = ''
        calPanel.style.overflowY = ''
      }
    }
  }
  else {
    calPanel.style.top = ''
    calPanel.style.bottom = ''
    calPanel.style.left = ''
    calPanel.style.maxHeight = ''
    calPanel.style.overflowY = ''
  }
}

export function closeGlobalCalendar(restoreFocus = false) {
  activeController?.abort()
  activeController = null

  if (!calOpen) {
    return
  }
  calOpen = false
  document.getElementById('timeline-cal-panel')?.classList.add('hidden')
  document.getElementById('timeline-cal-backdrop')?.classList.add('hidden')
  syncTriggerExpanded(false)
  if (restoreFocus) {
    restoreDialogFocus(lastTriggerEl)
  }
}

export async function toggleGlobalCalendar(trigger?: HTMLElement | null) {
  if (calOpen) {
    closeGlobalCalendar(true)
    return
  }

  const calPanel = document.getElementById('timeline-cal-panel')
  const calBackdrop = document.getElementById('timeline-cal-backdrop')
  const calBody = document.getElementById('timeline-cal-body')
  if (!calPanel || !calBackdrop || !calBody) {
    return
  }

  lastTriggerEl = trigger ?? null
  const indexUrl = calPanel.dataset.indexUrl ?? '/search-index.json'
  const homeUrl = calPanel.dataset.homeUrl ?? '/'
  const labels = readCalendarLabels(calPanel)

  const { activeDate, filterType, filterValue } = readHomeBarState()
  const focusDate = filterType === 'date' && filterValue
    ? filterValue
    : filterType === 'month' && filterValue
      ? `${filterValue}-01`
      : activeDate

  if (focusDate && /^\d{4}-\d{2}/.test(focusDate)) {
    calYear = Number(focusDate.slice(0, 4))
    calMonth = Number(focusDate.slice(5, 7))
  }

  calOpen = true
  calBackdrop.classList.remove('hidden')
  calPanel.classList.remove('hidden')
  syncTriggerExpanded(true)
  positionCalendarPopover(calPanel)

  const renderUI = () => {
    if (!loadedIndex) {
      return
    }
    const barState = readHomeBarState()
    renderCalendarContent(
      calBody,
      loadedIndex,
      {
        calYear,
        calMonth,
        calView,
        filterType: barState.filterType,
        filterValue: barState.filterValue,
        activeDate: barState.activeDate,
      },
      labels,
    )
  }

  const selectPeriod = (type: 'date' | 'month', value: string) => {
    closeGlobalCalendar(false)
    if (document.getElementById('home-feed')) {
      document.dispatchEvent(new CustomEvent('timeline:filter', {
        detail: { type, value },
      }))
      return
    }
    const base = homeUrl.endsWith('/')
      ? homeUrl
      : `${homeUrl}/`
    void navigate(`${base}?${type}=${encodeURIComponent(value)}`)
  }

  activeController?.abort()
  activeController = new AbortController()
  const { signal } = activeController

  window.addEventListener('scroll', () => {
    if (calOpen && POPOVER_MQ.matches) {
      positionCalendarPopover(calPanel)
    }
  }, { passive: true, signal })

  window.addEventListener('resize', () => {
    if (calOpen) {
      positionCalendarPopover(calPanel)
    }
  }, { passive: true, signal })

  document.addEventListener('timeline:cal-close', () => {
    closeGlobalCalendar(false)
  }, { signal })

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing) {
      return
    }
    if (event.key === 'Escape' && calOpen) {
      event.preventDefault()
      closeGlobalCalendar(true)
    }
  }, { signal })

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return
    }
    if (event.target.closest('#timeline-cal-close') || event.target.closest('#timeline-cal-backdrop')) {
      closeGlobalCalendar(true)
      return
    }
    const calActionEl = event.target.closest<HTMLElement>('[data-cal-action]')
    if (!calActionEl || !loadedIndex) {
      return
    }
    const action = calActionEl.dataset.calAction
    switch (action) {
      case 'set-view': {
        const nextView = calActionEl.dataset.view as CalendarView | undefined
        if (nextView) {
          calView = nextView
          renderUI()
        }
        break
      }
      case 'pick-year': {
        const y = calActionEl.dataset.year
        if (y) {
          calYear = Number(y)
          const latestInYear = loadedIndex.activeMonthsDesc.find(m => m.startsWith(y))
          if (latestInYear) {
            calMonth = Number(latestInYear.slice(5, 7))
          }
          renderUI()
        }
        break
      }
      case 'prev-month': {
        const cur = `${calYear}-${String(calMonth).padStart(2, '0')}`
        const older = loadedIndex.activeMonthsDesc.find(m => m < cur)
        if (older) {
          calYear = Number(older.slice(0, 4))
          calMonth = Number(older.slice(5, 7))
          renderUI()
        }
        break
      }
      case 'next-month': {
        const cur = `${calYear}-${String(calMonth).padStart(2, '0')}`
        const newerList = loadedIndex.activeMonthsDesc.filter(m => m > cur)
        const next = newerList.at(-1)
        if (next) {
          calYear = Number(next.slice(0, 4))
          calMonth = Number(next.slice(5, 7))
          renderUI()
        }
        break
      }
      case 'select-date': {
        const dateStr = calActionEl.dataset.date
        if (dateStr) {
          selectPeriod('date', dateStr)
        }
        break
      }
      case 'select-month': {
        const ym = calActionEl.dataset.ym
        if (ym) {
          selectPeriod('month', ym)
        }
        break
      }
    }
  }, { signal })

  if (!loadedIndex) {
    calBody.replaceChildren()
    const msg = createEl('p', 'py-8 text-center text-3.25 c-muted font-time', calPanel.dataset.msgLoading ?? '加载日历索引中…')
    calBody.append(msg)

    try {
      loadedIndex = await loadTimelineIndex(indexUrl)
    }
    catch {
      loadedIndex = null
    }

    if (!calPanel.isConnected || !calOpen) {
      return
    }
    if (!loadedIndex) {
      calBody.replaceChildren()
      const retry = createEl('button', 'w-full cursor-pointer py-8 text-center text-3.25 c-muted hover:c-primary', calPanel.dataset.msgFailed ?? '日历索引加载失败，点击重试')
      retry.type = 'button'
      retry.onclick = () => {
        closeGlobalCalendar(false)
        void toggleGlobalCalendar(trigger)
      }
      calBody.append(retry)
      return
    }
  }

  // On non-home pages (no activeDate), default to the latest active post's month
  if (!focusDate && loadedIndex.activeDatesDesc.length > 0) {
    const latest = loadedIndex.activeDatesDesc[0]
    calYear = Number(latest.slice(0, 4))
    calMonth = Number(latest.slice(5, 7))
  }

  renderUI()
  positionCalendarPopover(calPanel)
  focusDialogPanel(calPanel)
}
