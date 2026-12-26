import type { TimelineIndexPayload, TimelinePostEntry } from '@/utils/home-feed'
import { getPosts } from '@/utils/content'
import { getPostDescription } from '@/utils/description'
import { formatUtcIsoDate } from '@/utils/home-feed'

// Lightweight static index loaded lazily by the home calendar & date/month filters.
export async function GET() {
  const allPosts = await getPosts()
  const posts: TimelinePostEntry[] = allPosts.map((post) => {
    const slug = post.data.abbrlink || post.id
    const primaryTag = post.data.tags?.[0]
    const entry: TimelinePostEntry = {
      slug,
      title: post.data.title,
      date: formatUtcIsoDate(post.data.published),
      minutes: post.remarkPluginFrontmatter.minutes,
      description: getPostDescription(post, 'list'),
    }
    if (primaryTag) {
      entry.primaryTag = primaryTag
    }
    if (post.data.pin && post.data.pin > 0) {
      entry.pinned = true
    }
    return entry
  })

  const maxYear = posts.length > 0
    ? Number(posts[0].date.slice(0, 4))
    : new Date().getUTCFullYear()
  const minYear = posts.length > 0
    ? Number(posts[posts.length - 1].date.slice(0, 4))
    : maxYear

  const payload: TimelineIndexPayload = {
    total: posts.length,
    minYear,
    maxYear,
    posts,
  }

  return Response.json(payload)
}
