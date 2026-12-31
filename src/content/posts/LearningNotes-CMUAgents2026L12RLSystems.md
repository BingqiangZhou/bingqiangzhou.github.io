---
title: CMU 11-768 AI Agents（十二）：RL 系统——把训练循环跑起来
published: 2026-12-08
description: CMU 11-768 第十二讲完整笔记：训练引擎与推理引擎为何必须拆开，KV cache 的 128KB/token 与 256GB 账、prefix caching、continuous batching、speculative decoding 的 RL 陷阱，activation checkpointing 与 ZoRRo/AReaL-DTA 的前缀共享，weight sync 与 MoE 路由重放，sequence extension、chat template 与 TITO 三个尖点，SPMD/微服务架构与多租户 LoRA，以及一组能提前发现训练崩掉的指标。
category: 学习笔记
tags: [Agent, 深度学习, 强化学习]
abbrlink: cmu-agents-2026-12
toc: true
collection: cmu-agents-2026
collectionOrder: 12
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜**（十二）RL 系统**（本篇）｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第十二讲由 Apurva Gandhi 讲 RL 系统。前两讲讲的是「算法怎么算」，这一讲讲的是「这些算法在真实机器上怎么跑」。

Gandhi 的开场很坦率：这是一个「又好玩又庞大」的话题，目标不是让你记住某个框架，而是让你在 fork 一个 RL 框架、改一个 kernel、或者训练突然崩掉时，知道该往哪看。

## 一、一个 RL 框架必须支持什么

从上一讲的策略梯度出发：

$$
\theta \mathrel{+}= \sum_t \left(R(\tau) - b(h_t)\right) \nabla_\theta \log \pi_\theta(a_t \mid h_t)
$$

拆成操作，至少需要：

| 操作 | 作用 |
|---|---|
| **forward** | 算 logprob、算 loss |
| **backward** | 算梯度 |
| **optim_step** | 更新权重 |
| **sample** | 从当前策略生成轨迹（rollout） |
| **env.step / env.state** | 在环境里执行动作、拿观测 |
| **env.verify** | 跑测试/检查终态、给奖励 |
| **agent harness** | 决定 prompt、工具、上下文怎么组织 |

这些操作看起来都能映射到裸 PyTorch：`model.forward()`、`model.backward()`、`optimizer.step()`。那为什么还要 vLLM、SGLang、Megatron、FSDP、SkyRL、Miles、AReaL 这么多框架？

Gandhi 的答案不是「环境不同」——环境确实可以解耦——而是：**训练和推理是两种性质完全不同的负载**。

## 二、两种引擎：一个在解码，一个在并行

| 维度 | 推理引擎（vLLM / SGLang） | 训练引擎（Megatron / FSDP2） |
|---|---|---|
| 计算模式 | **decode-heavy、串行**：生成一个 token、喂回去、再生成下一个 | **prefill-style、可并行**：整条序列一起算 |
| 是否要 autograd | 不要，计算图可以扔 | 要，必须保留激活和计算图 |
| 内存重点 | KV cache | 激活、梯度、优化器状态 |
| 典型优化 | KV cache、prefix caching、continuous batching、speculative decoding | activation checkpointing、prefix sharing、ZeRO/FSDP、张量/流水并行 |
| 分片方式 | TP、PP、EP | PP、CP、EP、DP |

**同一个模型，两种形态**。硬塞进一个引擎，就要在「省显存」和「省时间」之间反复妥协；拆开之后，各自可以做到极致。

代价是：两个引擎之间要**同步权重**、要**传轨迹数据**，而且要保证「同一份权重、同一套 kernel」——但 kernel 往往不同，于是采样出来的策略和训练的策略**有微小差异**，这在系统层面就是「天然离策略」。

## 三、一个训练 step 的五段

| 阶段 | 在哪 | 做什么 |
|---|---|---|
| 1. sample | 推理 + 环境 | 用当前策略跑轨迹，执行动作 |
| 2. verify | 环境 | 跑测试/检查终态，给奖励 |
| 3. forward | 训练 | 用训练引擎**重新算一遍 logprob**，保留计算图 |
| 4. backward | 训练 | 反传，算梯度 |
| 5. optim_step + sync | 训练 → 推理 | 更新权重、推给推理引擎、重新分片 |

第 3 步的「重新算一遍」是 RL 框架的标志性动作：采样时的 logprob 不能直接拿来用，因为那是推理引擎在 no-grad 下算的，数值可能和训练引擎不一致。**必须用训练引擎、带着梯度、在同样的 token 上再算一次**。

第 5 步的「sync」是另一个大工程：权重格式、分片布局、精度都可能不同。

### 3.1 一步的时间到底花在哪

把五个阶段摊到时间轴上，agentic RL 和普通 RLHF 的差别立刻显现：

| 阶段 | 普通 RLHF | Agentic RL |
|---|---|---|
| sample | 生成一条回答，几秒 | 几十次工具调用，几分钟到几小时 |
| verify | reward model 一次 forward | 跑测试、开网页、查数据库 |
| forward/backward | 主要计算 | 占比反而小 |
| weight sync | 偶尔一次 | 每次更新都要做 |

所以 agentic RL 常常是 **rollout-bound**：训练 GPU 不忙，推理和环境忙。第 12 讲反复出现的「stall」指标，说的就是 trainer 在等 rollout 的时间。优化方向也随之变化：

- 加推理卡、加环境并发；
- 用 prefix caching / continuous batching 提高单卡吞吐；
- 缩短轨迹（更好的 harness、更早停止）；
- 异步：让 trainer 在等的时候先更新上一批。

### 3.2 容错与可复现

Agent 环境比纯文本环境脆弱得多：

- 网页会 404、API 会 429、容器会 OOM；
- 测试本身 flaky，同一 patch 两次结果不同；
- 轨迹跑到一半，环境挂了，前面几十步白跑。

一个能跑长久的系统，必须有：

- **可重试的 rollout**：指数退避、幂等 reset、失败轨迹标记而不是静默丢弃；
- **rollout store**：把 token ID、logprob、routing、reward 版本都存下来，支持断点续训；
- **环境版本锁定**：镜像 digest、依赖 lockfile、数据集 revision——否则「上周的分数」无法复现；
- **种子与确定性**：至少让「同一批任务、同一模型」的差异可归因，而不是每次都在噪声里调参。

这些听起来像「运维」，但它们直接决定你能否判断「算法改动有没有效」。

### 3.3 一个最小系统的清单

如果你要从零搭一个能跑的 agentic RL 系统，最少需要：

1. **Task sampler**：任务、初始状态、验证方式；
2. **Env pool**：可并发、可重置、可隔离的沙箱；
3. **Inference service**：带 prefix cache 和 continuous batching；
4. **Rollout store**：TITO 格式、logprob、routing、reward；
5. **Verifier**：可执行、可复现、有版本；
6. **Trainer**：forward/backward/optim，支持 activation checkpointing；
7. **Weight sync**：全量或增量，能重新分片；
8. **Metrics**：reward、pass@k、entropy、importance weight、staleness、stall。

少任何一项，系统都能「跑起来」，但很难「跑得对」。

## 四、推理侧的四个优化

### 4.1 KV cache：用显存换重算

生成第 $t$ 个 token 时，注意力需要前面所有 token 的 key/value。朴素做法是每次重算，$O(t^2)$；KV cache 把每步的 K/V 存下来，第 $t$ 步只算新 token 的 q/k/v，再和缓存拼接。

代价是显存。幻灯片给了一笔很具体的账（Llama-3-8B，bf16）：

- 每 token **128 KB**；
- 一条 **32K token** 的轨迹约 **4 GB**；
- **64 条**这样的轨迹约 **256 GB**。

这还只是 8B 模型。70B、400B 的 KV cache 会大到需要专门的分片和 offload。

### 4.2 Prefix caching：Agent 场景的刚需

Agentic RL 的输入有大量重复前缀：

- **GRPO 的组**：同一个任务采 8 条，system prompt + task prompt 完全一样；
- **多轮轨迹**：第 2 轮的历史包含第 1 轮的全部内容。

Prefix caching 把这些前缀的 KV 存下来，下次直接复用。SGLang 的 RadixAttention、vLLM 的 Automatic Prefix Caching 都是干这个的。

Gandhi 说，**agentic RL 从 prefix caching 里获益特别大**——因为「长 system prompt + 长历史 + 多 rollout」是常态。

### 4.3 Continuous batching：别让短请求等长请求

静态 batching 是「凑一批，一起跑，等最长的那个结束」。一条 32K 的轨迹会把所有短请求拖住。

Continuous batching（Orca 的 iteration-level scheduling）按**每一步 decode** 调度：

- 谁生成完了，立刻离开 batch；
- 队列里的新请求立刻补进空位。

通常还要配合 **chunked prefill**，把长 prompt 的 prefill 切块，避免它一次性占满导致 decode 延迟抖动。更激进的做法是 **prefill/decode 分离**，用不同的机器跑两个阶段。

### 4.4 Speculative decoding：小草稿员 + 大模型验收

思路：用一个便宜的小模型（drafter，或者模型自带的 MTP head）先猜 $k$ 个 token，大模型**一次并行**给这 $k$ 个打分，再用拒绝采样保证分布不变。

RL 里有个特殊的坑：**策略每个训练 step 都在变，冻结的 drafter 接受率会越来越低**。所以要么在线训练 drafter（用 SFT/蒸馏的辅助目标），要么定期更新。这不是「一次训好、永久使用」的优化。

## 五、训练侧的三个优化

### 5.1 Activation checkpointing：用计算换显存

标准反向传播要保存每一层的全部激活。Checkpointing 只存**每层的输入**，反向到这一层时再重算内部激活。

- 显存：从「所有层的激活」降到「每层一个输入 + 当前层激活」；
- 计算：完整重算大约多一次 forward，**约 +33%**；
- 折中：**选择性重算**（只重算 attention 部分）成本低很多。

### 5.2 Prefix sharing：训练侧的前缀缓存

推理侧缓存 KV，训练侧则要「**同一前缀只算一次 forward/backward**」。

RL 的 batch 里前缀重复得很厉害：

- GRPO 一组内的 prompt 相同；
- 多轮轨迹的历史是嵌套的。

**ZoRRo**（Snowflake, 2026）的报告：长 prompt 的 GRPO batch 里，**80–95% 的 token 是重复的 prompt token**；去重后 actor 更新**快最多 6 倍**。

**AReaL-DTA** 更进一步，把多轮 rollout 组织成**前缀树**：

- 多条轨迹共享前缀，压成树；
- 用 tree attention mask 保证「不同分支互不 attending」；
- position ID 按每条独立序列算；
- DFS 一次走一条 root-to-leaf，梯度从所有分支累加到共享前缀。

效果：τ²-bench 的多轮 rollout 压缩 **9.43 倍**，训练速度相比 dense **8.31 倍**。

### 5.3 并行：没有一种切法适合所有负载

| 并行 | 切什么 | 适合 |
|---|---|---|
| DP | 数据 | 最常见 |
| TP | 层内矩阵 | 单层太大 |
| PP | 层间 | 超深模型 |
| CP | 序列/上下文 | 长上下文 |
| EP | MoE 专家 | 稀疏模型 |

Context parallel 的做法很有意思：每张卡保留自己的 Q，KV block 在卡间轮转，注意力的计算被切成环。这样长序列的注意力不会把单卡显存打爆。

## 六、训练与推理之间：同步权重与路由重放

### 6.1 Weight sync：1T 模型一次 2TB

全量同步：把训练好的权重广播到每个推理 rank。

- 1T 参数，bf16，约 **2TB**；
- 每次 RL 更新都传一遍，网络直接成瓶颈。

**Delta sync**：两次更新之间，**约 99% 的参数没变**，只传变化的 1%。但要注意：**参数还要按推理引擎的并行布局重新分片**，不是简单拷贝。

### 6.2 R3：MoE 的路由必须重放

MoE 模型有个隐蔽的问题：**数值上极小的差异，可能让同一个 token 被路由到不同的专家**。

推理引擎和训练引擎的 kernel 不同 → 路由可能不同 → 训练时算的 logprob 和采样时不一致 → 你以为在算 on-policy，其实在算一个「专家选错」的策略。

**R3（Rollout Routing Replay）** 的做法：

1. 推理时记录每个 token 选了哪些专家；
2. 训练时**强制重放**这些选择；
3. 要求推理引擎把 routing decision 暴露给训练引擎。

这是一个「看起来只是工程细节，实际上决定训练是否有效」的例子。

## 七、Agentic RL 的三个尖点

### 7.1 Sequence extension：历史到底怎么拼

同一段多轮交互，两种 harness：

**Harness A（追加）**：

```text
Turn 1: T A1 O1
Turn 2: T A1 O1 A2 O2
Turn 3: T A1 O1 A2 O2 A3 O3
Turn 4: T A1 O1 A2 O2 A3 O3 A4 O4
```

**Harness B（压缩）**：

```text
Turn 1: T A1 O1
Turn 2: T A1 O1 A2 O2
Turn 3: T S A3 O3          # 把 A1 O1 A2 O2 压成摘要 S
Turn 4: T S A3 O3 A4 O4
```

训练 batch 怎么组织？

- **A**：一整条拼起来，一个 datapoint，loss mask 覆盖所有 action token；
- **B**：拆成两个 datapoint，**每个都重新带一遍 Task**——重复的 task token 不算 loss，但仍要算 context。

Gandhi 的建议是：**只要实际可行，就保留精确前缀、尽量拼成一条**。因为拆开会让重复前缀反复做 forward，浪费算力；而压缩会改变历史分布，让训练和推理不一致。

### 7.2 Chat template：Qwen 会把 reasoning 删掉

Sequence extension 要求「历史是精确的、可拼接的」。但很多流行模板不满足：

> Qwen 3 / Qwen 3.5 的默认 chat template 会**把过去轮次的 reasoning 从历史里移除**。

也就是说，你训练时看到的历史，和推理时模型看到的历史**不一样**。这会导致 loss 和 logprob 全对不上。

解法：

- 用框架自带的 **custom template / renderer**（Tinker、PrimeRL 等）；
- 或者自己写一个「保留 reasoning、严格可拼接」的模板；
- 训练前做一致性检查：同一段轨迹，用训练模板和推理模板各渲染一次，逐 token 比对。

### 7.3 TITO：传 token，不传字符串

Rollout 数据从推理引擎传到训练引擎，有两种格式：

1. **字符串**：人类可读，但**重新 tokenize 可能不一致**；
2. **token**：直接传 ID，训练引擎不再 tokenize。

为什么字符串会出问题？

- chat template 可能加空格、加换行；
- 不同 tokenizer 版本的 special token 处理不同；
- **tokenization 是一对一的，detokenization 是多对一的**——`"a b"` 和 `"a  b"` 可能 detokenize 成同一个字符串，再 tokenize 回去就变了。

所以现代框架都走 **Token-In, Token-Out（TITO）**：推理引擎输出 token ID + logprob，训练引擎直接用，不再经过字符串。Miles 的文档标题很形象：「No Token Left Behind」。

## 八、同步、异步与部署形态

### 8.1 Sync RL：同一组 GPU，先采样再更新

- 训练和推理**共置**在同一批 GPU 上；
- 采样时用推理模式，更新时切回训练模式；
- 优点：实现简单、权重同步便宜；
- 缺点：**采样时训练 GPU 闲着，更新时推理 GPU 闲着**。

### 8.2 Async RL：拆 GPU，边采边更

- 训练和推理**分到不同的 GPU**；
- Agentic RL 常常是 **rollout-bound**（一条轨迹几十步、几分钟），所以可以把更多 GPU 给推理，比如 **3:1**；
- 需要 continuous batching 和 **in-flight weight update**（SGLang 已支持在生成过程中切换权重）；
- 代价：staleness 和离策略修正（上一讲的 importance sampling、裁剪）。

### 8.3 复杂 harness：子 Agent、上下文压缩

真实 Agent 不只是一条直线：它可能调用子 Agent、压缩上下文、开新会话。这类「递归 Agent」的训练系统需要支持：

- 嵌套的 rollout（子 Agent 也是策略）；
- 跨会话的奖励归因；
- 压缩后的历史如何映射回原始 token。

RAO（Recursive Agent Optimization）和 RLM（Recursive Language Models）是这一方向的工作。

## 九、系统设计：三种典型架构

### 9.1 Harness 无关：中间人代理

现实里有很多 Agent harness：Codex、Claude Code、OpenHands、Pi、Hermes、Prime Agent……如果每个 harness 都写一套 rollout/环境代码，就是 $N \times M$ 的维护地狱。

**反模式**：为每个 harness 定制一套训练代码。

**正确姿势**：做一个**中间人（middleman/proxy）**，模拟推理 API：

```text
OpenHands / Pi / Claude Code
        ↓  chat-completions / responses / anthropic 协议
   Agent Lightning 中间人
        ↓
   推理引擎（vLLM/SGLang）
        ↓
   Rollout Store（logprobs、R3 路由等）
        ↓
      Trainer
```

好处是：**换 harness 零代码改动**。harness 以为自己在调 OpenAI，实际上所有请求都被记录、转发、注入训练所需的元数据。

### 9.2 SPMD：一个程序跑在所有卡上

Single Program Multiple Data 是最直观的做法：**每个 GPU rank 跑同一个 Python 程序**，靠 rank 分支决定角色。

```python
rank = dist.get_rank()
train = dist.new_group([0, 1, 2, 3])
infer = dist.new_group([4, 5, 6, 7])

if rank < 4:
    while True:
        batch = next_batch_shard(train)
        forward_backward(batch, train)
        optimizer.step()
        publish_weights_async(train)
else:
    while True:
        refresh_weights_if_ready(infer)
        prompt = next_prompt(infer)
        trace = rollout(prompt, infer)
        enqueue_trajectory(trace, infer)
```

优点：**简单、直接、协调逻辑就在一个程序里**。
缺点：**不灵活**——换一个推理引擎、加一个奖励服务，都要改这个程序；弹性伸缩也难。AReaL 1.0 之前是这种形态。

### 9.3 Everything-as-a-service + 单控制器

更现代的做法是把每个组件做成**独立服务**，用一个轻量 controller 编排：

| 服务 | 职责 | 例子 |
|---|---|---|
| Orchestrator | CPU 上的训练循环、调度 | 自研 |
| Inference Service | 生成 | SGLang / vLLM API |
| Agent Service | harness、工具、环境交互 | 自研 |
| Trainer Service | forward/backward/optim | Tinker Training API |
| Weight Sync | 权重广播/增量同步 | 自研 |
| Env / Reward | 环境、验证、奖励 | Open Reward Standard |

好处：

- **关注点分离**：每个组件都很复杂，分开维护、分开发布；
- **模块化**：只要协议一致，可以换实现（托管或自建）；
- **弹性伸缩**：推理不够就加推理副本，训练不够就加训练副本；
- **异构集群**：8×H100 训练 + 4×Mi350 推理也能拼起来；
- **多策略训练**：同时训多个模型（多 Agent 的异构策略）；
- **在线 RL**：部署后继续训。Cursor 的 Composer 就是**每 5 小时**从真实用户交互里出一个新 checkpoint。

AstraFlow 是这种架构的一个公开例子。

### 9.4 多租户、多 LoRA

如果每个用户/任务都训一个模型，显存扛不住。多 LoRA 的思路是：**共享底座，每个租户一个 LoRA**。

- 8 个并发 run 的总吞吐**高于** 8 个串行 run（但单个 run 的端到端时间变长）；
- 每个并发 LoRA 可以是训练服务的一个用户；
- 需要特殊 kernel：**Grouped-GEMM / SGMV**，把多个 LoRA 的矩阵乘合并。

Tinker 是这一路线的代表：**每个训练 run 一个 training client，每个 LoRA checkpoint 一个 sampling client**，API 很干净。

## 十、该盯哪些指标

Gandhi 最后给了一张「训练崩掉之前，你会先看到什么」的表，我觉得比很多调参指南都实用。

| 指标 | 它在告诉你什么 | 危险信号 |
|---|---|---|
| Reward / pass@1 | 策略在训练任务上有没有变好 | 长期不动；或训练涨、held-out 掉（reward hacking） |
| pass@k | 覆盖度：k 条里有没有一条能解 | pass@1 涨、pass@k 掉 → 多样性在坍缩 |
| Entropy | 还在不在探索 | 突然掉到 0，或突然飙升（胡言乱语） |
| importance_weight_max | 最坏 token 的 $\pi_{\text{train}}/\pi_{\text{rollout}}$ | 尖峰 → 数据太旧或分布错配，少数 token 主导更新 |
| Grad norm | 裁剪前的更新幅度 | 发散前会尖峰；持续上升是慢性病 |
| Average staleness | 数据比当前权重旧几个版本 | 慢慢变大 → rollout 跟不上训练 |
| Trainer MFU | 训练 GPU 的利用率 | 因 padding、负载不均、microbatch 太小而掉 |
| Timing（rollout/update/stall/total） | 一步的时间花在哪 | **stall > 0** → trainer 在等 rollout |

这张表的用法不是「全部监控」，而是**先看 stall 和 staleness**：如果 trainer 大部分时间在等，说明瓶颈在环境或推理，调算法没用；如果 staleness 持续上升，说明异步比例失衡，该加推理卡或减 rollout 长度。

## 十一、四句话总结

1. **RL 框架 = 训练引擎 + 推理引擎 + 它们之间的同步**。两者负载性质相反，拆开是为了各自极致优化，代价是离策略和工程复杂度。
2. **Agentic RL 的瓶颈常在「序列怎么拼」和「token 怎么传」**。sequence extension、chat template、TITO 这三个尖点，任何一个出错都会让训练「看起来在跑，其实在学错的东西」。
3. **系统架构在「简单」和「灵活」之间来回摆**。SPMD 简单但难扩；微服务灵活但要维护协议、权重同步、容错。
4. **先看系统指标，再看算法指标**。stall、staleness、importance weight 的尖峰，往往比 reward 曲线更早告诉你「要出事」。

## 延伸阅读

- [vLLM / PagedAttention（Kwon et al., SOSP 2023）](https://arxiv.org/abs/2309.06180)｜[SGLang（Zheng et al., 2023）](https://arxiv.org/abs/2312.07104)｜[Orca（Yu et al., OSDI 2022）](https://www.usenix.org/conference/osdi22/presentation/yu)
- [Speculative Decoding（Leviathan et al., ICML 2023）](https://arxiv.org/abs/2211.17192)｜[Activation Checkpointing（Chen et al., 2016）](https://arxiv.org/abs/1604.06174)｜[ZeRO（Rajbhandari et al., SC 2020）](https://arxiv.org/abs/1910.02054)
- [AReaL（Fu et al., 2025）](https://arxiv.org/abs/2504.13181)｜[Tinker 文档](https://tinker-docs.thinkingmachines.ai/)｜[SGLang RL 文档](https://docs.sglang.ai/)
- ZoRRo（Snowflake, 2026）、AReaL-DTA（Zhang et al., ICML 2026）、R3（Ma et al., 2025）、Agent Lightning、SkyRL、Miles、Punica、AstraFlow——链接见[课程幻灯片](https://www.cmu-agents.com/slides/lecture-12-rl-systems.pdf)
- [课程幻灯片 lecture-12-rl-systems.pdf](https://www.cmu-agents.com/slides/lecture-12-rl-systems.pdf)｜[本讲视频](https://www.youtube.com/watch?v=dwR6NP9nI-8&list=PLSN0qpDfUvTM&index=12)
