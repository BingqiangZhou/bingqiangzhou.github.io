import { glob } from 'astro/loaders'
import { z } from 'astro/zod'
import { defineCollection } from 'astro:content'
import { themeConfig } from '@/config'
import { POST_CATEGORIES } from '@/taxonomy'

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    // required
    title: z.string(),
    published: z.date(),
    description: z.string().min(1).max(300),
    category: z.enum(POST_CATEGORIES),
    tags: z.array(z.string().min(1)).min(1),
    // optional
    updated: z.preprocess(
      val => val === ''
        ? undefined
        : val,
      z.date().optional(),
    ),
    collection: z.string().optional(),
    collectionOrder: z.number().int().optional(),
    // Advanced
    draft: z.boolean().optional().default(false),
    pin: z.number().int().min(0).max(99).optional().default(0),
    toc: z.boolean().optional().default(themeConfig.global.toc),
    abbrlink: z.string().optional().default('').refine(
      abbrlink => !abbrlink || /^[a-z0-9\-]*$/.test(abbrlink),
      { message: 'Abbrlink can only contain lowercase letters, numbers and hyphens' },
    ),
  }),
})

const collectionEntries = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/collections' }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().min(1).max(300),
    status: z.enum(['ongoing', 'completed']).default('ongoing'),
    sort: z.enum(['asc', 'desc']).default('asc'),
    numbered: z.boolean().default(true),
    startFromZero: z.boolean().default(false),
    pin: z.number().int().min(0).max(99).default(0),
  }),
})

const about = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/about' }),
  schema: z.object({
    lead: z.string().optional(),
    motto: z.string().optional(),
  }),
})

export const collections = { posts, collections: collectionEntries, about }
