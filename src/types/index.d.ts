import type { CollectionEntry } from 'astro:content'

export type Post = CollectionEntry<'posts'> & {
  remarkPluginFrontmatter: {
    minutes: number
  }
}

export type ColumnStatus = 'ongoing' | 'completed'

export type ColumnEntry = CollectionEntry<'columns'>

export interface ResolvedColumn {
  entry: ColumnEntry
  slug: string
  title: string
  description: string
  status: ColumnStatus
  sort: 'asc' | 'desc'
  numbered: boolean
  startFromZero: boolean
  pin: number
  posts: Post[]
  totalMinutes: number
  latestDate: Date
  earliestDate: Date
}

export interface PostColumnContext {
  column: ResolvedColumn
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
