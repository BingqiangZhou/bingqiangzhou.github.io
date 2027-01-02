export interface CategoryMeta {
  readonly name: PostCategory
  readonly description: string
}

export interface TagMeta {
  readonly name: CoreTag
  readonly group: TagGroup
  readonly description: string
}

export const POST_CATEGORIES = [
  '学习笔记',
  '见闻纪要',
  '工具评测',
  '实践记录',
  '日志随笔',
  '优质转载',
] as const

/**
 * Minimum number of posts a non-core divergent tag page needs before it is
 * indexed by search engines and included in sitemap-0.xml.
 */
export const MIN_INDEXED_TAG_POSTS = 3

export type PostCategory = (typeof POST_CATEGORIES)[number]

export const POST_CATEGORY_DEFS: readonly CategoryMeta[] = [
  {
    name: '学习笔记',
    description: '系统性知识梳理、课程/书籍/论文精读、技术原理与开源源码深度拆解',
  },
  {
    name: '见闻纪要',
    description: '行业大会演讲、播客连听、视频/纪录片/访谈总结与一线观点观察',
  },
  {
    name: '工具评测',
    description: '工具、API 与开源项目推荐盘点、横向选型对比及真实效果实测',
  },
  {
    name: '实践记录',
    description: '动手搭建、环境配置、排错踩坑、内容与工程流水线实战复盘',
  },
  {
    name: '日志随笔',
    description: '每日动态速记与阶段性个人思考随笔',
  },
  {
    name: '优质转载',
    description: '忠实署名收录的外部深度好文全文转载',
  },
] as const

export const TAG_GROUPS = [
  'AI 与智能体',
  '创作、硬件与工程',
  '商业、成长与语言',
] as const

export type TagGroup = (typeof TAG_GROUPS)[number]

/**
 * Recommended high-level anchor topics ("核心主题").
 * Posts may freely use any additional divergent tags (tools, models, protocols,
 * specific concepts, etc.) without registering them here.
 */
export const CORE_TAGS = [
  'AI前沿',
  'Agent',
  'Agent Skill',
  'AI编程',
  '多模态AI',
  '深度学习',
  '内容创作',
  '效率工具',
  '开发与运维',
  '硬件与具身',
  'Apple生态',
  '财商与商业',
  '个人成长',
  '英语学习',
] as const

export type CoreTag = (typeof CORE_TAGS)[number]

export const CORE_TAG_DEFS: readonly TagMeta[] = [
  {
    name: 'AI前沿',
    group: 'AI 与智能体',
    description: '大模型演进、巨头发布、AGI 与算力/数据宏观趋势、行业峰会与年度复盘',
  },
  {
    name: 'Agent',
    group: 'AI 与智能体',
    description: '智能体架构与设计模式、Multi-Agent、MCP、Harness、记忆与工作流编排',
  },
  {
    name: 'Agent Skill',
    group: 'AI 与智能体',
    description: 'SKILL.md 规范、插件与扩展体系、具体 Agent Skill 的拆解与横向评测',
  },
  {
    name: 'AI编程',
    group: 'AI 与智能体',
    description: 'Claude Code、Codex、ZCode、OpenCode、Cursor、Antigravity 与 Vibe Coding 工程实践',
  },
  {
    name: '多模态AI',
    group: 'AI 与智能体',
    description: '文生图、文生视频、AI 音乐、语音合成（TTS）、语音识别（ASR）、数字人与 OCR',
  },
  {
    name: '深度学习',
    group: 'AI 与智能体',
    description: '计算机视觉与图像分割论文精读、PyTorch/CUDA、数据集、网络优化与强化学习底层原理',
  },
  {
    name: '内容创作',
    group: '创作、硬件与工程',
    description: '程序化视频（HyperFrames/Video-as-Code）、剪映与动效、PPT 管线、播客与自媒体流水线',
  },
  {
    name: '效率工具',
    group: '创作、硬件与工程',
    description: '信息获取与聚合（RSS/爬虫/API/免费额度）、知识管理、编辑器、代理网络与效率软件',
  },
  {
    name: '开发与运维',
    group: '创作、硬件与工程',
    description: '博客搭建、Git/SSH/SSL、Docker/WSL2/系统优化、Python 工程、后端服务与自动化运维',
  },
  {
    name: '硬件与具身',
    group: '创作、硬件与工程',
    description: '机器人与具身智能、AI 消费硬件、芯片算力、自动驾驶、外骨骼、3D 打印与 PC 硬件',
  },
  {
    name: 'Apple生态',
    group: '创作、硬件与工程',
    description: 'iPhone/macOS/iOS 与 WWDC、Swift/Skip 跨平台开发及苹果生态相关工具',
  },
  {
    name: '财商与商业',
    group: '商业、成长与语言',
    description: '理财投资、股票与加密市场、养老保险、商业案例、创业方法论、一人公司与副业变现',
  },
  {
    name: '个人成长',
    group: '商业、成长与语言',
    description: '个人生产力（EPP）、认知思维、人生选择、读书写作方法论、沟通管理与人文生活',
  },
  {
    name: '英语学习',
    group: '商业、成长与语言',
    description: '自然拼读、英语音标体系、高频词阅读与英语口语学习实践',
  },
] as const

/**
 * Pure format labels & retired collection-duplicate labels that belong in
 * `category` or `collection` rather than `tags`.
 */
export const DISALLOWED_FORMAT_TAGS = [
  ...POST_CATEGORIES,
  '读书笔记',
  '工具分享',
  '实用工具',
  '资源分享',
  '技术实践',
  'AI实测',
  '每日记录',
  '随笔杂谈',
  '好文转载',
] as const

/**
 * Canonical spelling hints for common casing/spacing variants of technical terms.
 * Used for gentle lint warnings only — never blocks new divergent tags.
 */
const TAG_ALIAS_HINTS: Record<string, string> = {
  a2a: 'A2A',
  agentskills: 'Agent Skill',
  claudecode: 'Claude Code',
  contextengineering: 'Context Engineering',
  deepseek: 'DeepSeek',
  hyperframes: 'HyperFrames',
  ios: 'iOS',
  macos: 'macOS',
  mcp: 'MCP',
  minimax: 'MiniMax',
  multiagent: 'Multi-Agent',
  nanobanana: 'Nano Banana',
  notebooklm: 'NotebookLM',
  ocr: 'OCR',
  openai: 'OpenAI',
  openclaw: 'OpenClaw',
  opencode: 'OpenCode',
  ppt: 'PPT',
  pytorch: 'PyTorch',
  rag: 'RAG',
  vibecoding: 'Vibe Coding',
  wsl2: 'WSL2',
  wwdc: 'WWDC',
  zcode: 'ZCode',
}

export const CATEGORY_META_MAP = new Map<string, CategoryMeta>(
  POST_CATEGORY_DEFS.map(item => [item.name, item]),
)

export const TAG_META_MAP = new Map<string, TagMeta>(
  CORE_TAG_DEFS.map(item => [item.name, item]),
)

const CATEGORY_SET = new Set<string>(POST_CATEGORIES)
const CORE_TAG_SET = new Set<string>(CORE_TAGS)
const DISALLOWED_FORMAT_TAG_SET = new Set<string>(DISALLOWED_FORMAT_TAGS)

export function isValidCategory(value: string): value is PostCategory {
  return CATEGORY_SET.has(value)
}

export function isCoreTag(value: string): value is CoreTag {
  return CORE_TAG_SET.has(value)
}

export function isDisallowedFormatTag(value: string): boolean {
  return DISALLOWED_FORMAT_TAG_SET.has(value)
}

const INVALID_TAG_CHAR_RE = /[/\\?#]/

export function hasInvalidTagChars(value: string): boolean {
  return INVALID_TAG_CHAR_RE.test(value)
}

export function normalizeTagKey(tag: string): string {
  return tag.trim().toLowerCase().replace(/[\s\-_]+/g, '')
}

export function getTagAliasHint(tag: string): string | undefined {
  const canonical = TAG_ALIAS_HINTS[normalizeTagKey(tag)]
  return canonical && canonical !== tag
    ? canonical
    : undefined
}
