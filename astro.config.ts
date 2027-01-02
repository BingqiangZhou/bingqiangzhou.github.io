import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { unified } from '@astrojs/markdown-remark'
import sitemap from '@astrojs/sitemap'
import pagefind from 'astro-pagefind'
import { defineConfig } from 'astro/config'
import rehypeKatex from 'rehype-katex'
import rehypeMermaid from 'rehype-mermaid'
import rehypeSlug from 'rehype-slug'
import remarkDirective from 'remark-directive'
import remarkMath from 'remark-math'
import UnoCSS from 'unocss/astro'
import { base, themeConfig } from './src/config'
import { rehypeCodeCopyButton } from './src/plugins/rehype-code-copy-button.mjs'
import { rehypeExternalLinks } from './src/plugins/rehype-external-links.mjs'
import { rehypeHeadingAnchor } from './src/plugins/rehype-heading-anchor.mjs'
import { rehypeImageProcessor } from './src/plugins/rehype-image-processor.mjs'
import { rehypeKatexCjkWarning } from './src/plugins/rehype-katex-cjk-warning.mjs'
import { rehypeTableWrapper } from './src/plugins/rehype-table-wrapper.mjs'
import { remarkContainerDirectives } from './src/plugins/remark-container-directives.mjs'
import { remarkReadingTime } from './src/plugins/remark-reading-time.mjs'
import { remarkTextDirectives } from './src/plugins/remark-text-directives.mjs'
import { isCoreTag, MIN_INDEXED_TAG_POSTS } from './src/taxonomy'
import { ui } from './src/ui'

const { url: site } = themeConfig.site

// Collect non-core thin tag pages (< MIN_INDEXED_TAG_POSTS) so sitemap excludes
// the exact same pages marked `noindex, follow` in src/pages/tags/[tag].astro.
function getThinTagSet(): Set<string> {
  const counts = new Map<string, number>()
  const postsDir = join(process.cwd(), 'src', 'content', 'posts')
  const stripQuotes = (v: string) => v.trim().replace(/^['"]|['"]$/g, '')
  const scan = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        scan(full)
        continue
      }
      if (!entry.name.endsWith('.md')) {
        continue
      }
      const raw = readFileSync(full, 'utf8')
      const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]
      if (!fm || /^draft\s*:\s*true\b/m.test(fm)) {
        continue
      }
      const lines = fm.split(/\r?\n/)
      const idx = lines.findIndex(l => /^tags\s*:/.test(l))
      if (idx === -1) {
        continue
      }
      const inline = lines[idx].replace(/^tags\s*:/, '').trim()
      const tags: string[] = []
      if (inline.startsWith('[') && inline.endsWith(']')) {
        tags.push(...inline.slice(1, -1).split(',').map(stripQuotes).filter(Boolean))
      }
      else {
        for (let i = idx + 1; i < lines.length; i++) {
          const m = lines[i].match(/^[ \t]*-[ \t]+(\S.*)$/)
          if (!m) {
            break
          }
          tags.push(stripQuotes(m[1]))
        }
      }
      for (const tg of tags) {
        counts.set(tg, (counts.get(tg) ?? 0) + 1)
      }
    }
  }
  scan(postsDir)
  const thin = new Set<string>()
  for (const [tg, cnt] of counts) {
    if (!isCoreTag(tg) && cnt < MIN_INDEXED_TAG_POSTS) {
      thin.add(tg)
    }
  }
  return thin
}

const thinTagSet = getThinTagSet()
let isProdBuild = false

// Vite reserves BASE_URL for the site base path; a machine-level BASE_URL env
// var (e.g. an API endpoint) leaks into import.meta.env.BASE_URL and breaks
// pagefind's bundle path on local builds — scrub it before Vite reads env.
delete process.env.BASE_URL

export default defineConfig({
  site,
  base,
  trailingSlash: 'always', // Not recommended to change
  // Tag index merged into the search page (individual /tags/[tag]/ pages remain)
  redirects: {
    '/tags/': `${base}/search/`,
  },
  // Astro 7 defaults to 'jsx' mode which collapses whitespace between inline
  // elements — keep legacy whitespace handling for CJK typography
  compressHTML: true,
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover', // hover, tap, viewport, load
  },
  integrations: [
    UnoCSS({
      injectReset: true,
    }),
    sitemap({
      filter: (page) => {
        const pathname = new URL(page).pathname
        const rel = base && pathname.startsWith(base)
          ? pathname.slice(base.length)
          : pathname
        if (rel === '/search/' || rel === '/search') {
          return false
        }
        if (rel.startsWith('/tags/')) {
          const rawTag = rel.slice('/tags/'.length).replace(/\/$/, '')
          try {
            const decoded = decodeURIComponent(rawTag)
            if (thinTagSet.has(decoded)) {
              return false
            }
          }
          catch {}
        }
        return true
      },
    }),
    pagefind(),
  ],
  markdown: {
    processor: unified({
      remarkPlugins: [
        remarkDirective,
        remarkTextDirectives,
        remarkMath,
        remarkContainerDirectives,
        remarkReadingTime,
      ],
      rehypePlugins: [
        rehypeKatex,
        rehypeKatexCjkWarning,
        [
          rehypeMermaid,
          { strategy: 'pre-mermaid' },
        ],
        rehypeSlug,
        rehypeHeadingAnchor,
        [
          rehypeImageProcessor,
          { base },
        ],
        [
          rehypeExternalLinks,
          { site },
        ],
        rehypeTableWrapper,
        rehypeCodeCopyButton,
      ],
    }),
    syntaxHighlight: {
      type: 'shiki',
      excludeLangs: ['mermaid'],
    },
    shikiConfig: {
      // Available themes: https://shiki.style/themes
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
    },
  },
  vite: {
    plugins: [
      {
        name: 'optimize-font-css',
        configResolved(config) {
          isProdBuild = config.command === 'build'
        },
        transform(code, id) {
          if (!id.split('?')[0].endsWith('src/styles/font.css')) {
            return null
          }

          let css = code.replace(/url\(\s*(['"]?)\/fonts\//g, `url($1${base}/fonts/`)

          const parseRanges = (rangeStr: string): [number, number][] =>
            rangeStr.split(',').map((part) => {
              const [start, end] = part.trim().replace(/^U\+/i, '').split('-')
              const a = Number.parseInt(start, 16)
              const b = end
                ? Number.parseInt(end, 16)
                : a
              return [a, b]
            })
          const inRanges = (cp: number, ranges: [number, number][]) =>
            ranges.some(([a, b]) => cp >= a && cp <= b)

          // In sans mode, keep only EarlySummer-Subset (+ any uncovered UI title/navbar
          // split chunks); prune STIX roman (otherwise triggered by <hr> and footnote
          // backrefs) and unused EarlySummer splits while keeping serif mode and
          // template title customization working out of the box.
          if (themeConfig.global.fontStyle !== 'serif') {
            css = css.replace(/@font-face\s*\{[^}]*font-family:\s*"STIX";[^}]*\}\r?\n?/g, '')

            const subsetMatch = css.match(/@font-face\s*\{[^}]*font-family:\s*"EarlySummer-Subset"[^}]*unicode-range:\s*(\S[^;]*);[^}]*\}/)
            const subsetRanges = subsetMatch
              ? parseRanges(subsetMatch[1])
              : []

            const uiText = `${themeConfig.site.title}${ui.posts}${ui.collections}${ui.search}${ui.about}`
            const uncoveredCodePoints = [
              ...new Set(uiText),
            ]
              .map(ch => ch.codePointAt(0)!)
              .filter(cp => cp > 0x7F && !inRanges(cp, subsetRanges))

            css = css.replace(/@font-face\s*\{[^}]*font-family:\s*"EarlySummer"[^}]*\}\r?\n?/g, (block) => {
              if (uncoveredCodePoints.length === 0) {
                return ''
              }
              const rangeMatch = block.match(/unicode-range:\s*([^;]+)/)
              if (!rangeMatch) {
                return ''
              }
              const blockRanges = parseRanges(rangeMatch[1])
              return uncoveredCodePoints.some(cp => inRanges(cp, blockRanges))
                ? block
                : ''
            })
          }
          else if (isProdBuild) {
            // In serif production builds, scan all site content & UI source files once
            // and drop EarlySummer @font-face chunks that contain zero used code points
            // (e.g. Japanese kana & rare kanji splits), keeping dev HMR untouched.
            const usedCodePoints = new Set<number>()
            const scanDir = (dir: string) => {
              for (const entry of readdirSync(dir, { withFileTypes: true })) {
                const full = join(dir, entry.name)
                if (entry.isDirectory()) {
                  if (entry.name !== 'assets') {
                    scanDir(full)
                  }
                }
                else if (/\.(?:md|ts|astro)$/.test(entry.name)) {
                  const text = readFileSync(full, 'utf8')
                  for (const ch of text) {
                    const cp = ch.codePointAt(0)!
                    if (cp > 0x7F) {
                      usedCodePoints.add(cp)
                    }
                  }
                }
              }
            }
            scanDir(join(process.cwd(), 'src'))

            css = css.replace(/@font-face\s*\{[^}]*font-family:\s*"EarlySummer"[^}]*\}\r?\n?/g, (block) => {
              const rangeMatch = block.match(/unicode-range:\s*([^;]+)/)
              if (!rangeMatch) {
                return block
              }
              const blockRanges = parseRanges(rangeMatch[1])
              for (const [a, b] of blockRanges) {
                for (let cp = a; cp <= b; cp++) {
                  if (usedCodePoints.has(cp)) {
                    return block
                  }
                }
              }
              return ''
            })
          }

          return css
        },
      },
      {
        name: 'check-chunk-size',
        apply: 'build',
        generateBundle(_options, bundle) {
          if (this.environment.config.consumer !== 'client') {
            return
          }
          const limitKb = 700
          for (const [fileName, output] of Object.entries(bundle)) {
            if (output.type !== 'chunk' || /(?:^|\/)elk-[^/]+\.js$/.test(fileName)) {
              continue
            }
            const sizeKb = output.code.length / 1000
            if (sizeKb > limitKb) {
              this.warn(`Chunk "${fileName}" is ${sizeKb.toFixed(1)} kB (> ${limitKb} kB)`)
            }
          }
        },
      },
    ],
    build: {
      // Mermaid's lazy-loaded ELK layout chunk (~1.50 MB) is excluded above;
      // check-chunk-size enforces the 700 kB budget on all other client chunks
      chunkSizeWarningLimit: 1600,
    },
  },
  devToolbar: {
    enabled: false,
  },
})
