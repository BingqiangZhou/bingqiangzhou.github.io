/**
 * Sync pure theme code from this blog repo (`main`) to the standalone template
 * repository (`BingqiangZhou/astro-retypeset-blog`).
 *
 * Works zero-config on any computer: if the local cache directory does not exist,
 * the script clones `astro-retypeset-blog` automatically; before each inspect/sync,
 * it fetches tags and fast-forwards `main` so multiple machines stay aligned.
 *
 * Subcommands:
 *   inspect [--target .cache/astro-retypeset-blog] [--source main] [--no-pull]
 *   sync    [--target .cache/astro-retypeset-blog] [--source main] [--version <x.y.z>] [--no-pull]
 *   check   [--target .cache/astro-retypeset-blog]
 *
 * Usage:
 *   pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts inspect
 */

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

const DEFAULT_SOURCE = 'main'
const THEME_REPO_URL = 'https://github.com/BingqiangZhou/astro-retypeset-blog.git'
const THEME_REPO_SLUG = 'astro-retypeset-blog'
const DEFAULT_TARGET_DIR = '.cache/astro-retypeset-blog'
const THEME_PACKAGE_NAME = 'retypeset-zh'
const TAG_PREFIX = 'v'

// Directories mirrored verbatim from `main` (deleted files in `main` are also removed)
const MIRROR_DIRS = [
  'src/components',
  'src/layouts',
  'src/pages',
  'src/plugins',
  'src/styles',
  'src/types',
  'src/utils',
  'src/assets/fonts',
  'src/assets/icons',
  'public/feeds',
  'public/fonts',
  'public/sounds',
] as const

// Individual files overwritten verbatim from `main`
const OVERWRITE_FILES = [
  '.editorconfig',
  '.gitattributes',
  '.github/workflows/deploy.yml',
  'astro.config.ts',
  'eslint.config.mjs',
  'pnpm-lock.yaml',
  'tsconfig.json',
  'uno.config.ts',
  'public/.nojekyll',
  'public/icons/og-default.png',
  'public/icons/og-logo.png',
  'scripts/apply-lqip.ts',
  'scripts/check-posts.ts',
  'scripts/format-posts.ts',
  'src/content.config.ts',
  'src/env.d.ts',
  'src/ui.ts',
] as const

// Files tracked for structural changes that require smart/AI merge rather than blind overwrite
const WATCH_FILES = [
  'package.json',
  'src/config.ts',
  'scripts/new-post.ts',
] as const

const ALL_TRACKED_PATHS = [...MIRROR_DIRS, ...OVERWRITE_FILES, ...WATCH_FILES]

// Package.json keys synchronized automatically from `main`
const SYNCED_PKG_KEYS = [
  'type',
  'packageManager',
  'scripts',
  'dependencies',
  'devDependencies',
  'pnpm',
  'simple-git-hooks',
  'lint-staged',
] as const

const PRIVACY_PATTERN = /bingqiang|惟愿此心|TO BE, TO UP|qq\.com|gmail\.com|DailyDigest/i
const PUBLIC_THEME_REPO_URL_RE = /https:\/\/github\.com\/BingqiangZhou\/astro-retypeset-blog/gi
const PRIVACY_EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.astro', '.git'])
const PRIVACY_EXCLUDED_FILES = new Set([
  '.git',
  'pnpm-lock.yaml',
  'README.md',
  'CHANGELOG.md',
  'LICENSE',
  '.github/workflows/deploy.yml',
  '.github/workflows/release-theme.yml',
])
const BINARY_EXTS = new Set([
  '.woff',
  '.woff2',
  '.otf',
  '.ttf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.ico',
  '.wav',
  '.mp3',
])

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/i

function git(args: string[], cwd?: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function tryGit(args: string[], cwd?: string): string | null {
  try {
    return git(args, cwd)
  }
  catch {
    return null
  }
}

function parseArgs(argv: string[]): { command: string, flags: Record<string, string> } {
  const [command = 'help', ...rest] = argv
  const flags: Record<string, string> = {}

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = rest[i + 1]
      if (next && !next.startsWith('--')) {
        flags[key] = next
        i++
      }
      else {
        flags[key] = 'true'
      }
    }
  }

  return { command, flags }
}

async function ensureThemeRepo(
  targetDir: string,
  options: { allowDirty: boolean, noPull: boolean },
): Promise<string> {
  const resolved = path.resolve(targetDir)

  if (!existsSync(resolved)) {
    console.log(`📦 Local theme cache not found; cloning ${THEME_REPO_URL} into ${resolved}...`)
    await fs.mkdir(path.dirname(resolved), { recursive: true })
    execFileSync('git', ['clone', THEME_REPO_URL, resolved], {
      stdio: 'inherit',
    })
    return resolved
  }

  if (!existsSync(path.join(resolved, '.git'))) {
    console.error(`❌ Target directory exists but is not a git repository: ${resolved}`)
    process.exit(1)
  }

  const originUrl = tryGit(['remote', 'get-url', 'origin'], resolved) ?? ''
  if (!originUrl.includes(THEME_REPO_SLUG)) {
    console.error(`❌ Refusing to operate on "${resolved}": origin "${originUrl}" does not match "${THEME_REPO_SLUG}".`)
    process.exit(1)
  }

  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], resolved)
  if (branch !== 'main') {
    console.error(`❌ Target repo is on branch "${branch}". Expected "main".`)
    process.exit(1)
  }

  const dirty = git(['status', '--porcelain'], resolved)
  if (dirty && !options.allowDirty) {
    console.error(`❌ Target repo "${resolved}" has uncommitted changes. Commit or clean it before syncing.`)
    process.exit(1)
  }

  if (!options.noPull) {
    if (dirty) {
      console.log('⚠️  Target repo has local changes; skipping automatic git pull.')
    }
    else {
      console.log(`🔄 Fetching latest refs and tags in ${resolved}...`)
      git(['fetch', 'origin', '--tags', '--prune'], resolved)
      git(['pull', '--ff-only', 'origin', 'main'], resolved)
    }
  }

  return resolved
}

function getSyncedFromSha(targetDir: string): string | null {
  const message = tryGit(['log', '-1', '--format=%B', 'main'], targetDir)
  if (!message) {
    return null
  }

  const match = message.match(/^Synced-From:\s*([0-9a-f]{7,40})\s*$/im)
  return match ? match[1] : null
}

function getLatestThemeTag(targetDir: string): string | null {
  const tags = tryGit(['tag', '--list', `${TAG_PREFIX}*`, '--sort=-v:refname'], targetDir)
  if (!tags) {
    return null
  }

  return tags.split(/\r?\n/)[0] || null
}

async function getTargetVersion(targetDir: string): Promise<string | null> {
  try {
    const pkgRaw = await fs.readFile(path.join(targetDir, 'package.json'), 'utf-8')
    const pkg = JSON.parse(pkgRaw) as { version?: string }
    return pkg.version ?? null
  }
  catch {
    return null
  }
}

async function runInspect(source: string, targetDir: string, noPull: boolean): Promise<void> {
  const resolvedTarget = await ensureThemeRepo(targetDir, { allowDirty: true, noPull })
  const sourceHead = git(['rev-parse', '--short', source])
  const targetHead = git(['rev-parse', '--short', 'HEAD'], resolvedTarget)
  const lastSynced = getSyncedFromSha(resolvedTarget)
  const latestTag = getLatestThemeTag(resolvedTarget)
  const currentVersion = await getTargetVersion(resolvedTarget)

  console.log('=== Theme Sync Inspection ===')
  console.log(`Source branch : ${source} (${sourceHead})`)
  console.log(`Theme repo    : ${resolvedTarget} (main @ ${targetHead})`)
  console.log(`Current ver   : ${currentVersion ?? '(unknown)'}`)
  console.log(`Latest tag    : ${latestTag ?? '(none)'}`)
  console.log(`Synced-From   : ${lastSynced ?? '(not recorded yet)'}`)
  console.log('')

  if (!lastSynced) {
    console.log('⚠️  No `Synced-From:` trailer found on the latest commit of the theme repo.')
    console.log('    Record `Synced-From: <sha>` on the next sync commit to enable incremental tracking.')
    return
  }

  if (tryGit(['cat-file', '-e', `${lastSynced}^{commit}`]) === null) {
    console.error(`❌ Baseline commit "${lastSynced}" not found in local git history (try git fetch).`)
    process.exit(1)
  }

  const range = `${lastSynced}..${source}`
  const commits = git(['log', range, '--oneline', '--', ...ALL_TRACKED_PATHS])

  if (!commits) {
    console.log('✅ No theme-related changes on source since last sync.')
    return
  }

  console.log('--- Theme commits since last sync ---')
  console.log(commits)
  console.log('')

  const changedFiles = git(['diff', '--name-status', range, '--', ...ALL_TRACKED_PATHS])
  console.log('--- Changed theme files ---')
  console.log(changedFiles)
  console.log('')

  for (const watchFile of WATCH_FILES) {
    const fileDiff = git(['diff', range, '--', watchFile])
    if (fileDiff) {
      console.log(`--- Watch file diff: ${watchFile} ---`)
      console.log(fileDiff)
      console.log('')
    }
  }
}

async function collectFiles(rootDir: string, currentDir = rootDir): Promise<string[]> {
  const entries = await fs.readdir(currentDir, { withFileTypes: true })
  const results: string[] = []

  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name)
    if (entry.isDirectory()) {
      if (PRIVACY_EXCLUDED_DIRS.has(entry.name)) {
        continue
      }
      results.push(...await collectFiles(rootDir, fullPath))
    }
    else if (entry.isFile()) {
      results.push(fullPath)
    }
  }

  return results
}

async function runCheck(targetDir: string): Promise<void> {
  const resolved = path.resolve(targetDir)
  if (!existsSync(resolved)) {
    console.error(`❌ Target directory does not exist: ${resolved}`)
    process.exit(1)
  }

  const files = await collectFiles(resolved)
  const violations: string[] = []
  let scanned = 0

  for (const filePath of files) {
    const relPath = path.relative(resolved, filePath).replace(/\\/g, '/')
    if (PRIVACY_EXCLUDED_FILES.has(relPath)) {
      continue
    }

    const ext = path.extname(filePath).toLowerCase()
    if (BINARY_EXTS.has(ext)) {
      continue
    }

    scanned++
    const content = await fs.readFile(filePath, 'utf-8')
    const lines = content.split(/\r?\n/)
    lines.forEach((line, idx) => {
      const sanitized = line.replace(PUBLIC_THEME_REPO_URL_RE, '')
      if (PRIVACY_PATTERN.test(sanitized)) {
        violations.push(`${relPath}:${idx + 1}: ${line.trim()}`)
      }
    })
  }

  const lqipPath = path.join(resolved, 'src/assets/lqip-map.json')
  if (existsSync(lqipPath)) {
    const lqipMap = JSON.parse(await fs.readFile(lqipPath, 'utf-8')) as Record<string, string>
    for (const webUrl of Object.keys(lqipMap)) {
      const publicCandidate = path.join(resolved, 'public', webUrl.replace(/^\//, ''))
      if (!existsSync(publicCandidate)) {
        violations.push(`src/assets/lqip-map.json: orphan entry "${webUrl}" has no matching file in public/`)
      }
    }
  }

  if (existsSync(path.join(resolved, 'public/icons/favicon.png'))) {
    violations.push('public/icons/favicon.png: personal favicon should not exist in theme repo')
  }

  if (existsSync(path.join(resolved, '.claude'))) {
    violations.push('.claude/: personal agent skills/config should not exist in theme repo')
  }

  if (violations.length > 0) {
    console.error(`❌ Privacy/hygiene check failed (${violations.length} issue(s)):`)
    for (const v of violations) {
      console.error(`  - ${v}`)
    }
    process.exit(1)
  }

  console.log(`✅ Privacy & hygiene check passed (scanned ${scanned} text files, 0 issues).`)
}

async function runSync(source: string, targetDir: string, version: string | undefined, noPull: boolean): Promise<void> {
  if (version && !SEMVER_RE.test(version)) {
    console.error(`❌ Invalid SemVer version "${version}". Expected format like 1.1.0.`)
    process.exit(1)
  }

  const resolvedTarget = await ensureThemeRepo(targetDir, { allowDirty: false, noPull })
  const sourceHead = git(['rev-parse', '--short', source])
  const lastSynced = getSyncedFromSha(resolvedTarget)

  const lockfilePath = path.join(resolvedTarget, 'pnpm-lock.yaml')
  const prevLockfile = existsSync(lockfilePath) ? await fs.readFile(lockfilePath, 'utf-8') : ''

  console.log(`🔄 Syncing theme files from ${source} (${sourceHead}) into ${resolvedTarget}...`)

  // 1. Remove mirrored directories so deleted files on `main` are also removed in theme repo
  for (const dir of MIRROR_DIRS) {
    await fs.rm(path.join(resolvedTarget, dir), { recursive: true, force: true })
  }

  // 2. Extract mirrored directories and whitelisted files via `git archive` + `tar`
  const existingPaths = [...MIRROR_DIRS, ...OVERWRITE_FILES].filter(
    p => tryGit(['cat-file', '-e', `${source}:${p}`]) !== null,
  )

  const tmpTar = path.join(os.tmpdir(), `astro-retypeset-blog-sync-${Date.now()}.tar`)
  try {
    execFileSync('git', ['archive', '--format=tar', '-o', tmpTar, source, '--', ...existingPaths], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    execFileSync('tar', ['-xf', tmpTar, '-C', resolvedTarget], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  }
  finally {
    await fs.rm(tmpTar, { force: true })
  }

  console.log(`✅ Mirrored ${MIRROR_DIRS.length} directories and overwritten ${OVERWRITE_FILES.length} files.`)

  // 3. Smart-merge package.json (sync dependencies/scripts, preserve theme name & version)
  const sourcePkg = JSON.parse(git(['show', `${source}:package.json`])) as Record<string, unknown>
  const targetPkgPath = path.join(resolvedTarget, 'package.json')
  const targetPkg = JSON.parse(await fs.readFile(targetPkgPath, 'utf-8')) as Record<string, unknown>

  const mergedPkg: Record<string, unknown> = {
    name: THEME_PACKAGE_NAME,
    type: sourcePkg.type ?? targetPkg.type ?? 'module',
    version: version ?? targetPkg.version ?? '1.0.0',
  }

  for (const key of SYNCED_PKG_KEYS) {
    if (key === 'type') {
      continue
    }
    if (sourcePkg[key] !== undefined) {
      mergedPkg[key] = sourcePkg[key]
    }
  }

  await fs.writeFile(targetPkgPath, `${JSON.stringify(mergedPkg, null, 2)}\n`, 'utf-8')
  console.log(`✅ Merged package.json (name="${THEME_PACKAGE_NAME}", version="${String(mergedPkg.version)}").`)

  // 4. Check lockfile / node_modules status
  const nextLockfile = existsSync(lockfilePath) ? await fs.readFile(lockfilePath, 'utf-8') : ''
  const hasNodeModules = existsSync(path.join(resolvedTarget, 'node_modules'))
  if (!hasNodeModules || prevLockfile !== nextLockfile) {
    console.log('📦 Dependencies need install/update in target repo (run `pnpm install --frozen-lockfile`).')
  }
  else {
    console.log('⚡ Lockfile unchanged and node_modules already cached — ready for direct `pnpm build && pnpm lint`.')
  }

  // 5. Warn if watched files changed on `main` since last sync
  if (lastSynced && tryGit(['cat-file', '-e', `${lastSynced}^{commit}`]) !== null) {
    for (const file of ['src/config.ts', 'scripts/new-post.ts']) {
      const diff = git(['diff', `${lastSynced}..${source}`, '--', file])
      if (diff) {
        console.log(`⚠️  Watch file changed on ${source} since ${lastSynced}: ${file}`)
        console.log('    Review diff with `inspect` and merge structural changes without leaking personal info.')
      }
    }
  }

  // 6. Run privacy & hygiene check automatically
  await runCheck(resolvedTarget)

  console.log(`📌 Commit trailer for target repo:\n    Synced-From: ${sourceHead}`)
}

function printHelp(): void {
  console.log(`Usage:
  pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts <command> [options]

Commands:
  inspect [--target ${DEFAULT_TARGET_DIR}] [--source ${DEFAULT_SOURCE}] [--no-pull]
    Auto-clone/pull astro-retypeset-blog and show pending theme commits & watched file diffs.

  sync [--target ${DEFAULT_TARGET_DIR}] [--source ${DEFAULT_SOURCE}] [--version <x.y.z>] [--no-pull]
    Auto-clone/pull, mirror theme dirs, overwrite whitelisted files, merge package.json, and run privacy check.

  check [--target ${DEFAULT_TARGET_DIR}]
    Run standalone privacy & hygiene check on the target repo directory.`)
}

async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv.slice(2))
  const source = flags.source ?? DEFAULT_SOURCE
  const targetDir = flags.target ?? DEFAULT_TARGET_DIR
  const noPull = flags['no-pull'] === 'true'

  switch (command) {
    case 'inspect':
      await runInspect(source, targetDir, noPull)
      break
    case 'sync':
      await runSync(source, targetDir, flags.version, noPull)
      break
    case 'check':
      await runCheck(targetDir)
      break
    default:
      printHelp()
      if (command !== 'help') {
        process.exit(1)
      }
  }
}

main().catch((error) => {
  console.error('❌ sync-theme failed:', error)
  process.exit(1)
})
