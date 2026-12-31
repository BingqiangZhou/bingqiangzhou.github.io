---
title: CMU 11-768 AI Agents（十）：Deep Research——任务、基准与方法
published: 2026-12-08
description: CMU 11-768 第十讲完整笔记：从单次检索 QA 到多步深度研究的四个评测维度，BrowseComp/BrowseComp-Plus、FinSearchComp、MedBrowseComp、ScholarQABench、ResearchQA、DeepResearch Bench 的构造与数字，知识图谱合成任务与 mid-training/SFT/RLVR 配方，DR Tulu 的 evolving rubrics 如何让奖励随策略共同进化，以及 AgentIR 把当前推理注入检索器后带来的准确率提升。
category: 学习笔记
tags: [Agent, Deep Research]
abbrlink: cmu-agents-2026-10
toc: true
collection: cmu-agents-2026
collectionOrder: 10
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜**（十）深度研究**（本篇）｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第十讲由 Akari Asai 讲 Deep Research，这是她到 CMU 后的第一堂课。她自己的研究线很贴题：OpenScholar（用检索增强模型做科学文献综述）、ScholarQABench、DR Tulu（用演化 rubric 做长文研究的 RL）、AgentIR（面向 Agent 的检索器）。

这讲的结构是三段：**怎么评、怎么训、怎么检索**。

## 一、一个问题，两种搜索

Asai 用两个问题开场：

- 「Akari Asai 在 CMU 的办公室号是多少？」——搜一次，打开 LTI 教师页，读到 GHC 5507，结束。
- 「AI Agent 能像人类专家一样综述科学文献吗？」——没有哪一个页面能回答。你得先规划要找什么（文献综述研究、专家评估协议、任务与领域），搜一轮，读，发现「基准分数高」不等于「和专家打平」，再调整查询，再搜，最后综合出一段带引用的结论。

第二类就是 **Deep Research（DR）**：**多步规划 + 多次检索 + 反思 + 带引用的长文综合**。

它和前面讲的 coding / computer use 有一个根本区别：**没有可执行的成功判据**。代码能跑测试，网页能查状态，但「一篇综述写得好不好」没有单一答案。这决定了它的评测和训练都更难。

## 二、从 QA 到 Deep Research：四个维度的升级

Asai 先拿 Natural Questions 举例：「《原神》… 不对，「《星球大战：原力觉醒》的配乐是谁写的？」答案是 John Williams，维基百科一句话。

这个基准的四个局限，正好对应 DR 基准的四个升级方向：

| 维度 | 传统 QA | Deep Research |
|---|---|---|
| 搜索复杂度 | 一次查找 | 多次搜索、线索组合 |
| 领域 | 通用 | 医学、金融、科研等专家领域 |
| 答案质量 | 短答案、实体匹配 | 长文、多文档综合 |
| 证据支持 | 来源不明 | 每个 claim 要有引用支撑 |

下面按这四个维度铺开。

### 2.1 搜索复杂度：BrowseComp

BrowseComp（OpenAI, 2025）有 **1,266 道人工写的题**。构造方式很特别：**从答案倒推**。

1. 先选一个已知的人、事件或物件；
2. 把它的名字藏起来，把它的属性拆成多条线索；
3. 让语言模型 + 搜索去试，**模型应该做不出来**；
4. 让人类试，**5 次 Google 搜索不够**；
5. 抽一部分题，确认人类 **10 分钟**内也做不出来。

例子：

> 请找出一个虚构角色：他偶尔打破第四面墙；他的背景故事涉及无私苦行者的帮助；他以幽默著称；他的电视剧在 1960–1980 年代播出，且少于 50 集。

五条线索同时满足，答案是 **Plastic Man**。

原始论文的结果很能说明难度：

| 系统 | 准确率 |
|---|---|
| GPT-4o | 0.6% |
| GPT-4o + browsing | 1.9% |
| GPT-4.5 | 0.9% |
| OpenAI o1（medium） | 9.9% |
| Deep Research（专门训练过） | **51.5%** |
| 人类 | **25.3%** |

人类只做到 25.3%，专门训练的 Agent 做到 51.5%——这是「Agent 超过人类」的一个早期信号，但也说明基准本身有多难。

**成本问题**：Tongyi DeepResearch 的 ablation 显示，上下文从 8K 拉到 128K，BrowseComp 准确率从**接近 0** 涨到约 **40%**；工具调用上限要给到 **128 次**；SFT 数据里 **20% 以上**的样本超过 10 次工具调用。也就是说，做一道题可能要几十次搜索、十几万 token。

**可复现问题**：真实网页会变、会封 IP、每次搜到的结果不同。BrowseComp-Plus 的解法是**冻结语料**：用 o3 找出证据页，人工标注 supporting span、逐条核对线索、标出答案文档，再加入「差一点就满足」的 hard negatives，最后固定成 **830 道题 / 100,195 篇文档**。这样不同系统就在同一个语料上比，检索和生成可以分开归因。

### 2.2 领域专长：金融与医学

- **FinSearchComp**（ICLR 2026）：专家从工作场景或已核验的财务表出发出题，检索可靠数据、计算、交叉核对，再由另一批专家独立复算、解决分歧。例子：「2022–2024 年，强生的国际收入占比逐年怎么变？」
- **MedBrowseComp**（NeurIPS 2025 GenAI4Health）：医学场景，要把临床试验、药物、监管事实连起来。
- **ScholarSearch / AutoResearchBench**：学术检索，前者考「找到该找的论文」，后者考「找全所有匹配」。

这些基准的共同点是：**领域知识决定你搜什么**。通用 Agent 可能连「该查哪个数据库」都不知道。

### 2.3 答案质量：rubric 而不是相似度

长文答案没有唯一写法，用 ROUGE / BERTScore 这种相似度会误导。Asai 给了一组很有说服力的数字（109 组专家偏好比较）：

| 指标 | 与专家偏好一致率 |
|---|---|
| ROUGE | 58% |
| BERTScore | 57% |
| BLEURT | 62% |
| 随机 | 50% |

只比随机好一点点。原因很简单：**和参考答案「像」不等于「对」**。一个把「某一项研究支持」写成「所有领域都成立」的答案，相似度可能很高，但事实错了。

所以 DR 评测转向 **rubric（评分细则）**：

**ScholarQABench**（OpenScholar 论文）：

- **2,967 条专家写的查询**、**208 篇长答案**，覆盖 CS、物理、神经科学、生物医学；
- 每条 rubric 有 weight，逐项判定 0/1，加权平均：

$$
S_c = \frac{\sum_i w_i b_i}{\sum_i w_i}
$$

例子：两条 rubric，「报告了与人类专家的直接比较」权重 2，「按任务和领域限定结论」权重 1。答案说「OpenScholar 在 70% 的专家比较中获胜，且在所有领域都成立」——第一条 1 分，第二条 0 分，总分 $(2 \times 1 + 1 \times 0)/3 = 0.67$。

**rubric 判定和专家一致吗？** 12 个问题、2 个系统、每答案 2 位专家：**专家–模型一致率 79%，专家–专家 80%**。几乎打平。

**ResearchQA**（TACL 2026）把 rubric 规模化了：从综述里挖问题、生成 rubric，得到 **21K 问题 / 75 个领域 / 160K 条 rubric**。但 Asai 也给了警告：**15% 的自动生成 rubric 是空洞、错误或含糊的**——比如引用一篇不存在的论文、把问题换个说法当标准、或者太笼统以至于放过明显错误。

所以「用 rubric 评答案」之前，必须先**审 rubric 本身**。DeepResearch Bench II 的做法是：专家报告 + 人工改写 + 专家复核。

### 2.4 证据支持：DeepResearch Bench 的 FACT

DeepResearch Bench（ICLR 2026）专门查引用：

1. **抽取 claim + URL**：把报告拆成「一句话 + 它引的链接」；
2. **读被引页面**：看原文到底说了什么；
3. **判支持**：supported / not supported。

例子：

- 「OpenScholar 被拿去和人类答案比较了 [1]」→ 原文确实做了这个比较 → supported；
- 「OpenScholar 在所有领域都和专家相当 [1]」→ 原文只在抽样的研究问题上比较，没有测所有领域 → not supported。

引用准确率 = 支持的对数 / 总对数。这个指标比「有没有引用」严格得多，也更能暴露「引用当装饰」的问题。

## 三、Agent 怎么跑：一个 think–search–read 循环

Asai 把推理过程拆成六步：

1. **生成推理**：`<think>找专家比较</think>`；
2. **生成工具调用**：`search("expert comparisons")`；
3. **执行搜索**：工具返回结果；
4. **把结果拼进上下文**：`[1] OpenScholar [2] DR Tulu`；
5. **基于新证据继续推理**：`<think>看它测了哪些任务</think>`；
6. **生成带引用的答案**：`<answer>在测试的任务上有希望 [1,2]…</answer>`。

蓝色是模型生成的 token，灰色是用户输入和工具输出。**只有蓝色部分算 loss**——这和上一讲 SFT 的 mask 是同一套机制。

## 四、训练配方：mid-training → SFT → RL

Asai 用 Tongyi DeepResearch 的流水线做骨架：

| 阶段 | 数据 | 学到什么 |
|---|---|---|
| Mid-training | 通用预训练数据 + Agent 轨迹 | 让 base model 适应 Agent 工作流 |
| SFT | 问题 + 答案 + 教师轨迹 | 模仿成功的搜索/推理/综合 |
| RL | 问题 + 答案 + 自己的 rollout | 从反馈里改进 |

### 4.1 任务从哪来：采样知识图谱

DR 的训练题不能靠人一道一道写，太贵。WebSailor-V2 的做法是**从知识图谱里合成**：

1. 以有来源的事实为节点和边（「Allen Newell 是 CMU 的教授」「Newell 与 Simon 合著《Human Problem Solving》」「两人共享 1975 图灵奖」「Simon 获 1978 诺贝尔经济学奖」）；
2. 采一个**连通的子图**；
3. 把目标实体藏起来，把关系变成线索；
4. 生成问题：「哪位 CMU 研究者与一位未来的诺贝尔经济学奖得主合著了关于人类问题解决的书，并在后者获奖三年前与其共享图灵奖？」
5. 答案是 **Allen Newell**。

这样可以用不同子图、不同线索组合，批量造出「需要多跳搜索」的题，而且答案可验证。

### 4.2 SFT：先筛，再模仿

教师轨迹不全都可用。WebDancer / Tongyi 的过滤标准：

- **答案对** + **格式合法** + **轨迹连贯** → 保留；
- 答案错 → 丢；
- 答案对但格式错 → 丢；
- 格式对但答案错 → 丢。

过滤之后再做 SFT。这里和第八讲的经验一致：**成功的轨迹也可能是脏的**，格式和连贯性要单独查。

### 4.3 Mid-training 真的有用

Tongyi 的对照实验：同样的 SFT 数据，只换 base model 初始化。

| 基准 | Qwen3 base + SFT | AgentFounder base + SFT |
|---|---|---|
| BrowseComp-en | 28.6 | **39.9** |
| BrowseComp-zh | 35.6 | **43.3** |
| GAIA | 71.8 | **72.8** |

也就是说，**在预训练/中训练阶段就见过 Agent 轨迹**，比后期 SFT 更管用。这解释了为什么前沿实验室都在「mid-training 里塞 Agent 数据」。

### 4.4 RLVR：用最终答案对错当奖励

Search-R1 的做法很直接：

1. 问题 $x$ → 策略采样多条搜索轨迹 $y_1, y_2, y_3$；
2. 从每条轨迹抽出最终答案 $a_i$；
3. 和标准答案做 exact match：$r_i = \text{EM}(a_i, a_{gold})$；
4. 用 GRPO 更新。

例子：问「哪位 CMU 研究者…」，三条轨迹分别答 Herbert Simon（0）、Allen Newell（1）、Allen Newell（1），组均值 0.67，于是第一条被压低、后两条被抬高。

Tongyi 的训练曲线显示：**奖励随步数上升，策略熵保持相对稳定**——说明它在学，但没有塌缩成确定性策略。

### 4.5 异步 rollout

DR 的一条轨迹可能几十次工具调用，同步等会很慢。Tongyi 的做法是**异步**：

- 多条 rollout 并行，有的在等搜索 API，有的在生成；
- 谁先完成就先评分；
- 攒够一个 batch 就更新策略。

配套工程：缓存工具结果、健壮的 API 重试、用本地索引替代真实 API、后台任务调度。这些细节在第十二讲（RL 系统）会展开。

## 五、开放任务的奖励：DR Tulu 的演化 rubric

短答案可以用 exact match，但「写一篇综述」不能。DR Tulu（ICML 2026）要解决的问题是：

> 大多数开源 DR Agent 是在**可验证的短答案**上用 RLVR 训的，这套奖励无法迁移到开放式长文。

那长文的奖励该测什么？Asai 列了四个维度：

- **覆盖度**（coverage）：该说的都说了吗；
- **相关性**（relevance）：说的是不是用户要的；
- **事实性**（factuality）：说的是不是真的；
- **引用支撑**（supported claims）：每个 claim 有没有来源。

### 5.1 为什么 rubric 要「演化」

固定 rubric 有两个问题：

1. **写不全**：训练前你想不到模型会犯什么错；
2. **会过时**：策略变强后，原来的 rubric 太容易，区分度下降。

DR Tulu 的做法叫 **RLER（Reinforcement Learning with Evolving Rubrics）**：

1. **初始 rubric**：用外部搜索找到的证据生成，保证有根据；
2. **采样对比**：同一个问题采多条轨迹（最终训练用 **8 条**），让模型对比「好答案」和「坏答案」；
3. **生成新 rubric**：从对比中提炼**正面标准**（奖励好行为）和**负面标准**（惩罚具体错误）；
4. **维护 buffer**：把有用的 rubric 存下来，给后续 rollout 打分；
5. **更新策略**，再回到第 2 步。

关键点是：**奖励函数不是训练前固定死的，它和策略一起进化**。策略探索到新的信息、犯新的错，rubric 就补上对应的条目。

### 5.2 效果与成本

- 在四个长文 DR 基准（ScholarQA-CSv2、HealthBench、ResearchQA、DeepResearch-Bench）上，平均比 Tongyi DR **高 15.6%**；
- 平均比 OpenAI DR **高 0.7%**；
- 单次查询成本约是 OpenAI DR 的 **1/1000**；
- 在「性能–成本」图上位于 Pareto 前沿。

一个 8B 模型打到这个位置，说明**任务特化的训练配方**可以弥补模型规模的差距。

### 5.3 SFT 仍然是 RL 的暖启动

DR Tulu 做了个很诚实的 ablation：

- **完全不做 SFT**：RL 到 600 步左右只有约 **40%**，而且很难往上走；
- **只用 5% 的 SFT 数据**（undertrained）：比 no-SFT **高约 10 个点**；
- **完整 SFT 混合**：RL 效果最好，跑到 4,000 步还有明显增益。

「哪怕 5% 的 SFT 也有帮助。」这和第八讲「SFT 是 cold start」的结论完全一致。

### 5.4 奖励设计的 ablation

同一张图上比较了四种奖励：

| 奖励 | 结果 |
|---|---|
| 不做 RL | 基线 |
| 随机奖励 | **没有提升** |
| 只用初始 rubric | 有提升，但后劲不足 |
| **演化 rubric** | 提升最大，训练越久差距越明显 |

随机奖励那条线特别值得注意：它证明「有奖励信号」不等于「有学习信号」——**奖励必须和任务质量相关**。

Asai 也承认局限：

- rubric 生成用 GPT-4.1 效果最好；换成 Qwen 系模型也能涨，但最终差约 **10%**。开源 rubric 模型能不能替代，仍是开放问题；
- rubric 的权重基本是均匀的，没有细究「哪条更重要」——「连专家之间都常常 disagreement」；
- 只对比最终报告，没有研究中间步骤的 rubric；
- 「怎么生成好 rubric」本身就是一个研究问题。

## 六、检索：Agent 需要什么样的搜索

最后一部分回到「搜索」这个基础设施。Asai 说得很直接：**如果检索器找不到好文档，再强的 Agent 也没用**。

### 6.1 四类搜索工具

| 类型 | 例子 | 适用 |
|---|---|---|
| 局部词法检索 | BM25 | 语料固定、术语明确 |
| 向量检索 | DPR、embedding | 语义匹配、开放问题 |
| 黑盒 Web API | `web_search`、`browse` | 开放网络 |
| 领域工具 | Semantic Scholar、Python 执行 | 科研、计算 |

选哪种取决于任务：金融题可能该建本地财报库，科研题该调学术 API，开放网页题才用搜索引擎。

### 6.2 双塔检索与对比学习

标准做法是 **DPR**（Dense Passage Retrieval）：

- 文档编码器 $E_d$ 离线把所有文档编码成向量，建索引；
- 查询编码器 $E_q$ 在线编码问题；
- 打分 $s(q,d) = E_q(q)^\top E_d(d)$，取 top-$k$。

训练用对比学习：

$$
L = -\log \frac{\exp s(q, d^+)}{\exp s(q, d^+) + \sum_{d^-} \exp s(q, d^-)}
$$

正样本是相关段落，负样本可以来自：

- **in-batch negatives**：同一个 batch 里其他问题的正样本；
- **hard negatives**：用 BM25 或弱检索器挖「看起来像但不对」的段落。

### 6.3 AgentIR：检索器不该只看最后一句 query

这是 Asai 自己的工作，也是我觉得整讲最有意思的一个洞察。

标准 DR Agent 的检索器**只看到当前的 query**：

```text
Agent 的完整历史：
  原始任务、之前的推理、之前的 query、之前的证据……
当前推理 τ_t
当前 query q_t
        ↓
     Retriever 只收到 q_t
```

但 `q_t` 往往很短、有指代、缺上下文。比如 Agent 已经查到「Newell 和 Simon 共享 1975 图灵奖」，现在搜 `"Nobel Prize"`——检索器不知道它要找的是「Simon 的 1978 经济学奖」，只会返回一堆泛泛的诺贝尔奖页面。

AgentIR 的做法：**把当前推理 $\tau_t$ 和 query $q_t$ 一起传给检索器**，并专门训练一个「推理感知」的 embedding 模型，让它学会「这段推理需要什么文档」。

训练数据是难点：中间步骤没有现成的相关性标注。他们用 **DR-Synth** 合成——从轨迹里反推「哪些文档真正支撑了这一步推理」，构造正负样本。

### 6.4 消融：两个组件都重要

在 BrowseComp-Plus 上，逐步加组件：

| 模型 | 只用 query | + 推理 | + DR-Synth | 两者都有 |
|---|---|---|---|---|
| Tongyi-DR | 48.7 | 55.5 | 59.4 | **66.3** |
| gpt-oss-120B | 47.6 | 51.3 | 59.2 | **67.0** |
| GLM-4.7 | 50.5 | 50.9 | 57.5 | **64.7** |
| Tongyi-DR（visit） | 50.2 | 54.0 | 59.5 | **68.1** |

- 只加推理、不训练：有涨，但不稳定（GLM 只涨 0.4）；
- 只训练、不加推理：涨得更多；
- **两者结合**：每个模型都再涨 5–7 个点。

### 6.5 历史给多少：不是越多越好

AgentIR 还比较了「把多少历史喂给检索器」：

| 输入 | Tongyi-DR | GLM-4.7 |
|---|---|---|
| 只用 query | 59.4 | 59.5 |
| + 之前的 query | 63.1 | 63.0 |
| + 之前的推理 | 63.1 | 66.3 |
| + 之前的文档 | 60.0 | 61.5 |
| **当前推理（AgentIR）** | **66.3** | **68.1** |

两个反直觉的结论：

1. **加之前的文档会掉点**。因为文档太长，把 embedding 模型的上下文挤爆了，噪声盖过信号；
2. **「当前这一步的推理」比「全部历史」更有用**。它已经把前面的发现压缩成了「我现在要找什么」。

AgentIR 只有 **4B**，却超过了 8B 的 Qwen embedding 基线，而且**用的搜索次数更少**——检索更准，Agent 就不用反复试。

## 七、总结：DR 的三个开放问题

Asai 最后没有给「已解决」的结论，而是留了三个问题：

1. **评测**：现有 QA 基准测不了复杂信息需求；rubric 评测好用，但「怎么生成高质量 rubric」还没解决；
2. **训练**：短答案的 RLVR 很成熟，长文的奖励设计才刚起步；演化 rubric 是一条路，但依赖强 judge；
3. **检索**：现有检索器是为「人类用户 + 单次 query」设计的，不是为「Agent + 多步推理」设计的。AgentIR 只是一个开始。

## 我的四条 takeaway

1. **Deep Research 的难点在「评」，不在「搜」。** 没有可执行判据，就只能靠 rubric 和引用核查；而 rubric 本身也会错（15% 的自动 rubric 有问题）。
2. **基准的构造方式决定了它测什么。** BrowseComp 从答案倒推线索，所以测多跳搜索；BrowseComp-Plus 冻结语料，所以能把「检索」和「生成」分开归因。
3. **奖励要跟着策略一起长。** 固定 rubric 会被模型「刷穿」，随机奖励完全无效，DR Tulu 的演化 rubric 是目前比较优雅的解法。
4. **检索器需要知道 Agent「在想什么」。** 只给最后一句 query，等于让检索器蒙眼找书；把当前推理一起给它，4B 的模型能打赢 8B。

## 延伸阅读

- [BrowseComp（OpenAI, 2025）](https://arxiv.org/abs/2504.12516)｜[Dense Passage Retrieval（Karpukhin et al., EMNLP 2020）](https://arxiv.org/abs/2004.04906)｜[Search-R1（Jin et al., COLM 2025）](https://arxiv.org/abs/2503.09516)
- [WebDancer（Wu et al., NeurIPS 2025）](https://arxiv.org/abs/2505.22648)｜[Tongyi DeepResearch 技术报告](https://arxiv.org/abs/2510.24701)
- OpenScholar（Nature 2026）与 ScholarQABench：[项目页](https://openscholar.allen.ai/)｜[代码](https://github.com/AkariAsai/OpenScholar)
- DR Tulu（ICML 2026）、AgentIR（COLM 2026）、BrowseComp-Plus（ACL 2026）、FinSearchComp（ICLR 2026）、MedBrowseComp（NeurIPS 2025）、ResearchQA（TACL 2026）、DeepResearch Bench（ICLR 2026）——论文链接见[课程幻灯片](https://www.cmu-agents.com/slides/lecture-10-deep-research.pdf)
- [课程幻灯片 lecture-10-deep-research.pdf](https://www.cmu-agents.com/slides/lecture-10-deep-research.pdf)｜[本讲视频](https://www.youtube.com/watch?v=nKUBrXFQBUM&list=PLSN0qpDfUvTM&index=10)
