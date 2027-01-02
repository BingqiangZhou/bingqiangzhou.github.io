/**
 * Smart hybrid WebP image optimizer for blog assets.
 *
 * Strategy:
 * - Animated images (multi-frame GIF/WebP): skipped here (use ffmpeg libwebp_anim).
 * - Static PNG / JPG / JPEG: compares lossless WebP vs high-quality lossy WebP
 *   (quality=85, smartSubsample=true). Keeps lossless for crisp UI screenshots &
 *   diagrams where lossless stays compact; uses q=85 lossy WebP for photos and
 *   AI-generated illustrations where lossless WebP bloats 2x-6x.
 * - Optional `--recheck-webp`: also checks existing oversized (>450 KB) single-frame
 *   WebP files that were encoded losslessly from photographic sources.
 * - Automatically updates references across `src/content/**\/*.md`.
 *
 * Usage:
 *   pnpm optimize-images [--dry-run] [--recheck-webp] [paths...]
 */

import type { Buffer } from 'node:buffer'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { extname, join, relative } from 'node:path'
import process from 'node:process'
import fg from 'fast-glob'
import sharp from 'sharp'

const STATIC_NON_WEBP_EXTS = new Set(['.png', '.jpg', '.jpeg'])
const LARGE_WEBP_THRESHOLD = 450 * 1024

interface ConversionResult {
  oldWebPath: string
  newWebPath: string
  oldBytes: number
  newBytes: number
  mode: 'lossless' | 'q85'
}

async function optimizeStaticImage(
  filePath: string,
  options: { dryRun: boolean, isWebpRecheck: boolean },
): Promise<ConversionResult | null> {
  const buf = await readFile(filePath)
  const meta = await sharp(buf, { animated: true }).metadata()

  // Never touch animated multi-frame images
  if ((meta.pages ?? 1) > 1) {
    return null
  }

  const ext = extname(filePath).toLowerCase()
  const baseSharp = () => sharp(buf).rotate()

  if (options.isWebpRecheck) {
    if (buf.length < LARGE_WEBP_THRESHOLD) {
      return null
    }
    const lossy = await baseSharp().webp({ quality: 85, smartSubsample: true, effort: 6 }).toBuffer()
    // Only re-encode existing large WebP when it's clearly photographic lossless bloat (>=55% savings)
    if (lossy.length >= buf.length * 0.45) {
      return null
    }
    const webPath = `/${relative('public', filePath).replace(/\\/g, '/')}`
    if (!options.dryRun) {
      await writeFile(filePath, lossy)
    }
    return {
      oldWebPath: webPath,
      newWebPath: webPath,
      oldBytes: buf.length,
      newBytes: lossy.length,
      mode: 'q85',
    }
  }

  const lossy = await baseSharp().webp({ quality: 85, smartSubsample: true, effort: 6 }).toBuffer()
  let chosen: Buffer
  let mode: 'lossless' | 'q85'

  if (ext === '.jpg' || ext === '.jpeg') {
    // Already-lossy JPEG sources always bloat under lossless WebP; q=85 preserves visual fidelity while shrinking size
    chosen = lossy
    mode = 'q85'
  }
  else {
    const lossless = await baseSharp().webp({ lossless: true, effort: 6 }).toBuffer()
    if (lossless.length <= buf.length && lossless.length <= lossy.length * 2.2) {
      chosen = lossless
      mode = 'lossless'
    }
    else {
      chosen = lossy
      mode = 'q85'
    }
  }

  const newFilePath = `${filePath.slice(0, -ext.length)}.webp`
  const oldWebPath = `/${relative('public', filePath).replace(/\\/g, '/')}`
  const newWebPath = `/${relative('public', newFilePath).replace(/\\/g, '/')}`

  if (!options.dryRun) {
    await writeFile(newFilePath, chosen)
    if (newFilePath !== filePath) {
      await unlink(filePath)
    }
  }

  return {
    oldWebPath,
    newWebPath,
    oldBytes: buf.length,
    newBytes: chosen.length,
    mode,
  }
}

async function updateMarkdownRefs(replacements: Map<string, string>, dryRun: boolean): Promise<number> {
  if (replacements.size === 0) {
    return 0
  }
  const mdFiles = await fg('src/content/**/*.md')
  let updatedFiles = 0

  for (const file of mdFiles) {
    let raw = await readFile(file, 'utf8')
    let changed = false
    for (const [oldPath, newPath] of replacements) {
      if (raw.includes(oldPath)) {
        raw = raw.replaceAll(oldPath, newPath)
        changed = true
      }
      const encodedOld = encodeURI(oldPath)
      if (encodedOld !== oldPath && raw.includes(encodedOld)) {
        raw = raw.replaceAll(encodedOld, encodeURI(newPath))
        changed = true
      }
    }
    if (changed) {
      updatedFiles++
      if (!dryRun) {
        await writeFile(file, raw, 'utf8')
      }
      console.log(`📝 Updated refs in ${file}`)
    }
  }

  return updatedFiles
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const recheckWebp = args.includes('--recheck-webp')
  const targetArgs = args.filter(a => !a.startsWith('--'))

  const patterns = targetArgs.length > 0
    ? targetArgs
    : [
        'public/assets/images/**/*.{png,jpg,jpeg,PNG,JPG,JPEG}',
        ...(recheckWebp
          ? ['public/assets/images/**/*.{webp,WEBP}']
          : []),
      ]

  const files = await fg(patterns, { onlyFiles: true })
  const results: ConversionResult[] = []
  const pathMap = new Map<string, string>()

  for (const file of files) {
    const ext = extname(file).toLowerCase()
    const isWebpRecheck = ext === '.webp'
    if (!isWebpRecheck && !STATIC_NON_WEBP_EXTS.has(ext)) {
      continue
    }

    const res = await optimizeStaticImage(join(file), { dryRun, isWebpRecheck })
    if (!res) {
      continue
    }
    results.push(res)
    if (res.oldWebPath !== res.newWebPath) {
      pathMap.set(res.oldWebPath, res.newWebPath)
    }
    const deltaPct = Math.round(((res.newBytes - res.oldBytes) / res.oldBytes) * 100)
    console.log(
      `${dryRun ? '[dry] ' : '✅ '} ${res.oldWebPath} -> ${res.newWebPath} [${res.mode}] ${(res.oldBytes / 1024).toFixed(1)} KB -> ${(res.newBytes / 1024).toFixed(1)} KB (${deltaPct > 0
        ? '+'
        : ''}${deltaPct}%)`,
    )
  }

  const updatedMd = await updateMarkdownRefs(pathMap, dryRun)
  const totalOld = results.reduce((sum, r) => sum + r.oldBytes, 0)
  const totalNew = results.reduce((sum, r) => sum + r.newBytes, 0)
  console.log(
    `\nDone (${dryRun ? 'dry-run' : 'applied'}): ${results.length} image(s), ${updatedMd} markdown file(s) updated. Total ${(totalOld / 1024 / 1024).toFixed(2)} MB -> ${(totalNew / 1024 / 1024).toFixed(2)} MB (saved ${((totalOld - totalNew) / 1024 / 1024).toFixed(2)} MB).`,
  )
}

main().catch((error) => {
  console.error('❌ Image optimization failed:', error)
  process.exit(1)
})
