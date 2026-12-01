import type { CollectionEntry } from 'astro:content'

type ExcerptScene = 'list' | 'meta' | 'og' | 'feed'

// OG card description length limit (CJK)
const OG_EXCERPT_LENGTH = 70

function truncateForOg(text: string): string {
  const cleanText = text
    .replace(/\s+/g, ' ')
    .replace(/([。？！："」』])\s+/g, '$1')
    .trim()

  if (cleanText.length <= OG_EXCERPT_LENGTH) {
    return cleanText
  }

  const excerpt = cleanText.slice(0, OG_EXCERPT_LENGTH).trim()
  return `${excerpt.replace(/\p{P}+$/u, '')}...`
}

// Returns the post description, truncated for OG cards
export function getPostDescription(
  post: CollectionEntry<'posts'>,
  scene: ExcerptScene,
): string {
  return scene === 'og'
    ? truncateForOg(post.data.description)
    : post.data.description
}
