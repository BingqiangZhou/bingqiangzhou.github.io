import type { APIRoute } from 'astro'
import type { CollectionEntry } from 'astro:content'
import { getCollection } from 'astro:content'
import { base, themeConfig } from '@/config'
import { formatUtcIsoDate } from '@/utils/home-feed'

export async function getStaticPaths() {
  const posts = await getCollection(
    'posts',
    ({ data }) => import.meta.env.DEV || !data.draft,
  )

  return posts.map(post => ({
    params: { slug: post.data.abbrlink || post.id },
    props: { post },
  }))
}

interface Props {
  post: CollectionEntry<'posts'>
}

function yamlQuote(value: string): string {
  return JSON.stringify(value)
}

export const GET: APIRoute<Props> = ({ props }) => {
  const { post } = props
  const slug = post.data.abbrlink || post.id
  const canonicalUrl = `${themeConfig.site.url}${base}/posts/${slug}/`
  const publishedIso = formatUtcIsoDate(post.data.published)
  const updatedIso = post.data.updated
    ? formatUtcIsoDate(post.data.updated)
    : ''

  const frontmatterLines = [
    '---',
    `title: ${yamlQuote(post.data.title)}`,
    `url: ${canonicalUrl}`,
    `published: ${publishedIso}`,
    ...(updatedIso
      ? [`updated: ${updatedIso}`]
      : []),
    `category: ${yamlQuote(post.data.category)}`,
    `tags: [${post.data.tags.map(yamlQuote).join(', ')}]`,
    ...(post.data.collection
      ? [`collection: ${yamlQuote(post.data.collection)}`]
      : []),
    `description: ${yamlQuote(post.data.description)}`,
    '---',
  ]

  const body = (post.body ?? '').trim()
  const markdown = `${frontmatterLines.join('\n')}\n\n# ${post.data.title}\n\n${body}\n`

  return new Response(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
    },
  })
}
