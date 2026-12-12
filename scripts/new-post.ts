/**
 * Create a new post with frontmatter aligned to repo conventions.
 * Usage:
 *   pnpm new-post <CategoryPrefix-TopicPascalCase> [--collection <slug>] [--tag <tag>]
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import process from 'node:process'
import { themeConfig } from '../src/config'

const PREFIX_DEFAULT_TAG: Record<string, string> = {
  'LearningNotes-': '学习笔记',
  'ToolsAndResources-': '工具分享',
  'ReadingNotes-': '读书笔记',
  'DailySummary-': '实践记录',
  'DailyJungle-': '实践记录',
  'PaperReading-': '论文阅读笔记',
  'AIRealTest-': 'AI实测',
  'DailyLog-': '每日记录',
  'Repost-': '优质转载',
  'Narration-': '碎碎念',
}

function getArgValue(flag: string): string {
  const index = process.argv.indexOf(flag)
  return index !== -1 && process.argv[index + 1]
    ? process.argv[index + 1]
    : ''
}

// Process file path
const rawPath = process.argv[2] && !process.argv[2].startsWith('--')
  ? process.argv[2]
  : 'LearningNotes-NewPost'
const baseName = basename(rawPath).replace(/\.md$/, '')
const targetFile = extname(rawPath) === '.md'
  ? rawPath
  : `${rawPath}.md`
const fullPath = join('src/content/posts', targetFile)

// Check if file already exists
if (existsSync(fullPath)) {
  console.error(`❌ File already exists: ${fullPath}`)
  process.exit(1)
}

// Infer default primary tag from filename prefix
const matchedPrefix = Object.keys(PREFIX_DEFAULT_TAG).find(prefix => baseName.startsWith(prefix))
const defaultTag = getArgValue('--tag') || (matchedPrefix ? PREFIX_DEFAULT_TAG[matchedPrefix] : '学习笔记')
const collection = getArgValue('--collection')

// Create directory structure
mkdirSync(dirname(fullPath), { recursive: true })

// Prepare file content
const now = new Date()
const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
const collectionLines = collection
  ? `collection: ${collection}\n`
  : ''

const content = `---
title: ${JSON.stringify(baseName)}
published: ${localDate}
description: ''
tags: [${defaultTag}]
${collectionLines}toc: ${themeConfig.global.toc}
abbrlink: ''
---
`

// Write to file
try {
  writeFileSync(fullPath, content)
  console.log(`✅ Post created: ${fullPath}`)
}
catch (error) {
  console.error('❌ Failed to create post:', error)
  process.exit(1)
}
