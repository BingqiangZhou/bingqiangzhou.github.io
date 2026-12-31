---
title: CMU 11-768 AI Agents（四）：记忆与技能——让 Agent 越干越熟
published: 2026-12-08
description: CMU 11-768 第四讲完整笔记：Agent 三种更新方式（上下文、外部产物、权重）的取舍，episode/fact/skill 三层经验粒度，SKILL.md 标准与渐进披露，SkillsBench 的增益与反例，MemGPT/Mem0/Reflexion 的记忆机制，AWM/ASI/SkillWeaver/PolySkill 的技能归纳路线，以及文本与代码技能的效率、泛化与生命周期管理。
category: 学习笔记
tags: [Agent, Agent Skill, Agent记忆]
abbrlink: cmu-agents-2026-04
toc: true
collection: cmu-agents-2026
collectionOrder: 4
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜[（二）工具调用](/posts/cmu-agents-2026-02/)｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜**（四）记忆与技能**（本篇）｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第四讲由 Daniel Fried 讲，主题是记忆与技能。上一讲讲的是「怎么在一个任务内部管理上下文」，这一讲往后跳一步：**怎么把跨任务的经验存下来，让下一次做得更好**。

Daniel 的开场例子很朴素：在同一个购物网站上，「把 Sony 耳机加进愿望单」和「查无线键盘的价格区间」是两个任务，但它们共享同一段子过程——进店、找搜索框、输入关键词、点搜索。这段结构会反复出现。于是整讲围绕三个问题展开：

- **表示**：这段共享结构该存成文本，还是代码？
- **归纳**：Agent 怎么从自己的经验里把它抽出来？
- **生命周期**：什么时候该检索、验证、修订、遗忘？

## 一、Agent 的三种更新方式

Daniel 先把「让 Agent 变好」的方法分成三类，这个分类是整讲的骨架：

| 位置 | 优势 | 代价 | 对应课程 |
|---|---|---|---|
| 上下文窗口 | 对发生的事保真度最高 | 贵、噪声大、不决定什么重要 | 第三讲 |
| 外部产物 | 可检查、可编辑、可检索、可迁移 | 需要归纳、选择、维护 | 本讲 |
| 模型权重 | 推理快、行为改变广 | 更新慢、不可解释、绑定具体模型 | SFT / RL 讲 |

外部产物的两个优势被反复强调。第一是**可迁移**：一份「怎么在这个网站搜索」的描述，可以给任何模型用；权重更新只对那一个模型有效。第二是**可检查**：人和 Agent 可以共同编辑同一份文本，形成接口。

这也解释了为什么「Skills」在这两年突然流行：它把「经验」变成了一个**人和模型都能读的工件**。

## 二、经验的三种粒度：episode、fact、skill

| 类型 | 内容 | 什么时候值得存 |
|---|---|---|
| Episode | 完整轨迹，每个观测和动作 | 具体产品、价格、序列会再次出现 |
| Fact | 「这个店只在商品页显示价格」 | 事实会复现，或者会被更新 |
| Skill | 「填搜索框 → 点搜索 → 打开结果」 | 后续任务会重复同一模式 |

三者的保真度、成本、泛化性正好相反：episode 最保真也最贵，skill 最抽象也最省，但抽象错了就会误导。

Daniel 又区分了 **memory** 与 **skill**：

- **Memory**：从 Agent 自己的交互里保存下来的东西，比如「你上次买过这个」；
- **Skill**：关于「怎么行动」的可复用知识，可以是人写的发布检查清单，也可以是 Agent 从成功搜索里归纳出来的流程。

两者的交集就是「induced skill」——从自己的经验里长出来的技能。

课堂上他做了个现场调查：大部分人用过 skills，约一半自己写过，很多人让 Agent 写过。他问「Agent 写的 skill 开箱即用吗」，有个回答很有代表性：**模型会在 skill 里写太多东西，过度推断，接手的人或模型就会照字面执行，做出一堆你没想要的动作**。另一个成功案例是：把三四张支持工单给 Agent，让它「看别人怎么排查，给自己写一个 skill」，效果很好。

Daniel 补了一句观察：模型在「模拟另一个人读指令」这件事上本来很弱，但你明确让它这么做，它会好很多。

## 三、人写的技能：SKILL.md 与渐进披露

### 3.1 什么时候该用 skill

Daniel 的定义是：**当你要按固定规范反复做一件事时**。比如每次 review Python 代码都要：Black 88 列、Ruff 自定义规则、公共 API 全加类型标注、Google 风格 docstring、新函数配 Pytest。每次都打一遍太蠢，写成 skill 文件让 Agent 读。

这对应 OpenHands 那篇《How to Create Effective Agent Skills》的思路：不要从零写 skill，**在 Agent 刚完成一个你想重复的工作流之后，让它自己起草，然后测几次**。

### 3.2 一个 skill 包长什么样

标准叫 Agent Skills，结构是一个文件夹：

```text
python-review/
├── SKILL.md          # 必需：指令 + 元数据
├── scripts/          # 可选：可执行代码
├── references/       # 可选：补充文档
└── assets/           # 可选：模板、资源
```

`SKILL.md` 开头是 YAML 元数据：

```yaml
---
name: python-review
description: This skill should be used when the user asks to
  "review Python code", "check Python style", "lint Python",
  or mentions code quality.
triggers:
  - python review
  - code review
  - lint python
---
```

后面是正文，写清楚 review 的步骤、用什么工具、按什么标准。

### 3.3 渐进披露：三级加载

这是 skill 机制最关键的设计。一个 skill 包可能很大，但**不能一开始就全塞进上下文**：

| 层级 | 内容 | 何时进入上下文 |
|---|---|---|
| 1 | `SKILL.md` 的 YAML 元数据 | 常驻 system prompt |
| 2 | `SKILL.md` 正文 | Agent 触发该 skill 时 |
| 3 | `scripts/`、`references/`、`assets/` | Agent 主动读文件时 |

HermesAgent 的 system prompt 里，所有 skill 的名字和描述加起来大约 **3,000 token**。加载过程是：

1. system prompt 里只有索引：`<available_skills>` 列表；
2. 模型调 `skill_view('python-review')`，正文作为工具结果进入上下文；
3. 模型执行 `python scripts/run_checks.py src/`，只把 lint 结果拿回来，**源码本身根本不进上下文**；
4. 需要 docstring 规范时，再调 `skill_view('python-review', 'references/docstring-style.md')`。

这套设计的妙处在于：**知识和执行分离**。脚本在沙箱里跑，输出很小；模型只需要知道「什么时候该跑哪个脚本」。

### 3.4 几个被问到的好问题

- **skill 太多会不会影响性能？** 会。描述再短，几百个 skill 也会撑爆上下文，而且无关 skill 会分散注意力。所以要保持数量小、按需加载。
- **触发敏感度怎么控制？** 触发是模型生成的工具调用，取决于模型、描述写法和上下文；「所以我们需要评估」。
- **为什么是 Markdown？** 人和机器都能读，支持链接和图片；缺点是表达不了动态过程，复杂交互得靠脚本或前端应用补。
- **skill 能不能从海量库里检索？** 可以，用文本嵌入，或者按域条件（「这个站点的 skill」）加载。生产系统大概率这么干。

## 四、SkillsBench：技能到底有没有用

这是全场我最喜欢的一部分，因为它没有只讲成功案例。

SkillsBench 收集了约 **200 万个 skill**，另外让人独立写了约 **400 个任务**，再由标注者从池子里挑出**看起来适用**的 skill 组成小包。评估覆盖 **87 个真实工作任务、8 个领域、18 种模型–harness 组合**。

主实验是「不给 skill vs 给精选 skill」：

- 平均通过率从 **33.9% 提升到 50.5%**；
- **聚焦的 skill 增益更大**：1–3 个 skill 的任务比 4 个以上的提升更明显；`SKILL.md` 越短，增益越大；
- **在 87 个任务里有 13 个，加了 skill 反而更差**——skill 可能挤掉原本更好的默认策略。

还有一个很关键的负面结果：**让模型仅凭任务描述「凭空写一个 skill」，效果很差，甚至让性能下降**。这跟 OpenHands 的建议一致：skill 要基于真实做过的流程，而不是想象出来的流程。

### 4.1 一个维护 skill 的闭环

OpenHands 在自己的仓库里，对每个 PR 跑一个类似 `python-review` 的 review skill，然后：

1. **记录每次运行**；
2. **打分**：PR 合并后，用模型裁判统计「Agent 提的建议有多少被人采纳」；
3. **找 recurring failure**：让模型读运行记录，归纳高频问题——约 **15% 是忽略仓库约定**，约 **10% 是放过有严重缺陷的 PR**；
4. **改 `SKILL.md`**：让同一个模型起草修订——「发现严重问题必须 request changes」「提建议前先对照仓库现状」。

这就是把 skill 当产品来运营：**有日志、有指标、有归因、有迭代**。

## 五、记忆系统：从 MemGPT 到 Mem0

人写的 skill 解决「已知流程」，但 Agent 还需要**自动记住发生过的事**。Daniel 回顾了几条基础工作。

### 5.1 MemGPT：把上下文当内存，把外部存储当磁盘

MemGPT（Packer et al., 2023）借的是操作系统的那套隐喻：

- **主上下文**（context window）：快，但小；
- **外部存储**（external memory）：大，但慢；
- **读写都是工具调用**：模型自己决定什么时候 `search`、什么时候 `write`。

示例里，用户提到 Six Flags，模型调一次搜索，把过去相关的对话片段拉进工作上下文，再回答。放到 2023 年（上下文只有 8K）这个动机极强；今天上下文变大了，但**要存的东西也变得更多**，所以对 Agent 依然成立。

### 5.2 Mem0：ADD / UPDATE / DELETE / NOOP

MemGPT 只解决「存取」，没解决「冲突」。Mem0 的做法是每次收到消息就做一次记忆维护：

1. 用 LLM 从消息里抽取候选事实；
2. 用嵌入检索出最相关的 top-K 旧记忆；
3. 让 LLM 判断每条候选与旧记忆的关系：

| 动作 | 条件 |
|---|---|
| ADD | 没有相似的已存记忆 |
| UPDATE | 新消息修改了已有记忆（换工作） |
| DELETE | 新消息否定了已有记忆（被裁了） |
| NOOP | 已经存过，或无关 |

Daniel 在这里做了个很漂亮的类比：**这和第三讲的 DeltaNet 是同一件事**。线性注意力只能追加，DeltaNet 会先读出当前值、算出误差、再定向修正；文本记忆的 ADD/UPDATE/DELETE 就是「文本版 Delta 规则」。再往后延伸到权重学习，就是「遗忘 / unlearning」。

### 5.3 Reflexion：把失败写成自然语言反馈

Reflexion（Shinn et al., NeurIPS 2023）解决的是「同一个任务多次尝试」：

1. 第一次尝试：「1776 年 10 月 28 日在 White Plains 附近发生的一系列战斗是什么？」模型答「Battle of White Plains」——错，只给了一场；
2. 评估器判断错误；
3. 生成反馈：「问题问的是一系列战斗，我只给了一场，下次要给出战役名称和更多上下文」；
4. 第二次尝试，模型答「The New York and New Jersey campaign」——对。

关键点是**反馈是自然语言**，不是标量奖励。这比「-1」信息量大得多，也更容易迁移到相似任务。

### 5.4 轨迹检索：Agent 版的 RAG

再往上一层，是把**完整轨迹**存起来，新任务来时检索最相似的几条当 few-shot。代表工作有 ExpeL、Agent S、Synapse、ICAL。

它的实现很直接：用任务描述做嵌入，检索相似任务的轨迹（可以按域过滤），拼进上下文。Daniel 说「这基本就是 Agent 的 RAG」。

有人问「trajectory 到底是什么」，他的定义是：**消息、观测、动作（工具调用）、思维链的完整序列**——基本上就是模型上下文窗口里出现过的一切。

## 六、从经验里归纳技能

### 6.1 任务里的可复用块

回到购物网站的例子。「搜索商品」这段可以写成：

```text
# 要找 {query}，我会把它输进商店的搜索框并提交
fill('element145', {query})
click('element147')
```

这段和「报告价格区间」共享前两步，后面多一步读价格、发消息。**Skill 就是这种「参数化的子过程」**。

但直接存动作有个明显问题：**元素 ID 会变**。同一个页面重新渲染，编号可能就不同；换一个网站，搜索框的结构完全不一样，技能直接失效。这引出了「文本还是代码」的核心讨论。

### 6.2 在线学习设定

评估技能归纳的典型设定是**在线学习**：任务一条条到来，每成功一次就更新记忆，然后看**累计成功率**是否随任务数上升。

例如任务序列：

1. 把 Sony 蓝牙耳机加进愿望单；
2. 找最近一个月上架的 gaming 配件；
3. 无线键盘的价格区间是多少？

技能库会逐渐长出「搜索商品」「加入愿望单」「报告价格区间」。理想情况下，后面的任务越来越快、越来越准。

### 6.3 生命周期：学、用、养

Daniel 把技能的生命周期拆成三段：

- **Learn**：episode → judge → induce → admit → memory；
- **Use**：memory → select/retrieve → act → outcomes；
- **Maintain**：outcomes → add / repair / retire → memory。

每一段都有失败模式：judge 判错会存进坏技能；检索不准会调错技能；只加不删会撑爆库。

### 6.4 AWM：文本工作流

Agent Workflow Memory（Wang et al., ICLR 2025，Zora Wang 主导）的做法是：

1. 拿一条成功轨迹（自然语言指令 + 动作序列）；
2. 让 LLM 找出跨任务重复的动作子集；
3. 输出「workflow」：一段描述 + 参数化动作序列；
4. 用一个 judge 判断轨迹最终状态是否正确，只有通过的才写入记忆；
5. 新任务来时，把相关 workflow 放进上下文。

归纳提示词里有两句很关键：**「不要生成相似或重叠的 workflow」「每个 workflow 至少两步」**，并要求用有描述性的变量名替代固定元素。

效果上，在有地图工具的基准里，无记忆的 baseline 收敛在 **约 10%** 准确率，加了 workflow 记忆后明显拉开差距，还能完成「找某地附近的酒店并给出步行路线」这类 baseline 完全做不到的组合任务。

### 6.5 ASI：代码技能

文本 workflow 有两个天花板：模型仍要逐步发底层动作；无法单独测试。代码技能（Agent Skill Induction, Wang et al., COLM 2025）就是针对这两点：

1. 让 LLM 从轨迹里写出函数，比如 `search_reviews(search_box_id, search_button_id, search_term)`；
2. 同时生成一段「用这些函数重写原轨迹」的代码；
3. **直接执行**这段代码，用执行结果过 judge；
4. 通过则把函数注册成工具，进入技能库。

好处立刻显现：

- **可测试**：函数能单独跑，不必重放整条轨迹；
- **可组合**：函数可以调函数，形成层级；
- **高效**：一次调用替代几十步低层动作。

效率差距有多夸张？在 shopping 站点的一个任务里，无记忆需要 **50 步**（还撞了步数上限），有代码技能只要 **4 步**。

### 6.6 SkillWeaver：用 linter 和 reward 修技能

SkillWeaver（Zheng et al., 2025）补的是「技能写得不对怎么办」。它的循环是：

```python
candidates = propose_skill(task)
episode = practice(candidates, task)
if reward_model(episode.actions, episode.screenshots, task):
    memory.add(candidate)
else:
    candidate = revise(candidate, task)
```

论文里有个真实例子：一个操作药品网站的技能 `identify_pill(page, imprint, color)`，初版根本没用 `color` 参数。linter 报「参数定义了但没使用」，模型据此补上「如果 color 存在，就选择颜色下拉框」的实现。

**代码技能的最大优势就是这种「可静态检查 + 可执行验证」的闭环**，文本技能做不到。

### 6.7 PolySkill：用抽象类解决跨站泛化

代码技能有个硬伤：在 A 网站学的 `sort_listings`，到 Target 就失效——A 站是下拉框，Target 是侧边栏单选。

PolySkill（Yu et al., ICLR 2026）用软件工程的老办法：**抽象类 + 具体实现**。

- 第一次遇到新网站，先写一个抽象类，声明 `search_product`、`add_to_cart`、`checkout` 等方法，但没有实现；
- 再写这个网站的具体子类；
- 换站时，由元数据或模型判断「当前实现不适用」，生成新的子类。

这还有一个附带好处：**可以同时维护大量站点特定技能，但只激活当前相关的那一小部分**。

## 七、文本 vs 代码：一张必须记住的对照表

| 表示 | 优势 | 劣势 |
|---|---|---|
| 检索到的 episode | 保留具体行为 | 长、难迁移 |
| 文本技能 | 灵活，模型可解释、可适配 | 不提升效率，仍要逐步执行 |
| 代码技能 | 可执行、可组合、可测试、效率高 | 脆弱，页面一变就崩 |

Daniel 的总结是：**问题本质是「多少行为留给模型，多少固定在工件里」**。留得多就灵活但慢，固定得多就快但脆。

ASI 的对照实验给了具体数字（WebArena 五个站点平均）：

| 设置 | 平均到达 checkpoint | 每任务步数 |
|---|---|---|
| 无记忆 | 41.3% | 24.5 |
| 文本技能 | 59.5% | 20.6 |
| 代码技能 | 80.2% | 15.0 |

代码技能在成功率和效率上同时更好，但前提是任务有**重复结构**；结构一变，脆弱性就会暴露。

## 八、从失败里学：不是所有记忆都该记失败

ReasoningBank（Ouyang et al., ICLR 2026）用一个真实失败案例开场：

- 任务：「列出 Sony 蓝牙耳机的完整名称，并给出各型号价格区间」；
- Agent 搜索「Bluetooth headphones Sony」，得到 **5,578 条**结果，跨全店所有部门，每页 12 条；
- 它开始一页页翻，翻到步数上限，什么都没发给用户。

从这条失败轨迹里，模型归纳出三条策略：

1. **优化搜索词**：模糊查询会把答案埋掉，先收紧再浏览；
2. **调整每页数量**：12 条一页，每次「下一页」都花一步，覆盖太少；
3. **用筛选器**：侧边栏的分类筛选能在不翻页的情况下缩小范围。

但要注意一个反直觉结论：**失败经验对「策略型」记忆帮助很大，对「轨迹型」或「workflow 型」记忆反而有害**。Synapse 和 AWM 里加入负例都没有提升，甚至更差。Daniel 的解释是：策略可以抽象成「不要怎么做」，而一条失败轨迹只是「别这么做」的笨重示范。

### 8.1 judge 不准怎么办

所有这些方法都依赖「这条轨迹成功了吗」的判断。ReasoningBank 做了个校准实验：把真实标签按固定概率翻转，模拟从完美到抛硬币的 judge。

结论是：**性能随 judge 准确率下降，但在相当宽的准确率范围内，记忆仍然有增益**。这算是个好消息——你不需要完美裁判才能开始。

### 8.2 检索太多也会变差

这是另一个反直觉结论：**多检索几条经验，性能可能下降**。ReasoningBank 和 SkillsBench 都观察到了。

原因可能有两层：

- **记忆本身的局限**：任务之间没那么多相似性，多取的都是噪声；
- **模型的局限**：上下文里塞太多东西，注意力被分散。

对策之一是**主动压缩记忆**。TroVE（Wang et al., ICML 2024）的规则很粗暴：一个函数被使用的次数少于 $\frac{1}{2}\log_{10}(n)$（$n$ 是已见样本数）就丢掉。Daniel 他们也做过类似的缓存式淘汰：用得少的就删，既省上下文，又减少干扰。

### 8.3 用 RL 训练「归纳技能的人」

前面所有方法都是「用提示词让模型归纳」，一个自然的问题是：能不能直接训？

SAGE（Wang et al., ACL 2026）和 AgeMem（Yu et al., ACL 2026）把「多任务顺序到来、归纳技能、复用技能」整个流程放进 RL。难点是奖励稀疏：任务 1 成功只说明任务 1 做对了，**并不能说明「存下这个技能」有价值**——只有任务 2 复用了它，才能证明。

所以它们把两个相关任务放进同一条 rollout，奖励写成：

$$
r_1 + \mathbb{1}[\text{两个任务都成功}] \cdot \mathbb{1}[\text{任务 2 复用了任务 1 的技能}]
$$

在 AppWorld 上（Qwen2.5-32B）：

| 奖励设置 | 分数 |
|---|---|
| 只看结果 | 55.4 |
| 两个任务都成功 | 56.6 |
| 成功 + 技能被复用 | 60.7 |

**「复用」这一项本身就值 4 分**。这也说明：如果你希望 Agent 学会积累，奖励函数必须显式地奖励积累。

## 九、谁来做决定：人还是 Agent

课程最后给了一张分工表，我觉得可以直接拿去和团队讨论：

| 决策 | 人更合适的情况 | Agent 更合适的情况 |
|---|---|---|
| 编写 / 归纳 | 策略已知、来自规范 | 必须通过交互发现 |
| 验证 / 准入 | 正确性是规范性或高风险的 | 结果可执行、测试便宜 |
| 选择 / 使用 | 稀有例外需要语境判断 | 路由重复且有反馈 |
| 维护 | 问责需要明确 owner | 漂移在结果里可见且可修 |

Daniel 留了三个讨论题：什么该存成 episode / fact / lesson / 文本技能 / 代码？什么时候删、什么时候改？人和 Agent 的分工怎么平衡？

我的答案是：**先把「可测试性」当分界线**。能自动验证的，尽量让 Agent 归纳和维护；不能验证的，人必须留在环里。

## 我的四条 takeaway

1. **技能不是 prompt，是工件。** 它有目录结构、有版本、有测试、有维护流程；把它当代码资产管，收益才稳定。
2. **代码技能赢在效率和可测试，输在脆性。** 有重复结构的任务优先代码，跨站跨版本的任务要么加抽象层，要么留文本。
3. **少即是多。** SkillsBench 的 13/87 反例和 ReasoningBank 的过检索曲线都说明：无关技能会主动伤害性能。
4. **想让 Agent 学会积累，就要奖励积累。** SAGE 的 +4 分说明，复用行为和任务成功必须一起进奖励。

## 延伸阅读

- [MemGPT（Packer et al., 2023）](https://arxiv.org/abs/2310.08560)｜[Mem0（Chhikara et al., 2025）](https://arxiv.org/abs/2504.19413)｜[Reflexion（Shinn et al., NeurIPS 2023）](https://arxiv.org/abs/2303.11366)
- [ExpeL（Zhao et al., AAAI 2024）](https://arxiv.org/abs/2308.10144)｜[Agent Workflow Memory（Wang et al., ICLR 2025）](https://arxiv.org/abs/2409.07429)
- [Agent Skill Induction（Wang et al., COLM 2025）](https://arxiv.org/abs/2506.06668)｜[SkillWeaver（Zheng et al., 2025）](https://arxiv.org/abs/2504.07079)｜[PolySkill（Yu et al., ICLR 2026）](https://arxiv.org/abs/2511.01832)
- [ReasoningBank（Ouyang et al., ICLR 2026）](https://arxiv.org/abs/2509.25140)｜[TroVE（Wang et al., ICML 2024）](https://arxiv.org/abs/2401.12869)｜[SkillsBench（arXiv 2602.12670）](https://arxiv.org/abs/2602.12670)
- [OpenHands：How to Create Effective Agent Skills](https://www.openhands.dev/blog/how-to-create-effective-agent-skills)｜[Anthropic：Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills)｜[Agent Skills 规范](https://agentskills.io/)
- [课程幻灯片 lecture-04-memory-and-skills.pdf](https://www.cmu-agents.com/slides/lecture-04-memory-and-skills.pdf)｜[本讲视频](https://www.youtube.com/watch?v=6zigF2a-2Pw&list=PLSN0qpDfUvTM&index=4)
