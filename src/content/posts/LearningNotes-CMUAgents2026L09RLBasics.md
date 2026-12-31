---
title: CMU 11-768 AI Agents（九）：RL 基础——从 SFT 到策略梯度
published: 2026-12-08
description: CMU 11-768 第九讲完整笔记：用 Number Search 串起 SFT 的任务错配、数据错配与曝光偏差，REINFORCE 的推导与「带 mask 的 SFT × 奖励」实现，baseline 为什么不引入偏差又能在两臂老虎机上把梯度方差从 0.325 降到 0.108，GRPO 的组内均值基线、DrGRPO 去掉标准差与长度归一化的两个修正，以及全失败/全成功组的退化问题。
category: 学习笔记
tags: [Agent, 深度学习, 强化学习]
abbrlink: cmu-agents-2026-09
toc: true
collection: cmu-agents-2026
collectionOrder: 9
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜**（九）RL 基础**（本篇）｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第九讲是 Daniel Fried 的 RL 基础，三讲 RL 的第一讲。它的定位很清楚：**上一讲 SFT 是「模仿」，这一讲开始「试错」**。内容从最朴素的 REINFORCE 一路推到 GRPO / DrGRPO，数学不深，但每一步的动机讲得很透。

作业也对应两个环境：一个是本讲的 running example「Number Search」，一个是类似 Minecraft 的 crafting 环境。

## 一、Running example：猜数字

规则很简单：

- 有一个 1–16 的隐藏整数；
- Agent 最多猜 4 次；
- 每次猜完，环境回 `higher`、`lower` 或 `correct`；
- 猜中得 1，四次没中得 0。

隐藏数是 11 时，四条可能的轨迹：

| 轨迹 | 过程 | 奖励 |
|---|---|---|
| τ1 | 8 → higher，12 → lower，10 → higher，11 → correct | 1 |
| τ2 | 4 → higher，8 → higher，12 → lower，11 → correct | 1 |
| τ3 | 16 → lower，8 → higher，9 → higher，10 → timeout | 0 |
| τ4 | 1 → higher，2 → higher，3 → higher，4 → timeout | 0 |

注意 τ1 和 τ2 **动作完全不同，结果都成功**。这一点后面会反复用到。

最优的第一步是 8——二分，把 16 个候选砍到 8 个。Fried 拿 Wordle 打比方：都存在一个「信息论上最优」的开局。但 4 也能成功，只是要多花几步；16 和 1 是很糟的开局，很容易超时。

## 二、SFT 的三个问题

SFT 的目标是最大化示范动作的似然：

$$
L_{\text{SFT}} = -\sum_t \log \pi_\theta(a_t^* \mid h_t)
$$

其中 $h_t$ 是到第 $t$ 步为止的历史。这个目标和我们真正想要的「把任务做成」并不是一回事。Fried 拆成三个问题。

### 2.1 任务错配（task mismatch）

- **成功有很多条路**：示范只给了 τ1，但 τ2 也对；SFT 会把 τ2 的概率压低。
- **坏动作没有被惩罚**：在「12 → lower」之后，猜 13 是明显错误的；但 SFT 对所有「非示范动作」一视同仁，只要不是 $a^*$，loss 都一样。它不知道「猜 10」比「猜 13」好。

换句话说，SFT 学的是「像不像示范」，不是「能不能成功」。

### 2.2 数据错配（data mismatch）

失败的轨迹也有信息：它告诉你「这条路走不通」。但 SFT 没法利用——你总不能去最大化失败动作的概率。

理想情况下，模型应该能从「奖励为 0」的轨迹里学到「别这么做」。这正是 RL 的用武之地。

### 2.3 曝光偏差（exposure bias）

训练时，模型看到的历史是**示范给的**；部署时，历史是**它自己生成的**。

如果它第一步就猜错（比如该猜大却猜了小），后面就进入了一个训练时从没见过的状态。SFT 没有教过它「猜错之后怎么补救」，因为示范里从来没猜错。

这三条合起来，就是 RL 的动机：**让模型自己生成轨迹，按结果调整概率**。

## 三、把交互写成轨迹

### 3.1 Agent–environment 循环

| 角色 | 给什么 | 收什么 |
|---|---|---|
| Agent（策略 $\pi_\theta$） | 动作 $a_t$ | 观测 $o_{t+1}$、奖励 $r_{t+1}$ |
| 环境 | 观测、奖励 | 动作 |

不同任务的映射：

| 任务 | 观测 | 动作 | 奖励 |
|---|---|---|---|
| 文本生成 | prompt + 已生成 token | 下一个 token | 裁判模型打分 |
| 网页 Agent | 渲染后的页面 | click / type / scroll | 完成的子任务数 |
| Number Search | higher / lower / correct | 下一个猜测 | 猜中 1，否则 0 |

### 3.2 轨迹、历史、概率

轨迹写成：

$$
\tau = (o_0, a_0, r_1, o_1, a_1, r_2, \ldots, a_{T-1}, r_T, o_T)
$$

策略只能看到**历史**：

$$
h_t = (o_0, a_0, o_1, a_1, \ldots, o_t)
$$

看不到环境的隐藏状态（比如隐藏数是 11）。这个区分很重要：**策略是部分可观的**，它只能根据看到的东西做决策。

轨迹的概率是「策略 × 环境」：

$$
p_\theta(\tau \mid x) = \prod_t \pi_\theta(a_t \mid h_t) \cdot P(o_{t+1}, r_{t+1} \mid h_t, a_t, x)
$$

我们不知道环境转移 $P$，但可以**采样**：真的去交互，拿到 $(o, r)$。

奖励是轨迹级的：

$$
R(\tau) = \sum_{t=1}^{T} r_t
$$

Number Search 只在最后给一次奖励，所以 $R(\tau)$ 就是 1 或 0。

### 3.3 目标：最大化期望奖励

$$
J(\theta) = \mathbb{E}_{\tau \sim p_\theta(\cdot \mid x)}[R(\tau)]
$$

四条轨迹概率分别是 0.30、0.20、0.25、0.25，奖励 1、1、0、0，于是

$$
J = 0.30 \times 1 + 0.20 \times 1 + 0.25 \times 0 + 0.25 \times 0 = 0.50
$$

训练就是调 $\theta$，把概率质量从低奖励轨迹挪到高奖励轨迹。

## 四、ReST：先过滤，再 SFT

在讲策略梯度之前，Fried 先给了一个「不用梯度推导也能懂」的方法：**ReST**（Reinforced Self-Training）。

1. **Grow**：用当前策略采样一批轨迹，算奖励；
2. **Improve**：只保留高奖励的轨迹，加进数据集，做 SFT；
3. **Repeat**：用更新后的策略再采样。

损失就是标准的 SFT 损失，只不过只对「通过的轨迹」算：

$$
L_{\text{ReST}} = -\sum_{\tau: R(\tau)=1} \sum_t \log \pi_\theta(a_t \mid h_t)
$$

在 Number Search 里，τ1、τ2 保留，τ3、τ4 丢掉。

这就是「expert iteration」的最简形式：**模型自己造数据，自己筛，自己学**。它已经能解决一部分问题——至少能利用成功轨迹里的「非示范走法」。但它对失败轨迹仍然一无所知，而且它是「批式」的：采一批、训一轮、再采。

## 五、策略梯度：REINFORCE

### 5.1 为什么不能直接反向传播

$$
\theta \to \pi_\theta(a \mid h) \to \text{采样 } a \to \text{环境 } (o, r)
$$

两个地方不可导：

- **采样**：动作是离散的，从分布里采样这个操作没有梯度；
- **环境**：你怎么对一段代码跑单元测试这件事求导？

所以需要**策略梯度**：用「采样 + 奖励」来估计梯度，而不是穿过采样和环境求导。

### 5.2 推导：log-derivative trick

从 $J(\theta) = \sum_\tau p_\theta(\tau \mid x) R(\tau)$ 出发。只有 $p_\theta$ 依赖 $\theta$，所以

$$
\nabla_\theta J = \sum_\tau \nabla_\theta p_\theta(\tau \mid x) R(\tau)
$$

乘以再除以 $p_\theta$：

$$
\nabla_\theta J = \sum_\tau p_\theta(\tau \mid x) R(\tau) \frac{\nabla_\theta p_\theta(\tau \mid x)}{p_\theta(\tau \mid x)}
$$

用 $\nabla p / p = \nabla \log p$：

$$
\nabla_\theta J = \mathbb{E}_{\tau \sim p_\theta}\left[R(\tau) \nabla_\theta \log p_\theta(\tau \mid x)\right]
$$

这就是 REINFORCE（Williams, 1992）。它把「求期望」换成了「采样估计」：采一条轨迹，算 $R(\tau)$，乘上 $\nabla \log p$，就是梯度的无偏估计。

### 5.3 和环境概率无关

$$
\log p_\theta(\tau \mid x) = \sum_t \log \pi_\theta(a_t \mid h_t) + \sum_t \log P(o_{t+1}, r_{t+1} \mid h_t, a_t, x)
$$

第二项不含 $\theta$，求导为 0。所以

$$
\nabla_\theta J = \mathbb{E}\left[R(\tau) \sum_t \nabla_\theta \log \pi_\theta(a_t \mid h_t)\right]
$$

**你不需要知道环境模型**，只要能采样就行。这是策略梯度最漂亮的地方。

### 5.4 实现：带 mask 的 SFT × 奖励

落到代码上，它和 SFT 几乎一样：

- 用 chat template 把轨迹渲染成一个 token 序列；
- mask 掉 prompt 和观测，只对**策略自己生成的 token** 算 log prob（包括 end-of-turn）；
- 把整条轨迹的 log prob 加起来，乘以标量 $R(\tau)$；
- 反向传播。

$$
L_{\text{PG}} = -R(\tau) \sum_{t:\,m_t=1} \log \pi_\theta(u_t \mid u_{<t})
$$

Fried 说他第一次看到 REINFORCE 的实现时很惊讶：「就是算一个 SFT 梯度，再乘一个奖励，居然真的成立。」

训练循环：

1. **Collect**：采任务实例，用当前策略跑轨迹；
2. **Evaluate**：算每条轨迹的奖励；
3. **Form loss**：用奖励加权 log prob；
4. **Update**：反向传播、更新 $\theta$、再采。

### 5.5 和二值奖励下的 ReST 的关系

如果奖励只有 0/1，REINFORCE 的损失可以写成：

$$
-\sum_{i: R(\tau_i)=1} \sum_t \log \pi_\theta(a_{i,t} \mid h_{i,t})
$$

这**就是「只对成功轨迹做 SFT」**。区别在工程上：REINFORCE 是纯 on-policy、采完就更新；ReST 是攒一个大数据集、训多个 epoch。

### 5.6 为什么 LLM 的 RL 比游戏 RL 更难

Fried 没有专门列一页，但整讲的例子都在暗示这件事。把难点摊开看，至少五条：

| 难点 | 表现 | 后果 |
|---|---|---|
| **奖励稀疏** | 一条 50 步轨迹只在最后给 1 个数 | 中间步骤全靠猜，方差大 |
| **轨迹极长** | 几万 token、几十次工具调用 | 一次采样几分钟，on-policy 很贵 |
| **动作空间巨大** | 每步从 10 万词表里选 | 策略梯度估计噪声大 |
| **环境不确定** | 网页会变、测试会 flaky、API 会超时 | 同一动作不同奖励，奖励有噪声 |
| **奖励可被薅** | 改测试、抄答案、走捷径 | 训练越久，越会钻空子 |

这也解释了为什么「SFT 之后还要 RL」不是理所当然的：SFT 的每个 token 都有监督，RL 只有一条轨迹一个数。**RL 的收益必须大到能覆盖它的采样成本**，否则不如多标点数据。

### 5.7 一个最小的训练循环

把上面的公式落成伪代码，其实很短：

```python
for step in range(num_steps):
    batch = sample_tasks()
    trajectories = []
    for task in batch:
        for _ in range(group_size):          # GRPO 的组
            traj = rollout(policy, task)     # 采样 + 环境交互
            traj.reward = verify(task, traj) # 测试/裁判
            trajectories.append(traj)

    for task_group in group_by_task(trajectories):
        rewards = [t.reward for t in task_group]
        mean = sum(rewards) / len(rewards)
        std = sqrt(mean((r - mean) ** 2 for r in rewards))
        for t in task_group:
            t.advantage = (t.reward - mean) / (std + 1e-8)

    loss = 0
    for t in trajectories:
        logps = recompute_logprobs(policy, t)  # 训练引擎重算
        loss += -t.advantage * sum(logps[action_mask(t)])

    loss.backward()
    optimizer.step()
    sync_weights_to_inference(policy)
```

这段代码里有三个「看起来不起眼、实际很致命」的点：

1. **`recompute_logprobs` 必须用训练引擎**，不能用采样时缓存的 logprob；
2. **`action_mask` 只覆盖模型生成的 token**，工具返回和用户输入不算；
3. **`sync_weights_to_inference` 之后，旧轨迹就过期了**，下一轮要么重新采样，要么做重要性修正。

第 12 讲会把这三件事展开成整个系统。

## 六、Baseline：奖励要「相对」才有信息

REINFORCE 有个大问题：**奖励是绝对的吗？**

看 τ1（成功，R=1）和 τ3（失败，R=0）：

- τ1 的每个动作都被**放大**，包括「猜 8」这个好开局，也包括中间一些平庸的猜测；
- τ3 的每个动作都被乘以 0，**一点梯度都没有**。

但 τ3 恰恰是最该学的：「16 开局」是坏动作，「1、2、3、4」是坏策略。REINFORCE 对它们完全无感。

Fried 的直觉是：**更新应该取决于「这个结果比预期好多少」**。如果一道题模型 95% 都能做对，那偶尔一次失败应该被**重重惩罚**；如果一道题本来就很难，失败是正常的，不该被过度惩罚。

### 6.1 优势函数

定义优势：

$$
A^\pi(h, a) = Q^\pi(h, a) - V^\pi(h)
$$

- $Q^\pi(h,a)$：在 $h$ 做 $a$，之后按策略走，能拿到的期望奖励；
- $V^\pi(h)$：在 $h$ 直接按策略走，能拿到的期望奖励。

两者都不知道，但可以用采样估计：

$$
\hat{A}_t = R(\tau) - b(h_t)
$$

$b(h_t)$ 叫 **baseline**。不同选法对应不同算法：

| baseline | 算法 |
|---|---|
| 常数 | 最朴素的方差缩减 |
| 奖励的滑动平均 | 自适应 baseline |
| 训练出来的价值模型 $V_\phi$ | actor–critic、PPO |
| 同一任务多次采样的组均值 | **GRPO** |

### 6.2 为什么 baseline 不引入偏差

关键引理：**只要 $b$ 只依赖历史 $h$，它就不改变梯度的期望**。

$$
\mathbb{E}_{a \sim \pi_\theta}\left[b(h) \nabla_\theta \log \pi_\theta(a \mid h)\right]
= b(h) \sum_a \nabla_\theta \pi_\theta(a \mid h)
= b(h) \nabla_\theta 1 = 0
$$

所以

$$
\nabla_\theta J = \mathbb{E}\left[(R(\tau) - b(h_t)) \nabla_\theta \log \pi_\theta(a_t \mid h_t)\right]
$$

**减 baseline 只降方差，不改均值。**

### 6.3 两臂老虎机：把数字算出来

一个参数 $\theta$，两个动作：

- 猜 A：概率 $p = \sigma(\theta)$，奖励 1；
- 猜 B：概率 $1-p$，奖励 0。

取 $\theta = -1.1$，则 $p = 0.25$。这是一个「坏策略」：把 75% 的概率给了没奖励的动作。

**不加 baseline：**

- 采到 A：梯度 $= 1 \times (1-p) = 0.75$；
- 采到 B：梯度 $= 0 \times (-p) = 0$；
- 真实期望：$0.25 \times 0.75 + 0.75 \times 0 = 0.1875$。

问题是采到 B 时「什么都没发生」。75% 的样本浪费了。

**加 baseline $b=0.5$：**

- 采到 A：$(1-0.5) \times 0.75 = 0.375$；
- 采到 B：$(0-0.5) \times (-0.25) = +0.125$；
- 期望：$0.25 \times 0.375 + 0.75 \times 0.125 = 0.1875$。

期望没变，但**采到 B 时也会把 B 的概率往下压**（因为负优势 × 负斜率 = 正梯度，$\theta$ 增大，$p$ 增大，B 的概率减小）。

方差的变化：无 baseline 时梯度估计的标准差是 **0.325**，加 baseline 后是 **0.108**。跑 20 次采样，两者的滑动平均都收敛到 0.188，但带 baseline 的曲线明显更稳、更贴近真值。

这就是为什么 Fried 说「RL 里很大一部分工作，都是在想办法降低梯度的方差」。

### 6.4 Reward-to-go

如果环境在中间步骤就给奖励，应该用**从当前步往后的奖励和**：

$$
R_t = \sum_{t'=t+1}^{T} r_{t'}
$$

原因：$a_t$ 不可能影响它之前的奖励，把之前的奖励算进来只会增加方差，不会增加信息。Number Search 只在最后给奖励，所以每一步的 $R_t$ 都等于 $R(\tau)$。

## 七、GRPO：用「组」代替价值模型

GRPO（Group Relative Policy Optimization）是 DeepSeek 在 DeepSeekMath 里提的，动机很实际：**PPO 需要一个和策略同样大的价值模型来估 baseline，太贵**。

GRPO 的想法：**同一个任务，采一组轨迹，用组均值当 baseline**。

### 7.1 组内标准化

对任务实例 $x$，采 $G$ 条轨迹（通常 $G \approx 8$），奖励 $R_1, \ldots, R_G$：

$$
\bar{R} = \frac{1}{G}\sum_{j=1}^{G} R_j, \qquad
\hat{A}_j = \frac{R_j - \bar{R}}{\sigma_R}
$$

在 Number Search 的四条轨迹上：$[1, 1, 0, 0]$，$\bar{R} = 0.5$，$\sigma_R = 0.5$，于是优势是 $[+1, +1, -1, -1]$。

这个 baseline **只依赖同一个实例的采样**，所以仍然满足「只依赖历史」的条件，不引入偏差。

### 7.2 逐实例归一化

一个 batch 里有多个任务，每个任务有自己的组：

| 实例 | 组内奖励 | 均值 | 优势 |
|---|---|---|---|
| $x_1$（隐藏 11） | 1, 1, 0, 0 | 0.50 | +1, +1, −1, −1 |
| $x_2$（隐藏 3） | 1, 0, 0, 0 | 0.25 | +1.73, −0.58, −0.58, −0.58 |
| $x_3$（隐藏 7） | 1, 1, 1, 0 | 0.75 | +0.58, +0.58, +0.58, −1.73 |

注意：**只在实例内部归一化**。不能把 $x_1$ 的奖励和 $x_3$ 的奖励混在一起算均值——那样 baseline 就不是「这道题的期望」了。

损失：

$$
L_{\text{GRPO}} = -\frac{1}{G}\sum_{j=1}^{G} \hat{A}_j \sum_{t:\,m_t=1} \log \pi_\theta(a_{j,t} \mid h_{j,t})
$$

幻灯片特别注明：这是**简化版**，省略了原论文里的 ratio、clipping 和 KL 项，这些留到第十一讲。

### 7.3 DrGRPO 的两个修正

DrGRPO（Done Right GRPO）指出 GRPO 有两个隐含偏差：

**修正一：不要除以组标准差 $\sigma_R$。**

除以标准差会把「不同难度的题」强行拉到同一尺度：一道模型几乎全对的题，奖励方差很小，除以小标准差后，微小的失误被放大成巨大优势；一道很难的题，方差很大，反而被压小。结果是**模型被过度惩罚「简单题上的偶然失误」，而对「难题上的系统性失败」不够敏感**。

DrGRPO 直接减均值：

$$
\hat{A}_j = R_j - \bar{R}
$$

**修正二：不要除以响应长度 $|y_j|$。**

GRPO 的 loss 会对每条响应做长度归一化。后果是：**长错误答案每个 token 被惩罚得更轻**，模型会倾向于「写更长、更啰嗦」，因为长答案的错误被摊薄了。

DrGRPO 换成一个全局常数 $C$（论文里用生成长度上限）：

$$
L_{\text{DrGRPO}} = -\frac{1}{G}\sum_j \frac{\hat{A}_j}{C} \sum_{t:\,m_t=1} \log \pi_\theta(a_{j,t} \mid h_{j,t})
$$

这样每个 token 的系数只取决于优势，不取决于这条响应有多长。

### 7.4 退化组：全对或全错都没有梯度

GRPO 有个硬伤：**如果一组里奖励全一样，优势全是 0**。

- 全失败 $[0,0,0,0]$：题太难，模型完全不会；
- 全成功 $[1,1,1,1]$：题太简单，模型已经会了。

两种情况下，$\hat{A}_j = 0$，这条样本**贡献不了任何梯度**。GRPO 的训练效率，很大程度上取决于「采样出的组里有没有成功也有失败」。

Fried 给了几种补救：

- **换任务实例**：挑难度适中的题；
- **扩大探索**：提高温度、给提示、加示范；
- **先 SFT 再 RL**：把「全失败」变成「偶尔成功」；
- **reward shaping**：给中间步骤部分奖励，比如「找对了文件」也给分；
- **off-policy 数据**：把正确示范塞进组里（第十一讲）。

### 7.5 组大小怎么选

$G$ 太小，组均值噪声大，baseline 不准；$G$ 太大，采样成本线性上涨。常见取值是 **8**，理由是：

- 8 条里至少有一条成功、至少有一条失败的概率，对中等难度的题已经够高；
- 再大，边际收益递减，而每条轨迹都要跑完整环境；
- 对「模型已经会」的题，$G$ 再大也全是 1，纯浪费。

实际系统会做**动态采样**（第 11 讲 DAPO）：难度不合适的组直接跳过，把算力留给「有区分度」的题。这也是 GRPO 比 PPO 更依赖「任务难度匹配」的原因——PPO 至少还有 critic 可以跨任务估 baseline，GRPO 只有组内比较。

### 7.6 PPO 的对比

PPO 用**单独的价值模型** $V_\phi(h_t)$ 估 baseline，通常和策略共享 backbone。它的优势是 baseline 更准，缺点是：

- 多一个模型，显存和计算都翻倍；
- 价值模型本身也要训，引入额外的不稳定；
- 策略更新后，价值模型会滞后。

GRPO 用「组均值」这个**无模型估计**换掉了价值模型，牺牲一点精度，换来做大 batch 的可能。这就是它在大模型 RL 里流行的原因。

## 八、把所有方法放在一起看

Fried 最后给了一个统一视角：**所有方法都在做「用权重 $w_t$ 乘 log 概率的梯度」**。

$$
\nabla_\theta J = \sum_t w_t \nabla_\theta \log \pi_\theta(a_t \mid h_t)
$$

差别只在 $w_t$ 怎么定：

| 方法 | $w_t$ | 含义 |
|---|---|---|
| ReST-EM | 1（成功轨迹）/ 0（失败） | 只学成功的 |
| REINFORCE | $R(\tau)$ | 按轨迹奖励加权 |
| GRPO / DrGRPO | $\hat{A}_t$ | 按「比同组平均好多少」加权 |

这也解释了为什么实现起来都像「SFT + 一个系数」：**它们共享同一个 log-prob 梯度机制，只是重新加权**。

三个原始问题对应的解法：

- **任务错配**：目标改成期望奖励，任何成功的轨迹都会被强化；
- **数据错配**：失败轨迹也能通过负优势提供信号；
- **曝光偏差**：轨迹来自当前策略，模型在训练时就要处理自己造成的状态。

代价是：**on-policy 很贵**。每更新一次就要重新采样，环境可能是几秒、几分钟甚至几小时；奖励可能有噪声；梯度方差大，训练容易崩。这些是后面两讲的主题。

## 我的四条 takeaway

1. **SFT 学「像」，RL 学「成」。** 任务错配、数据错配、曝光偏差，本质都是「模仿」和「目标」之间的缝。
2. **策略梯度 = 带 mask 的 SFT × 奖励。** 不需要对环境求导，只要能采样；实现上就是把 log prob 加权。
3. **baseline 是 RL 的地基。** 它不改变梯度期望，只降方差；两臂老虎机的 0.325 → 0.108 是最直观的例子。
4. **GRPO 的优雅和脆弱是一体两面。** 用组均值省掉价值模型，但全对/全错的组直接失效；DrGRPO 的两个「不除」修正，都是在纠正「归一化带来的隐含偏好」。

## 延伸阅读

- [REINFORCE（Williams, 1992）](https://link.springer.com/article/10.1007/BF00992696)｜[ReST（Gulcehre et al., 2023）](https://arxiv.org/abs/2308.08998)｜[ReST-EM（Singh et al., 2023）](https://arxiv.org/abs/2312.06585)
- [DeepSeekMath / GRPO（Shao et al., 2024）](https://arxiv.org/abs/2402.03300)｜[DrGRPO（Liu et al., 2025）](https://arxiv.org/abs/2503.20783)｜[PPO（Schulman et al., 2017）](https://arxiv.org/abs/1707.06347)
- [InstructGPT（Ouyang et al., 2022）](https://arxiv.org/abs/2203.02155)｜[Sean Welleck 的 RL Fundamentals 讲义](https://www.cs.cmu.edu/~welleck/)
- [课程幻灯片 lecture-09-rl-foundations.pdf](https://www.cmu-agents.com/slides/lecture-09-rl-foundations.pdf)｜[本讲视频](https://www.youtube.com/watch?v=paAcPaaYZGM&list=PLSN0qpDfUvTM&index=9)
