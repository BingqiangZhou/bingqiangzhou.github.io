# 惟愿此心无怨尤

> TO BE, TO UP.

[Bingqiang Zhou](https://github.com/BingqiangZhou) 的个人博客，始于 2019 年，用来更系统地学习与沉淀知识——涵盖 AI / Agent 实践、技术学习笔记、读书与播客/视频笔记、效率工具等。基于 [Astro 7](https://astro.build/) 构建，主题深度定制自 [astro-theme-retypeset](https://github.com/radishzzz/astro-theme-retypeset)。

[在线阅读](https://bingqiangzhou.github.io/) · [合集](https://bingqiangzhou.github.io/collections/) · [搜索](https://bingqiangzhou.github.io/search/) · [关于](https://bingqiangzhou.github.io/about/) · [RSS](https://bingqiangzhou.github.io/rss.xml) · [Atom](https://bingqiangzhou.github.io/atom.xml) · [使用同款主题](https://github.com/BingqiangZhou/bingqiangzhou.github.io/tree/retypeset-zh)

## 特性

- **极简排版**：中文字体排印与亮/暗双色主题（oklch 色彩体系），聚焦阅读体验
- **合集体系**：支持精选合集与文章内系列章节导航（`src/content/collections/`）
- **全文检索**：基于 Pagefind 的静态站内搜索，整合标签筛选
- **轻量性能**：首页分片无限滚动 + 动态 View Transitions、全站 WebP 图片与构建期 LQIP 模糊占位
- **写作增强**：支持 Shiki 语法高亮、KaTeX 数学公式、Mermaid 图表、自定义提示框（`:::note/tip/important/warning/caution`）与阅读时长统计
- **分发友好**：自动生成 OG 分享卡片（`astro-og-canvas`）、RSS / Atom 订阅与 Sitemap

## 使用同款主题（`retypeset-zh`）

如果你想使用同款博客主题快速搭建自己的博客，仓库已维护了**纯净主题分支 [`retypeset-zh`](https://github.com/BingqiangZhou/bingqiangzhou.github.io/tree/retypeset-zh)**（独立孤儿分支，不含任何个人文章、配图与历史记录，仅保留主题代码、示例文章与开箱即用的 GitHub Pages 工作流）。

> **提示**：请直接拉取 `retypeset-zh` 分支，**不要 Fork 主仓库**（`main` 分支包含大量个人文章与历史图片）。

```bash
# 方式一：单分支浅克隆（推荐）
git clone -b retypeset-zh --single-branch --depth 1 https://github.com/BingqiangZhou/bingqiangzhou.github.io.git my-blog
cd my-blog && rm -rf .git && git init -b main

# 方式二：使用 degit 直接拉取
npx degit BingqiangZhou/bingqiangzhou.github.io#retypeset-zh my-blog
```

修改 `src/config.ts` 与 `src/content/about/about.md` 后推送到你的 GitHub 仓库，并在 **Settings → Pages** 中将 Source 设为 **GitHub Actions** 即可自动部署。详细配置、更新日志与稳定版下载见 [`retypeset-zh` 分支 README](https://github.com/BingqiangZhou/bingqiangzhou.github.io/blob/retypeset-zh/README.md) 与 [Releases](https://github.com/BingqiangZhou/bingqiangzhou.github.io/releases)。

## 项目结构

```text
├── src/
│   ├── content/
│   │   ├── posts/        # 博客文章（Markdown / MDX）
│   │   ├── collections/  # 合集配置与简介
│   │   └── about/        # 关于页内容
│   ├── pages/            # 页面路由、首页分片数据与 RSS/Atom/OG 端点
│   ├── components/       # 页面组件与交互小部件
│   ├── plugins/          # 自定义 Remark / Rehype 插件
│   ├── config.ts         # 站点信息与主题配置
│   └── content.config.ts # 内容集合 Schema
├── scripts/              # 新建文章、CJK 排版格式化、LQIP 构建脚本
└── public/assets/images/ # 静态图片资源（WebP）
```

## 本地开发

环境要求：Node.js 22+、[pnpm](https://pnpm.io/) 10。

```bash
pnpm install
pnpm dev
```

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 类型检查并启动本地开发服务器 |
| `pnpm build` | 类型检查、生产构建并生成 LQIP 图片占位 |
| `pnpm preview` | 本地预览生产构建结果 |
| `pnpm new-post <文件名>` | 生成新文章模板 |
| `pnpm format-posts` | 格式化全部内容文件的中英文标点与空格 |
| `pnpm lint` / `pnpm lint:fix` | 运行 ESLint 代码检查 / 自动修复 |

> 详细的文章命名、Frontmatter 字段与写作约定见 [AGENTS.md](./AGENTS.md)。

## 技术栈

- [Astro 7](https://astro.build/) — 静态站点生成与内容集合
- [UnoCSS](https://unocss.dev/) — 原子化 CSS 与暗色/亮色主题
- [Shiki](https://shiki.style/) / [KaTeX](https://katex.org/) / [Mermaid](https://mermaid.js.org/) — 代码高亮、公式与图表渲染
- [Pagefind](https://pagefind.app/) — 静态全文搜索
- [astro-og-canvas](https://github.com/delucis/astro-og-canvas) — 构建期自动生成 OG 卡片

## 部署

推送到 `main` 分支后，通过 GitHub Actions（[deploy.yml](.github/workflows/deploy.yml)）自动构建并部署至 GitHub Pages。

## 版权与致谢

- 基于 [Astro](https://astro.build/) 构建，主题源自 [astro-theme-retypeset](https://github.com/radishzzz/astro-theme-retypeset)
- 博客文章内容版权归作者所有，转载请注明出处
