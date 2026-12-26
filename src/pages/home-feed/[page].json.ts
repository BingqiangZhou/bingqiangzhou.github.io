import type { HomeFeedItem } from '@/utils/home-feed'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import PostItem from '@/components/PostItem.astro'
import { themeConfig } from '@/config'
import { getRegularPosts } from '@/utils/content'
import {
  buildPeriodCounts,
  formatUtcIsoDate,
  HOME_CHUNK,
  HOME_INITIAL,
} from '@/utils/home-feed'
import { withBase } from '@/utils/page'

// Posts after the first HOME_INITIAL, split into chunks for scroll loading.
// Each row is rendered here with the same PostItem component the home page uses,
// so the client only has to insert ready-made HTML (no duplicated markup).
export async function getStaticPaths() {
  const allRegular = await getRegularPosts()
  const counts = buildPeriodCounts(allRegular)
  const rest = allRegular.slice(HOME_INITIAL)
  const container = await AstroContainer.create()
  const request = new Request(new URL(withBase('/'), themeConfig.site.url))
  const pages: { params: { page: string }, props: { items: HomeFeedItem[] } }[] = []

  for (let i = 0; i < rest.length; i += HOME_CHUNK) {
    const items = await Promise.all(
      rest.slice(i, i + HOME_CHUNK).map(async (post) => {
        const html = await container.renderToString(PostItem, {
          props: { post, isHome: true, inTimelineDay: true },
          request,
        })
        const date = formatUtcIsoDate(post.data.published)
        const year = Number(date.slice(0, 4))
        const month = Number(date.slice(5, 7))
        const ym = date.slice(0, 7)
        return {
          year,
          month,
          date,
          yearCount: counts.yearCounts.get(year) ?? 1,
          monthCount: counts.monthCounts.get(ym) ?? 1,
          dayCount: counts.dayCounts.get(date) ?? 1,
          html: html.replace(/^<!doctype html>/i, '').trim(),
        }
      }),
    )

    pages.push({
      params: {
        page: String(i / HOME_CHUNK + 1),
      },
      props: { items },
    })
  }

  return pages
}

export function GET({ props }: { props: { items: HomeFeedItem[] } }) {
  return Response.json(props.items)
}
