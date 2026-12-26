import { toString } from 'mdast-util-to-string'

const CJK_RE = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\uAC00-\uD7A3]/g
const LATIN_WORD_RE = /[A-Z0-9]+(?:['’-][A-Z0-9]+)*/gi
// Deep-reading pace: ~300 CJK chars/min, ~200 Latin words/min
const CJK_CHARS_PER_MIN = 300
const LATIN_WORDS_PER_MIN = 200

export function remarkReadingTime() {
  return (tree, { data }) => {
    const textOnPage = toString(tree)
    const cjkCount = (textOnPage.match(CJK_RE) ?? []).length
    const latinCount = (textOnPage.replace(CJK_RE, ' ').match(LATIN_WORD_RE) ?? []).length
    const minutes = cjkCount / CJK_CHARS_PER_MIN + latinCount / LATIN_WORDS_PER_MIN

    data.astro.frontmatter.minutes = Math.max(1, Math.round(minutes))
    data.astro.frontmatter.words = cjkCount + latinCount
  }
}
