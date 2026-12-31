---
title: CMU 11-768 AI Agents（八）：SFT——把轨迹变成权重
published: 2026-12-08
description: CMU 11-768 第八讲完整笔记：SFT 在预训练/中训练/RL 之间的位置与 cold start 作用，chat template 与只对 assistant token 计损失的 mask 工程，end-of-turn 与 reasoning block 的屏蔽取舍，SWE-Gym/OpenThoughts-Agent 的轨迹筛选与教师选择，Agent Data Protocol 统一异构数据，packing、MoE 路由、template drift 等训练细节，以及如何判断 SFT 真的有效并交接给 RL。
category: 学习笔记
tags: [Agent, 深度学习, 后训练, 强化学习]
abbrlink: cmu-agents-2026-08
toc: true
collection: cmu-agents-2026
collectionOrder: 8
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜**（八）SFT**（本篇）｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第八讲由 Yueqi Song 讲 SFT（监督微调），副标题一句话点题：**turning recorded trajectories into weights**——把录下来的轨迹变成权重。

这是「训练」三讲的第一讲。前面七讲都在讲「怎么让 Agent 在推理时表现得更好」：写 prompt、给工具、管上下文、加记忆、做规划。这一讲换了个层面：**改模型参数**。

## 一、改 Agent 的三种方式

Song 先给了一张对照表，把「上下文」「外部工件」「权重」放在一起比：

| 方式 | 位置 | 优点 | 缺点 |
|---|---|---|---|
| 上下文 | system prompt、示例、检索 | 高度还原现场 | 贵、吵、不决定什么重要 |
| 外部工件 | 文件、笔记、技能库 | 可检查、可编辑、可检索、可迁移 | 需要归纳、选择、维护 |
| **权重** | 模型参数 | 推理更快、行为改变更广 | 更新慢、不透明、绑定模型 |

关键差别在于**边际成本**：前两者改一次只要几秒，权重改一次要跑一次训练；而且你打不开权重看看「到底改了什么」，也没法把这次改动搬到另一个模型上。

那为什么还要训？因为**改一次，之后每次调用都带着新行为，prompt 里什么都不用加**。对高频、格式固定、需要「肌肉记忆」的能力（工具调用、长任务坚持、错误恢复），这是最划算的。

### 1.1 一条轨迹到底教会了什么

Song 用 SWE-Gym 的一条轨迹举例：

```text
system    harness prompt
user      issue text
assistant thought + bash("pytest -q")
tool      3 failed, 41 passed
assistant thought + edit(str_replace)
tool      diff
assistant submit
```

这条轨迹至少教了四件事：

1. **怎么写出这个 harness 能跑的工具调用**（格式、参数、转义）；
2. **对话变长时怎么继续**——因为它见过的轨迹就是长的；
3. **工具结果长什么样**——所以它会「等」一个结果，而不是自己编一个；
4. **数据里的一切杂质**：多余的解说、重复的命令、只适用于这道题的一种解法。

第 4 点很关键。SFT 的损失函数是**逐 token 复制**，它不会区分「这是好习惯」还是「这是这位老师的口头禅」。你喂什么，它就学什么。

## 二、SFT 在全流程里的位置：cold start

Song 给了三家前沿模型的 token 量级：

| 阶段 | 规模 | 例子 |
|---|---|---|
| 预训练 | 20T token | Nemotron 3 Ultra |
| 中训练 | 1.43T token | K2 Horizon |
| **SFT** | **332B token** | K2 Horizon |
| RL | 无固定语料，靠 rollout | 9 月 22 日之后的课 |

「每一步往下，token 少一个量级，但 curation 重一个量级。」

在 Kimi K3 的配方里，SFT 的作用是**给 RL 一个高质量的冷启动策略**（cold start）：先学会调工具、把长任务做完，再进 RL 练「领域专家」，最后用 on-policy distillation 把多个专家合并回一个模型。

### 2.1 为什么不能直接上 RL

Song 自己抛了这个问题，然后给了 DeepSeek 的例子：

- **R1-Zero**：直接在 base model 上做 RL，完全跳过 SFT。结果是回答**中英混杂、可读性差**；
- **R1**：下一代把 SFT 加回来了，从几千条精选示例开始。

所以 SFT 不是「落后工艺」，它解决的是 RL 解决不了的问题：**格式、语言一致性、基本的行为先验**。RL 能把「已经会一点」的能力磨尖，但它很难从零教会模型「什么是一个合法的 tool call」。

### 2.2 SFT 与 RL 的分工

| 维度 | SFT | RL |
|---|---|---|
| 学自 | 录好的轨迹（谁跑的都行） | 自己的 rollout + 奖励 |
| 信号 | 每个 token 一个目标 | 每条轨迹一个数 |
| 需要 | 数据 + GPU | 活环境、沙箱、可验证奖励 |
| 擅长 | 工具调用、格式、长任务 | 把「已经会试」的能力磨尖 |
| 卡住时 | 示范错了、窄了、用完了 | 起点太弱，或奖励不可验证 |

Song 的总结是：**SFT 给通用 agent 能力，RL 给领域专精**。两家前沿实验室（Nemotron、K2 Horizon）都持这个观点。

## 三、轨迹即 token 序列：模板与 mask

这一节是整讲最「工程」也最容易被忽略的部分。

### 3.1 chat template 把对话压成一个字符串

一条多轮轨迹，经过 chat template 之后变成**一条 token 序列**：

```text
<|im_start|>system
harness prompt
<|im_end|>
<|im_start|>user
issue text
<|im_end|>
<|im_start|>assistant
I'll run the failing test.
<tool_call>
bash(cmd="pytest -q")
</tool_call>
<|im_end|>
<|im_start|>tool
3 failed, 41 passed
<|im_end|>
...
```

`<|im_start|>`、`<|im_end|>` 这些是**单个 special token**；其余是模型真正写出来、看到的内容。到了训练器那里，角色标签已经没有了，只剩下「一个字符串 + 一串 mask 位」。

### 3.2 只对 assistant token 算损失

Agent SFT 和普通指令微调最大的不同：**不是所有 token 都要学**。

$$
L(\theta) = -\sum_{t:\,m_t=1} \log p_\theta(x_t \mid x_{<t})
$$

其中 $m_t \in \{0,1\}$ 是 mask：assistant 写的 token 为 1，system / user / tool observation 为 0。

为什么？因为观测是**环境给的**，不是模型该预测的。你训它预测「测试输出」，它就会在推理时**自己编测试输出**——这正是 Agent 最危险的失败模式之一。

mask 的构造分三步：

1. **Render**：模板把对话写成字符串，同时记下每个 assistant span 的起止字符位置；
2. **Tokenize**：字符位置映射到 token 位置；
3. **Mask**：assistant span 内的 token 置 1，其余置 0。

不同框架的开关不一样，但做的判断是同一件事：

| 框架 | 设置 | 机制 |
|---|---|---|
| TRL | `assistant_only_loss=True` | 模板渲染时标记 assistant span |
| Axolotl | `roles_to_train`、`train_on_eos` | 在渲染后的字符串里找角色头 |
| LLaMA-Factory | `train_on_prompt`、`mask_history` | 编码时按整轮标记 train/ignore |

Song 说他个人最喜欢 LLaMA-Factory，因为可以细到「要不要训 prompt」「要不要 mask 历史」「要不要在某个位置截断」。

### 3.3 三个容易踩的坑

**坑一：角色头不是训练目标。** `<|im_start|>assistant` 是推理时系统给的，不该让模型学；但 **stop token 必须学**，否则模型「不会停」。

**坑二：end-of-turn 不是一个事件。** 它至少包含三件事：结束这条消息、把控制权交给工具、结束整个任务。Kimi K3 的模板把它们拆成不同的 token：

```text
[open]message role=assistant[sep]
[open]think[sep]...[close]think[sep]
[open]response[sep]Use math.isclose.[close]response[sep]
[end_of_msg]
```

如果只用一个 `<|im_end|>` 表示所有情况，模型就分不清「我说完了，该你（工具）了」和「任务结束了」。

**坑三：reasoning block 有两个独立开关。**

- **在不在上下文里**：在，后面的动作有解释可依；
- **训不训**：训，模型就学会这种推理风格。

这两个开关要分开设。Nemotron 的做法是：budget 截断的推理**保留在上下文**，但把人为截断的部分**从 loss 里 mask 掉**——否则模型会学会「话说一半就断」。

### 3.4 更细的加权：按 token 还是按样本

即使都在 assistant span 内，不同 token 的重要性也不一样。

- **BalanceSFT**（Hao et al., 2025）提了两个组件：**SSB** 学一个权重，平衡 reasoning token 和 tool-call token 的损失；**HDR** 对难样本重采样。动机很直白：长推理占了大部分 loss，但你真正需要「写对」的是那一小段工具调用。实验显示，多轮场景的收益比单轮更大。
- **MAI-Thinking-1** 的教训更微妙：他们**按样本数**配平数据，但 STEM 和 coding 轨迹特别长，结果**按 token 算几乎占满了整个训练**。Song 的提醒是：「你按轨迹数配平，一定要回头看看它变成了多少 token。」

### 3.5 一个没人做过的实验

Song 很诚实地指出：**他没有找到一篇公开论文，系统地改 agent SFT 的 mask 并测量影响**。现有的精细 mask 实验基本是单轮指令微调；唯一「不 mask prompt 更好」的结论，出现在「长 prompt、短回答、数据少」的场景——而 agent 轨迹在这三点上**全都相反**。

「在 8B 规模上，这个实验很便宜，它就摆在那里，没人跑。」这句话挺有意思：说明这个领域还有很多「工程常识」其实没有实证支撑。

## 四、选轨迹：SFT 的质量上限在数据里

Song 把数据来源分成四格：

| 谁跑的 | 全留 | 只留通过的 |
|---|---|---|
| 更强的模型 | 朴素蒸馏（SWE-Gym、Nemotron、OT-Agent） | 同上，加过滤 |
| 模型自己 | MAI 在自己的推理轨迹上做 | expert iteration（第九讲） |

大多数 agent SFT 数据落在**右上角**：强模型跑得比学生好，任务的测试又能便宜地筛掉失败跑。

### 4.1 蒸馏的有效性：491 条就够

SWE-Gym 的实验很惊人：让 GPT-4o 和 Claude 跑 SWE-Gym 的任务，**只有 491 条通过**仓库测试；拿这 491 条微调一个 32B Qwen，在 SWE-Bench 两个 split 上**都涨了 10 分以上**。

这说明 agent 轨迹的信息密度很高：一条成功轨迹里有定位、编辑、读测试、恢复，远比一条「问答对」复杂。

### 4.2 轨迹数量会饱和

还是 SWE-Gym：固定任务集，只增加采样轨迹数。结果**采样预算用完时，准确率还在涨**——他们不是没任务，是没算力再采样了。

但下一张图更关键：**同分布加轨迹会饱和，加新任务才会继续涨**。两条曲线都从同一个 10K 数据集出发，粉色只加同任务的更多 rollout，很快变平；蓝色加新任务，持续上升。

### 4.3 成功的轨迹也可能「有毒」

这是我觉得整讲最实用的一页。三条**全部通过测试**的轨迹：

- 一条**只读不编辑**，最后也没改代码；
- 一条**编辑—测试循环**跑了大部分轮次，靠反复试错撞对；
- 一条在最终 patch 里**留下了 `print(` 调试语句**。

Nemotron 的报告原话是：这些轨迹「如果直接当 SFT 数据，会教出不良行为」。因为 loss **不区分好坏，它复制每一个动作**。你训这些跑，模型就把「mess」和「fix」一起学走。

### 4.4 按「形状」过滤

OpenThoughts-Agent 试了各种过滤器，效果最好的居然是最简单的：**数轮数，丢掉少于 5 轮的**。

理由：太短的轨迹要么是一次就对的「干净修复」（学不到错误恢复），要么是中途崩了。但代价也明显：**4 轮的干净修复被丢掉，40 轮的烂摊子被留下**。平均而言仍然有帮助，但这是一个「用错误换稳定」的启发式。

### 4.5 选老师：最强的不一定最会教

OpenThoughts-Agent 比较了五个教师模型。**GPT-5.3-Codex 在基准上最强，教出来的学生却最弱**——甚至比蒸馏前还掉。

Song 的解释是「思考模式不匹配」：老师解题的路子、工具调用的风格、推理的长度，可能都不适合这个学生。排行榜只告诉你「谁能做对」，没告诉你「谁能让别人学会」。

实践建议很朴素：**试两个老师，留下学生更好的那个**，这个成本比调其他东西低得多。

### 4.6 任务来源的影响最大

同一篇论文的 ablation 里，**换任务来源带来的差异，比调任何超参都大**：

- SWE-smith 对 SWE-bench Verified 贡献最大，对 Terminal-Bench 贡献很小；
- 不同来源擅长不同 benchmark；
- 最佳实践是**混 4–8 个来源**，再宽就没有额外收益了。

所以顺序应该是：**先选对任务分布，再谈其他**。

### 4.7 一道讨论题

Song 让课堂做了一个选择：同一个任务的三条轨迹——

- **A**：4 轮，干净解决；
- **B**：很长，先改错、看到测试失败、再改对；
- **C**：11 次尝试，但每次都没改任何东西，最后「解决」了。

留哪些？

课堂讨论的结论是 **A + B 都要**：A 教「正确路径」，B 教「错误恢复」；只留 A，模型遇到失败就不知道怎么办；只留 B，模型可能把「先改错」也学走。C 是最危险的：它看起来长、看起来努力，但**每一步都是无效动作**，只该丢。

而「丢少于 5 轮」的过滤器会**同时判错 A 和 C**：丢掉 A，留下 C。

## 五、统一格式：Agent Data Protocol

这一节是 Song 自己的工作（Agent Data Protocol，ICLR oral）。

### 5.1 异构的痛

每个 agent 数据集都是不同团队、为不同目的造的：

- 网页观测：有的存 HTML，有的存 accessibility tree；
- 动作：有的用坐标，有的用元素 ID，有的用自然语言；
- 工具调用：JSON、XML、函数名 + 参数，各不相同。

想同时用 GoBrowse 和 Mind2Web 训一个 OpenHands，你得写**两个定制转换器**；再加一个数据集，就是 $N \times M$ 的转换矩阵。

### 5.2 一次转换，双向解耦

ADP 的做法是定义**一个统一的轨迹表示**：

- 类型化的动作（click、type、scroll、tool_call……）；
- 类型化的观测（截图、HTML、AXTree、文本、diff……）；
- 保留原始信息，而不是二选一（网页同时存 HTML 和 AXTree）。

于是转换变成 $N + M$：每个数据集转一次进 ADP，每个 harness 写一次从 ADP 转出。**不是每对数据集和 harness 写一次**。

### 5.3 还要为 harness 渲染

统一表示不是终点。真正训练时，还要把它**渲染回目标 harness 的格式**：

- OpenHands、SWE-Agent、AgentLab 的动作原语不同，同一条轨迹渲染出来长得不一样；
- 这里还要设 system prompt、决定上下文超长时怎么截断；
- 渲染完要检查：工具调用能 parse 吗？每个调用都带 thought 吗？对话结尾符合预期吗？

### 5.4 多样性真的有用

控制变量：同一个 harness、同一个模型、同一套评测，只换训练混合。

结果是：**训混合数据，在「匹配的单域数据」自己的 benchmark 上也赢**。也就是说，多样性不是「用其他领域的数据换泛化」，它在目标域内也更强——因为不同来源提供了不同的失败模式、不同的工具用法、不同的恢复策略。

## 六、跑训练：那些论文里不写、但会毁掉实验的细节

### 6.1 真实配置

| 模型 | 序列 | batch | 学习率 |
|---|---|---|---|
| Nemotron 3 Ultra | packed 294,912 → 515,000 | 64 | 1.5e-5 → 1e-6 |
| MAI 自蒸馏 | packed 128K | 2,048 | 1.7e-5 → 5.2e-6，2% warmup |
| K2 Horizon | 512K，三阶段 | — | 在高质量子集上 decay |

这些数字本身不重要，重要的是**它们都用了 packing**，而且序列长度远大于单条轨迹。

### 6.2 MoE 的专家路由会被窄数据带偏

前沿模型大多是 MoE。拿一个 MoE 在**窄的 agent 数据**上微调，会出现「少数专家吃掉大部分 token」的偏斜——因为 agent 数据的分布太集中。

MAI 的修法是：在 SFT 阶段**把路由平衡强度调到 RL 阶段的 1000 倍**，并把 dropout 提到 0.15。这是一个很反直觉的工程点：**微调也会破坏预训练学好的专家分工**。

### 6.3 Packing：不切、不截断

固定长度序列训练时，要把多条对话塞进一个 pack：

- 每条对话分配给**剩余容量最贴合**的 pack；
- **绝不切分或截断**一条对话——这是刻意的选择，因为截断会让模型学会「话说一半」；
- 相同 prompt 的对话**不放同一个 pack**，避免重复；
- 装完之后 shuffle。

### 6.4 Template drift：训练和推理必须逐字符一致

Song 说这是他见过最「致命」的 bug 之一：

> 你训练用的 template，必须和你 serving 用的 template 一致，**连空白都一样**。

他给了个具体场景：同一条轨迹，渲染两次——一次后面跟一个 tool message，一次不跟——得到的字符串**可能不同**。因为某些模板里的「条件 thinking block」会根据「后面有没有工具消息」改变前面 assistant 轮的内容。于是你训练时的 prefix 和推理时的 prefix 对不上，模型表现直接崩。

这类问题在单轮 SFT 里不明显，在 agent 多轮循环里会被放大。

### 6.5 公开的训练工件值得读

- **K2 Horizon** 的 model card 有逐阶段训练表：步数、token、序列长度、每个阶段的目的；还链接了 W&B 的真实 loss 曲线，并放出中间 checkpoint；
- **Nemotron** 放出了 post-trained checkpoint、训练数据和 recipe。

Song 的建议是：**至少精读一份**，比读十篇方法论文更能建立「工业级 SFT 长什么样」的直觉。

## 七、怎么知道它真的有效

### 7.1 训练和部署的分布错配

Song 引了 DAgger 的经典问题：

- **训练时**：模型总是「接着录好的那条跑」——它做一个动作，标签是「录制里下一个动作」，测试也按录制走；
- **部署时**：没有录制。模型做一个稍微不同的编辑，就进入**训练从没见过的状态**；测试失败，接下来该干嘛，数据里没有。

所以**低 loss 不代表会恢复**。训练是一个「老师强制」的过程，部署是一个「自己走」的过程。

### 7.2 评测要在目标 harness 里跑

他的检查清单：

1. **先过拟合 20 条**。如果 loss 都降不下去，bug 在更上游（数据、mask、模板），别急着调超参。
2. **在真实 harness 里跑**，用有可验证结果的任务评。
3. **小心读公开数字**：有些是「多个 harness 里最好的那个」，不是单次运行。
4. **split 要匹配结论**：同一个任务的所有 run 放同一边；想说「泛化到新仓库」，就按仓库切分。

### 7.3 跨 harness 鲁棒性

在一个系统里采的轨迹，会连同**这个系统的惯例**一起教给模型——工具名、报错格式、编辑风格。只在 OpenHands 上训，换到 Claude Code 或 Codex 可能就掉。

前沿实验室的做法是**跨多个 harness 采数据**。这和上一讲「多 harness 训练」是同一件事的两面。

### 7.4 域外回归

训一个能力，会**移动其他能力**，不管你有没有测。MAI 的报告里，按样本配平导致 STEM/coding 吃掉大部分 token，其他能力就掉了。

所以：**你没想提升的东西，也要评**。另外，「按样本配平」和「按 token 配平」是两件事，后者才是训练真正看到的分布。

## 八、交接给 RL：SFT 该停在什么地方

最后一节很短，但很关键。

Song 引用的结论是：**RL 的收益最大，前提是 SFT checkpoint 是「为 RL 选的」，而不是「自己分数最高的」**。

三条经验：

1. **完全不做 SFT、直接 RL**：几乎推不动 base model（R1-Zero 的教训）；
2. **只做 SFT**：离「SFT + RL」的组合差得很远；
3. **最佳配方**：从一个**故意没有训到自己最高分**的 checkpoint 开始 RL——因为它保留了探索空间，没有被 SFT 过度收敛。

他把 SFT 定位成「先验状态」：**把 agent 的基本能力 cold start 起来，但不把它训死**，留给 RL 去专精。

## 我的四条 takeaway

1. **SFT 是「复制」，不是「评判」。** loss 不区分好坏，所以数据筛选（丢掉有毒的成功轨迹、选对老师、选对任务源）比调超参重要得多。
2. **mask 是 agent SFT 的核心工程。** 只学 assistant token、stop token 必须学、reasoning 的「在不在上下文」和「训不训」要分开——这些细节直接决定模型会不会编工具输出、会不会停。
3. **模板必须和 serving 完全一致。** template drift 是多轮 agent 的隐形杀手，连空白都不能差。
4. **SFT 的目标不是最高分，而是给 RL 一个好起点。** 训到自己最佳，反而可能堵死后面的提升空间。

## 延伸阅读

- [SWE-Gym（Pan et al., 2024）](https://arxiv.org/abs/2412.21139)｜OpenThoughts-Agent（Raoof et al., 2026）、Agent Data Protocol（Song et al., ICLR 2026 oral）——链接见课程幻灯片
- [DeepSeek-R1（DeepSeek-AI, 2025）](https://arxiv.org/abs/2501.12948)｜[DAgger（Ross et al., 2011）](https://arxiv.org/abs/1011.0686)｜[Instruction Modelling（Shi et al., 2024）](https://arxiv.org/abs/2402.11187)
- BalanceSFT（Hao et al., 2025）、Nemotron 3 Ultra、Kimi K3、K2 Horizon、MAI-Thinking-1、WIT 等 2026 年工作与训练配置，链接见[课程幻灯片](https://www.cmu-agents.com/slides/lecture-08-sft.pdf)
- [TRL SFTTrainer 文档](https://huggingface.co/docs/trl/sft_trainer)｜[Axolotl 对话格式](https://docs.axolotl.ai/docs/dataset-formats/conversation.html)｜[LLaMA-Factory 数据参数](https://llamafactory.readthedocs.io/)
- [课程幻灯片 lecture-08-sft.pdf](https://www.cmu-agents.com/slides/lecture-08-sft.pdf)｜[本讲视频](https://www.youtube.com/watch?v=O3HSU0AoILc&list=PLSN0qpDfUvTM&index=8)
