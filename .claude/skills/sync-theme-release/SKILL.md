---
name: sync-theme-release
description: "将 main 分支上的主题代码、样式、组件、插件与依赖更新同步到独立主题模板仓库 BingqiangZhou/astro-retypeset-blog（通过本地桥接分支 retypeset-zh 推送至 theme 远端 main），并更新 CHANGELOG.md 与 vX.Y.Z Release Tag（推送后由 GitHub Actions 自动创建 GitHub Release）。当用户说'同步主题'、'更新主题分支'、'发布主题新版本'、'发一个 release'、'sync theme'、'release theme'时使用此 skill。"
---

# 同步主题更新并发布 `astro-retypeset-blog`（`retypeset-zh`）新版本

将 `main` 分支上自上次发版以来积累的**纯主题改动**安全同步到本地独立孤儿桥接分支 `retypeset-zh`（对应独立模板仓库 `theme` 远端 `BingqiangZhou/astro-retypeset-blog` 的 `main` 分支），更新版本号与 `CHANGELOG.md`，验证构建与隐私零残留后打附注标签 `vX.Y.Z`；推送到 `theme` 远端后由 `.github/workflows/release-theme.yml` 自动在新仓库发布正式 GitHub Release。

## 核心原则

1. **绝不干扰 `main` 工作区**：所有对 `retypeset-zh` 的操作必须在独立的临时 `git worktree` 中完成，绝不在主仓库目录直接 `git checkout retypeset-zh`（避免与正在编辑的草稿文章冲突）。
2. **零个人内容泄漏**：个人文章、合集、配图、站点配置、个人图标、`.claude/skills/` 永不进入 `retypeset-zh`。
3. **精准追踪基线**：每次提交 `retypeset-zh` 必须在 commit message 末尾保留 `Synced-From: <main-short-sha>` trailer，确保下次同步能精准筛出增量主题 commits。
4. **先确认再推送**：版本号 + Changelog 摘要先请用户确认；本地提交和打 Tag 完成后，**必须得到用户明确确认后再执行 `git push`**（推送 Tag 会立即触发 GitHub Release 发布）。

---

## 执行流程（8 步闭环）

### Step 1：盘点增量主题改动

在仓库根目录执行检查脚本：

```bash
pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts inspect
```

脚本会读取 `retypeset-zh` 最新提交里的 `Synced-From:` 基线，并输出：
- 当前 `main` HEAD、`retypeset-zh` 当前版本号与最新 Tag
- 自上次同步以来所有涉及主题路径的 commits（已自动过滤纯文章/图片提交）
- 变更文件清单
- 需要人工/AI 核对的 watch 文件 diff（`package.json`、`src/config.ts`、`scripts/new-post.ts`）

> 若提示「No theme-related changes on source since last sync」，向用户汇报当前无待同步的主题改动并结束（除非用户仅想修改文档或补发 Release）。
> 若 `main` 上有尚未提交的主题改动，先提醒用户在 `main` 提交后再同步，确保 `Synced-From` 基线指向真实 commit。

---

### Step 2：拟定版本号与变更摘要（请用户确认）

根据 Step 1 列出的主题 commits，按 **SemVer** 建议下一版本号：
- `PATCH`（`v1.0.x`）：Bug 修复、样式微调、无新配置项的小优化、安全依赖补丁
- `MINOR`（`v1.x.0`）：新增主题特性/组件/插件、向后兼容的新配置项、显著性能优化
- `MAJOR`（`vX.0.0`）：破坏性配置变更、框架大版本升级（如 Astro 大版本升级且需用户改配置）

向用户展示：
1. 待同步的主题 commits 清单
2. 建议的新版本号（如 `v1.1.0`，对应 Tag `v1.1.0`）
3. 拟写入 `CHANGELOG.md` 的中文更新要点（分为「新增」「优化」「修复」「升级注意」等小节，面向主题使用者而非个人博客读者）

得到用户确认版本号与更新范围后再进入 Step 3。

---

### Step 3：创建临时 worktree 并执行确定性同步

在临时目录检出 `retypeset-zh` 分支（Windows 可使用系统临时目录或 agent scratch 目录）：

```bash
git worktree add <temp-dir>/retypeset-zh retypeset-zh
```

运行同步脚本：

```bash
pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts apply \
  --worktree <temp-dir>/retypeset-zh \
  --version <X.Y.Z>
```

脚本会自动完成：
- **镜像同步** 12 个主题目录（先删旧再提取，确保 `main` 上已删除的旧组件/样式在 `retypeset-zh` 同步删除）
- **白名单覆盖**核心配置文件、构建脚本与公共静态资源
- **智能合并 `package.json`**：同步依赖与脚本，同时锁定 `"name": "retypeset-zh"` 并更新 `"version": "<X.Y.Z>"`

---

### Step 4：审慎合并 Watch 文件 & 更新文档

1. **`src/config.ts`**：如果 Step 1 中 `src/config.ts` 出现了结构变化（新增/删除/重命名配置字段或注释），手动把**字段结构与通用默认值**合入 `<temp-dir>/retypeset-zh/src/config.ts`，**绝不**带入个人站名、域名、邮箱或社交链接。
2. **`scripts/new-post.ts`**：如果有功能改进，同步逻辑并保持注释去个人化（不引用 `.claude/skills/`）。
3. **`CHANGELOG.md`**：在 `<temp-dir>/retypeset-zh/CHANGELOG.md` 顶部插入新版本区块，**必须严格使用以下标题格式**（供 `.github/workflows/release-theme.yml` 精确匹配提取）：

```markdown
## [vX.Y.Z] - YYYY-MM-DD

### 新增
- ...

### 优化
- ...

### 修复
- ...

### 升级指南（如有配置或依赖变化）
- ...
```

4. **`README.md` / `AGENTS.md`**（按需）：若本次新增了面向用户的特性、命令或配置项，顺带更新 `<temp-dir>/retypeset-zh/README.md` 与 `AGENTS.md`（若 README 中有示例版本的 `git clone -b v...` 命令，也同步更新为新版本号）。

---

### Step 5：隐私检查、构建与 Lint 全量验证

在临时 worktree 依次执行全部验证：

```bash
# 1. 隐私与洁净度检查（0 个人残留、无孤儿 LQIP、无个人 favicon / .claude）
pnpm exec tsx .claude/skills/sync-theme-release/scripts/sync-theme.ts check --worktree <temp-dir>/retypeset-zh

# 2. 安装依赖（本地环境若 npmjs 不可达，显式加 --registry=https://registry.npmmirror.com）
pnpm --dir <temp-dir>/retypeset-zh install --frozen-lockfile --prefer-offline --registry=https://registry.npmmirror.com

# 3. 完整构建（astro check + astro build + apply-lqip）与 ESLint
pnpm --dir <temp-dir>/retypeset-zh build
pnpm --dir <temp-dir>/retypeset-zh lint
```

所有检查必须全部 0 错误通过才允许进入 Step 6。

---

### Step 6：本地提交与创建附注 Tag

记下本次同步对应的 `main` 短 SHA（`<main-sha>`，即 `git rev-parse --short main`）：

```bash
git -C <temp-dir>/retypeset-zh add -A
git -C <temp-dir>/retypeset-zh commit -m "chore(release): release retypeset-zh v<X.Y.Z>" -m "Synced-From: <main-sha>"
git -C <temp-dir>/retypeset-zh tag -a v<X.Y.Z> -m "Release retypeset-zh v<X.Y.Z>"
```

> 注：在 Windows 环境下若一次暂存几十个代码文件导致 `lint-staged` 报错 `The command line is too long`，在已确认全量 `pnpm lint` 0 错误通过的前提下，可使用 `git commit --no-verify` 完成提交，并向用户说明。

---

### Step 7：清理临时 worktree

移除临时目录并清理 worktree 元数据（Windows 若 `node_modules` 路径过长，先用 `robocopy /MIR` 清空目录后再 `git worktree prune`）：

```bash
git worktree remove --force <temp-dir>/retypeset-zh
git worktree prune
```

检查主仓库 `git status` 确认 `main` 工作区完好无损。

---

### Step 8：汇报并等待用户确认推送

向用户汇报：
- `retypeset-zh` 新提交 SHA 与 `Synced-From` 基线
- 新建的本地 Tag `v<X.Y.Z>`
- 变更文件摘要与验证结果

**征得用户明确确认后**，执行推送到独立模板仓库 `theme`（`BingqiangZhou/astro-retypeset-blog`）触发 GitHub Actions 自动创建正式 Release（**注意：推到 `theme` 而不是 `origin`**）：

```bash
git push theme retypeset-zh:main v<X.Y.Z>
```

推送后，`BingqiangZhou/astro-retypeset-blog` 的 `.github/workflows/release-theme.yml` 会自动从 `CHANGELOG.md` 提取 `## [v<X.Y.Z>]` 章节并发布 GitHub Release（附带纯净的 `Source code (zip)` 与 `Source code (tar.gz)`）。
