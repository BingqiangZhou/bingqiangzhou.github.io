/**
 * Sync pure theme code from `main` to the standalone `retypeset-zh` branch.
 *
 * Subcommands:
 *   inspect [--source main] [--target retypeset-zh]
 *   apply   --worktree <dir> [--source main] [--version <x.y.z>]
 *   check   --worktree <dir>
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
const DEFAULT_TARGET = 'retypeset-zh'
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

function getSyncedFromSha(targetBranch: string): string | null {
  const message = tryGit(['log', '-1', '--format=%B', targetBranch])
  if (!message) {
    return null
  }

  const match = message.match(/^Synced-From:\s*([0-9a-f]{7,40})\s*$/im)
  return match ? match[1] : null
}

function getLatestThemeTag(): string | null {
  const tags = tryGit(['tag', '--list', `${TAG_PREFIX}*`, '--sort=-v:refname'])
  if (!tags) {
    return null
  }

  return tags.split(/\r?\n/)[0] || null
}

function getTargetVersion(targetBranch: string): string | null {
  const pkgRaw = tryGit(['show', `${targetBranch}:package.json`])
  if (!pkgRaw) {
    return null
  }

  try {
    const pkg = JSON.parse(pkgRaw) as { version?: string }
    return pkg.version ?? null
  }
  catch {
    return null
  }
}

function runInspect(source: string, target: string): void {
  const sourceHead = git(['rev-parse', '--short', source])
  const targetHead = tryGit(['rev-parse', '--short', target])
  if (!targetHead) {
    console.error(`❌ Target branch "${target}" does not exist.`)
    process.exit(1)
  }

  const lastSynced = getSyncedFromSha(target)
  const latestTag = getLatestThemeTag()
  const currentVersion = getTargetVersion(target)

  console.log('=== Theme Sync Inspection ===')
  console.log(`Source branch : ${source} (${sourceHead})`)
  console.log(`Target branch : ${target} (${targetHead})`)
  console.log(`Current ver   : ${currentVersion ?? '(unknown)'}`)
  console.log(`Latest tag    : ${latestTag ?? '(none)'}`)
  console.log(`Synced-From   : ${lastSynced ?? '(not recorded yet)'}`)
  console.log('')

  if (!lastSynced) {
    console.log('⚠️  No `Synced-From:` trailer found on the latest commit of the target branch.')
    console.log('    Pass a baseline commit or record `Synced-From: <sha>` on the next sync commit.')
    return
  }

  if (tryGit(['cat-file', '-e', `${lastSynced}^{commit}`]) === null) {
    console.error(`❌ Baseline commit "${lastSynced}" not found in git history.`)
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

async function runApply(worktreeDir: string, source: string, version?: string): Promise<void> {
  const resolvedWorktree = path.resolve(worktreeDir)
  if (!existsSync(resolvedWorktree)) {
    console.error(`❌ Worktree directory does not exist: ${resolvedWorktree}`)
    process.exit(1)
  }

  const currentBranch = git(['rev-parse', '--abbrev-ref', 'HEAD'], resolvedWorktree)
  if (currentBranch !== DEFAULT_TARGET) {
    console.error(`❌ Refusing to apply into branch "${currentBranch}". Expected "${DEFAULT_TARGET}".`)
    process.exit(1)
  }

  if (version && !SEMVER_RE.test(version)) {
    console.error(`❌ Invalid SemVer version "${version}". Expected format like 1.1.0.`)
    process.exit(1)
  }

  const sourceHead = git(['rev-parse', '--short', source])
  const lastSynced = getSyncedFromSha(DEFAULT_TARGET)

  console.log(`🔄 Syncing theme files from ${source} (${sourceHead}) into ${resolvedWorktree}...`)

  // 1. Remove mirrored directories so files deleted on `main` are also deleted in `retypeset-zh`
  for (const dir of MIRROR_DIRS) {
    const targetPath = path.join(resolvedWorktree, dir)
    await fs.rm(targetPath, { recursive: true, force: true })
  }

  // 2. Extract all mirrored directories and whitelisted overwrite files via `git archive` + `tar`
  const existingPaths = [...MIRROR_DIRS, ...OVERWRITE_FILES].filter(
    p => tryGit(['cat-file', '-e', `${source}:${p}`]) !== null,
  )

  const tmpTar = path.join(os.tmpdir(), `retypeset-zh-sync-${Date.now()}.tar`)
  try {
    execFileSync('git', ['archive', '--format=tar', '-o', tmpTar, source, '--', ...existingPaths], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    execFileSync('tar', ['-xf', tmpTar, '-C', resolvedWorktree], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  }
  finally {
    await fs.rm(tmpTar, { force: true })
  }

  console.log(`✅ Mirrored ${MIRROR_DIRS.length} directories and overwritten ${OVERWRITE_FILES.length} files.`)

  // 3. Smart-merge package.json (sync dependencies/scripts, preserve theme name & version)
  const sourcePkg = JSON.parse(git(['show', `${source}:package.json`])) as Record<string, unknown>
  const targetPkgPath = path.join(resolvedWorktree, 'package.json')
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

  // 4. Warn if watched files changed on `main` since last sync
  if (lastSynced && tryGit(['cat-file', '-e', `${lastSynced}^{commit}`]) !== null) {
    const manualFiles = ['src/config.ts', 'scripts/new-post.ts']
    for (const file of manualFiles) {
      const diff = git(['diff', `${lastSynced}..${source}`, '--', file])
      if (diff) {
        console.log(`⚠️  Watch file changed on ${source} since ${lastSynced}: ${file}`)
        console.log('    Review diff with `inspect` and merge structural changes without leaking personal info.')
      }
    }
  }

  console.log(`📌 Remember to include trailer in commit message:\n    Synced-From: ${sourceHead}`)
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

async function runCheck(worktreeDir: string): Promise<void> {
  const resolvedWorktree = path.resolve(worktreeDir)
  if (!existsSync(resolvedWorktree)) {
    console.error(`❌ Worktree directory does not exist: ${resolvedWorktree}`)
    process.exit(1)
  }

  const files = await collectFiles(resolvedWorktree)
  const violations: string[] = []
  let scanned = 0

  for (const filePath of files) {
    const relPath = path.relative(resolvedWorktree, filePath).replace(/\\/g, '/')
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
      if (PRIVACY_PATTERN.test(line)) {
        violations.push(`${relPath}:${idx + 1}: ${line.trim()}`)
      }
    })
  }

  // Check lqip-map.json does not contain stale personal image entries
  const lqipPath = path.join(resolvedWorktree, 'src/assets/lqip-map.json')
  if (existsSync(lqipPath)) {
    const lqipMap = JSON.parse(await fs.readFile(lqipPath, 'utf-8')) as Record<string, string>
    for (const webUrl of Object.keys(lqipMap)) {
      const publicCandidate = path.join(resolvedWorktree, 'public', webUrl.replace(/^\//, ''))
      if (!existsSync(publicCandidate)) {
        violations.push(`src/assets/lqip-map.json: orphan entry "${webUrl}" has no matching file in public/`)
      }
    }
  }

  // Ensure personal favicon.png was not accidentally re-introduced
  if (existsSync(path.join(resolvedWorktree, 'public/icons/favicon.png'))) {
    violations.push('public/icons/favicon.png: personal favicon should not exist on retypeset-zh')
  }

  // Ensure personal skills directory was not copied over
  if (existsSync(path.join(resolvedWorktree, '.claude'))) {
    violations.push('.claude/: personal agent skills/config should not exist on retypeset-zh')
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

function printHelp(): void {
  console.log(`Usage:
  pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts <command> [options]

Commands:
  inspect [--source main] [--target retypeset-zh]
    Show theme commits and watched file diffs on source since last Synced-From SHA.

  apply --worktree <dir> [--source main] [--version <x.y.z>]
    Mirror theme directories, overwrite whitelisted files, and merge package.json.

  check --worktree <dir>
    Scan the target worktree for personal info leaks, stale LQIP entries, or forbidden files.`)
}

async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv.slice(2))
  const source = flags.source ?? DEFAULT_SOURCE
  const target = flags.target ?? DEFAULT_TARGET

  switch (command) {
    case 'inspect':
      runInspect(source, target)
      break
    case 'apply':
      if (!flags.worktree) {
        console.error('❌ Missing required option: --worktree <dir>')
        process.exit(1)
      }
      await runApply(flags.worktree, source, flags.version)
      break
    case 'check':
      if (!flags.worktree) {
        console.error('❌ Missing required option: --worktree <dir>')
        process.exit(1)
      }
      await runCheck(flags.worktree)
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
