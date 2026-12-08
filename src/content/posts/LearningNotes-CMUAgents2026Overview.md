---

title: 【学习笔记】CMU 11-768 AI Agents（2026 秋）课程总览：14 讲地图

published: 2026-12-08

description: CMU 11-768《AI Agents》2026 秋季 14 讲的完整总览：从 Agent 三要素、工具调用、长上下文、记忆与规划，到编码 Agent、Computer Use、SFT、RL 基础与进阶、RL 系统、深度研究、安全与 OpenHands；梳理六条跨讲主线、三种读者的学习路径、可复现的实践项目，以及长时程可靠性、评测、开放任务奖励、成本与安全五个开放问题。

tags: [学习笔记, Agent]

abbrlink: cmu-agents-2026-overview

toc: true



---

> **本系列**
>
> ：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
> **（0）课程总览**
>
> （本篇）｜
>
> [（一）什么是 Agent](/posts/cmu-agents-2026-01/)
>
> ｜
>
> [（二）工具调用](/posts/cmu-agents-2026-02/)
>
> ｜
>
> [（三）长上下文](/posts/cmu-agents-2026-03/)
>
> ｜
>
> [（四）记忆与技能](/posts/cmu-agents-2026-04/)
>
> ｜
>
> [（五）规划与多智能体](/posts/cmu-agents-2026-05/)
>
> ｜
>
> [（六）编码 Agent](/posts/cmu-agents-2026-06/)
>
> ｜
>
> [（七）Computer Use](/posts/cmu-agents-2026-07/)
>
> ｜
>
> [（八）SFT](/posts/cmu-agents-2026-08/)
>
> ｜
>
> [（九）RL 基础](/posts/cmu-agents-2026-09/)
>
> ｜
>
> [（十）深度研究](/posts/cmu-agents-2026-10/)
>
> ｜
>
> [（十一）进阶 RL](/posts/cmu-agents-2026-11/)
>
> ｜
>
> [（十二）RL 系统](/posts/cmu-agents-2026-12/)
>
> ｜
>
> [（十三）Agent 安全](/posts/cmu-agents-2026-13/)
>
> ｜
>
> [（十四）OpenHands](/posts/cmu-agents-2026-14/)

这是一门我很想早点看到的课。

CMU 的 **11-768《AI Agents》**（2026 年秋季）由 Graham Neubig 主讲，Daniel Fried、JY Koh、Yueqi Song、Akari Asai、Apurva Gandhi 等客座，14 讲覆盖了「怎么把一个 LLM 变成能在真实环境里干活的 Agent」，以及「怎么训练、评估、部署它」。

我把每一讲都整理成了一篇长笔记，这篇是总览：**课程在讲什么、14 讲之间是什么关系、哪些结论跨讲成立、不同背景的人该怎么读**。

## 一、课程定位：不是「提示词工程」

课程官网的定位很明确：**building AI agents that can interact with real environments**。

这句话里有两个关键词：



* **interact**：Agent 不是「一次生成」，而是「观察 — 行动 — 再观察」的循环；

* **real environments**：代码仓库、浏览器、桌面、搜索引擎、企业系统 —— 不是玩具沙盒。

所以这门课的重心不在「怎么写出一个好 prompt」，而在四个工程问题：



1. **Agent 怎么组织上下文、工具、记忆、规划**（第 1–5 讲）；

2. **Agent 怎么落到具体环境**：代码、GUI、深度研究（第 6、7、10 讲）；

3. **Agent 怎么被训练出来**：SFT、RL、RL 系统（第 8、9、11、12 讲）；

4. **Agent 怎么安全、可靠地交付**：安全、产品化（第 13、14 讲）。

Neubig 反复强调一个观点：**Agent 的能力 = 模型 × harness × 环境**。三者缺一不可，而这门课有一半时间在讲后两者。

## 二、14 讲地图



| #  | 主题                                         | 讲者            | 一句话                                 |
| -- | ------------------------------------------ | ------------- | ----------------------------------- |
| 1  | [什么是 Agent](/posts/cmu-agents-2026-01/)    | Neubig        | Agent = prompt + tools + LLM，在环境里循环 |
| 2  | [工具调用](/posts/cmu-agents-2026-02/)         | Neubig        | 工具不是 API 包装，是模型与世界的接口               |
| 3  | [长上下文](/posts/cmu-agents-2026-03/)         | Neubig        | 上下文是稀缺资源，要检索、压缩、缓存                  |
| 4  | [记忆与技能](/posts/cmu-agents-2026-04/)        | Neubig        | 把经验外化成可检索、可维护的工件                    |
| 5  | [规划与多智能体](/posts/cmu-agents-2026-05/)      | Neubig        | 规划是搜索，多 Agent 要先算协调成本               |
| 6  | [编码 Agent](/posts/cmu-agents-2026-06/)     | Neubig        | 从补全到软件工程，环境比算法稀缺                    |
| 7  | [Computer Use](/posts/cmu-agents-2026-07/) | JY Koh        | 用像素操作一切软件，评测决定优化方向                  |
| 8  | [SFT](/posts/cmu-agents-2026-08/)          | Yueqi Song    | 把轨迹变成权重，mask 与数据筛选是关键               |
| 9  | [RL 基础](/posts/cmu-agents-2026-09/)        | Daniel Fried  | 从奖励算梯度，baseline 是方差的地基              |
| 10 | [深度研究](/posts/cmu-agents-2026-10/)         | Akari Asai    | 多步检索 + 带引用综合，难点在评不在搜                |
| 11 | [进阶 RL](/posts/cmu-agents-2026-11/)        | Neubig        | 信用分配、异步、裁剪、可靠奖励                     |
| 12 | [RL 系统](/posts/cmu-agents-2026-12/)        | Apurva Gandhi | 训练 / 推理两种负载，系统决定能不能跑                |
| 13 | [Agent 安全](/posts/cmu-agents-2026-13/)     | Neubig        | 限制它能访问什么、能做什么                       |
| 14 | [OpenHands](/posts/cmu-agents-2026-14/)    | Neubig        | 把一切组装成产品，再从使用里学习                    |

如果只看一篇，我建议先看第 1 讲和第 6 讲：前者给框架，后者给「Agent 在真实任务上长什么样」的最完整案例。如果关心训练，第 8、9、11 讲是一条连续线；如果关心落地，第 12、13、14 讲是一条连续线。

## 三、六条跨讲主线

### 3.1 上下文是稀缺资源

第 3 讲给了很硬的数据：1,500 个 OpenHands 会话，平均 **77,922 token**；其中 37% 是工具返回，23% 是 system + tools，只有 2% 是模型自己的回复。也就是说，**Agent 的大部分上下文不是它自己写的，是环境塞给它的**。

于是整门课反复出现同一类技术：



* **检索**：只取相关片段，而不是全塞；

* **压缩**：把旧事件摘要，保留「最初指令 + 最近工作」；

* **缓存**：prefix caching 复用相同前缀的 KV；

* **隔离**：把不该进上下文的东西挡在沙箱外。

第 12 讲甚至把「prefix sharing」做成了训练优化：GRPO 的 batch 里 **80–95% 的 token 是重复前缀**，去重后 actor 更新快最多 6 倍。**上下文不只是推理成本，也是训练成本**。

### 3.2 工具与接口形态决定能力上限

第 2 讲说「工具是模型与世界的接口」，后面几讲不断给证据：



* **代码编辑格式**：Aider 的 89 个重构任务里，SEARCH/REPLACE 只有 **20%** 成功率，简化 unified diff 是 **61%**—— 同一个模型，换个格式差三倍；

* **CUA 动作空间**：六家前沿模型的接口各不相同，换个 harness 成功率就掉；

* **bash-only vs 专用工具**：mini-SWE-agent 证明一个 shell 就够，但 `sed` 转义和 heredoc 嵌套很快失控；

* **MCP**：生态复用很方便，但把第三方工具直接交给 Agent，信任边界要重新画。

结论不是「哪种工具最好」，而是：**工具的 schema、粒度、返回格式，会直接改变模型的行为分布**。设计 Agent 时，工具接口和 prompt 一样重要。

### 3.3 评估定义了你想要的能力

第 6、7、10 讲都在讲同一件事：**你怎么测，就会优化成什么**。



* 只测单步点击，会得到「会点按钮但完不成任务」的 CUA；

* 只测最终结果，会得到「会薅 verifier」的 Agent；

* 只看字符串相似度，会得到「和参考答案像但事实错」的综述（ROUGE 与专家偏好一致率只有 58%，随机是 50%）；

* 只看训练奖励，会得到「把测试改成恒真」的 coding agent。

所以第 7 讲把评测拆成 **动作 / 结果 / 过程** 三层，第 10 讲用 **rubric + 引用核查**，第 11 讲专门讲 **verifier 的假阴假阳**。一句话：**评测不是打分，是定义 capability**。

### 3.4 训练 = 数据 + 环境 + 算法

第 8、9、11、12 讲构成一条完整的训练链：



| 阶段    | 关键问题     | 关键结论                                          |
| ----- | -------- | --------------------------------------------- |
| SFT   | 轨迹怎么变成权重 | 只对 assistant token 算 loss；数据筛选比调参重要           |
| RL 基础 | 怎么从奖励算梯度 | 策略梯度 = 带 mask 的 SFT × 奖励；baseline 降方差         |
| 进阶 RL | 怎么稳、怎么省  | 信用分配、异步修正、裁剪、可靠奖励                             |
| RL 系统 | 怎么在机器上跑  | 训练 / 推理拆开；sequence extension、TITO、weight sync |

几个反直觉的数字：



* SWE-Gym 只用 **491 条**通过测试的轨迹，就让 32B 模型在 SWE-Bench 两个 split 上各涨 **10 分以上**；

* Aider 的编辑格式差三倍；

* CUA-Gym 用 **3,578 条 SFT + 10,858 条 RL 元组**，把 OSWorld 从 62.2 推到 72.6；

* DR Tulu 用演化 rubric，在长文研究上比 Tongyi DR 平均高 **15.6%**，成本约为 OpenAI DR 的 **1/1000**。

共同点是：**环境（可运行、可验证、可重置）比算法更稀缺**。SWE-Gym、SWE-smith、CUA-Gym、Gym-Anything 这些工作的价值，不是提出了新 loss，而是把真实世界变成了可训练的环境。

### 3.5 系统是算法的一部分

第 12 讲最容易被低估。它讲的不是「怎么调参」，而是：



* 训练引擎和推理引擎是两种负载，必须拆；

* 拆开之后，权重同步、KV cache、prefix、MoE 路由都会影响「你算的梯度是不是你以为的梯度」；

* 异步 RL 提高吞吐，但引入 staleness，必须用 importance sampling 和裁剪修正；

* sequence extension、chat template、TITO 这三个「格式问题」，任何一个出错都会让训练「看起来在跑，其实在学错的东西」。

一句话：**在大模型 RL 里，系统不是底座，是算法的一部分**。

### 3.6 安全是权限与边界，不是一句 prompt

第 13 讲的事故都很具体：



* OpenClaw 用户说「改收件箱前等我批准」，Agent 记得，但违反了；

* PocketOS 让 Agent 修 staging，token 却能删生产，于是生产库和备份一起没了；

* Copilot 被邮件里的隐藏指令诱导，把私有文档传到攻击者服务器；

* Cline 的 Agent 被 issue 里的指令诱导，改写了共享缓存，最终泄露发布 token。

共同点不是「模型坏」，而是 **权限给多了 + 约束没有执行层**。

对应的防御也不是「再写一句 prompt」，而是：



* **沙箱**：文件、网络、资源三条边界；

* **凭据**：细粒度、短时效、最好由 broker 代发；

* **监控**：执行前拦截，检查器独立于 Agent；

* **评测**：AgentHarm / AgentDojo / ToolEmu，分别测恶意请求、间接注入、危险错误。

## 四、三种读者的读法

### 4.1 产品 / 应用开发者

建议顺序：**1 → 2 → 3 → 4 → 5 → 14 → 13**。

重点不是训模型，而是：



* 怎么把任务拆成「模型能做的动作」；

* 怎么组织上下文和工具；

* 怎么用现成模型 + harness 做出可靠产品；

* 怎么设权限、沙箱、审批。

第 14 讲的 OpenHands SDK 是最接近「工程落地」的一讲：LLM、Tool、Agent、Conversation、Workspace 五个抽象，加上持久化、压缩、远程执行、动作确认。

### 4.2 研究者

建议顺序：**1 → 6 → 7 → 8 → 9 → 11 → 10 → 12**。

重点是：



* 每个 benchmark 到底测什么、有什么假阴假阳；

* SFT / RL 的数据从哪来、奖励怎么设计；

* 哪些「工程常识」其实没有实证（比如 agent SFT 的 mask 实验，第 8 讲明确说没人系统跑过）；

* 系统瓶颈如何影响算法结论。

第 8 讲结尾列了一堆「便宜但没人做」的实验，第 10 讲列了「rubric 怎么生成」的开放问题，都是很好的选题入口。

### 4.3 基础设施 / 平台工程师

建议顺序：**12 → 13 → 7 → 6 → 14**。

重点是：



* 训练 / 推理引擎的拆分与同步；

* KV cache、prefix caching、continuous batching、speculative decoding；

* 沙箱与凭据代理；

* 可观测性：stall、staleness、importance weight、grad norm。

第 12 讲最后那张「该盯哪些指标」的表，可以直接拿去做 dashboard。

## 五、可以动手复现的五个项目

课程本身有作业（Number Search、crafting 环境等），但如果你想自己练，我建议这五个方向，按难度排序：



1. **mini-SWE-agent 风格的 coding agent**：一个 bash 工具 + 一个循环，在 SWE-bench Lite 上跑通。重点不是分数，而是理解「定位 — 编辑 — 验证」的循环和上下文管理。

2. **Search-R1 风格的搜索 RL**：用 BM25 或本地 embedding 做检索，用 exact match 做奖励，跑通 GRPO。重点是把「采样 — 奖励 — 更新」跑起来，并观察退化组。

3. **CUA 的静态评测**：在 ScreenSpot-Pro 或 Mind2Web 上做单步 grounding，理解「坐标归一化、截图分辨率、动作空间」的细节。

4. **一个带 rubric 的长文评测**：自己写 20 条 rubric，人工判 10 篇答案，再让 LLM judge 判，算一致率。重点是指标设计，不是模型。

5. **一个沙箱化的 automation**：用 Docker 起一个隔离环境，让 Agent 做 issue triage 或 PR review，加上「执行前确认」和「独立检查」。重点是权限、日志、回滚。

## 六、五个仍然开放的问题



1. **长时程可靠性**：CUA 能跑几百步，但每一步都可能累积误差；怎么在几小时的 workflow 里保持不崩？

2. **评测的可信度**：rubric 会错（15% 的自动 rubric 有问题），verifier 会假阴假阳，judge 和人类只有 85% 一致；我们到底该信什么？

3. **开放任务的奖励**：代码和数学有可执行判据，写作、研究、设计没有；演化 rubric 是一条路，但依赖强 judge。

4. **成本**：前沿 CUA 比人类慢 30 倍，DR 一次查询可能几千美元；能力上去了，经济性还没跟上。

5. **安全与自主性的平衡**：权限给少了，Agent 没用；给多了，一次失误就是生产事故。沙箱、凭据、监控能兜住多少？

## 七、写在最后

这门课最打动我的，不是某个模型或某个 benchmark，而是它反复传递的一种态度：

> **Agent 不是「更聪明的聊天机器人」，而是一个要在真实世界里承担后果的系统。**

所以它要讲上下文、工具、记忆、规划，也要讲沙箱、凭据、监控、回滚；要讲 SFT、RL、reward，也要讲 verifier 的假阴假阳、reward hacking、系统 staleness。

如果你只记住一句话，我希望是第 14 讲的那句：**先把单 Agent 的基线打扎实，再谈多 Agent 和更复杂的系统**。因为大部分失败，不是「Agent 不够多」，而是「一个 Agent 的上下文、工具、权限都没设计好」。

## 延伸阅读



* [课程官网](https://www.cmu-agents.com/)｜[课程播放列表](https://www.youtube.com/playlist?list=PLSN0qpDfUvTM)

* [第 1 讲幻灯片](https://www.cmu-agents.com/slides/lecture-01-agents-basics.pdf)｜[第 6 讲](https://www.cmu-agents.com/slides/lecture-06-coding-agents.pdf)｜[第 7 讲](https://www.cmu-agents.com/slides/lecture-07-computer-use.pdf)｜[第 10 讲](https://www.cmu-agents.com/slides/lecture-10-deep-research.pdf)｜[第 12 讲](https://www.cmu-agents.com/slides/lecture-12-rl-systems.pdf)｜[第 14 讲](https://www.cmu-agents.com/slides/lecture-14-openhands.pdf)

* [OpenHands](https://github.com/All-Hands-AI/OpenHands)｜[SWE-bench](https://www.swebench.com/)｜[OSWorld](https://os-world.github.io/)｜[BrowseComp](https://arxiv.org/abs/2504.12516)

* [AgentDojo](https://arxiv.org/abs/2406.13352)｜[AgentHarm](https://arxiv.org/abs/2410.09024)｜[ToolEmu](https://arxiv.org/abs/2309.15817)｜[DeepSeekMath / GRPO](https://arxiv.org/abs/2402.03300)