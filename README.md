# 惟愿此心无怨尤

> TO BE, TO UP.

[Bingqiang Zhou](https://github.com/BingqiangZhou) 的个人博客，始于 2019 年，用来更系统地学习与沉淀知识——涵盖 AI / Agent 实践、技术学习笔记、读书与播客/视频笔记、效率工具等。基于 [Astro 7](https://astro.build/) 构建，主题深度定制自 [astro-theme-retypeset](https://github.com/radishzzz/astro-theme-retypeset)。

[在线阅读](https://bingqiangzhou.github.io/) · [合集](https://bingqiangzhou.github.io/collections/) · [搜索](https://bingqiangzhou.github.io/search/) · [关于](https://bingqiangzhou.github.io/about/) · [RSS](https://bingqiangzhou.github.io/rss.xml) · [Atom](https://bingqiangzhou.github.io/atom.xml) · [llms.txt](https://bingqiangzhou.github.io/llms.txt) · [使用同款主题](https://github.com/BingqiangZhou/astro-retypeset-blog)

## 特性

- **极简排版**：中文字体排印与亮/暗双色主题（oklch 暖调水墨体系），桌面 `xl+` 三栏齐平布局，首页配备竖向墨水脊线时间线与写作日历/热力图
- **知识网络与合集体系**：构建期零 JS 反向链接（「被以下文章引用」）与 IDF 加权相关文章推荐（「延伸阅读」）；合集支持状态筛选、本地已读追踪与文章内双标签目录及上下篇导航（`src/content/collections/`）
- **全文检索与主题聚落**：首屏 SSR + 单一共享静态索引（`/search-index.json`）即时驱动首页滚加载、日历、多标签/年份/体裁分面筛选与长尾标签懒水合，按需加载 Pagefind 进行关键词全文检索；14 个核心主题提供独立 `/tags/[tag]/` 主题页
- **深度长文阅读体验**：万字长文非侵入式断点续读、宽表格纯 CSS 横向滚动阴影提示、图片放大图注展示与旧技术评测静默时效提示
- **轻量性能**：统一 `160ms` `root` View Transition 与 `pointerdown` 预加载、按页按需挂载正文/公式/Mermaid 脚本、全站混合 WebP 图片与构建期固有宽高/懒加载
- **写作与分发友好**：支持 Shiki 语法高亮、KaTeX 数学公式、Mermaid 图表（点击放大）、自定义提示框（`:::note/tip/important/warning/caution`）；自动生成 OG 分享卡片（`astro-og-canvas`）、RSS / Atom 订阅、Sitemap，以及面向 AI Agent 的 `/llms.txt` 与 `/posts/<slug>.md` 纯净原文

## 使用同款主题（`astro-retypeset-blog`）

如果你想使用同款博客主题快速搭建自己的博客，可以直接前往独立的纯净主题模板仓库 **[BingqiangZhou/astro-retypeset-blog](https://github.com/BingqiangZhou/astro-retypeset-blog)**（不含任何个人文章与历史图片，内置示例文章、合集与开箱即用的 GitHub Pages 工作流）：

- **一键建库（推荐）**：打开 [BingqiangZhou/astro-retypeset-blog](https://github.com/BingqiangZhou/astro-retypeset-blog)，点击右上角 **Use this template → Create a new repository**；
- **或直接克隆**：
  ```bash
  git clone https://github.com/BingqiangZhou/astro-retypeset-blog.git my-blog
  ```

修改 `src/config.ts` 与 `src/content/about/about.md` 后推送到你的仓库，并在 **Settings → Pages** 中将 Source 设为 **GitHub Actions** 即可自动部署。版本历史与稳定版压缩包见 [Releases](https://github.com/BingqiangZhou/astro-retypeset-blog/releases)。

## 项目结构

```text
├── src/
│   ├── content/
│   │   ├── posts/        # 博客文章（Markdown）
│   │   ├── collections/  # 合集配置与简介
│   │   └── about/        # 关于页内容
│   ├── pages/            # 页面路由、共享静态索引、/llms.txt、/posts/[slug].md 与 RSS/Atom/OG 端点
│   ├── components/       # 页面组件与交互小部件
│   ├── plugins/          # 自定义 Remark / Rehype 插件
│   ├── config.ts         # 站点信息与主题配置
│   ├── taxonomy.ts       # 内容体裁、核心主题与标签校验配置
│   └── content.config.ts # 内容集合 Schema
├── scripts/              # 新建文章、CJK 排版格式化、WebP 图片优化与内容体检脚本
└── public/assets/images/ # 静态图片资源（混合 WebP）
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
| `pnpm build` | 类型检查与生产构建（含 Pagefind 搜索索引与共享静态索引） |
| `pnpm preview` | 本地预览生产构建结果 |
| `pnpm new-post <文件名>` | 生成新文章模板（支持 `--category` / `--tag` / `--collection`） |
| `pnpm format-posts` | 格式化全部内容文件的中英文标点与空格 |
| `pnpm optimize-images` | 智能混合 WebP 优化 `public/assets/images/` 静态配图并自动更新引用 |
| `pnpm check:posts` | 体检文章断链、图片完整/格式、CJK 加粗陷阱、正文 H1 与标签规范（支持 `--strict` / `--orphans`） |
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
