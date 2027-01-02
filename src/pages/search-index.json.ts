import type { SearchIndexPayload, SearchPostTuple } from '@/utils/search-index'
import { getCollections } from '@/utils/collections'
import { getAllCategories, getPosts } from '@/utils/content'
import { getPostDescription } from '@/utils/description'
import { formatUtcIsoDate } from '@/utils/home-feed'

// Compact dictionary-encoded static index for /search/ browse, infinite scroll,
// and dynamic category/tag/year facet filtering.
export async function GET() {
  const [allPosts, collections, orderedCategories] = await Promise.all([
    getPosts(),
    getCollections(),
    getAllCategories(),
  ])

  const collectionList: [string, string][] = []
  const postCollectionIndex = new Map<string, number>()

  for (const col of collections) {
    const colIdx = collectionList.length
    collectionList.push([col.slug, col.title])
    for (const post of col.posts) {
      if (!postCollectionIndex.has(post.id)) {
        postCollectionIndex.set(post.id, colIdx)
      }
    }
  }

  const categories = [...orderedCategories]
  const categoryIndexMap = new Map<string, number>(
    categories.map((cat, idx) => [cat, idx]),
  )
  const getCategoryIndex = (category: string | undefined): number => {
    if (!category) {
      return -1
    }
    const existing = categoryIndexMap.get(category)
    if (existing !== undefined) {
      return existing
    }
    const next = categories.length
    categories.push(category)
    categoryIndexMap.set(category, next)
    return next
  }

  const tags: string[] = []
  const tagIndexMap = new Map<string, number>()
  const getTagIndex = (tag: string): number => {
    const existing = tagIndexMap.get(tag)
    if (existing !== undefined) {
      return existing
    }
    const next = tags.length
    tags.push(tag)
    tagIndexMap.set(tag, next)
    return next
  }

  const posts: SearchPostTuple[] = allPosts.map((post) => {
    const slug = post.data.abbrlink || post.id
    const date = formatUtcIsoDate(post.data.published)
    const categoryIndex = getCategoryIndex(post.data.category)
    const tagIndices = (post.data.tags ?? []).map(getTagIndex)
    const collectionIndex = postCollectionIndex.get(post.id) ?? -1
    const description = getPostDescription(post, 'list')
    const minutes = post.remarkPluginFrontmatter.minutes
    const pinned: 0 | 1 = post.data.pin && post.data.pin > 0
      ? 1
      : 0
    return [
      slug,
      post.data.title,
      date,
      categoryIndex,
      tagIndices,
      collectionIndex,
      description,
      minutes,
      pinned,
    ]
  })

  const payload: SearchIndexPayload = {
    categories,
    tags,
    collections: collectionList,
    posts,
  }

  return Response.json(payload)
}
