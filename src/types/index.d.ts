import type { CollectionEntry } from 'astro:content'

export type Post = CollectionEntry<'posts'> & {
  remarkPluginFrontmatter: {
    minutes: number
  }
}

export type ColumnStatus = 'ongoing' | 'completed'

export interface ColumnDefinition {
  /** URL slug: /columns/<slug>/ */
  slug: string
  /** Column display title */
  title: string
  /** Concise intro shown on column index & detail pages */
  description: string
  /** Ongoing series or completed collection */
  status: ColumnStatus
  /** Optional priority (0-99, higher comes first; ties sort by latest post date) */
  pin?: number
  /** Explicit ordered list of post filename stems (without .md/.mdx, case-insensitive) */
  posts?: string[]
  /** Optional filename prefix for auto-collected columns (e.g. 'DailyLog-') */
  matchPrefix?: string
  /** Sort direction when using matchPrefix (default: 'desc') */
  sort?: 'asc' | 'desc'
  /** Number chapters starting from 00 (suitable for columns beginning with an overview post) */
  startFromZero?: boolean
}

export interface ResolvedColumn {
  slug: string
  title: string
  description: string
  status: ColumnStatus
  pin: number
  startFromZero: boolean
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
