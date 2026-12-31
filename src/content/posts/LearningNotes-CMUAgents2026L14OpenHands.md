---
title: CMU 11-768 AI Agents（十四）：OpenHands——从开源 Agent 到软件工厂
published: 2026-12-08
description: CMU 11-768 第十四讲完整笔记：从 Copilot、SWE-bench、Devin 到 OpenDevin 的两周诞生，OpenHands SDK 的 LLM/工具/Conversation/Workspace 抽象、自定义工具、持久化、上下文压缩、Docker 远程执行与动作确认，单 Agent 与多 Agent 的分工边界，本地/云端与 IDE/GUI/CLI/集成四种界面，20 人用户研究，以及 issue triage、PR review、软件工厂与 SkillRefiner 的反馈飞轮。
category: 学习笔记
tags: [Agent, AI编程, OpenHands, Multi-Agent, Docker]
abbrlink: cmu-agents-2026-14
toc: true
collection: cmu-agents-2026
collectionOrder: 14
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜**（十四）OpenHands**（本篇）

最后一讲，Neubig 讲 OpenHands。这讲和前十三讲都不太一样：它不是「某个技术点」，而是**把前面所有东西组装成一个真实产品**之后，学到了什么。

他开场就说明：会讲一些技术，但更多讲「做产品的经验」，以及「怎么把用户痛点变成研究课题」。

## 一、现场 demo：两种工作流

OpenHands 的界面有两个入口：

1. **Human-in-the-loop**：在聊天框里输入今天想做的事，比如「找出我在 openhands 仓库里的 open PR，今天我该处理哪些？」Agent 会创建 conversation，开始读 GitHub、列 PR、给建议。
2. **Automations**：把重复的事配成自动化——PR review、issue triage、依赖版本失败修复、Slack 频道监控、每日工作准备。

Neubig 现场演示时还翻车了一下——「每次当着一堆人 demo 都会出问题」——但这也真实：Agent 产品不是「一次跑通」，而是「在不确定里保持可用」。

他特别强调一个差异：Codex、Claude Code 大多绑在自家模型生态里，而 OpenHands **刻意做模型无关**：同一个界面可以切 DeepSeek、GPT、Claude，按任务和成本选。

## 二、历史：两年，从补全到软件工程

Neubig 2016 年就开始做代码生成，但**直到 2023 年，主流还是「补全」**：

| 阶段 | 代表 | 任务形态 |
|---|---|---|
| 2021–2023 | GitHub Copilot、早期 Cursor | 代码建议 |
| 2023 | HumanEval | 单函数、单元测试 |
| 2023.10 | SWE-bench | 真实 issue + 仓库快照 + 测试 |
| 2024.3 | Devin | 「第一个 AI 软件工程师」demo |
| 2024.3.26 | OpenDevin | 前端 + agent + Docker sandbox |
| 2024.4 | SWE-agent | 文件搜索、编辑、验证 |
| 2024.5 | CodeAct 1.0 | 代码执行、终端、反馈 |
| 2025 | 模型 + 系统一起进步 | 推理、编辑、工具、上下文、恢复 |
| 2026 | 部署 | 长任务、打断、并行、可见性、可重复 |

几个细节很生动：

- **SWE-bench 早期只有约 5%**，没人能做出像样的分数；
- **Devin 的 demo 一周百万播放**，Neubig 看了之后想：「我知道这事可行，但它不开源」；
- 第二天，Qwen 团队的 Junyang Lin 等人发起「复现 Devin」的号召，仓库只放了一个 README 就拿了 **1 万 star**；
- 他当晚用 Claude 3 的聊天窗口，让模型写了一个「长得像 Devin」的前端，这就是 OpenDevin 的第一版。

「Agentic code generation 其实只有两年历史」——但 Neubig 说自己已经**不手写代码了**。

## 三、OpenHands SDK：把 Agent 拆成可组合的部件

### 3.1 四个核心抽象

| 抽象 | 作用 |
|---|---|
| **LLM** | 模型、key、参数 |
| **Tool** | Terminal、FileEditor、TaskTracker…… |
| **Agent** | LLM + tools + 配置 |
| **Conversation** | 任务、动作、观测的序列 |
| **Workspace** | 文件与执行环境 |

最小例子：

```python
llm = LLM(
    model=os.getenv("LLM_MODEL", "gpt-5.5"),
    api_key=os.getenv("LLM_API_KEY"),
)
agent = Agent(
    llm=llm,
    tools=[
        Tool(name=TerminalTool.name),
        Tool(name=FileEditorTool.name),
        Tool(name=TaskTrackerTool.name),
    ],
)
conversation = Conversation(agent=agent, workspace=os.getcwd())
conversation.send_message("3 project facts in FACTS.txt")
conversation.run()
```

设计理念是「**batteries included, but flexible**」：默认给你一套能跑的 Agent，但每个部件都能换——换模型、加工具、改指令、换部署方式。同一套 SDK 支撑 GUI、CLI 和集成三种形态。

### 3.2 自定义工具：Action / Observation / Executor

一个工具就是三件事：

- **Action**：带类型的输入（JSON schema，模型能看懂）；
- **Executor**：真正执行的代码；
- **Observation**：模型能读的结果。

```python
class GrepAction(Action):
    pattern: str = Field(description="Regex to search for")
    path: str = Field(default=".")

class GrepObservation(Observation):
    matches: list[str] = Field(default_factory=list)
```

类型化输入的好处是：模型知道参数名和含义，框架能做校验，错误能在执行前被拦住。

### 3.3 持久化：事件、状态、工作区是三件事

```python
conversation = Conversation(
    agent=agent,
    workspace=cwd,
    persistence_dir="./.conversations",
    conversation_id=conversation_id,
)
```

- **事件**：每条消息、每个动作、每个观测；
- **对话状态**：恢复到同一个 ID；
- **工作区**：文件系统的状态，**单独管理**。

Neubig 特意强调第三点：恢复 conversation 不等于恢复文件。如果 agent 改了代码但工作区没存，恢复后它会「记得自己改过」，但文件已经回滚——这会导致非常诡异的 bug。

### 3.4 上下文压缩：留头 + 留尾 + 摘要中间

长任务一定会超上下文。SDK 的 condenser 做法：

```python
condenser = LLMSummarizingCondenser(
    llm=llm.model_copy(update={"usage_id": "condenser"}),
    max_size=10,
    keep_first=2,
)
```

- 保留**最初的指令**（任务目标不能丢）；
- 保留**最近的工作**（当前状态不能丢）；
- 中间的老事件压成摘要。

代价是**细节会丢**。所以幻灯片提醒：**文件和测试是证据**——摘要可以压缩对话，但不要让 agent 只依赖摘要判断「测试过没过」，要让它重新跑。

### 3.5 远程执行：同一个 API，换一个 workspace

```python
with DockerWorkspace(server_image=server_image) as workspace:
    agent = get_default_agent(llm=llm, cli_mode=True)
    conversation = Conversation(agent=agent, workspace=workspace)
    conversation.send_message("3 project facts in FACTS.txt")
    conversation.run()
```

Agent Server 跑在 Docker 里，conversation API 不变，任务和事件走远程。这样本地开发、云端执行、CI 里跑，用的是同一套代码。

### 3.6 动作确认：把「人批准」变成系统能力

```python
conversation.set_confirmation_policy(AlwaysConfirm())
```

执行前暂停，把 pending action 交给人类：

- 批准 → 执行；
- 拒绝 → agent 重新规划。

这正好呼应上一讲的安全问题：**「等批准」不能只是 prompt 里的一句话，必须是执行层的策略**。

## 四、单 Agent 还是多 Agent：先问「为什么」

### 4.1 早期多 Agent：角色分工

CodeR 这类工作的思路是「像人类团队一样分工」：

| 角色 | 职责 |
|---|---|
| Manager | 拆 issue、派活 |
| Reproducer | 复现 bug |
| Fault Localizer | 定位 |
| Editor | 改代码 |
| Verifier | 验证 |

MetaGPT 也类似：产品经理、架构师、工程师、测试，各司其职。

### 4.2 单 Agent 基线：共享上下文

Neubig 2024 年写过一篇《Don't Sleep on Single-agent Systems》，观点很直接：

- **一个 Agent 做完全部**：复现、定位、编辑、测试；
- 好处是**上下文共享**——定位时看到的线索，编辑时还在；测试失败的信息，下一轮直接可用；
- 多 Agent 需要**交接**：A 把什么传给 B？传多了浪费，传少了 B 重新查；还要维护多个 prompt、多个工具集。

他的建议是：**先用单 Agent 打基线，只有当多 Agent 有明确、可测量的收益时才拆**。

### 4.3 什么时候多 Agent 真的有用

三个理由：

1. **并行**：10 个互不相关的 PR、多个仓库、多个独立 issue，可以同时做；
2. **独立评审**：Neubig 的观察很有意思——**让 Agent 审自己的活，它会对自己更宽容**，因为它记得自己每一步的理由；换一个**没有上下文的 Agent** 来审，它会更严格，通常更适合做检查；
3. **成本控制**：子 Agent 汇报时只带回结论，把大量中间上下文丢掉；也可以让贵模型做规划、便宜模型做实现。

但代价很大：

- **交接的上下文量很难拿捏**：给多了噪声，给少了返工；
- **冲突**：两个 Agent 改同一个文件、实现同一个功能；
- **集成**：Manager 把多个分支合回仓库，是最容易出事的一步。

他们做过一个「异步软件工程 Agent」的工作（manager + 多个 engineer），在 PaperBench、Commit0 这类长任务上跑。Neubig 的原话是「**真的很难让它工作**」，最后靠一些技巧才跑通。相比之下，**deep research 的多 Agent 更容易赢**——因为可以按文档源直接分片，冲突少。

### 4.4 通用工具 + 技能 + MCP

OpenHands 的工具哲学是「**小工具集、多组合**」：

| 工具 | 用途 |
|---|---|
| 编辑文件 | 源码、配置、文档 |
| 跑命令 | 搜索、装依赖、测试 |
| 浏览 | 看文档、看页面 |

再加上两层扩展：

- **Skills**（早期叫 microagents）：给同一个 Agent 的**附加指令**，按需加载。比如仓库约定、发布流程、代码风格。代码里就是 `AgentContext(skills=[Skill(name="repo.md", content=repo_instructions)])`。
- **MCP**：接外部工具服务器，工具描述和执行都由 server 提供。好处是生态复用，坏处是**信任边界**——你等于把一批第三方工具直接交给 Agent。

**OpenHands-Versa** 是把这套「通用」推到多域的例子：coding + 视觉浏览 + 搜索 + 文件访问，共用一套工具，在多个任务上打赢了专用 Agent。这和第 1 讲「通用 Agent vs 专用 Agent」的讨论正好呼应。

## 五、跑在哪、怎么用：部署与界面

### 5.1 本地还是云端

| 形态 | 优势 | 问题 |
|---|---|---|
| **本地** | 现有文件、服务、上下文都在 | 机器要开着；安全风险 |
| **云端** | 笔记本关了也能继续；环境可复现 | 要传仓库、依赖、凭据 |

历史很有意思：

- **Devin 最早是云端 SaaS**；
- **OpenDevin 选择本地 + Docker 隔离**，因为「我们不相信 Agent 在自己电脑上跑」；
- 但用户**真的很喜欢本地**：改 bug、加功能，直接在自己的工作区里最方便；
- 云端则在**后台任务**（code review、定时任务）和非编码任务上更受欢迎；
- Claude Code 后来尝试「云端跑 Agent、操作本地机器」的混合形态。

Neubig 的判断是：**human-in-the-loop 的编码，本地是主流；后台自动化，云端是主流**。

### 5.2 四种界面

| 界面 | 优势 | 局限 |
|---|---|---|
| **IDE** | 熟悉，文件/diff/测试/调试器都在 | 如果你不读代码，这套界面是「遗产」 |
| **GUI** | 以任务为中心，进度、并行、预览、审批 | 要重新设计工作流 |
| **CLI** | 哪都能用：服务器、本地、SSH | 视觉预览弱 |
| **集成** | 长在你已经在的地方：issue、PR、Slack | 受平台能力限制 |

课堂投票很能说明问题：**CLI 约 60%，IDE 约一半，GUI 很少**。Neubig 说「如果听众不是程序员，这个分布会完全不同」。

他对 IDE 的评价很尖锐：**「如果你不看代码，IDE 就是 legacy interface」**。Agent 时代的界面应该围绕「任务、进度、diff、审批」组织，而不是围绕「文件树 + 编辑器」。

### 5.3 20 人用户研究：效率翻倍，但人变无聊了

他们招了 **20 个常规 Copilot 用户**，做 Python 任务，对比 Copilot 和 OpenHands：

- **用时减半**；
- **完成的任务数翻倍**。

但负面反馈也很真实：

- 「**我就坐着看 Agent 干活，很无聊**」；
- 「**我很难确认它到底做对没有**」。

这两条直接指向产品问题：

1. **要支持多任务**：人不能只盯一个 Agent，应该能同时推进几件事；
2. **要支持验证**：diff、测试结果、截图、可回放的轨迹，让人能快速判断「能不能信」。

这也是为什么「界面」不是装饰，而是 Agent 能力的一部分。

## 六、自动化与软件工厂

### 6.1 一次自动化 run 的结构

```text
Trigger（issue / PR / schedule）
   ↓
Context（仓库、指令、权限）
   ↓
Run（隔离 workspace）
   ↓
Artifact（patch / report / comment）
   ↓
Check（人或策略）
```

OpenHands 自己的仓库就跑着一套：

- **Issue triage**：判断 issue 是否清楚；不清楚就列出「需要补充什么」；清楚就写出**验收标准**；
- **PR review**：按团队写好的 review 规则检查——这个 PR 是否在范围内、有没有测试、有没有破坏兼容性；
- **依赖修复**：版本 bump 失败时自动修；
- **Slack 监控**：在频道里接任务、回结果。

Neubig 讲了个很现实的背景：OpenHands 是大的开源项目，很多人想靠 PR 丰富简历，于是**大量低质量、vibe-coded 的 PR** 涌进来。Triage bot 的价值不是「替人写代码」，而是**在源头把需求说清楚**——「这个 issue 还不清楚，先补充这几点」，或者「这是验收标准」。

### 6.2 软件工厂

把单点自动化串起来，就是一条流水线：

| 阶段 | 输入 | 输出 |
|---|---|---|
| Issue triage | 请求 | 验收标准 |
| Implementation | 标准 | patch、测试、PR |
| Code review | PR | 独立验证意见 |
| Merge check | 当前 commit | 检查通过 + 批准 |

关键在**每一段的交接物是明确的**：不是「Agent 觉得做完了」，而是「patch + 测试 + 可检查的 artifact」。这也让「哪一段出错」可以被定位。

### 6.3 飞轮：从重复里学

自动化的真正价值在于**同样的流程会重复很多次**，于是它变成了一个机器学习问题：

- 每次 triage，要么 triage 得好，要么不好；
- 每次 review，要么 review 得对，要么漏了/误报；
- 这些结果会**延迟反馈**回来（maintainer 说「这 PR 不行」、或者 merge 后发现 bug）。

**SkillRefiner** 就是把这个反馈变成「指令的修改」：

1. **收集轨迹**：成功和失败，各自带证据；
2. **Embedding + 聚类**：把相似的成功/失败模式聚在一起；
3. **生成修改提案**：针对某一类失败，改 skill 里的指令；
4. **证据门**：回看支持证据，确认这条修改真的能改善下一次；
5. **重跑验证**，通过后合并。

效果：在 held-out 任务上，**准确率和 PR-review F1 都高于初始 skill**，且跨两个 Agent 模型都成立；成本也比 GEPA、Trace2Skill 这类基线更低。

Neubig 还提了两个延伸方向：

- **从大量轨迹里「挖」工作流**：不是人手写 automation，而是聚类用户的使用模式，自动生成候选流程；
- **不只改 prompt，也训模型**：改 prompt/harness 是一种提升，改权重是另一种；但要训模型，先得有**对「定义模糊的任务」（issue triage、code review）的严格评测**——这本身就是难题。

### 6.4 从痛点到论文：一条可复用的路径

Neubig 这讲真正的方法论，藏在最后一段：**怎么把产品里遇到的痛点，变成可发表的研究**。

他的路径是：

1. **先让产品跑起来**：有人用，才有真实分布的任务和失败；
2. **把重复流程变成 automation**：triage、review、依赖修复，每次都有输入、输出、结果；
3. **把结果变成带证据的数据**：成功/失败、maintainer 的接受/拒绝、merge 后的回归；
4. **从数据里找模式**：聚类失败，提出假设，改指令；
5. **用 held-out 任务验证**：不是「感觉变好了」，而是准确率/F1 真的涨；
6. **把方法抽象成论文**：SkillRefiner 就是这么来的。

这条路径有三个好处：

- **任务分布真实**：不是人工构造的 benchmark，而是「用户真的会问的事」；
- **反馈自然存在**：review 通过/拒绝、issue 是否被采纳，都是免费的标签；
- **评估有业务意义**：F1 涨了，维护者的工作量真的下降。

但也有一个陷阱：**产品指标不等于研究指标**。比如「PR review 的接受率」会被「review 写得更长、更客气」影响，不一定代表「找出了更多真问题」。所以还是要有独立的、held-out 的评测。

他还提了一个更大的方向：**从大量用户轨迹里「挖」工作流**。现在 automation 是人手写的；未来可以聚类用户的常见操作序列，自动生成候选 automation，再让 SkillRefiner 去优化。这样「产品使用 → 工作流 → 训练数据 → 更好的产品」就形成了一个闭环。

最后一句提醒很重要：**改 prompt 和改权重是两种提升，后者需要更严格的评测**。像 issue triage、code review 这种「定义模糊」的任务，先有可信评测，才谈得上训模型。

## 七、四句话总结

1. **Agent 产品的核心是「组合」**：模型、工具、上下文、沙箱、界面、权限，任何一块短板都会让整体不可用。
2. **单 Agent 先打基线，多 Agent 只在有明确收益时拆**。并行、独立评审、成本控制是三个真实收益；交接和集成是三个真实成本。
3. **界面不是壳，是能力的一部分**。用户要的不是「看 Agent 干活」，而是「同时推进多件事 + 快速确认结果」。
4. **重复的流程会变成数据，数据会变成改进**。SkillRefiner 的思路——用延迟反馈改指令——是把「产品使用」变成「持续训练」的一种闭环。

## 延伸阅读

- [OpenHands（Wang et al., ICLR 2025）](https://arxiv.org/abs/2407.16741)｜[CodeAct（Wang et al., ICML 2024）](https://arxiv.org/abs/2402.01030)｜[SWE-agent（Yang et al., NeurIPS 2024）](https://arxiv.org/abs/2405.15793)
- [OpenHands SDK 文档](https://docs.all-hands.dev/)｜[OpenHands GitHub](https://github.com/All-Hands-AI/OpenHands)｜[Agent Canvas](https://app.all-hands.dev/)
- Neubig《Don't Sleep on Single-agent Systems》｜OpenHands-Versa｜CodeR｜《Code with Me or for Me?》｜SkillRefiner（Khatry et al., 2026）——链接见[课程幻灯片](https://www.cmu-agents.com/slides/lecture-14-openhands.pdf)
- [课程幻灯片 lecture-14-openhands.pdf](https://www.cmu-agents.com/slides/lecture-14-openhands.pdf)｜[本讲视频](https://www.youtube.com/watch?v=VAzZkT68h2Q&list=PLSN0qpDfUvTM&index=14)
