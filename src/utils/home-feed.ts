// Home page infinite scroll: how many posts are server-rendered, and how many
// each follow-up JSON chunk (src/pages/home-feed/[page].json.ts) carries.
export const HOME_INITIAL = 30
export const HOME_CHUNK = 30

export interface HomeFeedItem {
  year: number
  // Row markup rendered at build time by PostItem.astro
  html: string
}
