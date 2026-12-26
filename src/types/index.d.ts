import type { CollectionEntry } from 'astro:content'

export type Post = CollectionEntry<'posts'> & {
  remarkPluginFrontmatter: {
    minutes: number
    words?: number
  }
}

export interface PostTimelineContext {
  dateIso: string
  sameDayCount: number
  prev: Post | null
  next: Post | null
}

export type CollectionStatus = 'ongoing' | 'completed'

export type BlogCollectionEntry = CollectionEntry<'collections'>

export interface ResolvedCollection {
  entry: BlogCollectionEntry
  slug: string
  title: string
  description: string
  status: CollectionStatus
  sort: 'asc' | 'desc'
  numbered: boolean
  startFromZero: boolean
  pin: number
  hasBody: boolean
  posts: Post[]
  totalMinutes: number
  totalWords: number
  latestDate: Date
  earliestDate: Date
}

export interface CollectionMonthGroup {
  ym: string
  year: number
  month: number
  posts: Post[]
}

export interface PostCollectionContext {
  collection: ResolvedCollection
  index: number
  prev: Post | null
  next: Post | null
}

export interface ThemeConfig {
  site: {
    title: string
    subtitle: string
    description: string
    author: string
    url: string
    base: string
    favicon: string
  }
  color: {
    mode: 'light' | 'dark' | 'auto'
    light: {
      primary: string
      secondary: string
      background: string
      highlight: string
    }
    dark: {
      primary: string
      secondary: string
      background: string
      highlight: string
    }
  }
  global: {
    fontStyle: 'sans' | 'serif'
    dateFormat: 'YYYY-MM-DD' | 'MM-DD-YYYY' | 'DD-MM-YYYY' | 'MMM D YYYY' | 'D MMM YYYY'
    toc: boolean
    katex: boolean
    reduceMotion: boolean
  }
  seo?: {
    twitterID?: string
    verification?: {
      google?: string
      bing?: string
      yandex?: string
      baidu?: string
    }
  }
  footer: {
    links: {
      name: string
      url: string
    }[]
    startYear: number
  }
}
