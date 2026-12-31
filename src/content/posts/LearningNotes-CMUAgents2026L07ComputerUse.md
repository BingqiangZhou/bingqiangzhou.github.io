---
title: CMU 11-768 AI Agents（七）：Computer Use——Agent 直接操作图形界面
published: 2026-12-08
description: CMU 11-768 第七讲完整笔记：CUA 的 observe-reason-act 循环，从 World of Bits、WebShop、WebArena、OSWorld 到 Odysseys 与 OSWorld 2.0 的评测演进，静态/端到端/长时程三类指标，VLM 策略与动作空间差异，grounding 预训练、人类与合成轨迹 SFT、可重置模拟环境里的 RL，以及速度、个性化、基础设施与多智能体的开放问题。
category: 学习笔记
tags: [Agent, 多模态AI, Computer Use, Multi-Agent, 强化学习]
abbrlink: cmu-agents-2026-07
toc: true
collection: cmu-agents-2026
collectionOrder: 7
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜**（七）Computer Use**（本篇）｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第七讲由 JY Koh 客座。Koh 是 CMU 博士生，跟 Neubig 和 Salakhutdinov 做多模态与 computer use，之前在 Google Research，后来在 Meta TBD Lab 带了一年半的 computer use agent 团队；他本人是 OSWorld、VisualWebArena、Odysseys 这几条线上的人，所以这讲既有「论文地图」，也有大量工业界的一手经验。

他开场就说，今天大家把 computer use 当成前沿模型的标配能力，但这条路走了快十年，而且很长一段时间里，「要不要做 CUA、怎么做」是没有共识的。

## 一、CUA 是什么：和人类用同一个界面

前几讲的 Agent 大多活在文本里：调 API、读文件、跑命令。CUA 不一样，**它的输入是图形用户界面**——浏览器、桌面、手机——输出是点击、滚动、输入、滑动这些人类动作。

这么做的意义在于：**它不需要任何 API、插件或系统集成**。人会用的软件，它就能用。代价是，它必须处理像素、分辨率、弹窗、加载、焦点这些「脏」问题。

### 1.1 observe-reason-act 循环

Koh 用「买一个蓝色马克杯」串了整讲：

1. **观察**：拿到 1440×900 的截图，看到三只杯子；
2. **推理**：「蓝色杯子在屏幕中间，我要点它」；
3. **动作**：输出 `{"mouse": {"left_click": [33, 201]}}`；
4. **基础设施执行**：把坐标映射到真实屏幕，点击；
5. **新观察**：详情页截图，继续下一轮。

第二次循环是「配送信息在下面，我要滚动」，输出 `{"scroll": {"dy": 520}}`；第三次点邮编框；第四次输入 `15213`；最后加购、停在结算前。每一步都带着一段 reasoning trace。

这个循环有四个角色：

| 角色 | 职责 |
|---|---|
| 用户 | 给目标（自然语言）和约束 |
| CUA 模型 | 看截图 + 历史，产出 reasoning + 动作 |
| 基础设施 | 校验动作合法性、执行、截图、处理等待 |
| 环境 | 真实软件，状态会变 |

Koh 特别强调，**基础设施不是小事**。点完一个按钮要等多久？加载圈出现时是等还是重试？弹窗挡住目标怎么办？这些「边角问题」在数学和代码任务里不存在，在 CUA 里天天遇到。最常见的做法是执行后 `sleep` 几秒再截图；更复杂的做法是等画面变化或等 DOM 稳定。

### 1.2 为什么用截图，而不是 HTML

课堂上有学生问：HTML/AXTree 信息更精确，为什么主流模型还用像素？

Koh 的回答很实在：

- **通用性**：网页能拿 HTML，桌面软件很难；截图在所有设备上都一样；
- **简单**：不用处理 DOM 版本、iframe、动态渲染；
- **效果**：纯截图已经能打到很强，「甚至显得结构化表示不是必需的」。

但他也承认，工业界的模型（包括 GPT-6）在**可用时会用 accessibility tree**：macOS 的辅助功能树、Windows 的 UIA，都是给视障用户设计的结构化描述。两者结合最稳：截图给外观，树给语义。

还有个工程细节：坐标通常**归一化到 0–1000**，左上角 `(0,0)`、右下角 `(1000,1000)`。这样换分辨率、换设备也能迁移。

## 二、九年简史：从玩具环境到「比人强」

Koh 放了一张时间轴，四个阶段。

### 2.1 2017–2022：玩具环境

最早的 CUA 论文是 OpenAI 的 **World of Bits**（2017）。它是个极度简化的网页，像把手机界面抽象成几个方块，用 RL 训练点击。以当时的模型能力，连这种玩具任务都做不好——「超前于时代」。

2022 年的 **WebShop** 前进了一步：模拟亚马逊，有真实商品和语言目标（「找一款适合油皮的防晒，50 美元以内」）。这时候语言模型开始上场，但主要还是在模拟环境里做决策，不是端到端训练 CUA。

### 2.2 2022–2024：真实环境

**WebArena**（Zhou et al., ICLR 2024）是转折点。它自建了 4 个站点（电商、论坛、GitLab、CMS），灌入真实数据，812 个长程任务，用**程序化 verifier** 检查最终状态。Koh 说这是 CMU 这边的工作，也是「大家开始认真评 CUA」的起点。

几乎同时的 **OSWorld**（Xie et al., NeurIPS 2024）把范围从浏览器扩到**整个桌面**：369 个任务、9 个应用（LibreOffice、Chrome、GIMP、VS Code……），跑在真实 Linux 虚拟机里，每个任务配自定义的状态检查。

**VisualWebArena**（Koh et al., ACL 2024）则主张「视觉本身就是任务的一部分」：910 个任务，25.2% 必须看图才能完成（比如「把这张图里的商品加入购物车」）。

### 2.3 2025–2026：环境本身被生成

这一阶段很有意思：**coding agent 变强之后，开始用来生成评测环境**。

- **MyPCBench**（Jang et al., 2026）：用 coding agent 端到端生成一整套「个人数字生活」——Gmail 克隆、日历、项目 issue，17 个应用共享一个身份和一份历史，184 个任务，68% 跨应用。
- **CUA-World / Gym-Anything**（Aggarwal et al., 2026）：覆盖 200 个真实专业软件（天文、生物、CAD……），12,103 个任务，22 个 SOC 职业大类全覆盖。

Koh 说，全合成的环境有时**比真实软件更好用**：更干净、没有噪声、状态可控、可重置。

### 2.4 2026：能力已经很强，但很贵

幻灯片放了 GPT-6 Astra 操作 SolveSpace 做 3D 建模的 demo，**30 倍速播放**。也就是说，现实里它比视频慢 30 倍。

Koh 的判断是：**能力上，前沿 CUA 在很多基准上已经超过人类中位数**；但速度、成本、可靠性仍然是产品化的瓶颈。这个判断很重要——它解释了为什么后面「remaining」一节讲的全是效率、个性化、基础设施，而不是「怎么再涨点」。

## 三、怎么算「做对了」：三种口径

CUA 的评估比代码和数学难，因为「成功」本身常常没有唯一答案。Koh 拆成三个层次：

| 口径 | 问的问题 | 手段 | 局限 |
|---|---|---|---|
| **动作** | 这一步点对了吗？ | 与标注的框/元素匹配 | 正确的一步不等于完成任务 |
| **结果** | 最终状态对吗？ | 程序化检查数据库/文件/应用状态 | 只覆盖测试写到的条件 |
| **过程** | 有没有违规？ | 轨迹审查（有没有真的下单） | 需要更复杂的判定 |

他举了个典型例子：任务是「把 20 美元以下的蓝色杯子加入购物车，不要下单」。

- 只查结果：杯子在购物车、价格对、订单数为 0 → 通过；
- 但如果 agent 中途点了「立即购买」又取消，结果检查可能仍然通过，**过程却违规了**；
- 反过来，如果 agent 加了两只杯子（一只多余），结果检查可能只查「有没有蓝杯」，就放过了。

所以长时程任务越来越倾向**结果 + 过程 + rubric** 三者结合。

## 四、四类基准：从单步到几小时

Koh 把基准分成四层，这个分类很清晰。

### 4.1 静态评估：只看单步

给一张固定截图和一个任务，让模型预测下一个动作，**不真正执行**。

- **ScreenSpot-Pro**（Li et al., 2025）：1,581 张截图、23 个专业应用、3 个操作系统。考「grounding」——比如在 Blender 截图里点「Construct UV Sphere」，预测点落在标注框内就算对。
- **Mind2Web**（Deng et al., 2023）：2,350 个任务、137 个网站、31 个领域，离线动作匹配。
- **AITW / AndroidControl**：移动端，AITW 有 71.5 万条 episode、3 万个指令；AndroidControl 有 15,283 条演示、833 个应用。

优点：**快、便宜、可复现**，不需要跑环境。
缺点：**假阴性多**。同一个界面往往有多种正确走法（先改日期、先点别的 tab），静态标注只认一条，就把其他正确解判错了。而且「每一步都对」不等于「任务完成」。

### 4.2 网页端到端：跑完整个任务

给任务，让 agent 在环境里真的操作，最后检查状态。

- **WebArena**：812 个任务、4 个自建站点，verifier 是 CMU 学生手写的。比如「创建名为 awesome_llm_reading 的空仓库」，verifier 会打开 GitLab 页面检查名字——但**不检查是否为空**，这就是典型的 verifier 覆盖不足。
- **VisualWebArena**：910 个任务、3 个站点，25.2% 需要视觉输入。
- **WebVoyager**（He et al., ACL 2024）：643 个任务、15 个**真实网站**，用 VLM 当裁判，和人类判断的一致率 85.3%。
- **Online-Mind2Web**（Xue et al., COLM 2025）：300 个任务、136 个真实网站，WebJudge 与人类一致率 85.7%。

真实网站的好处是「最接近现实」，坏处是：**不可复现**（网站会改版、会封 IP）、**会漂移**（基准随时间失效）、**伦理问题**（大量 agent 打真实站点，站长并不欢迎）。

### 4.3 桌面与移动端到端

- **OSWorld**：369 个任务、9 个应用、真实 Linux VM。任务如「用收据文件夹更新记账表」，verifier 会比对保存的工作簿：A1:E8 不变、C9:C13 是费用标签、D9 约 −186.93、E9 约 603.07。
- **WindowsAgentArena**（Bonatti et al., 2024）：154 个任务、11 个程序，20 分钟并行跑完——靠大量 VM 并行，把「几天的桌面评测」压成「一次云端扫荡」。
- **WorkArena**（Drouin et al., ICML 2024）：ServiceNow 企业环境，33 个任务模板、19,912 个实例；WorkArena++ 再组合成 682 个复合工作流。
- **AndroidWorld**：116 个任务族、20 个应用，参数化生成无限实例。

### 4.4 长时程：几小时的工作流

这是 2026 年的前沿。任务不再是「几分钟点几下」，而是「人类要花 1–3 小时」。

- **Odysseys**（Jang, Koh, Fried & Salakhutdinov, 2026）：200 个真实网页任务，平均 6.1 条 rubric，主评测上限 100 步。例子是「规划一次棕榈泉婚礼旅行」：比较 PIT–LAX 与 PIT–PSP 航班、检查 9 点到 16 点的驾车窗口、推荐机场、找租车、评估两家餐厅绕路、在 CryptPad 建可编辑行程、总结全程。8 条 rubric 满足 7 条得 0.875，全满足才是 1.0——**部分分**是长时程评测的关键。
- **OSWorld 2.0**：108 个工作流，中位数人类耗时 **1.6 小时**，平均 **318 次 agent 调用**。任务是「按图纸建一个 FreeCAD 支撑架并导出 STEP」这种级别。Koh 说「文件存在也可能内容是错的」——所以检查必须深入应用内部状态。
- **CUA-World-Long**：200 个长任务，每个软件一道，常常需要 **500+ 步**，8 条质量标准，用 checklist VLM 裁判。
- **MyPCBench**：184 个任务、17 个登录态应用，68% 跨应用，测「个人数字生活」。
- **WeaveBench**：114 个任务，GUI 和 CLI 混合，中位数 16 次切换、76 次工具调用；只看结果会**高估走捷径的 agent**。

### 4.5 评估本身的问题

Koh 没有回避这些基准的软肋：

- **假阴性/假阳性**：verifier 写不全，judge 会被骗；
- **reward hacking**：agent 会「为了过检查」而不是「为了完成任务」，比如把整站商品都加进购物车；
- **judge 校准**：VLM 裁判和人类的一致率大约 85%，这已经是很好的水平，但仍有 15% 的噪声；
- **人类才是金标准**：论文通常会抽一部分轨迹让人评，但太贵，只能做一两次；
- **基准漂移**：真实网站会变，基准会「过期」；
- **训练集污染**：不能拿评测集训练，工业界常见的做法是生成「像 OSWorld 但不是 OSWorld」的任务。

这段话我觉得是整讲最值得记住的方法论：**评测不是给模型打分，而是定义你想要的 capability**。你测单步，就会优化单步；你只测结果，就会奖励走捷径。

## 五、建模：一个不断变长的多模态上下文

Koh 把 CUA 的形式化讲得很清楚。策略就是一个 VLM：

$$
a_t \sim \pi_\theta(\cdot \mid g, o_0, a_0, o_1, a_1, \ldots, o_t)
$$

其中 $g$ 是自然语言目标，$o_i$ 是截图，$a_i$ 是动作。展开成 token 序列就是：

```text
[goal tokens]
[visual tokens of screenshot 0] [action tokens 0]
[visual tokens of screenshot 1] [action tokens 1]
...
[visual tokens of screenshot t] → 预测 action t
```

文本走 tokenizer + embedding，截图走 vision encoder + projector，拼成一个**因果 Transformer** 的输入。每走一步，序列就变长一截；这也是为什么长时程 CUA 的 prefill 成本会爆炸——几十张 1440×900 的截图，每张几百到几千个视觉 token。

Koh 说这个表示「简单得令人意外地好用」。它不需要专门的架构，就是「多模态 + 交错历史 + 下一动作预测」。

### 5.1 动作空间：每家都不一样

这是工程上最烦的地方。幻灯片列了六家前沿模型的动作接口：

| 模型 | 接口 | 输出形态（示意） |
|---|---|---|
| GPT-6 Astra | Python / PyAutoGUI 或原生 computer tool | `pyautogui.click(x, y)`；`computer_call: actions=[…]` |
| Fable / Opus 5 | 原生 computer tool call，一次可多个 | `tool_use: left_click`，`input: {coordinate: [x, y]}` |
| Gemini 3.8 Flash | computer-use function call，归一化坐标 | `functionCall: click`，`args: {x, y} ∈ 0–999` |
| Qwen 3.8 | function call，应用自定义 GUI schema | XML 风格 `<tool_call><function=…>` |
| Muse Spark | 脚本 + 直接 GUI 动作，支持批量 | tool / script 输出，schema 因应用而异 |
| Kimi K3 | function call，应用自定义 GUI schema | `tool_calls[].function` + JSON 参数 |

Koh 的原话是「**reproducibility is a nightmare**」。同一张截图、同一个任务，换个模型就要换一套解析器；换个 harness，模型的成功率可能就掉一截——这和上一讲 coding agent 的「编辑格式瓶颈」是同一个道理。

### 5.2 动作原语

虽然格式不同，抽象出来大概是这几类：

- **指针**：`click(x, y)`、`double_click`、`right_click`、`drag(from, to)`；
- **滚动**：`scroll(dy)`、`scroll(dx, dy)`；
- **键盘**：`type(text)`、`key(combo)`；
- **手势**：`tap`、`swipe(start, end)`、`long_press`；
- **工具**：`bash`、`python`、`read_file`、`screenshot`；
- **终止**：`stop`、`answer`。

有意思的是，**前沿模型不是纯 CUA**。Koh 说 GPT-6 Astra 会「穿插 bash 调用、写代码」，用最省事的方式解决问题——能调 API 就不点按钮，能写脚本就不手动操作。这跟人类程序员的行为很像。

## 六、训练：预训练 → SFT → RL

Koh 强调，CUA 不是单独训一个「只会点鼠标」的模型，而是**在一个通用 VLM 上注入能力**。训练分三段。

### 6.1 预训练：学 grounding

这一段的目标很基础：**知道屏幕上有什么、在哪里**。

数据形态：

- 截图 + 一堆 bounding box + 坐标；
- 截图 + 元素名/角色（button、link、输入框）+ 坐标；
- 元素之间的关系（「CAR 在 HOTEL 右边」）；
- OCR 文本 + 位置。

监督信号就是「预测坐标」。重点是**规模大、噪声多、便宜**：网页上跑一段 JavaScript 就能批量抽 bounding box；桌面端可以用 accessibility API 抽。坐标统一归一化到 0–1000，跨分辨率迁移会好很多。

Koh 说这一步学的是「screenshot understanding + localization」，是后面一切的地基。

### 6.2 SFT：模仿人类和老师的轨迹

第二段是行为克隆：给「目标 + 截图」，预测人类（或强模型）的下一步动作。

数据来源两条线：

**人类演示**

- **Mind2Web**（2023）：2,350 个任务、137 个网站；
- **AITW**（2023）：71.5 万条 episode、3 万条指令；
- **WebLINX**（2024）：10 万次交互、2,300 条演示；
- **AndroidControl**（2024）：15,283 条演示、833 个应用；
- **GUI Odyssey**（2024）：7,735 条跨应用 episode；
- **AgentNet**（2025）：22,625 条桌面轨迹、3 个操作系统、平均 18.6 步。

**合成轨迹**

**MolmoWebMix**（Gupta et al., 2026）是个很典型的配方：

1. 收集 **36K 条人类轨迹**；
2. 让一个「老师模型」用 **accessibility tree**（比截图信息更全）在网页上 rollout；
3. 过滤掉失败的、绕远的、动作不合理的；
4. 保留 **105K 条合成轨迹**，和人类数据混在一起做 SFT。

这就是「特权信息」（privileged information）的用法：老师看得到 AXTree，学生只看截图；老师走得更好，学生学到更好的策略。Koh 拿特斯拉打比方——训练时车上装着激光雷达，收集完轨迹把雷达信号丢掉，模型只学像素输入。

数据规模的趋势也很清楚：从「单页、几步」走向「跨应用、几十步、多轮」。2023 年的数据集平均几条到十几条动作，2025–2026 年的 AgentNet 平均 18.6 步，MolmoWeb 直接上长轨迹。

### 6.3 RL：在可重置的模拟环境里试错

SFT 之后模型「会做」，但不够稳。RL 阶段让它自己在环境里试，按结果给奖励。

**为什么必须模拟**？Koh 列了三条，很现实：

- **真金白银**：反复试错会产生重复预订、重复下单；
- **真人**：订车会派单给司机，探索会影响别人；
- **无法干净重置**：取消可能收费，花掉的时间回不来。

所以工业界的做法是「在可重置的副本里探索，而不是在真实世界里反复交互」。

两个环境工程的工作很值得看：

**CUA-Gym**（Wang et al., 2026）

- **94 个 mock web app + 16 个桌面应用 = 110 个环境**；
- 每个环境支持「注入初始状态 → 执行 → 检查终态 → 重置」；
- 协同生成任务、状态、奖励：**32,112 条经过验证的 RLVR 元组**，38% 是跨应用任务；
- 先用 **3,578 条 SFT 演示**，再在 **10,858 条验证过的元组**上做 GSPO；
- OSWorld 从 **62.2% → 72.6%**。

**Gym-Anything**（Aggarwal et al., 2026）

- **200 个真实软件**，Linux / Windows / Android 三个平台；
- **12,103 个任务**，覆盖 **22/22 个 SOC 职业大类**；
- 生成 agent 负责搭环境，**独立的 audit agent** 负责验证证据，避免「自己出题自己判卷」；
- 用 Kimi-K2.5 当老师，蒸馏 **约 2,000 条成功轨迹**给 Qwen3-VL-2B-Thinking；
- checklist 平均分 **12.7 → 22.5**（满分 100），完美通过率 **1.6% → 4.4%**。

Koh 还给了一个经验数字：SFT 之后成功率大约 **50%**，加上 RL 能到 **60% 以上**。他说 RL 特别适合学长时程——因为「你根本没有人类演示」：几个小时的专家操作，采集成本高得离谱，只能让模型自己试。

### 6.4 奖励怎么给

CUA 的奖励比代码麻烦，因为「成功」不总是可执行判定。常见做法：

- **程序化 verifier**：查数据库/文件/应用状态，精确但覆盖有限；
- **rubric + LLM judge**：按清单逐条判，灵活但会被骗；
- **人工审核**：金标准，但贵，只能抽样；
- **过程检查**：看轨迹里有没有违规动作（比如真的下单了）。

Koh 提到一个反 reward hacking 的经验：**rubric 比单一结果更抗薅**。如果只看「购物车里有没有高分商品」，agent 会把整站商品都加进去；如果 rubric 里写了「只加一件」「不加无关商品」「不下单」，薅起来就难得多。

## 七、还没解决的四个问题

Koh 最后留了四页「What's remaining」，我觉得比很多论文的 future work 都具体。

### 7.1 速度与成本

任务是「几十到几百步」，每步都要重新 prefill 一整串截图，**长上下文非常贵**。两条优化路线：

- **稀疏思考**（Game-TARS, ByteDance Seed, 2025）：只在关键决策点 reasoning， routine 步骤直接出动作。任务时间 ≈ 轮数 × 每轮时间，两条曲线都要压。
- **直接动作模型**（FDM-1, 2026）：干脆不做显式推理，高频直接预测动作。

另外就是**减少轮数**：更好的规划、动作批处理、一次点多个东西。

### 7.2 个性化

通用模型不知道「我的文件夹在哪」「我常去的机场是哪个」「我们团队的报销流程是什么」。个性化要解决：

- **用户上下文**：读用户的文件、历史、偏好，而不是用默认值；
- **记忆可修正**：GUM（Shaikh et al., 2025）用置信度加权的用户事实，检索 + 更新；
- **用户可控**：MyPCBench 专门测个人上下文，强调**同意与遗忘**——用户要能看、能改、能删。

### 7.3 基础设施与交互

Codex 的「后台 computer use」是个方向：Agent 在隔离的后台会话里跑，不挡用户；用户能看进度、随时打断、批准确认。Koh 说「CUA 需要新的 UI/UX，这一块还有很多可探索」。

### 7.4 多智能体

MACU（Koh, Salakhutdinov & Fried, 2026）的思路是 **plan → parallelize → replan**：

- 按依赖关系切子任务；
- 把就绪的子任务分发给隔离环境里的多个 CUA；
- 交换文件/结果，验证，失败就重规划；
- 同质 CUA 之外，还可以混编 CUA、代码 agent、工具 agent，但要控制冲突和开销。

Koh 的提醒很关键：**并行只有在协调能保证正确性时才有收益**。两个 agent 同时改一个表格，不如一个 agent 顺序做。

## 我的四条 takeaway

1. **CUA 的价值是「零集成」。** 它不要求软件提供 API，所以能覆盖长尾软件；代价是要处理像素、等待、弹窗这些工程脏活。
2. **评测口径决定优化方向。** 只测单步会得到「会点按钮但完不成任务」的模型；只测结果会得到「会薅 verifier」的模型；长时程必须上 rubric + 过程检查。
3. **模拟环境是 RL 的瓶颈，也是 2026 年最大的进步。** CUA-Gym 的 3.2 万条验证元组、Gym-Anything 的 200 个真实软件，比任何算法技巧都更能解释「为什么现在的 CUA 这么强」。
4. **能力已经不是主要矛盾。** 前沿模型在很多基准上超过人类中位数，接下来拼的是速度、成本、个性化、可控性——这些是产品问题，不是 benchmark 问题。

## 延伸阅读

- [World of Bits（Shi et al., ICML 2017）](https://arxiv.org/abs/1701.04568)｜[WebShop（Yao et al., NeurIPS 2022）](https://arxiv.org/abs/2207.01206)｜[Mind2Web（Deng et al., NeurIPS 2023）](https://arxiv.org/abs/2306.06070)
- [WebArena（Zhou et al., ICLR 2024）](https://arxiv.org/abs/2307.13854)｜[VisualWebArena（Koh et al., ACL 2024）](https://arxiv.org/abs/2401.13649)｜[OSWorld（Xie et al., NeurIPS 2024）](https://arxiv.org/abs/2404.07972)
- [WebVoyager（He et al., ACL 2024）](https://arxiv.org/abs/2401.13919)｜[Online-Mind2Web（Xue et al., COLM 2025）](https://arxiv.org/abs/2504.01382)｜[WindowsAgentArena（Bonatti et al., 2024）](https://arxiv.org/abs/2409.08264)
- [ScreenSpot-Pro（Li et al., 2025）](https://arxiv.org/abs/2504.07981)｜[AndroidWorld（Rawles et al., ICLR 2025）](https://arxiv.org/abs/2405.14573)｜[WorkArena（Drouin et al., ICML 2024）](https://arxiv.org/abs/2403.07718)
- Odysseys（Jang, Koh, Fried & Salakhutdinov, 2026）、OSWorld 2.0（Yuan, Zhou, Xiong et al., 2026）、MyPCBench（Jang et al., 2026）——均为 2026 年新工作，论文与数据链接见[课程幻灯片](https://www.cmu-agents.com/slides/lecture-07-computer-use.pdf)
- MolmoWeb / MolmoWebMix（Gupta et al., 2026）、AgentNet（Wang et al., NeurIPS 2025）、CUA-Gym（Wang et al., 2026）——训练数据与环境论文，链接见课程幻灯片
- Gym-Anything / CUA-World（Aggarwal et al., 2026）、GUM（Shaikh et al., 2025）、MACU（Koh, Salakhutdinov & Fried, 2026）——链接见课程幻灯片
- [课程幻灯片 lecture-07-computer-use.pdf](https://www.cmu-agents.com/slides/lecture-07-computer-use.pdf)｜[本讲视频](https://www.youtube.com/watch?v=jwGluLrrqjQ&list=PLSN0qpDfUvTM&index=7)
