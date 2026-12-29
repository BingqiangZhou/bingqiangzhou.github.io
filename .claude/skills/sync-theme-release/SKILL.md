---
name: sync-theme-release
description: "将 main 分支上的主题代码、样式、组件、插件与依赖更新同步到独立主题模板仓库 BingqiangZhou/astro-retypeset-blog（脚本自动管理 .cache/astro-retypeset-blog/ 缓存克隆，跨电脑零配置），并更新 CHANGELOG.md 与 vX.Y.Z Tag（推送后由 GitHub Actions 自动创建 GitHub Release）。当用户说'同步主题'、'更新主题分支'、'发布主题新版本'、'发一个 release'、'sync theme'、'release theme'时使用此 skill。"
---

# 同步主题更新并发布 `astro-retypeset-blog`（`retypeset-zh`）新版本

将个人博客 `main` 分支上自上次发版以来积累的**纯主题改动**同步到独立公开模板仓库 **`BingqiangZhou/astro-retypeset-blog`**，更新版本号与 `CHANGELOG.md`，验证构建与隐私零残留后打附注标签 `vX.Y.Z`；推送后由模板仓库的 `.github/workflows/release-theme.yml` 自动发布正式 GitHub Release。

## 核心设计（零配置、跨电脑开箱即用）

1. **主仓库彻底纯净**：个人博客仓库只有 `main` 单分支，不需要额外分支、额外 remote 或 `git worktree`。
2. **自动克隆 & 自动对齐**：脚本默认将模板仓库缓存在被 `.gitignore` 忽略的 `.cache/astro-retypeset-blog/` 中；在**任何新电脑**首次运行时自动 `git clone`，每次运行前自动 `git fetch --tags` + `git pull --ff-only`，多台电脑永远保持同步。
3. **精准追踪基线**：模板仓库每次提交都在 commit message 末尾保留 `Synced-From: <main-short-sha>` trailer，自动过滤所有纯文章/图片提交。
4. **先确认再推送**：版本号与 Changelog 先请用户确认；本地提交和打 Tag 完成后，**必须得到用户明确确认后再执行 `git push`**。

---

## 执行流程（5 步闭环）

### Step 1：盘点增量主题改动并确认版本号

在仓库根目录执行：

```bash
pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts inspect
```

脚本会自动克隆/拉取最新的 `.cache/astro-retypeset-blog/`，输出：
- 当前 `main` HEAD、模板仓库当前版本与最新 `v*` 标签、上次 `Synced-From` 基线
- 自上次发版以来所有涉及主题路径的 commits 与变更文件
- Watch 文件 diff（`package.json`、`src/config.ts`、`scripts/new-post.ts`）

> 若提示「No theme-related changes on source since last sync」，直接汇报无需同步并结束。
> 若 `main` 有未提交的主题改动，先提醒用户在 `main` 提交后再同步。

按 **SemVer** 拟定下一版本号（`PATCH` 修复/微调、`MINOR` 新特性/兼容配置、`MAJOR` 破坏性变更），向用户展示待同步 commits、建议版本号及中文更新要点，**得到用户确认后进入 Step 2**。

---

### Step 2：一键同步文件并自动隐私扫描

```bash
pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts sync --version <X.Y.Z>
```

脚本会自动完成：
- 镜像同步 12 个主题目录（自动删除 `main` 中已删的旧文件）
- 覆盖 16 个白名单核心配置与脚本文件
- 智能合并 `package.json`（同步依赖/脚本，保留 `name: "retypeset-zh"` 与新 `version`）
- 自动执行隐私与洁净度扫描（0 个人隐私残留、无 `favicon.png` / `.claude/`）
- 提示 `pnpm-lock.yaml` 是否发生变化（决定 Step 4 是否需要 `pnpm install`）

---

### Step 3：合并 Watch 文件并更新 `CHANGELOG.md`

1. **`src/config.ts` / `scripts/new-post.ts`**：若 Step 1 提示有结构改动，只把**新增/变更的字段结构与通用默认值**合入 `.cache/astro-retypeset-blog/`，绝不带入个人站名、域名、邮箱或社交链接。
2. **`CHANGELOG.md`**：在 `.cache/astro-retypeset-blog/CHANGELOG.md` 顶部按以下标题格式插入新版本章节（供 `release-theme.yml` 精确逐行提取）：

```markdown
## [vX.Y.Z] - YYYY-MM-DD

### 新增
- ...

### 优化
- ...

### 修复
- ...
```

3. **`README.md` / `AGENTS.md` / 示例内容**（按需）：若本次新增、变更或移除了面向用户的特性、命令或配置项，同步更新模板仓库的文档与示例文章（`src/content/posts/`、`src/content/about/about.md`），并把 `README.md` 中的示例版本号更新为 `vX.Y.Z`。若 `main` 删除了不在 `MIRROR_DIRS` 中的旧主题文件（如 `scripts/*`、`src/assets/*`），需在 `.cache/astro-retypeset-blog/` 中一并手动删除。
4. 若手动改过 `src/config.ts` 或其他源码文件，可再跑一次 `sync-theme.ts check` 复核。

---

### Step 4：构建与 Lint 全量验证

```bash
# 仅在首次克隆或 Step 2 提示 pnpm-lock.yaml 变动时执行：
pnpm --dir .cache/astro-retypeset-blog install --frozen-lockfile --prefer-offline --registry=https://registry.npmmirror.com

# 完整类型检查 + 生产构建 + ESLint（node_modules 常驻时仅需几秒）：
pnpm --dir .cache/astro-retypeset-blog build
pnpm --dir .cache/astro-retypeset-blog lint
```

所有检查必须 0 错误通过才允许进入 Step 5。

---

### Step 5：提交、打 Tag 并经确认后推送发版

记下当前博客 `main` 短 SHA（`<main-sha>` = `git rev-parse --short main`）：

```bash
git -C .cache/astro-retypeset-blog add -A
git -C .cache/astro-retypeset-blog commit -m "chore(release): release retypeset-zh v<X.Y.Z>" -m "Synced-From: <main-sha>"
git -C .cache/astro-retypeset-blog tag -a v<X.Y.Z> -m "Release retypeset-zh v<X.Y.Z>"
```

向用户汇报新提交 SHA、`Synced-From` 基线、Tag `v<X.Y.Z>` 与验证结果。**征得用户明确确认后**推送：

```bash
git -C .cache/astro-retypeset-blog push origin main v<X.Y.Z>
```

推送后，`BingqiangZhou/astro-retypeset-blog` 的 `.github/workflows/release-theme.yml` 会自动提取 `CHANGELOG.md` 的 `## [v<X.Y.Z>]` 章节并发布正式 GitHub Release。
