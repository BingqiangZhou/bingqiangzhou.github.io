---
title: CMU 11-768 AI Agents（六）：编码 Agent——从补全到软件工程
published: 2026-12-08
description: CMU 11-768 第六讲完整笔记：代码模型的预训练、中训练与执行奖励 RL，InCoder 的 infilling 与右上下文价值，HumanEval/pass@k 与 NoFunEval，localize-edit-verify 循环与 Agentless，bash/整文件/search-replace/diff 四种工具形态，SWE-bench/SWE-Gym/SWE-smith 的训练数据工程，多 harness 训练，以及前端、库实现、CI 修复等更广的软件任务。
category: 学习笔记
tags: [Agent, AI编程, Harness, 强化学习, 前端]
abbrlink: cmu-agents-2026-06
toc: true
collection: cmu-agents-2026
collectionOrder: 6
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜**（六）编码 Agent**（本篇）｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第六讲是 Neubig 讲编码 Agent，副标题是「从代码补全到软件工程」。这讲信息量极大，82 页幻灯片，基本把「coding agent 是怎么被造出来的」拆了一遍：从预训练语料、tokenizer、infilling 目标，到 agent 的工具集、编辑格式、训练环境，再到前端、库实现、CI 修复这些更外围的任务。

他的开场先纠了个偏：标题叫 coding agents，但前半段讲的其实是**会写代码的语言模型**，还不是 Agent。这两件事要分开看，因为训练方法和失败模式完全不同。

## 一、三个层次：写代码、改仓库、做开发

Neubig 把「coding」拆成三层：

| 层次 | 做什么 | 典型形态 |
|---|---|---|
| 单次补全 | 从 prompt 生成一段代码 | 聊天里「帮我写个柱状图」 |
| 改仓库 | 多文件修改、修 issue、加功能 | coding agent 读 repo、改文件、跑测试 |
| 做开发 | 需求、评审、发布、维护 | 完整的软件生命周期 |

这门课主要讲后两层，但第一层是地基——**没有会写代码的模型，后面都免谈**。

他也给了 Agent 的三要素：**prompt、tools、LLM**。因为前两讲已经讲了上下文、记忆、规划，这一讲把重点放在「工具」和「模型」上。

## 二、单步代码模型：语言、编辑、推理

要写出能用的代码，模型需要三样能力：

- **语言**：语法、API、惯用法；
- **编辑**：条件化「洞」的两侧，而不是只会从左往右续写；
- **推理**：从规格推导行为，尤其是竞赛题那种多步推理。

### 2.1 预训练：语料、清洗、tokenizer

Neubig 说了一句很绝对的话：**现在没有不会写代码的语言模型**。代码是语言模型最有价值的用例之一，但它不是免费的。

预训练阶段要做的事：

1. **混合语料**：网页文本、技术文章、数学、源码、文档。不能只有代码，否则模型听不懂人话。
2. **保留结构**：缩进、文件边界、API、文本与代码的对应关系。早期 NLP 会把连续空白压成一个空格——这在 Python 里是灾难。
3. **边训边评**：按领域看 held-out loss，同时跑功能型 coding 任务。

数据清洗比文本模型更难，因为代码分布很特殊：

- **按语言和来源过滤**：去掉自动生成的大量 dump、坏编码、低价值重复；
- **去重**：fork、vendored library、几乎相同的文件、抄来的题解。GitHub 上同一个仓库可能有几万个 fork，直接下载就废了；
- **记录来源**：许可证、抓取日期、opt-out、敏感数据过滤。他讲了个很现实的风险：你训了 proprietary license 的代码，模型赚了十亿，两年后对方找上门要一亿；
- **防泄漏**：按仓库或题目族切分，评测集要去污染。还有 API key——「请不要把 key push 到仓库」，但总有人这么做，所以要用 TruffleHog 这类工具扫。

**tokenizer** 是代码模型特有的坑：

- 标识符可能跨 token，要学 code-aware 的 subword；
- 空白必须保留，因为空格、tab、换行都是语法或字面量；
- 高频空白要压缩成 token，而不是一个空格一个 token。

幻灯片里给了 StarCoder2 的真实切分：`if·ready:↵····return·value↵` 被切成 `if | ·ready | : | ↵··· | ·return | ·value | ↵`。这里 `·` 是空格、`↵` 是换行、`|` 是 token 边界。

课堂讨论里有个很好的细节：如果让 BPE 跨空白合并，能得到更紧凑的表示（Encoding 论文里大约省 40% token），但会破坏自动补全——`import numpy as np` 可能变成一个 token，模型想在 `import numpy` 处停下都做不到。所以大多数模型还是把空白单独处理。

另一个现象是**语言偏见**：你不指定语言，模型大概率写 Python；要仪表盘，它会写 React。Neubig 自己的例子很逗：他把一个 Python 数据管线转成 Rust，模型转完了，但之后每次跑还是用 Python，他只能反复说「用 Rust、用 Rust」。

### 2.2 中训练：加代码，但别把通用能力训没

预训练之后是继续训练（mid-training / continual pre-training）。两个公开案例很有代表性：

- **Code Llama**：在 Llama 2 上再训 **500B token**，7B/13B/34B 三个尺寸；
- **Qwen2.5-Coder**：对比不同配比的效果。

Qwen2.5-Coder 那张表很值得看：

| Code / Text / Math | Common Code | MATH | MMLU |
|---|---|---|---|
| 100 / 0 / 0 | 49.8 | 10.3 | 23.8 |
| 70 / 20 / 10 | 48.3 | 33.2 | 62.9 |

纯代码训练只让代码分数高 1.5 分，却把数学从 33.2 打到 10.3、MMLU 从 62.9 打到 23.8。**没有人会用一个只会写代码的模型**，所以配比要经验性地调。

长上下文也是中训练的重点。naive 做法是把整个 repo 的文件拼起来，但「大多数像样的代码库都超过 1M token」——Google 的 monorepo 据说是几十亿行。所以要用**连贯序列**：同目录的文件、按依赖图串起来的文件。Qwen2.5-Coder 从 8K 训到 32K，再用 YaRN 扩到 128K；验证方式是跨文件补全、infilling、短上下文保持。

### 2.3 Infilling：让模型学会看「右边」

这是 Daniel 的 InCoder 工作。motivation 很直观：

```python
def is_positive(x: int) -> ____:
    return x > 0
```

只看左边，「is_positive」也许能猜 `bool`，但也可能是 `str`、`int`、某个 enum；看了右边的 `return x > 0`，答案基本锁定 `bool`。

做法是把 infilling 变成自回归：

- **训练**：`prefix [M0] suffix [M0] span [END]`
- **推理**：`prefix [M0] suffix [M0] → 生成 span`

多个洞就用不同的 sentinel（M0、M1……），每个 sentinel 标记一个位置。这个目标还能零样本做补全、类型推断、生成注释、重命名变量。

效果（InCoder 论文，HumanEval 派生的 infilling 任务）：

| 推理方式 | 用右上下文 | 单行通过率 | 多行通过率 |
|---|---|---|---|
| 从左到右，1 个候选 | 否 | 48.2% | 24.9% |
| 从左到右，10 个候选重排 | 仅重排 | 54.9% | 28.2% |
| 因果掩码 infilling | 生成时用 | **69.0%** | **38.6%** |

更重要的是，学 infilling 不会牺牲普通补全：

| 训练目标 | HumanEval pass@1 | MBPP pass@1 |
|---|---|---|
| 从左到右 | 6.0% | 8.9% |
| 因果掩码 | 8.0% | 10.9% |

（两组都是 52B token 的等量预算。）

### 2.4 还能从代码里学什么

除了「预测下一个 token」，代码还能提供很多监督信号：

- **commit diff**：改前文件 + commit message → 改后/diff（OctoPack）；
- **diagnostics**：坏代码 + 报错 → 修复（DrRepair）；
- **测试**：程序 + 测试结果 → 奖励（CodeRL）；
- **执行轨迹**：程序 → 执行到的行 + 状态（CodeExecutor）。

这几类信号后面都会以不同形式回到 Agent 训练里。

## 三、评估生成代码：从字符串到行为

### 3.1 字符串匹配为什么不够

最朴素的是 exact match：生成的代码和参考解一模一样吗？问题很明显：

- 参考解 `return x > 0`，生成 `return x >= 0`，只差一个等号，但在 `x=0` 时行为错；
- 生成 `return not (x <= 0)`，字符串完全不同，但对整数完全等价。

BLEU-4 也不行，它测 n-gram 重叠，对代码这种「小改动、大行为差异」的分布很不敏感。于是有 CodeBLEU（加语法树和数据流）、CodeBERTScore（用预训练表示算相似度）。

### 3.2 执行才是金标准

功能评估（functional evaluation）直接跑测试：

- 候选函数 + 测试用例（输入、期望输出）；
- 在隔离运行时里跑，限制时间和内存；
- 逐条比较输出。

好处是接受任何正确实现；坏处是**有限测试会漏掉错误行为**，而且需要可信测试、依赖和隔离环境。EvalPlus 这类工作专门研究「测试够不够」。

常见的基准：

- **HumanEval**：164 个手写 Python 函数，docstring → 补全，隐藏单元测试；
- **CodeContests**：竞赛题，statement → 完整程序，编译 + 测试；
- **pass@k**：采样 k 个程序，至少一个全过就算成功。

### 3.3 非功能需求也要评

NoFunEval（Singhal et al., 2024）有 **397 个代码编辑任务**，测的不是「对不对」，而是：

- **运行时效率**：跑测试 + 计时，算加速比；
- **延迟/资源**：和参考编辑比，算 DiffBLEU；
- **可维护性/安全**：静态检查 + 编辑匹配，比如 CodeQL × DiffBLEU。

Neubig 承认，单步模型的训练基本只看「对不对」，效率很少进目标；Agent 时代才更常把成本、延迟算进去。

### 3.4 用测试结果做 RL

DeepCoder（Luo et al., 2025）的循环很标准：

1. 采样多条「推理 + 代码」；
2. 跑测试，得到 pass/fail 奖励；
3. 提高通过样本的概率；
4. 用更新后的模型再采样。

他们展示了响应长度从 **16K 扩到 32K** 的效果，评测时给到 **64K**（不再训练），在 LiveCodeBench 上持续提升。这条线说明：**代码是 RL 最理想的试验场之一**，因为奖励可执行、可验证。

## 四、Agentic coding：localize–edit–verify 循环

单步模型是「prompt 进、代码出」；Agent 是「issue + 现有文件进、搜索/编辑/跑测试循环、patch + 证据出」。

Neubig 用一个很典型的 bug 串起三步：

```python
# config.py
return config.get("retries") or 3
```

问题是：`retries = 0` 时，`0` 是 falsy，会被 `or` 替换成 3。

### 4.1 Localize：先定位，再复现

```bash
$ rg 'retries' buggy_config.py
return config.get("retries") or 3

$ RETRY_MODULE=buggy_config python3 -m unittest test_config.RetryTests.test_zero
AssertionError: 3 != 0
FAILED (failures=1)
```

这一步的关键不是「搜到文件」，而是**复现行为**。能跑出一个失败的测试，你才知道自己改的是不是那个地方。

### 4.2 Edit：只改默认值规则

```python
value = config.get("retries")
return 3 if value is None else value
```

从「所有 falsy 都取默认」改成「只有 None 取默认」，让显式的 0 活下来。

### 4.3 Verify：跑测试 + 看回归

```bash
$ python3 -m unittest -v test_config
missing   → 3   PASS
None      → 3   PASS
zero      → 0   PASS
positive  → 2   PASS
Ran 4 tests: OK
```

如果还有失败，就用失败信息指导下一次 localize/edit。这就是 Agent 版的主循环。

### 4.4 另一种做法：Agentless

Agentless（Xia et al.）不走工具循环，而是固定三段：

1. **定位**：先预测要改哪些文件，再预测类/函数，再定位到行；
2. **生成 patch**：单步模型直接写补丁；
3. **验证/重排**：用测试或模型挑选。

Neubig 说这东西「在很短一段时间里令人沮丧地有效」——因为当时的模型被大量训练成「单步解题」，并不擅长工具调用和验证循环。现在大家基本都用 Agent 了，但 Agentless 仍然提醒我们：**固定工作流在结构稳定的任务上很强**。

## 五、工具集：一个 bash 够不够

### 5.1 只用 bash

mini-SWE-agent 的答案是「够」：

- 读/搜：`rg`、`cat`、`find`；
- 改文件：`sed`、`python -c`、`patch`；
- 执行检查：`pytest`、构建命令。

一个 shell 接口，返回输出、退出码、超时。理论上这就能实现一个 coding agent。

但 Neubig 马上给了反例：用 `sed` 替换一行，如果内容里有反斜杠，你得数清楚要几个转义；用 heredoc 写 Python，引号嵌套很快失控。**bash 不是为「精确编辑」设计的接口**。

### 5.2 文件编辑的三种形态

| 形态 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| 整文件写 | 直接写完整文件 | 简单、不会歧义 | 重复未改代码，浪费 token |
| Search / Replace | 给旧片段和新片段 | 紧凑 | 需要唯一匹配 |
| Diff / Patch | 给统一 diff 或 file-operation patch | 结构化、可审计 | 行号容易错 |

代表实现：Pi/OpenCode/OpenHands 的 write；Aider 的 search-replace 块；Codex 的 `*** Begin Patch` 文件操作格式。

**格式能造成巨大差异**。Aider 的 refactoring 基准（89 个 Python 任务，GPT-4 Turbo）：

| 编辑格式 | 成功率 |
|---|---|
| SEARCH / REPLACE | 20% |
| 简化 unified diff | **61%** |

Neubig 的解释是训练数据分布：GPT-4 Turbo 见过更多 diff。他还提到 Gemini 有一段时间在很多 harness 上表现差，就是因为它的编辑格式和别人不一样——「这可以是个非常非常大的瓶颈」。

## 六、找相关代码：搜索 + 依赖图

最常用的是 `rg`：从症状出发，顺着值追。

```bash
rg 'retries' .
```

但大型仓库里，一个 flag、一个 loader、一个 retry loop 都可能命中。LocAgent（Chen et al., 2025）给 Agent 一个「依赖图导航」工具：从 `config.py` 跳到 `cli.py`，再跳到 `test_config.py`、`client.py`，把相关邻域检索出来再执行验证。

Neubig 的评价很实在：**这类方法很难稳定打赢简单搜索**。依赖图能提供线索，但真正确认还得靠跑测试。

## 七、评估与训练：把 GitHub 变成环境

### 7.1 SWE-bench 的构造

SWE-bench 的 pipeline 很巧：

1. 取一个真实 GitHub issue；
2. 取 issue 被解决**之前**的仓库状态；
3. 取随 PR 一起进来的测试；
4. Agent 生成 patch → 应用 → 跑测试；
5. 相关测试全过给 1，否则 0。

测试分两类：

- **FAIL_TO_PASS**：修之前失败、修之后通过——测「你真的修好了吗」；
- **PASS_TO_PASS**：修之前通过、修之后还得通过——测「你有没有弄坏别的」。

一个工程细节：Django、NumPy 这种仓库跑全套测试要 5–10 分钟，所以 SWE-bench 选了**一个小子集**作为判定标准。

### 7.2 造可运行的训练环境

要训练，光有评测集不够，得有**可运行环境**：

- 起始状态：文件 + 依赖 + 测试命令；
- issue：请求的行为 + 复现方式；
- 检查：bug 之前失败、修复后恢复。

SWE-Gym 就是干这个的。他们用 **500 个训练样例**，把一个原本约 **11%** 成功率的模型拉到了可用水平；再配合「采样多条 + 学习型 verifier 重排」，还能继续涨。

### 7.3 用变异造无限数据

SWE-Gym 的瓶颈是「一个训练样例需要一个 PR」。SWE-smith 换了思路：

1. 准备一个能跑的 baseline（四个测试全过）；
2. **变异代码，不动测试**：把 `3 if value is None else value` 改成 `3 if not value else value`；
3. 保留「新出现的失败」；
4. 于是你得到一个「请修好它」的合成任务。

这就是软件工程里的 mutation testing：如果变异之后测试还全过，说明测试没覆盖到。反过来，变异后测试失败，就得到了一个可验证的 bug。

好处是**几乎无限、极轻量**；坏处是**不自然**——真实 bug 的分布和随机变异不一样。

### 7.4 多语言、多 harness

- **Multi-SWE-bench / SWE-bench Multilingual**：扩到 Python 之外。难点是构建/测试约定不同（`pyproject.toml` + pytest、`package.json` + npm、`Cargo.toml` + cargo），但 Agent 现在很会读配置。
- **多 harness 训练**：harness = prompt + 工具 + 循环 + 上下文管理。同一个模型，换 harness 就可能掉点，因为编辑格式、工具 schema 不一样。所以模型厂商会同时在 OpenHands、OpenCode、Codex 等多个 harness 上训；Nemotron 3 Ultra 的配方是**每个任务分布至少 2 个 harness**。

### 7.5 终局奖励的归因难题

R2E-Gym 那页说得很到位：多步修复的 RL，奖励是「最后修好了吗」，但**一次晚期的失败并不能告诉你前面哪一步错了**。这是 credit assignment 问题，也是后面 RL 讲的核心。

## 八、前端：浏览器是验证器

前端任务的特殊之处在于「对不对」不只由单元测试决定，还要看**渲染出来的样子**。

SWE-bench Multimodal 专门收前端 bug，issue 里带截图。验证有两条路：

- **GUI agent**：让 Agent 真的在浏览器里点、输入、看截图（下一讲的主题）；
- **Playwright 脚本**：让模型写一段可重复的检查：

```python
page.fill("#name", "   ")
page.click("#save")
expect(page.locator(".error")).to_be_visible()
page.screenshot(path="after.png")
```

前者的优势是自适应，后者是可重复、可进 CI。实际系统常常两者都用：Agent 探索，脚本回归。

一个反直觉的结果：GLM 5.2 不是多模态模型，却在 front-end design arena 上拿过第一。Neubig 说这动摇了他「前端必须多模态」的假设，但他仍然认为视觉验证很重要。

## 九、更广的软件工程：inner loop 之外

Neubig 引了「内外循环」的说法：

- **inner loop**：改代码、跑测试、修 bug——前面讲的都是这个；
- **outer loop**：需求、评审、发布、监控、维护。

微软 2019 年对 **5,928 个工作日**的自我报告调查显示：写代码只占 **15%**，会议和邮件 25%，调试 14%，跑测试 8%，代码评审 8%，需求/文档 6%，等等。

这就解释了为什么「coding agent 很强」不等于「软件工程被解决」。课程列了一串更广的任务：

| 任务 | 基准 | 评什么 |
|---|---|---|
| 定位 | CodeScout | 文件/模块/函数三级 F1 |
| 从零做应用 | ViBench（15 个 zero-to-one、45 个 vibe-on-ref、45 个 vibe-on-vibe） | 人写的浏览器测试计划 |
| 实现库 | Commit0、ProgramBench | 包级测试 / 反编译二进制后行为对齐 |
| 长期维护 | SWE-Milestone | 连续多个 issue 后仓库是否还可维护 |
| 生成测试 | SWT-Bench | 新测试能否区分 buggy/fixed |
| 修 CI | LCA CI Builds Repair | 构建是否恢复（如 Node 16 vs 要求 >=18） |

### 9.1 训练能迁移到新任务吗

Hybrid-Gym（2026）给了个很漂亮的迁移结果（32B）：

| 任务 | Base 32B | Hybrid-Gym 32B |
|---|---|---|
| SWE-bench Verified（修复） | 7 | **32.4** |
| SWT-Bench Verified（生成测试） | 9.01 | **16.86** |
| Commit0 Lite（实现库） | 8.34 | **13.45** |

也就是说，在「修复」上学到的搜索、编辑、验证能力，能迁移到「写测试」「实现库」这些不同任务上。SWE-Playground 则更进一步：自动生成项目，给 Agent 练手。

## 十、预测代码行为：世界模型

最后一节很短（时间不够），但方向很有意思：**让模型预测「执行这段代码会发生什么」**，而不是真的跑。

动机是省成本：如果模型能可靠预测测试结果，Agent 就不用每次真执行。

难点在于 Python 的语义细节。幻灯片里的例子：

```python
items = [1]
alias = items
alias.append(2)
result = len(items)
```

正确答案是 `items = [1,2]`、`result = 2`；如果模型把 `alias = items` 当成拷贝，就会预测 `result = 1`。**别名、可变对象、作用域、异常**，这些都是世界模型的坑。

什么时候预测有用？设想两个候选修复 A（对）和 B（错），模型预测「A 失败、B 通过」，于是选了 B——预测错了，决策就错了。所以评估不能只看「预测准确率」，要看**任务成功率 + 总延迟/token/工具调用**。

相关工作是 CWM（Code World Model）和 Code World Models / GIF-MCTS：前者用执行轨迹训模型，后者把模拟器用于搜索。Neubig 留了几个开放问题：预测更好是否带来更好决策？省下的成本够不够抵消错误？什么时候该回退到真执行？

## 十一、五类失败模式

把整讲串起来，coding agent 的失败大致可以归成五类。这个分类对调试很有用，因为**每一类的修法完全不同**。

| 失败模式 | 表现 | 该修什么 |
|---|---|---|
| **定位错** | 改了不相关文件，或只改了症状 | 搜索工具、依赖图、先复现 |
| **编辑越界** | 顺手重构、删了无关代码、格式全变 | 编辑格式、diff 约束、最小改动 |
| **测试误读** | 把 flaky 当失败、把超时当通过 | 隔离环境、重跑、读测试源码 |
| **环境不一致** | 本地过、CI 不过；依赖版本不同 | 锁定镜像/依赖，用同一套命令 |
| **奖励投机** | 改测试、抄答案、打印调试语句留在 patch | verifier 审计、独立检查、过程监控 |

前四类靠「更好的工具 + 更严的环境」解决，第五类靠「更好的评测 + 监控」。Neubig 在讲 SWE-Gym 时说过一句很实在的话：**成功的轨迹也可能是脏的**——所以第五类不是模型「学坏了」，而是数据里本来就有。

## 我的四条 takeaway

1. **代码能力是训出来的，不是 prompt 出来的。** 语料配比、tokenizer、infilling 目标、长上下文课程，每一步都会在 Agent 的成功率上体现。
2. **编辑格式是被低估的瓶颈。** Aider 的 20% vs 61% 说明，同一模型换个 patch 格式就能差三倍；选 harness 时要看它和模型训练分布是否匹配。
3. **环境比算法稀缺。** SWE-Gym、SWE-smith、SWE-Playground 的价值不在于 benchmark，而在于**把真实仓库变成可运行、可验证、可大量生成的训练环境**。
4. **写代码只占软件工程的 15%。** 定位、评审、测试生成、CI 修复、长期维护，才是 Agent 接下来要啃的部分。

## 延伸阅读

- [StarCoder（Li et al., 2023）](https://arxiv.org/abs/2305.06161)｜[Code Llama（Rozière et al., 2023）](https://arxiv.org/abs/2308.12950)｜[Qwen2.5-Coder（Hui et al., 2024）](https://arxiv.org/abs/2409.12186)
- [InCoder（Fried et al., ICLR 2023）](https://arxiv.org/abs/2204.05999)｜[CodeBLEU（Ren et al., 2020）](https://arxiv.org/abs/2009.10297)｜[CodeBERTScore（Zhou et al., EMNLP 2023）](https://arxiv.org/abs/2302.05527)
- [HumanEval（Chen et al., 2021）](https://arxiv.org/abs/2107.03374)｜[NoFunEval（Singhal et al., 2024）](https://arxiv.org/abs/2410.03249)｜[DeepCoder（Luo et al., 2025）](https://arxiv.org/abs/2503.14378)
- [Agentless（Xia et al., 2024）](https://arxiv.org/abs/2407.01489)｜[SWE-bench（Jimenez et al., ICLR 2024）](https://arxiv.org/abs/2310.06770)｜[SWE-Gym](https://arxiv.org/abs/2412.21139)｜[SWE-smith](https://arxiv.org/abs/2504.21798)
- [LocAgent（Chen et al., 2025）](https://arxiv.org/abs/2503.09089)｜[SWE-bench Multimodal](https://arxiv.org/abs/2410.03859)｜[SWT-Bench](https://arxiv.org/abs/2406.12952)｜[Commit0](https://arxiv.org/abs/2412.05210)
- [Aider 的编辑格式实验](https://aider.chat/docs/more/edit-formats.html)｜[mini-SWE-agent](https://github.com/swe-agent/mini-swe-agent)｜Code World Models、CWM、SWE-Playground / Hybrid-Gym 等新工作见课程幻灯片
- [课程幻灯片 lecture-06-coding-agents.pdf](https://www.cmu-agents.com/slides/lecture-06-coding-agents.pdf)｜[本讲视频](https://www.youtube.com/watch?v=1BWeH1oOM7k&list=PLSN0qpDfUvTM&index=6)
