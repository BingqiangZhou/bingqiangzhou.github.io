// Home page timeline & infinite scroll helpers.
// First HOME_INITIAL posts are SSR-rendered; follow-up chunks stream from
// /home-feed/[page].json. Full lightweight metadata for the calendar & date
// filtering streams on demand from /timeline-index.json.
export const HOME_INITIAL = 30
export const HOME_CHUNK = 30

export interface HomeFeedItem {
  year: number
  month: number // 1..12
  date: string // YYYY-MM-DD (UTC)
  yearCount: number
  monthCount: number
  dayCount: number
  // Row markup rendered at build time by PostItem.astro
  html: string
}

export interface TimelinePostEntry {
  slug: string
  title: string
  date: string // YYYY-MM-DD (UTC)
  primaryTag?: string
  minutes: number
  description: string
  pinned?: boolean
}

export interface TimelineIndexPayload {
  total: number
  minYear: number
  maxYear: number
  posts: TimelinePostEntry[]
}

export interface TimelinePeriodCounts {
  yearCounts: Map<number, number>
  monthCounts: Map<string, number> // YYYY-MM -> count
  dayCounts: Map<string, number> // YYYY-MM-DD -> count
}

export interface TimelineDayGroup<T> {
  date: string // YYYY-MM-DD
  md: string // MM-DD
  dayCount: number
  posts: T[]
}

export interface TimelineMonthGroup<T> {
  year: number
  month: number // 1..12
  ym: string // YYYY-MM
  monthCount: number
  days: TimelineDayGroup<T>[]
}

export interface TimelineYearGroup<T> {
  year: number
  yearCount: number
  months: TimelineMonthGroup<T>[]
}

export function formatUtcIsoDate(date: Date): string {
  return date.toISOString().split('T')[0]
}

export function buildPeriodCounts(posts: { data: { published: Date } }[]): TimelinePeriodCounts {
  const yearCounts = new Map<number, number>()
  const monthCounts = new Map<string, number>()
  const dayCounts = new Map<string, number>()

  for (const post of posts) {
    const iso = formatUtcIsoDate(post.data.published)
    const year = Number(iso.slice(0, 4))
    const ym = iso.slice(0, 7)

    yearCounts.set(year, (yearCounts.get(year) ?? 0) + 1)
    monthCounts.set(ym, (monthCounts.get(ym) ?? 0) + 1)
    dayCounts.set(iso, (dayCounts.get(iso) ?? 0) + 1)
  }

  return {
    yearCounts,
    monthCounts,
    dayCounts,
  }
}

export function groupPostsByTimeline<T extends { data: { published: Date } }>(
  posts: T[],
  counts: TimelinePeriodCounts,
): TimelineYearGroup<T>[] {
  const years: TimelineYearGroup<T>[] = []

  for (const post of posts) {
    const iso = formatUtcIsoDate(post.data.published)
    const year = Number(iso.slice(0, 4))
    const month = Number(iso.slice(5, 7))
    const ym = iso.slice(0, 7)
    const md = iso.slice(5)

    let yearGroup = years.at(-1)
    if (!yearGroup || yearGroup.year !== year) {
      yearGroup = {
        year,
        yearCount: counts.yearCounts.get(year) ?? 0,
        months: [],
      }
      years.push(yearGroup)
    }

    let monthGroup = yearGroup.months.at(-1)
    if (!monthGroup || monthGroup.month !== month) {
      monthGroup = {
        year,
        month,
        ym,
        monthCount: counts.monthCounts.get(ym) ?? 0,
        days: [],
      }
      yearGroup.months.push(monthGroup)
    }

    let dayGroup = monthGroup.days.at(-1)
    if (!dayGroup || dayGroup.date !== iso) {
      dayGroup = {
        date: iso,
        md,
        dayCount: counts.dayCounts.get(iso) ?? 0,
        posts: [],
      }
      monthGroup.days.push(dayGroup)
    }

    dayGroup.posts.push(post)
  }

  return years
}
