---
title: CMU 11-768 AI Agents（三）：长上下文——Agent 的「工作台」怎么管
published: 2026-12-08
description: CMU 11-768 第三讲完整笔记：一次 coding session 平均 7.8 万 token 的构成、prefill/decode 与 TTFT/TPOT、从滑动窗口到 Gated DeltaNet 与 KDA 的线性注意力演进、稀疏注意力与 MLA、长上下文训练的三段课程与位置编码扩展、KV 缓存与 PagedAttention/RadixAttention，以及把压缩当作状态估计的工程方法。
category: 学习笔记
tags: [Agent, Agent记忆]
abbrlink: cmu-agents-2026-03
toc: true
collection: cmu-agents-2026
collectionOrder: 3
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜**（三）长上下文**（本篇）｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第三讲是 Neubig 讲得最「系统」的一讲。他开场说，本来想把这节命名为「长上下文 LLM 的上下文管理」，因为大部分内容其实是通用的语言模型知识；但长上下文对 Agent 太重要，而先修课往往讲不透，所以放在这里系统补一遍。

这讲的跨度很大：从注意力的复杂度，讲到六家前沿模型的架构配方；从位置编码，讲到 KV 缓存的定价；最后落到一个非常工程的问题——**上下文压缩到底该怎么设计，才不会让 Agent 在第 50 轮删掉你的文件**。

## 一、Agent 的上下文为什么长得这么快

### 1.1 线性增长的历史，平方增长的计算

先看一个极简模型。假设初始 system prompt 只有 1K 个 token，每次工具调用新增 5K 个 token，那么：

| 轮次 | 本次输入 | 累计处理 |
|---|---|---|
| 第 1 次 | 6K | 6K |
| 第 2 次 | 11K | 17K |
| 第 3 次 | 16K | 33K |
| 第 4 次 | 21K | 54K |
| 第 5 次 | 26K | 80K |

每一轮都要把**完整历史**重新喂一遍，所以累计 token 是平方级增长。Neubig 说，他自己有连续用好几天 coding agent 的经历，真实会话比这个例子夸张得多。

### 1.2 一次真实 session 的 token 构成

他统计了 OpenHands 的 **1,500 个会话**（都是解决单个任务的短会话，不是多天的长会话），平均每个会话 **77,922 token**。构成如下：

| 部分 | 占比 | 说明 |
|---|---|---|
| System + tools | 23% | OpenHands 的 system prompt 有 15K–18K token，「非常有主见」 |
| User | 9% | 初始任务 + 后续补充 |
| Reasoning | 9% | 模型的思维链 |
| Model replies | 2% | 直接回给用户的话 |
| Tool calls | 20% | 写代码、读代码等动作 |
| Tool results | 37% | 文件内容、命令输出等观测 |

这张表有两个反直觉的地方。第一，**模型花在「想」上的 token 是花在「跟用户说话」上的四倍多**（9% vs 2%）——Agent 的大部分输出不是给人看的。第二，**工具结果占了近四成**，上下文主要不是被对话撑大的，是被环境观测撑大的。

这也解释了为什么「把文件全读进来」是坏习惯：一次 `cat` 一个大文件，可能就吃掉几万 token。

### 1.3 两个挑战：装得下，和养得起

Neubig 把长上下文问题拆成两个：

- **Capacity（容量）**：模型能不能真的用上那么长的证据？这取决于架构、位置编码、训练数据形态，需要评估来验证。
- **Efficiency（效率）**：系统养不养得起？这取决于注意力、KV 内存、缓存与压缩策略，直接决定成本和延迟。

他提醒，用 Claude Code、Codex 的人容易把后者当成理所当然——「他们为了让一个万亿参数模型在几秒内反复服务几千万用户，做了相当纪念碑式的工程」。

## 二、推理机器：prefill、decode 与三个指标

在讲架构之前，得先知道推理是怎么跑的。

### 2.1 两个阶段

| 阶段 | 做什么 | 特点 |
|---|---|---|
| Prefill | 一次性处理全部输入 token，算出每层的 K、V | 计算密集；延迟随 prompt 长度增长 |
| Decode | 每次生成一个 token，把新的 K、V 追加进缓存 | 顺序执行；受显存带宽限制 |

Neubig 用 DistServe（Zhong et al., OSDI 2024）的图说明：prefill 是「一次大并行」，decode 是「一步步串行」。这也解释了一个日常体验——**输入越长，等第一个字越久；输出越长，越能感觉到每个字之间的间隔**。

### 2.2 三个指标

- **TTFT（Time To First Token）**：从请求到第一个 token，主要由 prefill 决定；
- **TPOT（Time Per Output Token）**：输出 token 之间的间隔，主要由 decode 决定；
- **Throughput**：单位时间完成的 token 或请求数，是系统级指标。

成本则是另一条线：输入 token、缓存命中 token、输出 token 分别计价。

### 2.3 同一个模型，不同 provider 差几十倍

他现场打开 OpenRouter 的 provider 面板：同一个 GLM 5.2，有的 provider 每秒 3 个 token，有的几百个。原因包括硬件、批处理策略、量化等级、缓存命中率。

他还区分了两种使用场景：

- **交互式**：你在 CLI 里和 Agent 一起干活，TTFT 和 TPOT 直接决定体验；
- **后台式**：跑一整夜的任务，你根本不关心速度，只关心成本和成功率。

「所以 provider 会问我：你更在乎哪个？我才能针对性优化。」这句话对做 Agent 产品的人应该很有共鸣——**推理不是越快越好，是按场景配比**。

## 三、架构：把平方变成线性（或近似线性）

### 3.1 标准注意力为什么贵

标准因果自注意力的计算是：

$$
A = \operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}} + M\right), \qquad O = AV
$$

$M$ 是因果掩码，未来位置为 $-\infty$。每个 token 都要和前面所有 token 做点积，所以是 $O(n^2)$。

Neubig 让台下算一笔账：现在前沿模型上下文普遍奔着 **1M** 去，$10^6$ 个 token 两两比较就是 **$10^{12}$** 次，每次还要做向量乘加，量级到 $10^{20}$ 次运算——「一条序列就要这么多算力」。

于是几乎所有方法都做同一件事：**给每个 token 的比较次数加上一个上限**，把 $O(n^2)$ 压到 $O(wn)$。

### 3.2 局部 + 全局的混合范式

单纯局部会看不见远处，单纯全局又太贵，所以现在的主流是**混合**：若干层局部计算，插一层全局计算，再回到局部。课上列了六家模型的配方：

| 模型 | 局部 / 有状态计算 | 全局计算 | 局部:全局 |
|---|---|---|---|
| Qwen3.8-Flash-Next | Gated DeltaNet | QSA 稀疏检索 | 36:12 ≈ 3:1 |
| GLM-5.3-Flash | Kimi Delta Attention | DSA + IndexPool | 34:11 ≈ 3:1 |
| Kimi K3 | Kimi Delta Attention | dense Gated MLA | 69:24 ≈ 3:1 |
| Nemotron 3 Ultra | Mamba-2 | dense GQA | 48:12 = 4:1 |
| Inkling-Small | 512-token 窗口 | dense GQA | 35:7 = 5:1 |
| DeepSeek-V4-Pro | 128-token 窗口分支 | 压缩稀疏 / 密集，交错分支 | 交错 |

「3:1、4:1、5:1」这个比例很值得记：**不是全都要长注意力，大部分层用便宜的状态模型，少数层负责全局检索**。

### 3.3 滑动窗口：最简单的一刀

滑动窗口注意力（Longformer, 2020）就是把掩码改成只保留最近 $w$ 个位置：

$$
M_{ij} = \begin{cases} 0 & 0 \le i-j < w \\ -\infty & \text{otherwise} \end{cases}
$$

计算量从 $O(n^2)$ 降到 $O(nw)$。单层看不见远处，但**多层叠加会形成感受野的扩张**：第一层看前 1–2 个 chunk，第二层就能看到更早的 chunk，逐层滚出去。

代价是：一个局部层无法直接检索远处的 token，必须靠深层或全局层兜底。

### 3.4 线性注意力：把 softmax 拿掉

线性注意力的推导很漂亮。标准注意力里，softmax 的归一化让求和没法交换顺序；把归一化换成双线性打分后，可以做结合律重排：

$$
o_t = \sum_{i=1}^{t} \frac{\exp(q_t^\top k_i/\sqrt{d_k})}{\sum_j \exp(q_t^\top k_j/\sqrt{d_k})} v_i
\;\longrightarrow\;
o_t = \left(\sum_{i=1}^{t} k_i v_i^\top\right) q_t = S_t^\top q_t
$$

其中 $S_t = S_{t-1} + k_t v_t^\top$ 是一个**固定大小的状态矩阵**，可以常数时间更新。于是整件事变成了 RNN：$O(n^2) \to O(n)$，连 $w$ 都没有了。

代价是表达能力下降：softmax 的非线性让模型能「聚焦」到少数相关 token，去掉之后就只剩双线性相似度，而且**所有历史都被压进同一个矩阵，互相干扰不会被显式擦除**。

### 3.5 DeltaNet：只写「预测误差」

DeltaNet（Schlag et al., ICML 2021）的想法是：不要盲目累加，而是先看当前记忆预测出什么，再只写入误差。

$$
\hat v_t = S_{t-1}^\top k_t, \qquad
e_t = v_t - \hat v_t
$$
$$
S_t = S_{t-1} + \beta_t k_t e_t^\top, \qquad
o_t = S_t^\top q_t
$$

$\beta_t \in [0,1]$ 相当于学习率。这样更新是**定向纠错**：沿着当前 key 的方向修正，不相关的记忆保持不动。

### 3.6 Gated DeltaNet：加一个全局遗忘

DeltaNet 的问题是旧记忆会一直累积，一个很久以前的怪 key 可能一直影响现在。Gated DeltaNet（Yang et al., 2024）加了一个标量衰减：

$$
\tilde S_{t-1} = \alpha_t S_{t-1}, \qquad
S_t = \tilde S_{t-1} + \beta_t k_t (v_t - \tilde S_{t-1}^\top k_t)^\top
$$

$\alpha_t \in [0,1]$ 是全局保留率；$\alpha_t = 1$ 就退回 DeltaNet。衰减越强，记忆越局部。

### 3.7 KDA：每个通道有自己的寿命

Kimi Delta Attention（Kimi Team, 2025）把标量衰减换成**逐通道向量**：

$$
D_t = \operatorname{Diag}(\alpha_t), \quad \alpha_t \in [0,1]^{d_k}
$$
$$
S_t = (I - \beta_t k_t k_t^\top) D_t S_{t-1} + \beta_t k_t v_t^\top
$$

有的特征衰减快，有的衰减慢——相当于让模型自己学「哪些信息该记久一点」。GLM 和 Kimi 都用了这一族。

### 3.8 稀疏注意力：只查一部分

稀疏注意力有两类：

- **固定模式**：比如每隔 512 个 token 保留一个「全局位置」，其余只看窗口。成本可预测，但模式不能随查询变化。
- **内容相关**：先用一个很便宜的打分函数（比如把 Q、K 降维到很小）算 Top-K，再只对这 K 个位置做完整注意力。DeepSeek 的 DSA 属于这一类。它更自适应，但**选择器出错时会把相关 key 直接排除掉**，而且通常要两趟计算。

课上有人问「Top-K 用的是余弦相似度吗」，Neubig 说一般是点积，可能前面有归一化，「这个细节我其实不确定」——这种「不知道就说不知道」的地方，我很喜欢。

### 3.9 KV 压缩：不改头数，改每个头的大小

除了「少看一些」，还可以「让每个 key/value 更小」。两条路：

- **GQA**：多个 query head 共享一组 K/V，head 数从 $h$ 降到 $h/4$ 或 $h/8$；MQA 是极端情况，只留一组。
- **MLA**（DeepSeek-V2, 2024）：把 K/V 压成一个低维 latent $c_t^{KV}$ 缓存起来，用时再投影回各头的 K/V：

$$
c_t^{KV} = W_D z_t, \qquad
k_t^{(h)} = W_{UK}^{(h)} c_t^{KV}, \qquad
v_t^{(h)} = W_{UV}^{(h)} c_t^{KV}
$$

两者可以叠加。Neubig 说，这些架构手段合起来，才让「1M 上下文」在工程上成为可能。

## 四、训练长上下文：数据比架构更难

### 4.1 三段课程

| 阶段 | 长度 | 数据 |
|---|---|---|
| 短预训练 | 4K–8K | 海量普通文本，成本低 |
| 继续训练 | 32K–128K | 长文档、打包序列 |
| 长适配 | 128K+ | 任务轨迹、合成课程 |

他特别提醒：**packed sequences 对效率有用，但对「学全局连贯」没用**。你把 10 篇文档拼进一个 128K 序列，模型并不会学跨文档的依赖，而且你可能也不希望它学。真正要练长程能力，需要**本身连贯的长数据**。

### 4.2 长数据从哪来

- **长文档**：书、代码库、多文档语料。代码库天然连贯，是很好的来源；
- **专利**：公开、量大、可以互相链接；
- **Agent 轨迹**：Agent 自己就能产生很长的动作—观测序列，这是当下增长最快的一类；
- **合成任务**：把证据和干扰项放在设计好的位置，控制依赖关系。

他还吐槽了一个现实：开源模型必须公开架构，所以各家守得最严的秘密是**数据配比和训练策略**。「所以我们能讲的细节其实不多。」

### 4.3 位置编码：从绝对位置到「干脆不要」

这一段是全场技术密度最高的部分。

**绝对位置编码**：每个 token 的嵌入加上一个位置向量 $p_t$，正弦函数是经典做法：

$$
p_{t,2\ell} = \sin(t/\omega_\ell), \quad
p_{t,2\ell+1} = \cos(t/\omega_\ell), \quad
\omega_\ell = 10000^{2\ell/d}
$$

问题是外推性差：训练时没见过更长的位置，测试时直接失效。

**RoPE**：把 Q、K 的行做旋转，让点积只依赖相对位移：

$$
\tilde q_i = R(i)q_i, \quad \tilde k_j = R(j)k_j, \quad
\tilde q_i^\top \tilde k_j = q_i^\top R(j-i) k_j
$$

V 不动。数学上很优雅，所以大多数模型都用它。

**NoPE**：完全不加位置编码。这听起来违反直觉——「位置 1 的猫和位置 5 的猫表示一样，怎么区分？」 Neubig 的解释是：**因果掩码本身就提供了顺序信息**。位置 2 的 token 只能看前 1 个 token，位置 5 的能看前 4 个，第一层注意力之后表示就不同了。再加上 Gated Delta 这类带衰减的模型，每个 token 的状态本来就不一样。NoPE 在自回归 Transformer 上能工作，但在非自回归（双向注意力）模型上仍然需要位置编码。

**位置插值（PI）**：训练长度 $L$，要扩到 $L' = sL$，就把位置除以 $s$：

$$
R(t) \rightarrow R(t/s), \quad \theta_\ell \rightarrow \theta_\ell / s
$$

这样长位置仍落在预训练见过的相位范围内。

**YaRN**：不搞「一刀切」的插值，而是按波长分层：

$$
\theta_\ell' = (1-\gamma_\ell)\frac{\theta_\ell}{s} + \gamma_\ell \theta_\ell
$$

长波长维度全插值，短波长维度保留局部相位；再加一个注意力温度修正 $\tau = 0.1 \ln s + 1$。Neubig 提醒，这个公式是在 LLaMA 上拟合出来的**经验配方，不是普适常数**。

### 4.4 六家模型怎么把上下文拉长

| 模型 | 训练课程 | 位置方法 | 到最大长度的方式 |
|---|---|---|---|
| Qwen3.8-Flash-Next | 262K 原生，完整课程未公开 | partial RoPE | YaRN 扩到 1M |
| DeepSeek V4 | 4K → 16K → 64K → 1M | partial RoPE | 渐进训练 + YaRN |
| GLM-5.3-Flash | 1M 原生，课程未公开 | 主注意力用 NoPE | 不做 RoPE 缩放 |
| Kimi K3 | 8K → 64K → 256K → 1M | NoPE | 渐进训练到 1M |
| Nemotron 3 Ultra | 1M 长上下文 CPT，SFT 到 512K | Mamba 隐式顺序，无 RoPE | 直接在长长度上训练与评估 |
| Inkling | 1M，课程未公开 | 相对位置嵌入 | 学习相对表示 |

这张表说明：**没有唯一正确答案**。有人靠 YaRN 外推，有人靠 NoPE 原生，有人靠渐进课程。

### 4.5 上下文并行：训练侧的工程债

训练 128K 以上的序列，单卡放不下，需要**上下文并行**（context parallelism）：把序列切块分到不同设备，Ring Attention 让 K/V 在设备间流转，算完再传下一块。

Neubig 讲了个真实的坑：他想在 Qwen 35B 上开上下文并行，结果发现「Gated DeltaNet 的 context parallel kernel 全网都没有」，只能自己写，或者放弃。这就是**模型架构与系统工程打架**的典型：算法同学要 KDA，系统同学要能反向传播的 kernel。

## 五、KV 缓存：Agent 成本的第一大杠杆

### 5.1 缓存复用了什么

一次 Agent 调用里：

1. prefill 把「固定前缀 + 历史」算成 K/V；
2. decode 生成输出，输出 token 的 K/V 追加进缓存；
3. 工具结果作为新输入回来，再次 prefill——但**前面的前缀可以复用**。

到第 50 轮时，可复用的前缀可能是新输入的几十倍。Neubig 说，这就是为什么 coding agent 能跑得起来：**没有缓存，成本是平方的；有缓存，接近线性**。

### 5.2 缓存有多便宜

他贴了各家官方定价（USD / 1M tokens，2026-08-30 抓取）：

| 模型 | 缓存输入 | 普通输入 | 输出 |
|---|---|---|---|
| DeepSeek V4 Flash | &#36;0.007–0.014 | &#36;0.22–0.44 | &#36;0.66–1.32 |
| GLM-5.2 | &#36;0.26 | &#36;1.40 | &#36;4.40 |
| Kimi K3 | &#36;0.30 | &#36;3.00 | &#36;15.00 |
| GPT-5.6 Luna | &#36;0.02 | &#36;0.20 | &#36;1.20 |
| GPT-5.6 Sol | &#36;0.40 | &#36;4.00 | &#36;20.00 |
| Claude Opus 5 | &#36;0.50 | &#36;5.00 | &#36;25.00 |

规律很一致：**缓存输入大约是普通输入的十分之一；输出又大约是普通输入的 5 倍**。所以「缓存命中 vs 输出」的价差能到 50 倍。

他给的实践目标是 **90%–95% 的缓存命中率**：「低于这个数你也许还能活，但一定在某个地方漏钱。」

### 5.3 服务端怎么做：PagedAttention 与 RadixAttention

- **vLLM / PagedAttention**（Kwon et al., SOSP 2023）：把 KV 缓存切成固定大小的 block，用块表做逻辑到物理的映射，像操作系统管内存页一样。好处是能高效并行多序列，结束时可整块回收。
- **SGLang / RadixAttention**（Zheng et al., 2023）：用基数树管理前缀，相同的 prefix 共享一份缓存，支持匹配、分裂、LRU 驱逐。对多轮对话和 Agent 特别有用，因为前缀高度重复。
- **缓存感知路由**（SGLang v0.4）：多机服务时，按「可复用前缀长度 − 队列惩罚」给 worker 打分，把请求路由到缓存命中最高的机器。

他还提到 provider 的缓存驱逐策略：Anthropic 以前是 5 分钟，现在可以选到 1 小时（更贵）；一般 provider 不会替你长期保留，因为 KV 缓存是极贵的显存。**定价不随命中率变化**，所以「provider 驱逐太快」这件事，成本是用户承担的。

### 5.4 Harness 侧的四条规矩

这一段对写 Agent 的人最实用：

1. **稳定前缀**：system prompt、工具定义、few-shot 示例放在最前面，且不要变。
2. **变化的状态往后放**：新的用户消息、工具观测追加在尾部。
3. **避免无谓抖动**：不要在 system message 里塞时间戳——「每一步时间都在变，等于每一步都让缓存失效」。要加时间，加到最后一个 user 消息或工具结果里。
4. **测量复用**：看 cached tokens、TTFT、驱逐率，而不是凭感觉。

还有一条反直觉的：**不要在会话中途频繁切模型**。你以为「这一步用贵模型、后三步用便宜模型」是省钱，但下次再用贵模型时缓存已经失效，那 10 倍差价还是要付。

## 六、上下文压缩：一个状态估计问题

### 6.1 为什么大家看到「compacting context」就紧张

Neubig 问台下：「用 coding agent 的人，有多少看到压缩提示会很兴奋？」全场没人举手。原因很简单：**压缩做不好，Agent 就会忘事，然后开始做完全不相干的事，甚至删你的文件**——第一讲那个删邮箱的故事，机制就在这里。

他把压缩形式化成状态估计：

$$
\hat s_t = \mathcal{C}(H_t; B), \qquad |\hat s_t| \le B
$$

其中 $H_t$ 是完整历史，$\mathcal{C}$ 是压缩器，$B$ 是 token 预算，$\hat s_t$ 是工作状态。目标不是「总结得漂亮」，而是让未来动作的分布接近未压缩时：

$$
p(A_{\text{future}} \mid \hat s_t) \approx p(A_{\text{future}} \mid H_t)
$$

同时满足三条：**行为保真**（该做的还做）、**表示有界**（不超预算）、**可恢复**（能找回原始证据）。

### 6.2 什么该留，什么该丢

| 处理方式 | 内容 | 例子 |
|---|---|---|
| 原样保留 | 锚点：目标、约束 | 「不要删邮件」「必须兼容移动端」 |
| 结构化编码 | 检查点：决策、进度、ID | 「已定位到端口冲突，改用 8081」 |
| 原样保留 | 最近尾部：当前尝试、最新结果 | 刚跑完的测试输出 |
| 外置 | 证据库：原始日志、文件路径 | 24K 行日志 → 3 条失败 + 命令 + 产物路径 |
| 丢弃 | 重复、已被取代的尝试 | 失败三次的同一命令 |

这里最关键的是**锚点必须逐字保留**。Neubig 说，有些 Agent 会忘掉 session 最开始的用户指令，这往往是 harness 的设计缺陷——好的 harness 会刻意保护开头。

### 6.3 压缩策略的四个决策

1. **触发**：token 阈值（比如 200K）、provider 溢出、用户手动 `/compact`。触发时还要给下一次输出预留空间。
2. **选择**：保护开头，压缩较老的中段，保留最近尾部；切口要落在完整的一轮或一次工具调用边界上。
3. **替换**：可读摘要、结构化检查点、provider 的不透明加密项（有些厂商不想让你看它的压缩算法），或者干脆开一个新上下文。
4. **恢复**：压缩失败时怎么办——保留原历史、重试、重置，或者保留可搜索的历史。

他提到一个实用的事实：CLI coding agent 通常把完整历史存在磁盘上，即使压缩丢了信息，你也可以让 Agent「回去读历史文件」，把证据找回来。

### 6.4 漂移：每次压缩都在继承上一次的误差

这是最阴险的失败模式。原始约束是「用 CUDA 12.4」，第一次压缩变成「用 CUDA 12.x」，第二次变成「用最近的 CUDA」，第三次——约束消失了。

原因是每次压缩都在**上一次的摘要**上做，误差会复利。解决办法还是那三条：锚点逐字复制、保留最近尾部、能从证据库检索原文。相关工作是 ReSum 这类「摘要条件继续」的方法。

### 6.5 怎么评估压缩：继续跑，而不是看摘要

Neubig 给了一套「基于 continuation」的评估：

1. **植入状态**：给 Agent 一段包含约束、决策、产物的历史；
2. **压缩**：用生产环境的压缩策略处理；
3. **继续**：让它接着做，观察后续决策。

指标有四类：

- **状态召回**：约束和标识符还在不在；
- **任务成功**：后续动作是否正确；
- **效率**：token、延迟、成本；
- **稳定性**：连续多次压缩后是否还稳。

### 6.6 OpenHands 的「五个 PR」故事

这是全场最好的一个工程教训。

OpenHands 早期做过一版生产级压缩算法，内部叫「compression」。他们花了一个月做研究，在 SWE-bench 上评估——**分数一点没掉，token 省了很多**。团队很高兴，上线。

然后在真实使用中，Agent 开始犯很蠢的错：**每压缩一次就发一个 PR**，因为它忘了自己已经发过 PR，同一个功能最后发了五个；或者忘掉用户在对话中间补的指令——因为他们的评估只用了**单轮、单条用户消息**的数据，而压缩恰好把多条用户消息压没了。

Neubig 的结论很直接：**benchmark 不够，除非你的 benchmark 真的覆盖了所有使用形态；否则一定要在真实流量里试。**

## 七、这一讲的知识栈

他把整讲压成五层，我觉得可以当排障顺序用：

1. **增长**：Agent 循环不断吞进指令、动作、观测，上下文天然膨胀。
2. **推理**：prefill、decode、密集注意力、KV 内存，瓶颈在不同阶段。
3. **架构**：局部、循环、稀疏、压缩，决定「哪些历史还可被访问」。
4. **缓存**：稳定前缀避免重复 prefill，但它**不减少可见历史**——缓存省的是钱，不是上下文长度。
5. **压缩**：保留意图、精确任务状态、近期工作和恢复路径，然后**用继续执行来评估**。

## 我的四条 takeaway

1. **上下文是被工具结果撑大的，不是被对话撑大的。** 37% 是工具结果，这提示我：控制读文件、跑命令的输出粒度，比精简 prompt 更有效。
2. **缓存是 harness 的设计责任。** system prompt 里塞时间戳、频繁切模型、乱序拼工具定义，都会让命中率掉下来；这不是推理层能替你修的。
3. **压缩是有损状态估计，不是摘要。** 约束要逐字保留，证据要能回查，评估要看「压缩后还能不能接着干」。
4. **架构选择和工程能力会互相牵制。** KDA 很优雅，但没有 context parallel kernel 就是训不动；做研究的人最好早点知道这一点。

## 延伸阅读

- [DistServe（Zhong et al., OSDI 2024）](https://arxiv.org/abs/2401.09670)：prefill/decode 分离与服务指标
- [PagedAttention / vLLM（Kwon et al., SOSP 2023）](https://arxiv.org/abs/2309.06180)：分页式 KV 缓存
- [SGLang / RadixAttention（Zheng et al., 2023）](https://arxiv.org/abs/2312.07104)：前缀共享与缓存感知调度
- [Prompt Cache（Gim et al., MLSys 2024）](https://arxiv.org/abs/2311.04934)：跨请求的提示复用
- [Longformer（Beltagy et al., 2020）](https://arxiv.org/abs/2004.05150)｜[Transformers are RNNs（Katharopoulos et al., ICML 2020）](https://arxiv.org/abs/2006.16236)｜[Gated DeltaNet（Yang et al., 2024）](https://arxiv.org/abs/2412.06464)｜[Kimi Linear / KDA（2025）](https://arxiv.org/abs/2510.26692)
- [DeepSeek-V2 / MLA（2024）](https://arxiv.org/abs/2405.04434)｜[DeepSeek Sparse Attention（2025）](https://arxiv.org/abs/2505.10468)
- [RoFormer / RoPE（Su et al., 2024）](https://arxiv.org/abs/2104.09864)｜[Position Interpolation（Chen et al., 2023）](https://arxiv.org/abs/2306.15595)｜[YaRN（Peng et al., ICLR 2024）](https://arxiv.org/abs/2309.00071)｜[NoPE（Kazemnejad et al., NeurIPS 2023）](https://arxiv.org/abs/2305.19466)
- [Ring Attention（Liu et al., 2023）](https://arxiv.org/abs/2310.01889)｜[MemGPT](https://arxiv.org/abs/2310.08560)｜[LongLLMLingua](https://arxiv.org/abs/2310.06839)｜[ReSum](https://arxiv.org/abs/2509.21240)
- [课程幻灯片 lecture-03-long-context.pdf](https://www.cmu-agents.com/slides/lecture-03-long-context.pdf)｜[本讲视频](https://www.youtube.com/watch?v=AiwCCvFW1uE&list=PLSN0qpDfUvTM&index=3)
