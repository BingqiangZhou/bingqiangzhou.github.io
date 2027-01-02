# AGENTS.md

Guidance for AI agents working in this repo. This is the **sole** instruction file —
project-specific facts future Claude Code agents would otherwise miss.

## What this repo is

Personal blog (Chinese-only content, single-language `zh-CN` site) built on **Astro 7** using a
customized fork of the **astro-theme-retypeset** theme. Static site deployed to GitHub Pages.
Package manager is **pnpm v10.33.0**; CI uses Node LTS (`lts/*`). Path alias `@/*` → `src/*`.

Upgraded to Astro 7 (2026-08-25). Migration notes: markdown plugins go through
`processor: unified({...})` from `@astrojs/markdown-remark` (the legacy
`markdown.remarkPlugins` form is deprecated); `compressHTML: true` is pinned explicitly to
keep v6 whitespace behavior for CJK typography; `astro.config.ts` scrubs any machine-level
`BASE_URL` env var (Vite-reserved — an API-endpoint value leaks into pagefind's bundle path
on local builds). katex stays on 0.16.x (rehype-katex@7 depends on katex ^0.16) and
typescript on 6.0.x (`@astrojs/check` peer is ^5 || ^6).

## Commands

```bash
pnpm dev            # astro check + dev server (dev runs typecheck first — type errors block it)
pnpm build          # astro check + build
pnpm preview        # preview production build locally
pnpm new-post <title-or-path>   # scaffold a post (supports --category / --tag / --collection)
pnpm format-posts   # fix CJK punctuation/spacing in all content files
pnpm check:posts    # audit controlled category/tags, internal links, local images, CJK bold traps (--strict)
pnpm lint           # ESLint (antfu config with Astro + UnoCSS)
pnpm lint:fix       # ESLint with auto-fix
```

Both `pnpm dev` and `pnpm build` run `astro check`, so type errors fail builds. A pre-commit hook
runs `eslint --fix` (via `lint-staged`) on `*.{js,mjs,ts,astro}`.

**Registry**: `registry.npmjs.org` is unreachable from the local machine (TCP connect timeout —
a bare `pnpm install` hangs for minutes and must be killed). Always pass the npmmirror registry
explicitly on local installs:

```bash
pnpm install --registry=https://registry.npmmirror.com
```

The flag leaves `pnpm-lock.yaml` clean (registry deps store only integrity hashes). CI
(`deploy.yml`) runs on GitHub runners where npmjs is reachable, so the workflow stays as-is.

## Architecture

### Core config chain

- `src/config.ts` — master config: site metadata, theme colors, SEO verification, footer.
- `src/taxonomy.ts` — single source of truth for controlled `category` (6 formats), recommended core topic anchors (`CORE_TAGS`, 14 broad topics with editorial descriptions), and anti-rot tag guardrails (`DISALLOWED_FORMAT_TAGS`, spelling hints), shared by schema, UI, `check-posts.ts`, and `new-post.ts`.
- `src/content.config.ts` — Zod schemas for content collections (`description` enforced `min(1).max(300)`, `category` enum required, `tags` non-empty).
- `astro.config.ts` — wires integrations + remark/rehype plugins.

### Key integrations

UnoCSS (Wind3 preset, dark/light theming via oklch), Pagefind (search), Sitemap.

### Markdown pipeline

- **remark**: math (`remark-math`), custom container (`:::note/tip/important/warning/caution`) and text-directive escape (`remark-text-directives`), reading time.
- **rehype**: KaTeX (`rehype-katex` + `rehype-katex-cjk-warning`), Mermaid, slug, image processing, external links, table wrapper (`rehype-table-wrapper`), code block wrapper (`rehype-code-block`).
- Syntax highlighting via Shiki (github-light/github-dark).

### Home scroll loading & view transitions

- `src/pages/index.astro` server-renders only the first 30 regular posts (`HOME_INITIAL` in
  `src/utils/home-feed.ts`). Remaining posts stream lazily in 30-post batches (`HOME_CHUNK = 30`)
  directly from the shared `/search-index.json` via `HomeInfiniteList.astro` (with loaded count &
  scroll position restored via `sessionStorage` and in-memory index cache on Back navigation).
- **Do not add `transition:name` to list items (`PostItem.astro` / `PostList.astro`) or post
  titles/dates**: Astro inlines one ~2 KB `<style>` block per named element (which previously
  bloated the home HTML to 1.6 MB), and bitmap morphing distorts multi-line CJK titles. Page
  navigations use a single crisp `160ms` `root` View Transition (`src/styles/transition.css`) so
  fixed desktop chrome stays motionless and article content renders immediately on frame 1.
- `prefetch.defaultStrategy` is `'hover'` (not `'viewport'`) to avoid prefetching dozens of
  posts while scrolling, complemented by a lightweight `pointerdown` prefetch listener in
  `src/layouts/Layout.astro` for quick clicks and touch taps.
- **Unified static site index & search engine**:
  - `src/pages/search-index.json.ts` serves a single dictionary-and-tuple static metadata index
    shared in-memory across homepage infinite scroll, homepage inline search fallback
    (`src/utils/home-search.ts`), the global icon-only calendar, and `/search/` infinite scroll &
    multi-facet filtering (Pagefind WASM loads on demand, one query per keyword search, via shared
    `src/utils/pagefind.ts`).
  - `src/utils/search-engine.ts` is the shared paged-results + IME-debounced input kernel used by
    both `home-search.ts` and `src/scripts/search-controller.ts`; don't re-duplicate pagination or
    card mapping in either controller.
  - The global calendar is lazy: `TimelineCalendar.astro` ships a ~0.7 KB click stub and
    dynamically imports `src/utils/calendar-panel.ts` (renderer + controller) on first open.
    Timeline DOM building (infinite scroll & date/month filter views) lives in
    `src/utils/timeline-feed.ts` (`appendTimelineEntries`).
  - `src/pages/search/index.astro` server-renders the first 12 posts (`SEARCH_PAGE_SIZE`) and a
    single responsive facet panel covering years, 6 categories, and the 14 `CORE_TAGS` (open
    divergent tags remain filterable via `/search/?tag=<tag>` URLs or card `#tag` clicks). When
    exactly one core tag is active the editorial `TAG_META_MAP` description shows in
    `#search-topic-intro`. There are **no `/tags/[tag]/` pages**: `getTagHref()` always returns
    `/search/?tag=<tag>`, and `astro.config.ts` `redirects` keep the 14 legacy `/tags/<core>/` URLs alive.
- **Knowledge graph & Agent-native distribution**:
  - `src/utils/knowledge-graph.ts` statically computes build-time inbound backlinks (from internal
    `/posts/<slug>/` references) and IDF-weighted related posts (0 KB client JS), rendered by
    `RelatedAndBacklinks.astro` on every post page.
  - `src/pages/llms.txt.ts` publishes `/llms.txt`, and `src/pages/posts/[slug].md.ts` publishes a
    clean raw Markdown twin at `/posts/<slug>.md` (linked via `<link rel="alternate" type="text/markdown">`).

### Single-language design

The theme's i18n system was **fully removed** on 2026-10-09 (`src/i18n/` deleted, `[...lang]`
routing flattened to plain `src/pages/` routes, `lang` frontmatter field dropped from all content
and schemas, UI strings inlined in `src/ui.ts`, `<html lang="zh-CN">` hardcoded in Layout.astro).
URLs are unchanged — zh was always the unprefixed default locale, so no redirects are needed.
`trailingSlash: 'always'` in `astro.config.ts` is deliberate ("Not recommended to change"). Don't
re-introduce locale plumbing.

## Where things live (source map)

- `src/pages/` — all pages (home, `search-index.json.ts`, `llms.txt.ts`, collections, posts + `posts/[slug].md.ts`, about, search, `rss.xml`)
- `src/content/collections/` — collection (合集) Markdown files (`<slug>.md` with `title`, `description`, `status`, `sort`, `numbered`, `startFromZero`, `pin`, plus optional body intro)
- `src/components/` — Astro components (`PostItem`, `PostList`, `PostMeta`, `PostDate`, `TimelineSection`, `Widgets`: `TimelineBar`/`TimelineCalendar`, `CollectionBar`, `SearchBar`/`Rail`, `TOC` (article outline only), `CollectionNav`, `RelatedAndBacklinks`, `BackToTopFloat`, `ImageZoom`, `MediaEmbed`, `SearchShortcut`, `HomeInfiniteList`)
- `src/plugins/` — custom remark/rehype plugins (`remark-container-directives`, `remark-text-directives`, `remark-reading-time`, `rehype-katex-cjk-warning`, `rehype-image-processor`, `rehype-external-links`, `rehype-table-wrapper`, `rehype-code-block`)
- `src/layouts/` — Head.astro (SEO/meta/OG/alternate Markdown), Layout.astro (main wrapper with `hasProse`/`hasMermaid` script gating)
- `src/utils/` — content querying (`content.ts`), collection aggregation & build-time validation (`collections.ts`), build-time backlinks & IDF related posts (`knowledge-graph.ts`), shared ink-spine card builder (`post-card.ts`), home feed & inline search (`home-feed.ts`, `home-search.ts`, `search-engine.ts`, `pagefind.ts`), timeline index/DOM (`timeline-feed.ts`) & lazy calendar (`calendar-panel.ts`), search static index (`search-index.ts`), shared scroll-spy & dialog focus UI helpers (`sticky-ui.ts`), page/tag URL helpers (`page.ts`)
- `scripts/` — `new-post.ts`, `format-posts.ts`, `optimize-images.ts`, `check-posts.ts` (supports `--strict` and `--orphans`)

## Content conventions

### Post files

Posts live in `src/content/posts/` as `.md` files. Schema is defined in `src/content.config.ts`.

- **Filename**: `CategoryPrefix-TopicPascalCase.md` — ASCII only, no spaces or CJK. Category
  prefixes: `LearningNotes-`, `ToolsAndResources-`, `ReadingNotes-`, `DailySummary-`,
  `DailyJungle-`, `PaperReading-`, `AIRealTest-`, `DailyLog-`, `Repost-`, `Narration-`.
- **`title`**: plain article title without any `【...】` category prefix (e.g.,
  `搭建github.io博客的总结（一）`).
- **Required frontmatter**: `title`, `published` (YYYY-MM-DD), `description`, `category`, `tags`.
  `description` is a one-line summary — target under 200 chars, schema-enforced hard cap 300 (chars,
  CJK or ASCII each count 1); plain text only, no Markdown links, no full chapter/episode listings.
- **Hybrid two-layer taxonomy** (canonical source: `src/taxonomy.ts`, audited by `pnpm check:posts`):
  - **`category`** (required, strictly controlled single-select format displayed in home/collection/search metadata — 6 values):
    `学习笔记`, `见闻纪要`, `工具评测`, `实践记录`, `日志随笔`, `优质转载`.
  - **`tags`** (required, open & divergent folksonomy — recommended **2–5 tags** per post, combining 1–2 core topic anchors with 1–3 concrete divergent tags):
    - **14 recommended core topic anchors (`CORE_TAGS`, pinned in search/tag rails with editorial descriptions)**:
      - AI 与智能体: `AI前沿`, `Agent`, `Agent Skill`, `AI编程`, `多模态AI`, `深度学习`
      - 创作、硬件与工程: `内容创作`, `效率工具`, `开发与运维`, `硬件与具身`, `Apple生态`
      - 商业、成长与语言: `财商与商业`, `个人成长`, `英语学习`
    - **Open divergent tags (uncontrolled, no need to register in `src/taxonomy.ts`)**: freely tag concrete products, tools, models, protocols, techniques, or niche concepts (e.g., `Claude Code`, `MCP`, `HyperFrames`, `Harness`, `芯片算力`, `具身智能`, `投资理财`); 1-post long-tail tags are welcome.
    - **Anti-rot guardrails**: never put content-format labels (`学习笔记`, `工具评测`, `读书笔记`, `工具分享`, `每日记录`, `优质转载`, etc.) into `tags` (`format-in-tags` error); prefer reusing existing site tag spellings before coining synonyms (`tag-case-conflict` / `tag-alias-hint` warn); favor concrete entities/tech terms when diverging and keep abstract broad concepts anchored to the 14 core topics.
- **Optional**: `updated`, `draft`, `pin` (0-99), `toc`, `abbrlink` (URL slug: lowercase
  alphanumeric + hyphens), `collection` (collection slug matching `src/content/collections/<slug>.md`, or
  collection title), `collectionOrder` (integer chapter order; omit to sort by `published` date). Dates
  use `YYYY-MM-DD`.
- **Body**: No H1 (`# title`) in the body — frontmatter `title` renders as the page `<h1>`. Start
  the body directly with text, blockquotes, or H2+.
- **URL**: post URLs use `abbrlink` if set, otherwise the file's `id` (filename without extension).
- **Images & Animations**: `public/assets/images/<year>/<yearmonthday>/`, **hybrid WebP format** —
  convert all new static images and animated GIFs to WebP before committing (or run `pnpm optimize-images`):
  - UI screenshots / diagrams / crisp text graphics: `sharp(file).rotate().webp({ lossless: true, effort: 6 })` (keep lossless when compact).
  - Photographs / AI-generated illustrations / already-lossy JPGs: `sharp(file).rotate().webp({ quality: 85, smartSubsample: true, effort: 6 })` (avoids 2x–6x lossless bloat while preserving high visual fidelity).
  - Animated GIFs: `ffmpeg -y -i input.gif -c:v libwebp_anim -lossless 1 -compression_level 6 -q:v 100 -loop 0 -an output.webp` (preserves all frames with zero pixel loss).
  - Videos (`.mp4`): H.264 CRF 26–28 with `-movflags +faststart` for immediate progressive streaming.
  - PNG only where tooling demands it (`public/icons/favicon.png`, `og-default.png`).

## Repo workflows — use the skills

Three canonical skills under `.claude/skills/` define the real workflows; prefer them over
improvising:

- **`add-blog-post`** — import an external Markdown note as a new blog post. Establishes the
  frontmatter schema, naming, title format, tag taxonomy, and body rules. Trigger phrases include
  "加入博客", "发布文章", "add post".
- **`repost-article`** — faithfully repost an external web article verbatim with attribution,
  downloading images locally into `public/assets/images/`. Produces a post tagged `优质转载`. Use this
  only for verbatim reposts, not for writing your own notes about a source.
- **`sync-theme-release`** — sync pure theme updates from `main` to the standalone template repo
  `BingqiangZhou/astro-retypeset-blog` via auto-managed gitignored cache `.cache/astro-retypeset-blog/`
  (zero-config across machines: auto-clones and auto-pulls on each run), update `CHANGELOG.md`, run
  build/lint/privacy checks, and push `main` + `vX.Y.Z` tag to trigger a GitHub Release. Trigger
  phrases include "同步主题", "更新主题分支", "发布主题新版本", "sync theme", "release theme".

All skills' descriptions are in Chinese. Follow the relevant skill rather than improvising.

## Branches & deployment

- The deploy workflow (`.github/workflows/deploy.yml`) triggers on **push to `main`** (also
  `workflow_dispatch`). Pushing to `main` publishes.
- The standalone template repository **`BingqiangZhou/astro-retypeset-blog`** holds the clean
  public blog theme without personal posts or images; `sync-theme-release` syncs theme updates to
  it on demand via `.cache/astro-retypeset-blog/` (gitignored) and triggers
  `.github/workflows/release-theme.yml` on `v*` tags to publish GitHub Releases.

## Notes

- `dist/` is build output; don't edit by hand.
- The DailyDigest-synced news/podcast collections were **fully removed** on 2026-10-08
  (`sync-digest` workflow + script, `src/content/{news,podcasts}/`, their pages/components and all
  code references). The external `BingqiangZhou/DailyDigest` repo may still generate digests; they
  are just no longer synced into this site. Don't re-introduce the sync pipeline.
- `.astro/data-store.json` caches rendered markdown per entry and survives config changes.
  If rendered output looks stale/wrong after switching configs or Astro versions,
  `rm -rf .astro` and rebuild before debugging anything else.
- Unused theme features were removed on 2026-12-01: comment systems (Giscus/Twikoo/Waline),
  analytics/Partytown/apiflash/folo, leaf-directive embeds (`::github/youtube/…` & `GithubCard`),
  typing sound effects, `astro-compress`, and `scripts/update-theme.ts`.
- Build-time LQIP post-processing (`scripts/apply-lqip.ts`, `src/assets/lqip-map.json`,
  `src/styles/lqip.css`) was removed on 2026-12-29; image layout stability relies on build-time
  intrinsic `width`/`height` + lazy loading in `rehype-image-processor.mjs`.
- First-principles simplification & knowledge-base upgrade on 2027-01-02: removed desktop click
  sound effects (`SoundEffect.astro` + `public/sounds/`), unused `:::gallery` directive/styles/JS,
  `/home-feed/[page].json` duplicate chunk pipeline, `AboutBar`/`AboutRail` scroll-spy chrome,
  desktop-only collection kind filter, English date format switches, and misleading `global.katex`
  flag; gated `ImageZoom`/`CodeCopyButton` (`hasProse`) and `MediaEmbed` (`hasMermaid`); converged
  `/tags/[tag]/` to the 14 `CORE_TAGS` hubs; unified `SearchRail` into one responsive panel; added
  build-time Backlinks + IDF Related Posts, `/llms.txt` + `/posts/[slug].md`, pure-CSS table scroll
  shadows, and image zoom captions.
- Homepage search, global calendar & second first-principles subtraction on 2027-01-03:
  - Added persistent homepage inline full-text search (`TimelineBar.astro` + `src/utils/home-search.ts`
    + shared `src/utils/pagefind.ts`) and moved the calendar to a global icon-only trigger in
    `Button.astro` (wide `lg+` bottom-left `○ 📅`, narrow `< lg` top-right `📅 ○`, mounted via
    `Layout.astro`).
  - Removed collection read-status tracking (`read-posts-v1`), quick-entry CTA buttons, long-form
    reading position resume (`reading-pos-v1`), 365-day stale technical post notice, and back-to-top
    SVG progress ring (`ResizeObserver`); made `/collections/` a 0 KB JS static index (deleted
    `CollectionsIndexBar`/`CollectionsIndexRail`/`CollectionRail`) and stripped order reversal &
    slot-roller animations from `/collections/[slug]/`; slimmed `/search/` (`SearchRail` +
    `search-controller.ts`) to years + categories + 14 `CORE_TAGS` (removing secondary tag-filter
    input, lazy long-tail tag hydration, duplicate context banner, narrow tag strips, and
    `sessionStorage` restore) and removed in-page category filter from `/tags/[tag]/`; removed
    dynamic OG image generation (`src/pages/og/[...image].ts`, 16.5 MB `src/assets/fonts/*.otf`,
    `astro-og-canvas`, `canvaskit-wasm` — using static `public/icons/og-default.png`), homepage
    3-slot date roller animation, filter prev/next-day buttons, and calendar `ym-picker`/`random-day`.

- Third first-principles subtraction on 2027-01-03 (post-v2.5.0): TOC.astro is now a single
  article-outline panel (no embedded collection tab; the title-row collection pill is a plain link to
  `/collections/<slug>/`, `CollectionNav` keeps prev/next + `完整合集 ↗`); home search and
  `/search/` share `search-engine.ts` and `/search/` issues a single Pagefind query per
  search (no category/year probe queries); global calendar code moved to lazy `calendar-panel.ts`
  and `timeline-calendar.ts` split into `timeline-feed.ts`; removed `/tags/[tag]/` pages
  (+ `tag-page.ts`; legacy URLs redirect), collection-detail inline filter + `data-ch-search`
  (`/collections/*` now ships no page-specific JS), `/atom.xml` and `public/feeds/*.xsl` (only
  `/rss.xml` remains, no XSLT), `utils/description.ts` (use `post.data.description`), and the
  duplicate calendar icon in the date-filter bar. Fixed feed items pointing to the deleted
  `/og/<id>.png` (feed now uses the static `og-default.png` as channel image).
