import type { HomeFeedItem } from '@/utils/home-feed'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import PostItem from '@/components/PostItem.astro'
import { themeConfig } from '@/config'
import { getRegularPosts } from '@/utils/content'
import { HOME_CHUNK, HOME_INITIAL } from '@/utils/home-feed'
import { withBase } from '@/utils/page'

// Posts after the first HOME_INITIAL, split into chunks for scroll loading.
// Each row is rendered here with the same PostItem component the home page uses,
// so the client only has to insert ready-made HTML (no duplicated markup).
export async function getStaticPaths() {
  const rest = (await getRegularPosts()).slice(HOME_INITIAL)
  const container = await AstroContainer.create()
  const request = new Request(new URL(withBase('/'), themeConfig.site.url))
  const pages: { params: { page: string }, props: { items: HomeFeedItem[] } }[] = []

  for (let i = 0; i < rest.length; i += HOME_CHUNK) {
    const items = await Promise.all(
      rest.slice(i, i + HOME_CHUNK).map(async (post) => {
        const html = await container.renderToString(PostItem, {
          props: { post, isHome: true },
          request,
        })
        return {
          year: post.data.published.getUTCFullYear(),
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
