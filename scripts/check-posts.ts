/**
 * Content integrity checker for blog posts and collections.
 * Usage:
 *   pnpm check:posts
 *   pnpm check:posts --strict    (also fail on warnings)
 *   pnpm check:posts --orphans   (also scan public/assets/ for unreferenced files)
 */

import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, extname, join, relative } from 'node:path'
import process from 'node:process'
import fg from 'fast-glob'
import {
  getTagAliasHint,
  hasInvalidTagChars,
  isCoreTag,
  isDisallowedFormatTag,
  isValidCategory,
  normalizeTagKey,
  POST_CATEGORIES,
} from '../src/taxonomy'

interface Issue {
  level: 'error' | 'warn'
  file: string
  line?: number
  rule: string
  message: string
}

interface ParsedPost {
  file: string
  id: string
  abbrlink: string
  description: string
  category: string
  tags: string[]
  body: string
  bodyStartLine: number
}

const NON_WEBP_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif'])
const PUNCT_RE = /[\p{P}\p{S}]/u
const WORD_OR_CJK_RE = /[\p{L}\p{N}]/u

function splitFrontmatter(raw: string): { frontmatter: string, body: string, bodyStartLine: number } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!match) {
    return { frontmatter: '', body: raw, bodyStartLine: 1 }
  }
  const fmLines = match[1].split(/\r?\n/).length
  return {
    frontmatter: match[1],
    body: match[2],
    bodyStartLine: fmLines + 3,
  }
}

function stripQuotes(value: string): string {
  return value.trim().replace(/^['"]|['"]$/g, '')
}

function parseTags(frontmatter: string): string[] {
  const lines = frontmatter.split(/\r?\n/)
  const tagsIndex = lines.findIndex(line => /^tags\s*:/.test(line))
  if (tagsIndex === -1) {
    return []
  }

  const inlinePart = lines[tagsIndex].replace(/^tags\s*:/, '').trim()
  if (inlinePart.startsWith('[') && inlinePart.endsWith(']')) {
    return inlinePart
      .slice(1, -1)
      .split(',')
      .map(stripQuotes)
      .filter(Boolean)
  }

  const tags: string[] = []
  for (let i = tagsIndex + 1; i < lines.length; i++) {
    const line = lines[i]
    const itemMatch = line.match(/^[ \t]*-[ \t]+(\S.*)$/)
    if (!itemMatch) {
      break
    }
    const tag = stripQuotes(itemMatch[1])
    if (tag) {
      tags.push(tag)
    }
  }
  return tags
}

function parseScalar(frontmatter: string, key: string): string {
  const prefix = `${key}:`
  for (const line of frontmatter.split(/\r?\n/)) {
    if (line.startsWith(prefix)) {
      return stripQuotes(line.slice(prefix.length))
    }
  }
  return ''
}

// Replace fenced code blocks and inline code spans with spaces while preserving line numbers
function stripCodePreservingLines(body: string): string {
  const lines = body.split(/\r?\n/)
  let fenceChar = ''
  let fenceLen = 0

  return lines.map((line) => {
    const trimmed = line.trimStart()
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/)
    if (fenceMatch) {
      const marker = fenceMatch[1]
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
    if (fenceChar) {
      return ''
    }
    // Strip inline code spans (`...`) and display math (`$$...$$`) on this line
    return line
      .replace(/`+[^`]*`+/g, m => ' '.repeat(m.length))
      .replace(/\$\$[^$]*\$\$/g, m => ' '.repeat(m.length))
  }).join('\n')
}

// Check paired `**inner**` spans against CommonMark left/right-flanking rules:
// - Opening `**` fails left-flanking iff preceded by word/CJK AND followed by punctuation.
// - Closing `**` fails right-flanking iff preceded by punctuation AND followed by word/CJK.
function findBrokenBoldSpans(line: string): string[] {
  const prose = line.replace(/\]\([^)]*\)/g, ']()')
  const broken: string[] = []
  const pairRe = /(?<!\*)\*\*([^*\n]+)\*\*(?!\*)/g

  for (const match of prose.matchAll(pairRe)) {
    const full = match[0]
    const inner = match[1]
    if (!inner || /^\s|\s$/.test(inner)) {
      continue
    }

    const start = match.index ?? 0
    const end = start + full.length
    const beforeOpen = start > 0
      ? prose[start - 1]
      : ''
    const afterOpen = inner[0]
    const beforeClose = inner[inner.length - 1]
    const afterClose = end < prose.length
      ? prose[end]
      : ''

    const openBroken = Boolean(beforeOpen && WORD_OR_CJK_RE.test(beforeOpen) && PUNCT_RE.test(afterOpen))
    const closeBroken = Boolean(afterClose && WORD_OR_CJK_RE.test(afterClose) && PUNCT_RE.test(beforeClose))

    if (openBroken || closeBroken) {
      broken.push(full)
    }
  }

  return broken
}

async function main() {
  const strict = process.argv.includes('--strict')
  const checkOrphans = process.argv.includes('--orphans')
  const [postFiles, collectionFiles] = await Promise.all([
    fg('src/content/posts/**/*.md'),
    fg('src/content/collections/**/*.md'),
  ])

  const posts: ParsedPost[] = []
  const validPostSlugs = new Set<string>()
  const validCollectionSlugs = new Set<string>()
  const tagCounts = new Map<string, { count: number, files: string[] }>()

  for (const file of collectionFiles) {
    validCollectionSlugs.add(basename(file, '.md').toLowerCase())
  }

  for (const file of postFiles) {
    const raw = await readFile(file, 'utf8')
    const { frontmatter, body, bodyStartLine } = splitFrontmatter(raw)
    const id = basename(file, '.md').toLowerCase()
    const abbrlink = parseScalar(frontmatter, 'abbrlink')
    const description = parseScalar(frontmatter, 'description')
    const category = parseScalar(frontmatter, 'category')
    const tags = parseTags(frontmatter)

    validPostSlugs.add(abbrlink || id)
    for (const tag of tags) {
      const entry = tagCounts.get(tag) ?? { count: 0, files: [] }
      entry.count++
      entry.files.push(file)
      tagCounts.set(tag, entry)
    }

    posts.push({
      file,
      id,
      abbrlink,
      description,
      category,
      tags,
      body,
      bodyStartLine,
    })
  }

  const issues: Issue[] = []

  // 0. Hybrid taxonomy & frontmatter description checks
  for (const post of posts) {
    if (!post.description) {
      issues.push({
        level: 'error',
        file: post.file,
        rule: 'missing-description',
        message: 'Missing required frontmatter "description" (1-300 chars)',
      })
    }
    else if (post.description.length > 300) {
      issues.push({
        level: 'error',
        file: post.file,
        rule: 'description-too-long',
        message: `Frontmatter "description" is ${post.description.length} chars (schema cap is 300)`,
      })
    }

    if (!post.category) {
      issues.push({
        level: 'error',
        file: post.file,
        rule: 'missing-category',
        message: `Missing required frontmatter "category" (expected one of: ${POST_CATEGORIES.join(', ')})`,
      })
    }
    else if (!isValidCategory(post.category)) {
      issues.push({
        level: 'error',
        file: post.file,
        rule: 'invalid-category',
        message: `Invalid category "${post.category}" (expected one of: ${POST_CATEGORIES.join(', ')})`,
      })
    }

    if (post.tags.length === 0) {
      issues.push({
        level: 'error',
        file: post.file,
        rule: 'empty-tags',
        message: 'Post has no tags — assign at least 1 tag (recommended: 1-2 core anchors + 1-3 specific tags)',
      })
    }
    else {
      const seen = new Set<string>()
      for (const tag of post.tags) {
        if (seen.has(tag)) {
          issues.push({
            level: 'warn',
            file: post.file,
            rule: 'duplicate-tag',
            message: `Duplicate tag "${tag}" in frontmatter`,
          })
        }
        seen.add(tag)

        if (hasInvalidTagChars(tag)) {
          issues.push({
            level: 'error',
            file: post.file,
            rule: 'invalid-tag-chars',
            message: `Tag "${tag}" contains URL/path-reserved characters (/ \\ ? #) that break /tags/[tag]/ routing`,
          })
        }

        if (isDisallowedFormatTag(tag)) {
          issues.push({
            level: 'error',
            file: post.file,
            rule: 'format-in-tags',
            message: `Tag "${tag}" is a content-format label — move it to "category" (or "collection") instead of "tags"`,
          })
        }

        const aliasHint = getTagAliasHint(tag)
        if (aliasHint) {
          issues.push({
            level: 'warn',
            file: post.file,
            rule: 'tag-alias-hint',
            message: `Tag "${tag}" has a preferred canonical spelling "${aliasHint}"`,
          })
        }
      }

      if (post.tags.length > 6) {
        issues.push({
          level: 'warn',
          file: post.file,
          rule: 'too-many-tags',
          message: `Post has ${post.tags.length} tags (${post.tags.join(', ')}) — aim for 2-5 focused tags`,
        })
      }
    }
  }

  // Check posts & collections bodies
  const docsToScan: { file: string, body: string, bodyStartLine: number }[] = [...posts]
  for (const file of collectionFiles) {
    const raw = await readFile(file, 'utf8')
    const { body, bodyStartLine } = splitFrontmatter(raw)
    docsToScan.push({ file, body, bodyStartLine })
  }

  for (const doc of docsToScan) {
    const clean = stripCodePreservingLines(doc.body)
    const lines = clean.split('\n')

    lines.forEach((line, idx) => {
      const lineNo = doc.bodyStartLine + idx

      // 1. Leaked format-posts placeholder
      if (/ACURLHOLD\d+ENDHOLD/.test(line)) {
        issues.push({
          level: 'error',
          file: doc.file,
          line: lineNo,
          rule: 'leaked-placeholder',
          message: 'Found leaked ACURLHOLD URL placeholder',
        })
      }

      // 1b. Body H1 heading (frontmatter title already renders as page <h1>)
      if (/^#\s+\S/.test(line)) {
        issues.push({
          level: 'warn',
          file: doc.file,
          line: lineNo,
          rule: 'body-h1',
          message: 'Avoid top-level H1 (#) in post body — use H2 (##) or lower',
        })
      }

      // 2. Internal markdown links & images + HTML img/a references
      const urlMatches: { isImage: boolean, url: string }[] = []
      for (const m of line.matchAll(/(!?)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        urlMatches.push({
          isImage: m[1] === '!',
          url: m[2],
        })
      }
      for (const m of line.matchAll(/<img\b[^>]*\ssrc=["']([^"']+)["']/gi)) {
        urlMatches.push({
          isImage: true,
          url: m[1],
        })
      }
      for (const m of line.matchAll(/<a\b[^>]*\shref=["']([^"']+)["']/gi)) {
        urlMatches.push({
          isImage: false,
          url: m[1],
        })
      }

      for (const { isImage, url } of urlMatches) {
        if (!url.startsWith('/') || url.startsWith('//')) {
          continue
        }
        const cleanPath = url.split(/[?#]/)[0]
        let decodedPath: string
        try {
          decodedPath = decodeURIComponent(cleanPath)
        }
        catch {
          issues.push({
            level: 'error',
            file: doc.file,
            line: lineNo,
            rule: 'malformed-url',
            message: `Malformed percent-encoding in internal URL: ${url}`,
          })
          continue
        }

        if (decodedPath.startsWith('/posts/')) {
          const slug = decodedPath.slice('/posts/'.length).replace(/\/$/, '')
          if (slug && !validPostSlugs.has(slug)) {
            issues.push({
              level: 'error',
              file: doc.file,
              line: lineNo,
              rule: 'broken-post-link',
              message: `Post link target not found: ${cleanPath}`,
            })
          }
        }
        else if (decodedPath.startsWith('/collections/')) {
          const slug = decodedPath.slice('/collections/'.length).replace(/\/$/, '').toLowerCase()
          if (slug && !validCollectionSlugs.has(slug)) {
            issues.push({
              level: 'error',
              file: doc.file,
              line: lineNo,
              rule: 'broken-collection-link',
              message: `Collection link target not found: ${cleanPath}`,
            })
          }
        }
        else if (decodedPath.startsWith('/tags/')) {
          const tag = decodedPath.slice('/tags/'.length).replace(/\/$/, '')
          if (tag && (!isCoreTag(tag) || !tagCounts.has(tag))) {
            issues.push({
              level: 'error',
              file: doc.file,
              line: lineNo,
              rule: 'broken-tag-link',
              message: `Tag hub page not found (only core topics have /tags/[tag]/ pages; use /search/?tag=... for divergent tags): ${cleanPath}`,
            })
          }
        }
        else if (decodedPath.startsWith('/assets/') || isImage) {
          const localPath = join('public', decodedPath.replace(/^\/+/, ''))
          if (!existsSync(localPath)) {
            issues.push({
              level: 'error',
              file: doc.file,
              line: lineNo,
              rule: 'missing-asset',
              message: `Local asset not found: ${cleanPath}`,
            })
          }
          else if (isImage && !decodedPath.startsWith('/icons/')) {
            const ext = extname(decodedPath).toLowerCase()
            if (NON_WEBP_IMAGE_EXTS.has(ext)) {
              issues.push({
                level: 'warn',
                file: doc.file,
                line: lineNo,
                rule: 'non-webp-image',
                message: `Non-WebP image referenced (${ext}): ${cleanPath}`,
              })
            }
          }
        }
      }

      // 3. CommonMark CJK bold flanking traps
      if (line.includes('**')) {
        for (const span of findBrokenBoldSpans(line)) {
          issues.push({
            level: 'warn',
            file: doc.file,
            line: lineNo,
            rule: 'cjk-bold-flanking',
            message: `Broken CommonMark bold near punctuation: ${span}`,
          })
        }
      }
    })
  }

  // 4. Cross-corpus case/spacing conflict detection (allows open divergent & 1-post tags,
  // while catching accidental fragmentation like "Claude Code" vs "claude-code")
  const normalizedGroups = new Map<string, { tag: string, count: number, files: string[] }[]>()
  for (const [tag, info] of tagCounts.entries()) {
    const key = normalizeTagKey(tag)
    if (!key) {
      continue
    }
    const group = normalizedGroups.get(key) ?? []
    group.push({ tag, count: info.count, files: info.files })
    normalizedGroups.set(key, group)
  }

  for (const variants of normalizedGroups.values()) {
    if (variants.length < 2) {
      continue
    }
    variants.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'))
    const dominant = variants[0]
    for (const minor of variants.slice(1)) {
      for (const file of minor.files) {
        issues.push({
          level: 'warn',
          file,
          rule: 'tag-case-conflict',
          message: `Tag "${minor.tag}" (${minor.count}) conflicts in casing/spacing with "${dominant.tag}" (${dominant.count})`,
        })
      }
    }
  }

  // 5. Optional orphaned local asset scan (--orphans)
  if (checkOrphans) {
    const [assetFiles, refFiles] = await Promise.all([
      fg('public/assets/**/*', { onlyFiles: true }),
      fg([
        'src/content/**/*.md',
        'src/pages/**/*.{astro,ts}',
        'src/components/**/*.{astro,ts}',
        'src/config.ts',
      ]),
    ])
    const corpus = (await Promise.all(refFiles.map(f => readFile(f, 'utf8')))).join('\n')
    for (const asset of assetFiles) {
      const webPath = `/${relative('public', asset).replace(/\\/g, '/')}`
      const encoded = encodeURI(webPath)
      if (!corpus.includes(webPath) && !corpus.includes(encoded)) {
        issues.push({
          level: 'warn',
          file: asset,
          rule: 'orphan-asset',
          message: `Unreferenced local asset: ${webPath}`,
        })
      }
    }
  }

  const errors = issues.filter(i => i.level === 'error')
  const warnings = issues.filter(i => i.level === 'warn')

  for (const issue of issues) {
    const loc = issue.line
      ? `${issue.file}:${issue.line}`
      : issue.file
    const prefix = issue.level === 'error'
      ? '❌'
      : '⚠️'
    console.log(`${prefix} [${issue.rule}] ${loc} — ${issue.message}`)
  }

  console.log(`\nChecked ${posts.length} posts and ${collectionFiles.length} collections: ${errors.length} error(s), ${warnings.length} warning(s).`)

  if (errors.length > 0 || (strict && warnings.length > 0)) {
    process.exit(1)
  }
}

main().catch((error) => {
  console.error('❌ Content check failed:', error)
  process.exit(1)
})
