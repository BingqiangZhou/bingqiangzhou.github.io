import type { HomeFeedItem } from '@/utils/home-feed'
import { getRegularPosts } from '@/utils/content'
import { HOME_CHUNK, HOME_INITIAL } from '@/utils/home-feed'

// Posts after the first HOME_INITIAL, split into chunks for scroll loading
export async function getStaticPaths() {
  const rest = (await getRegularPosts()).slice(HOME_INITIAL)
  const pages: { params: { page: string }, props: { items: HomeFeedItem[] } }[] = []

  for (let i = 0; i < rest.length; i += HOME_CHUNK) {
    pages.push({
      params: {
        page: String(i / HOME_CHUNK + 1),
      },
      props: {
        items: rest.slice(i, i + HOME_CHUNK).map(post => ({
          slug: post.data.abbrlink || post.id,
          title: post.data.title,
          date: post.data.published.toISOString().split('T')[0],
          minutes: post.remarkPluginFrontmatter.minutes,
          description: post.data.description,
        })),
      },
    })
  }

  return pages
}

export function GET({ props }: { props: { items: HomeFeedItem[] } }) {
  return Response.json(props.items)
}
