export interface ParsedPostTitle {
  prefix: string | null
  text: string
}

const TITLE_PREFIX_RE = /^【([^】]+)】(.*)$/

/**
 * Split a `【分类】正文标题` post title into an optional category prefix and clean title text.
 * Titles without a leading `【...】` prefix fall back gracefully with `prefix: null`.
 */
export function splitPostTitle(title: string): ParsedPostTitle {
  const match = title.match(TITLE_PREFIX_RE)
  if (!match) {
    return {
      prefix: null,
      text: title,
    }
  }

  const prefix = match[1].trim()
  const text = match[2].trim()
  if (!prefix || !text) {
    return {
      prefix: null,
      text: title,
    }
  }

  return {
    prefix,
    text,
  }
}
