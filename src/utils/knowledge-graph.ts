import type { Post } from '@/types'
import { isCoreTag } from '@/taxonomy'
import { memoize } from '@/utils/cache'
import { getCollections } from '@/utils/collections'
import { getPosts } from '@/utils/content'
import { formatUtcIsoDate } from '@/utils/home-feed'

export interface BacklinkEntry {
  slug: string
  title: string
  dateIso: string
  category: string
  collectionTitle: string
  sameCollection: boolean
}

export interface RelatedPostEntry {
  slug: string
  title: string
  dateIso: string
  category: string
  description: string
  sharedTags: string[]
  score: number
}

interface KnowledgeGraph {
  posts: Post[]
  postBySlug: Map<string, Post>
  postById: Map<string, Post>
  collectionByPostId: Map<string, { slug: string, title: string }>
  inboundSlugs: Map<string, string[]>
  outboundSet: Map<string, Set<string>>
  tagIdf: Map<string, number>
  minTimeMs: number
  timeSpanMs: number
}

function stripFencedCode(body: string): string {
  const lines = body.split(/\r?\n/)
  let fenceChar = ''
  let fenceLen = 0
  return lines.map((line) => {
    const trimmed = line.trimStart()
    const match = trimmed.match(/^(`{3,}|~{3,})/)
    if (match) {
      const marker = match[1]
      if (!fenceChar) {
        fenceChar = marker[0]
        fenceLen = marker.length
        return ''
      }
      if (marker[0] === fenceChar && marker.length >= fenceLen && trimmed.slice(marker.length).trim() === '') {
        fenceChar = ''
        fenceLen = 0
        return ''
      }
    }
    return fenceChar
      ? ''
      : line
  }).join('\n')
}

function extractInternalPostSlugs(body: string): string[] {
  const clean = stripFencedCode(body)
  const found = new Set<string>()
  const patterns = [
    /\]\(\/posts\/([^/?#)\s]+)/g,
    /<a\b[^>]*\shref=["']\/posts\/([^/?#"']+)/gi,
  ]

  for (const re of patterns) {
    for (const match of clean.matchAll(re)) {
      try {
        const slug = decodeURIComponent(match[1]).replace(/\/$/, '')
        if (slug) {
          found.add(slug)
        }
      }
      catch {}
    }
  }

  return Array.from(found)
}

async function _buildKnowledgeGraph(): Promise<KnowledgeGraph> {
  const [posts, collections] = await Promise.all([
    getPosts(),
    getCollections(),
  ])

  const postBySlug = new Map<string, Post>()
  const postById = new Map<string, Post>()
  const collectionByPostId = new Map<string, { slug: string, title: string }>()
  const tagDf = new Map<string, number>()

  for (const col of collections) {
    for (const post of col.posts) {
      if (!collectionByPostId.has(post.id)) {
        collectionByPostId.set(post.id, { slug: col.slug, title: col.title })
      }
    }
  }

  let minTimeMs = Infinity
  let maxTimeMs = -Infinity

  for (const post of posts) {
    const slug = post.data.abbrlink || post.id
    postBySlug.set(slug, post)
    postById.set(post.id.toLowerCase(), post)

    const ms = post.data.published.valueOf()
    if (ms < minTimeMs) {
      minTimeMs = ms
    }
    if (ms > maxTimeMs) {
      maxTimeMs = ms
    }

    const uniqueTags = new Set(post.data.tags ?? [])
    for (const tg of uniqueTags) {
      tagDf.set(tg, (tagDf.get(tg) ?? 0) + 1)
    }
  }

  const total = posts.length
  const tagIdf = new Map<string, number>()
  for (const [tg, df] of tagDf.entries()) {
    tagIdf.set(tg, Math.log((total + 1) / (df + 1)) + 1)
  }

  const inboundSlugs = new Map<string, string[]>()
  const outboundSet = new Map<string, Set<string>>()

  for (const post of posts) {
    const srcSlug = post.data.abbrlink || post.id
    const body = post.body ?? ''
    if (!body.includes('/posts/')) {
      continue
    }
    const targets = extractInternalPostSlugs(body)
    const validTargets = new Set<string>()
    for (const targetSlug of targets) {
      if (targetSlug === srcSlug || !postBySlug.has(targetSlug)) {
        continue
      }
      validTargets.add(targetSlug)
      let list = inboundSlugs.get(targetSlug)
      if (!list) {
        list = []
        inboundSlugs.set(targetSlug, list)
      }
      list.push(srcSlug)
    }
    if (validTargets.size > 0) {
      outboundSet.set(srcSlug, validTargets)
    }
  }

  return {
    posts,
    postBySlug,
    postById,
    collectionByPostId,
    inboundSlugs,
    outboundSet,
    tagIdf,
    minTimeMs: Number.isFinite(minTimeMs)
      ? minTimeMs
      : 0,
    timeSpanMs: Math.max(1, maxTimeMs - minTimeMs),
  }
}

const getKnowledgeGraph = memoize(_buildKnowledgeGraph)

/**
 * Return all posts that link to `targetSlug`, prioritizing cross-collection & standalone citations.
 */
export async function getPostBacklinks(
  targetSlug: string,
  excludeSlugs?: ReadonlySet<string>,
): Promise<BacklinkEntry[]> {
  const graph = await getKnowledgeGraph()
  const targetPost = graph.postBySlug.get(targetSlug)
  const targetColSlug = targetPost
    ? (graph.collectionByPostId.get(targetPost.id)?.slug ?? '')
    : ''
  const rawSources = graph.inboundSlugs.get(targetSlug) ?? []

  const entries: BacklinkEntry[] = []
  for (const srcSlug of rawSources) {
    if (excludeSlugs?.has(srcSlug)) {
      continue
    }
    const srcPost = graph.postBySlug.get(srcSlug)
    if (!srcPost) {
      continue
    }
    const srcCol = graph.collectionByPostId.get(srcPost.id)
    const sameCollection = Boolean(targetColSlug && srcCol?.slug === targetColSlug)
    entries.push({
      slug: srcSlug,
      title: srcPost.data.title,
      dateIso: formatUtcIsoDate(srcPost.data.published),
      category: srcPost.data.category ?? '',
      collectionTitle: srcCol?.title ?? '',
      sameCollection,
    })
  }

  // Cross-collection / standalone backlinks surface first (higher discovery value),
  // ordered newest-first within each tier.
  entries.sort((a, b) =>
    Number(a.sameCollection) - Number(b.sameCollection)
    || b.dateIso.localeCompare(a.dateIso),
  )

  return entries
}

/**
 * Recommend related posts using IDF-weighted tag overlap (divergent tags weigh more
 * than broad core anchors), direct link edges, and gentle category/recency tie-breakers.
 */
export async function getRelatedPosts(
  postId: string,
  options: { limit?: number, excludeSlugs?: ReadonlySet<string> } = {},
): Promise<RelatedPostEntry[]> {
  const { limit = 4, excludeSlugs } = options
  const graph = await getKnowledgeGraph()
  const current = graph.postById.get(postId.toLowerCase())
  if (!current) {
    return []
  }

  const currentSlug = current.data.abbrlink || current.id
  const currentTags = new Set(current.data.tags ?? [])
  const currentCategory = current.data.category ?? ''
  const currentOutbound = graph.outboundSet.get(currentSlug)
  const currentInbound = new Set(graph.inboundSlugs.get(currentSlug) ?? [])

  const scored: RelatedPostEntry[] = []

  for (const candidate of graph.posts) {
    const candSlug = candidate.data.abbrlink || candidate.id
    if (candSlug === currentSlug || excludeSlugs?.has(candSlug)) {
      continue
    }

    let tagScore = 0
    const shared: { tag: string, weight: number }[] = []

    for (const tg of candidate.data.tags ?? []) {
      if (!currentTags.has(tg)) {
        continue
      }
      const idf = graph.tagIdf.get(tg) ?? 1
      const weight = isCoreTag(tg)
        ? idf
        : idf * 1.25
      tagScore += weight
      shared.push({ tag: tg, weight })
    }

    const hasDirectLink = Boolean(currentOutbound?.has(candSlug) || currentInbound.has(candSlug))
    if (tagScore === 0 && !hasDirectLink) {
      continue
    }

    let score = tagScore
    if (hasDirectLink) {
      score += 2.5
    }
    if (currentCategory && candidate.data.category === currentCategory) {
      score += 0.35
    }
    const recency = (candidate.data.published.valueOf() - graph.minTimeMs) / graph.timeSpanMs
    score += 0.05 * recency

    shared.sort((a, b) => b.weight - a.weight)

    scored.push({
      slug: candSlug,
      title: candidate.data.title,
      dateIso: formatUtcIsoDate(candidate.data.published),
      category: candidate.data.category ?? '',
      description: candidate.data.description,
      sharedTags: shared.slice(0, 2).map(s => s.tag),
      score,
    })
  }

  scored.sort((a, b) => b.score - a.score || b.dateIso.localeCompare(a.dateIso))
  return scored.slice(0, limit)
}
