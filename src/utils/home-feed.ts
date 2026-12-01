// Home page infinite scroll: how many posts are server-rendered, and how many
// each follow-up JSON chunk (src/pages/home-feed/[page].json.ts) carries.
export const HOME_INITIAL = 30
export const HOME_CHUNK = 30

export interface HomeFeedItem {
  slug: string
  title: string
  date: string // YYYY-MM-DD
  minutes: number
  description: string
}
