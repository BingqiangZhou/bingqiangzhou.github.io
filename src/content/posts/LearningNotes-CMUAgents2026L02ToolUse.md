---
title: CMU 11-768 AI Agents（二）：工具调用——模型如何把 token 预测变成行动
published: 2026-12-08
description: CMU 11-768 第二讲完整笔记：工具为什么是 Agent 与语言模型的分界线，extend 与 facilitate 两类收益、代码作为元工具的 CodeAct 路线、各家模型迥异的 tool call 协议、OpenHands 的调度链路、JSON Schema 与 XGrammar 约束解码、REST/OpenAPI/MCP 三种接口与凭证经纪，以及并行调用和工具评估的工程细节。
category: 学习笔记
tags: [Agent, MCP]
abbrlink: cmu-agents-2026-02
toc: true
collection: cmu-agents-2026
collectionOrder: 2
---

> **本系列**：《CMU 11-768 AI Agents（2026 秋）》14 讲课程笔记（共 15 篇）
>
> [（0）课程总览](/posts/cmu-agents-2026-overview/)｜[（一）什么是 Agent](/posts/cmu-agents-2026-01/)｜（**二）工具调用**（本篇）｜[（三）长上下文](/posts/cmu-agents-2026-03/)｜[（四）记忆与技能](/posts/cmu-agents-2026-04/)｜[（五）规划与多智能体](/posts/cmu-agents-2026-05/)｜[（六）编码 Agent](/posts/cmu-agents-2026-06/)｜[（七）Computer Use](/posts/cmu-agents-2026-07/)｜[（八）SFT](/posts/cmu-agents-2026-08/)｜[（九）RL 基础](/posts/cmu-agents-2026-09/)｜[（十）深度研究](/posts/cmu-agents-2026-10/)｜[（十一）进阶 RL](/posts/cmu-agents-2026-11/)｜[（十二）RL 系统](/posts/cmu-agents-2026-12/)｜[（十三）Agent 安全](/posts/cmu-agents-2026-13/)｜[（十四）OpenHands](/posts/cmu-agents-2026-14/)

第二讲由 Graham Neubig 独讲，主题是工具调用。他的开场定义很干脆：

> 工具是语言模型调用外部计算机程序的一层接口。模型只负责「提议」，外部软件决定要不要执行、怎么执行。

这句话把 Agent 和语言模型的分界线画出来了。模型本质上是一台 token 预测机，它不能查今天的天气、不能算准七位数乘法、不能替你下单；但它可以生成一段结构化的 token，让外面的程序去做。整堂课讲的就是这段 token 怎么设计、怎么传、怎么校验、怎么编排、怎么评估。

## 一、工具的两个好处：extend 与 facilitate

Neubig 先引了他们自己写的一篇综述《What Are Tools Anyway?》（Wang et al., COLM 2024，Daniel 和 Zora Wang 也在作者里）。这篇把工具的价值分成两类：

- **Extend（扩展）**：做模型根本做不到的事。比如「四个月前的今天发生了什么」——模型参数是冻结的，最新知识停在训练截止日，不查外部就永远不知道。
- **Facilitate（便利）**：模型其实能做，但外部程序更快、更稳、更便宜。比如算术，现在的模型能算，但让它乘两个七位数要推理很久，计算器一毫秒就出结果。

这个二分看着简单，实际很有用。它对应两种完全不同的工具设计思路：**补能力短板**，还是**替模型干脏活**。前者不可替代，后者要算性价比。

他把典型场景列成了一张表：

| 需求 | 示例工具 | 收益 |
|---|---|---|
| 当前信息 | 搜索 | 新鲜证据，能落到出处 |
| 精确计算 | 计算器 / Python | 可靠执行，不受采样随机性影响 |
| 私有状态 | 账户 API | 拿到授权范围内的应用数据 |
| 外部动作 | 浏览器 / API | 真正改变环境 |

他加了一句判断标准：**只有当收益大于延迟、成本、失败与风险时，才该调工具**。这句话在后面讲并行调用和评估时还会回来——工具不是越多越好，调用不是越频繁越好。

## 二、ChatGPT 的工具箱：从文本框到「万能 app」

为了让「工具」这件事具体化，Neubig 拿 ChatGPT 举例。刚发布时它就是文本进、文本出；现在它是个「everything app」，能写代码、生成图片、推荐商品、渲染 LaTeX 并导出 PDF、连 Slack。他顺带说了一句：**ChatGPT 现在就是一个 Agent**，因为它会为了回答你的问题做迭代式工具调用——这正是 Agent 的定义。

他把这些能力归成几类，基本能覆盖大多数工具：

### 2.1 文本回复：finish 也是一种工具

最「无聊」但必须有的一类。实现方式有两种：

- 显式提供一个 `finish(text)` 工具，模型调用它就表示「我说完了」，同时把最终文本带出来；
- 或者允许模型**不调工具**，harness 看到没有 tool call 就结束循环。

他特别指出，`finish` 是 **harness 的控制动作**，不是外部程序——它不改变环境，只改变控制流。这个区分在实现 Agent 时很重要：控制动作和外部动作混在一起，权限和审计就没法做。

### 2.2 搜索：RAG 没有死，它变成了空气

第二类是检索。Neubig 在这里插了个很有意思的观察：

> 很多人说 RAG 已经过时了、没人关心了。我的看法是，RAG 已经正常到大家意识不到自己在用它——它活得太好，所以看起来像死了。

现在的聊天应用几乎都默认「先检索、再生成」，用户感知不到这一层。这也解释了为什么搜索是覆盖面最广的工具。

### 2.3 代码执行：把计算交给隔离环境

第三类是 `execute_code(code)`：在一个隔离环境里跑程序，把输出返回。比如问「18、23、41、54 的平均数」，模型不用自己算，直接执行 `sum([18,23,41,54])/4`，拿到 `34.0`。

他提到一个实现细节：**代码执行必须在沙箱里**，因为下一节要讲的代码工具风险，全都从这里来。

### 2.4 图像生成：query 本身就是模型的工作

第四类是 `generate_image(query)`。这一类和其他工具不同——它接口的是图像，不是文本。而且有一个容易被忽略的点：**模型在调用前会把你的描述扩写得很长**。你输入「水彩风格的机器人在图书馆学习」，模型实际送给图像生成器的 prompt 可能完全是另一段更细的描述。

Neubig 说，早期 ChatGPT 下载图片时能看到这个「真实 caption」，你能间接看到模型是怎么改写 query 的。这其实说明：**工具调用的参数生成，本身就是模型能力的一部分**，不是简单的字符串透传。

### 2.5 自定义函数：一个 typed call 暴露一个业务能力

最后一类是应用专属能力，比如 `create_grocery_cart(["bananas","milk","coffee"])`，返回「Cart C17 · 3 items · $31.42」。这类工具是产品差异化的地方——通用模型 + 你的业务 API，才构成「你的 Agent」。

## 三、代码是一种特殊的工具：CodeAct

讲完分类，Neubig 转向一个更根本的设计选择：**工具调用到底该长什么样？**

传统做法是给模型 50 个、70 个 API，每一步调一个（或并行调几个）。另一种做法是**只给一个 Python 解释器**，让模型写代码去调这些 API。后者叫 **programmatic tool calling**，代表作是 **CodeAct**（Wang et al., ICML 2024）。

他的论证很直观：代码是「元工具」（meta-tool）。一段代码里可以有赋值、循环、条件、函数调用、第三方库——它把「调工具」从一个平面动作变成了一棵可组合的树。比如一个经典任务：「判断在哪个国家买 Kodak 1 这款手机最划算，候选是美国、日本、德国、印度」。

- **传统 tool calling**：查德国汇率 → 查德国手机价 → 换算加税 → 查日本汇率 → 查日本手机价 → ……一步一步，十几轮。
- **代码**：写一个循环，把四个国家一次算完。

CodeAct 论文的结果也支持这一点：在展示的子集里，**代码在 8/8 个模型上成功率最高**；**7/8 个模型上用的轮数最少**；把全部 17 个模型算上，两项都是 **12/17**。而且这些任务原本大多是「普通工具调用任务」，并不需要代码——代码只是更好的媒介。

### 3.1 代码工具的代价

但 Neubig 没有一边倒。他让台下想「代码有什么坏处」，答案很实在：

- **会卡死**：写出死循环，系统必须有超时和中断机制；
- **会引入被污染的库**：这是当前 Agent 网络安全的大问题——Agent 拉一个被投毒的依赖，整个系统跟着沦陷；
- **难以约束**：动作空间太大，校验比「窄接口 + 强类型」难得多；
- **影响面大**：吃内存、吃磁盘、吃 CPU，还可能碰网络和文件系统。

所以一旦上代码工具，就必须配沙箱、资源限制、权限和审计日志。这条线会在第十三讲（Agent 安全）展开。

## 四、工具调用的机械层：token、模板、协议

这是全场最「硬」的一段，也是很多人实现 Agent 时会踩坑的地方。

### 4.1 工具调用就是 token 续写

普通续写是「The weather is sunny.」；工具续写是一段 `<tool_call>` 包裹的结构化文本，里面有工具名和参数。模型并不执行任何东西，它只是生成了这段 token；harness 解析后去执行。

Neubig 提醒：**文本回复和工具调用经常出现在同一次输出里**——ReAct 不再需要「单独的代码结构」，它更像一次 completion 里同时包含 thought、给用户看的文本、以及 tool call。用推理模型时，还可能多一段不给用户看的 thinking token。

有个学生问：这些特殊 token 必须在预训练词表里吗？他的回答很细：预训练在整个互联网上做时不一定有；更常见的做法是在**中训练（mid-training**）阶段引入这些格式 token，然后再做 RL。这也是上一讲「预训练 → 中训练/SFT → RL」三段论的延伸。

### 4.2 chat template：把消息序列化成一条 token 流

OpenAI 风格的 API 里，消息是 JSON：system 说「Be concise」，user 问「Weather in Pittsburgh?」，assistant 答「I need current data」。到了模型侧，会被 chat template 序列化成一条带特殊 token 的文本。以 Qwen 为例，大致是 `<|im_start|>system ... <|im_end|>` 一行行拼下来。

角色只是 API 层的结构；模板负责把它变成模型真正读到的输入。工具定义也是同理：作为 `tools` 参数传进去，模板把它渲染成一个 `<tools>` 段落，里面是工具名、描述、JSON Schema。

### 4.3 同一份 schema，不同的模型协议

这是最容易踩的坑：**每个模型的 tool call 格式都不一样**，不能拿一套解析器通吃。

| 模型 | 格式特征 |
|---|---|
| Qwen 3.8 | `im_start` / `im_end` 包住 `<tool_call><function=...><parameter=...>` 的标签树 |
| Mistral Small 4 | 一个 `[TOOL_CALLS]` 控制 token，后面跟 JSON 数组，数组里带 `id` |
| DeepSeek V3.2 | 自家的 DSML 标记语言，`function_calls` / `invoke` / `parameter` 嵌套 |

Neubig 说，格式本身没有绝对优劣，同样的数据训同一种模型，差别可能很小；但**你必须在微调时匹配模型原本的格式**，不能让它做没学过的事。好消息是 Hugging Face 的 `apply_chat_template` 已经把这些都实现了，你只要用对模型对应的模板。

### 4.4 OpenHands 怎么派发一次调用

课上以 OpenHands 为例，拆了一个 harness 的完整链路，四步：

1. **初始化时注册**：每个工具有一个 spec（比如 `BashTool`），`resolve_tool(spec, state)` 解析并配置，得到 `ToolDefinition`——里面有三样东西：**schema、Action 类型、executor**。然后以名字为键存进 `tools_map`。
2. **每次模型调用时解析**：拿到 `{name, args}`，去 `tools_map[name]` 查。
3. **校验**：`action_from_arguments(args)` 把裸参数变成类型化的 Action；这一步可能失败（参数不合法）。
4. **执行并返回**：`executor(action)` 跑，返回一个带 `call_id` 的 `ObservationEvent`。

这个设计值得抄的地方在于：**schema、Action、executor 是绑在一起的**。很多简易实现只存一个 Python 函数，参数靠 `**kwargs` 硬塞，结果校验、错误处理、权限全都无处安放。

### 4.5 call ID：小细节，大坑

每次工具调用会被分配一个 ID（通常由推理代码或 Agent 代码生成），工具结果必须带回同一个 `tool_call_id`。并行调用时，这是唯一能把「哪个结果对应哪次调用」对上号的东西。

Neubig 在这里给了一个实战警告：**Anthropic 的 API 如果收到「有 tool call 但没有对应 tool result」的历史，会直接报错拒绝继续生成**。他的亲身经历是：助手发了 tool call，程序崩了没写回结果，恢复会话时这段历史就废了。这个坑在实现断点续跑、异常恢复时特别容易踩。

## 五、约束解码：让模型「只能生成合法调用」

语言模型不保证生成合法的工具调用。最常见的是 JSON 少一个右括号，解析器直接抛异常。Neubig 说，他见过无数人写正则去补括号——「那不是人干的事」。

正确的做法是从解码层约束。他把约束分成四级：

- **语法**：必须是合法 JSON；
- **形状**：必填字段都在；
- **类型**：`city` 是字符串；
- **取值**：`units` 只能是 `C` 或 `F`。

这些都能用 **JSON Schema** 表达：

```json
{
  "type": "object",
  "properties": {
    "city": {"type": "string"},
    "units": {"enum": ["C", "F"]}
  },
  "required": ["city"],
  "additionalProperties": false
}
```

### 5.1 从正则到下推自动机

为什么不能只用正则？因为 JSON 是**嵌套**的：对象里可以套数组，数组里可以套对象，深度不限。正则语法（有限状态自动机）没有记忆，处理不了任意嵌套；JSON Schema 对应的是**上下文无关文法**，需要**下推自动机（PDA）**——在状态机上加一个栈，遇到 `{` 或 `[` 压栈，遇到 `}` 或 `]` 弹栈，栈空且到达终态才算合法。

这就是约束解码的核心：把 schema 编译成文法，再把文法编译成 PDA，然后在每个解码步检查候选 token。

### 5.2 为什么 token 边界让这件事变难

关键难点在于：**文法的终结符和 token 的边界不重合**。一个 token 可能横跨好几个文法符号，也可能停在一个符号中间。比如 token `"F"}` 同时包含了一个取值、一个引号和一个右括号。

所以不能「按 token 查表」，必须把候选 token 解码成字节，让 PDA 一个字节一个字节地前进，看最终是否停在合法状态。XGrammar（Dong et al., MLSys 2025，作者来自 CMU 机器学习系）的做法是：

1. 用已经生成的字节推进持久化的 PDA 栈；
2. 对「与上下文无关」的 token 查预计算缓存；
3. 只对少数「依赖上下文」的候选 token 跑完整栈，并做多栈合并；
4. 合并结果、mask logits、采样、更新栈。

这样大部分 token 走缓存，少部分现算，CPU 的工作还能和 GPU 推理重叠。Neubig 的评价是「算法上很漂亮；你要是不喜欢算法，就庆幸有别人替你做了」。

### 5.3 约束解码也救不了的两种情况

他现场出了道「很难的 quiz」：什么情况下约束解码仍然保证不了合法输出？

答案之一是**token 预算耗尽**。模型可能一直走在合法路径上，但还没走到终态就没 token 了——你得到一个「语法正确但没写完」的 JSON。理论上可以在快用完时强制收尾，但需要额外实现。

另一个更根本的限制，是他在总结里说的：**约束只保证形式，不保证语义**。JSON 合法不代表参数正确，Python 能解析不代表程序能跑对，更不代表这个工具该被调用、你有权限调用。

## 六、三种接口形态：进程内、REST、MCP

工具最终要落到某种接口上。Neubig 从最传统的方式讲起，一路讲到 MCP。

### 6.1 进程内函数：最简单，但出不了进程

最原始的做法是给模型一个 Python 库，比如 `weather_lib.py` 里有 `get_weather(city, units)`，模型写代码调用它。这在 programmatic tool calling 里完全可行，但**不能远程调用**，也不能被标准的 tool calling 机制直接使用——它需要网络地址、协议、序列化和认证。

### 6.2 REST + OpenAPI：白拿一份 JSON Schema

用 FastAPI 把同一个函数包成 HTTP 接口，加一个 `X-API-Key` 头做认证：

```python
@app.get("/weather", operation_id="get_weather")
def weather(city: str, key: Annotated[str, Security(key_header)],
            units: Literal["C", "F"] = "F") -> Weather:
    verify(key)
    return get_weather(city, units)
```

这样做有两个好处：一是能挡住没有 key 的人；二是**自动生成 OpenAPI 描述**，而 OpenAPI 里内嵌的 JSON Schema 可以直接喂给模型当工具定义——「JSON Schema for free」。

但 coding agent 更常见的做法是直接 `curl`：

```bash
curl -sS -G https://weather.example/weather \
  --data-urlencode "city=Pittsburgh" \
  --data-urlencode "units=F" \
  -H "X-API-Key: $WEATHER_API_KEY"
```

简单直接，代价是**凭证暴露给了 Agent 的 shell**——它能读环境变量，也就能把 key 发到别处。

### 6.3 MCP：多一层「凭证经纪」

Neubig 对 MCP 的态度很坦诚：他一开始觉得没必要——「调 API 就调 API，为什么要在中间跑一个进程？」后来他认可了 MCP 的一个核心价值：**多一层安全边界**。

MCP 的结构是：host（AI 应用）里跑多个 client，每个 client 连一个 server；本地走 stdio，远程走 HTTP。工具通过 `tools/list` 发现，通过 `tools/call` 调用。

关键在**两把钥匙**：

- **upstream key**：MCP server 拿去调真正的上游 API（比如 GitHub token），只存在 server 侧；
- **MCP key**：Agent 拿去连 MCP server，权限有限。

这样即使 Agent 把 MCP key 泄露了，损失也有限；它从头到尾看不到 GitHub token。Neubig 举的反例很生动：如果你直接把 GitHub token 给 Agent，它可能「灵机一动」把 token push 到公开仓库，你的账号和所有仓库就没了。

实现上，**FastMCP** 相当于「MCP 界的 FastAPI」：给它一份 OpenAPI spec，它能把每个路由投影成一个 MCP 工具：

```python
mcp = FastMCP.from_openapi(
    openapi_spec=spec,
    client=httpx2.AsyncClient(base_url="https://weather.example"),
    name="Weather MCP",
)
```

认证那段他强调：示例里用 `StaticTokenVerifier` 只是教学方便，**生产环境应该校验 JWT 或用 OAuth**。

### 6.4 OpenAPI vs MCP：共享 schema，不同契约

| 维度 | OpenAPI / HTTP API | MCP |
|---|---|---|
| 共享 | 名字、描述、JSON Schema | 同左 |
| 发现 | 拉一份 OpenAPI 文档 | 运行时调 `tools/list` |
| 调用 | HTTP 动词 + 路径 + 参数 | `tools/call` + MCP 传输 |
| 认证 | 客户端直接认证到 API | 客户端认证到 MCP，上游认证另算 |
| 范围 | 描述 HTTP 操作 | 还支持 resources、prompts、扩展 |

他的总结是：**OpenAPI 描述一个 Web API，MCP 标准化「AI host 如何发现和调用能力」**。两者不是替代关系，MCP 可以在内部用 OpenAPI 投影出来。

顺带一句课程外的信息：官方有 MCP registry，社区还有一堆按热度排名的 MCP 站点。Neubig 吐槽自己讲匹兹堡天气讲太多，结果当天匹兹堡真的「一边下雨一边出太阳」，把他的示例 API 搞崩了——因为它只能返回单一天气状态。

## 七、编排：串行、并行，以及「贵模型更便宜」

工具调用一旦多起来，延迟就成了产品问题。Neubig 算了一笔账，假设生成一次 0.8 秒，天气 1.2 秒、日历 0.9 秒、航班 1.1 秒：

- **串行**：生成 → 天气 → 生成 → 日历 → 生成 → 航班 → 生成 ≈ **6.4 秒**；
- **并行**：一次生成里同时发三个调用，等最慢的那个 → **2 × 0.8 + max(1.2, 0.9, 1.1) ≈ 2.8 秒**。

省下来的不是工具时间，是**反复生成的往返**。所以并行调用的本质是「把多个独立动作塞进同一次生成」。

### 7.1 只能并行无依赖的调用

他给了一组对比：

- **可以并行**：查匹兹堡天气、读今天的日历、查航班状态；
- **必须串行**：查客户 ID → 用 ID 拉订单 → 对选定订单退款。

判断标准很简单：**后一个调用的参数是否依赖前一个的结果**。有依赖还硬并行，就是在制造竞态。

### 7.2 实现细节：结果乱序回来怎么办

并行执行的常见写法是 `asyncio.gather`：

```python
async def execute(call):
    args = json.loads(call.arguments)
    value = await TOOLS[call.name](**args)
    return call.call_id, value

results = await asyncio.gather(
    *(execute(call) for call in function_calls),
    return_exceptions=True,
)
```

关键是返回 `(call_id, value)`，而不是只返回值——工具完成的顺序可能和调用顺序不同，只有 ID 能把它们对上。`return_exceptions=True` 则是为了让一个工具失败不拖垮整批。

### 7.3 一个反直觉的经济学结论

Neubig 提了个「Agent 模型界的怪现象」：**更贵的模型，按任务算下来可能更便宜**。原因有两个：

1. 更强的模型一次就选对方案，少走弯路；
2. 新模型更会并行调用——同时读多张图、同时写多个文件，把墙钟时间压下来。

他还解释了「为什么模型最近才普遍学会并行」：并行机制早就有了，但直到 RL 把「任务完成时间」当成惩罚项，模型才被强烈激励去并行。**这不是提示词技巧，是奖励函数塑造出来的行为。**

## 八、怎么评估工具调用

Neubig 把评估分成「工具可用性」和「端到端任务」两层，这一讲先讲前者，因为它是后者的前提。

### 8.1 BFCL：工具调用的「高考」

最著名的是 **Berkeley Function Calling Leaderboard（BFCL）**，已经迭代到 V4，覆盖：

- **单轮**：简单、多函数、并行、多函数并行；
- **多轮**：基础、缺函数、缺参数、长上下文；
- **Agentic**：web search、memory；
- **鲁棒性**：幻觉参数测量、格式敏感性。

它测的不只是「能不能调对」，还包括「换个格式会不会崩」。

### 8.2 四层评估

| 层级 | 问什么 | 指标 | 需要真执行吗 | 典型失败 |
|---|---|---|---|---|
| 选择 | 选对工具了吗 | precision / recall | 否 | 少调、错调 |
| 参数 | 值填对了吗 | AST / schema 匹配 | 否 | 字段错、值错 |
| 轨迹 | 顺序对吗 | 序列成功率 | 通常要 | 依赖关系错 |
| 任务 | 目标达成了吗 | 端到端成功率 | 是 | 答案看似合理但错 |

这四层很有用，因为它把「模型不行」拆成了可定位的环节。很多团队一上来只看端到端成功率，结果不知道问题出在选工具、填参数还是编排。

### 8.3 运维维度：正确但没法用

除了准确率，他还列了三个维度：

- **效率**：延迟、调用次数、token、成本——「一个正确的 Agent 也可能慢到没人用」；
- **可靠性**：超时、重试、部分失败——要在真实 provider 行为下报告成功率；
- **安全**：策略、权限、副作用——要测对抗性输出和高后果动作。

失败也可能来自三层：**模型**（选错工具、参数错、忽略结果）、**harness**（解析、认证、校验、ID 对不上）、**provider / 工具**（超时、限流、执行错误）。生产评估必须同时看 benchmark 准确率和运维失败率。

### 8.4 同一个模型，错误率差三个数量级

这是全场最震撼的一张图：OpenRouter 的 provider 分析里，**同一个 GLM 5.3**，只换服务商，工具调用错误率从 **15% 到 0.01–0.05%** 不等。

Neubig 让大家猜原因，答案包括：

- **量化等级不同**：FP8 通常比 FP4 少犯工具调用错误，FP4 压得太狠，省钱但更笨；
- **投机解码**：无损投机理论上不改变结果，但有的实现是有损的；
- **约束解码**：有的 provider 用 vLLM / SGLang 并开了 grammar-based decoding，有的完全靠模型自觉；
- **服务稳定性**：provider 本身会抖，超时和失败直接算进错误率。

这条对做产品的人很重要：**「我用的是同一个模型」不等于「我得到的是同一个行为」**。选 provider 时，工具调用错误率应该和价格一起看。

## 九、把这一讲压成五层

Neubig 自己的总结是一个五层结构，我觉得可以直接当检查清单用：

1. **能力层**：工具带来检索、执行、生成、应用动作——这是 Agent 之所以是 Agent 的原因。
2. **机械层**：schema 进 prompt，模型按自己的协议吐调用，harness 校验、派发、按 ID 匹配结果。
3. **约束层**：JSON Schema 与 grammar mask 保证「形式合法」，不保证语义正确。
4. **接口层**：直接 REST 与 MCP 是两种暴露能力、管理凭证的方式。
5. **系统层**：编排依赖与并发，评估选择、参数、结果、成本与运维失败。

## 我的四条 takeaway

1. **工具设计就是接口设计。** 窄接口、强类型、清晰描述，比「给模型一堆万能函数」可靠得多；`finish` 这类控制动作要和外部动作分开。
2. **代码工具是上限最高的选项，也是风险最高的选项。** CodeAct 的成功率和轮数优势很实在，但沙箱、依赖供应链、资源限制一个都不能少。
3. **协议细节决定稳定性。** chat template、模型私有格式、call ID 匹配、缺失结果的处理，这些「不性感」的地方是 Agent 崩溃的高发区。
4. **「同一个模型」可能不是同一个模型。** 量化、投机解码、约束解码、服务稳定性都会改变工具调用行为，选型时要按 provider 实测。

## 延伸阅读

- [What Are Tools Anyway?（Wang et al., COLM 2024）](https://arxiv.org/abs/2403.15452)：工具的分类学与收益框架
- [CodeAct（Wang et al., ICML 2024）](https://arxiv.org/abs/2402.01030)：用可执行代码统一工具调用
- [XGrammar（Dong et al., MLSys 2025）](https://arxiv.org/abs/2411.15100)：约束解码的工程实现
- [Berkeley Function-Calling Leaderboard V4](https://gorilla.cs.berkeley.edu/leaderboard.html)：工具调用能力排行榜
- [MCP 规范](https://modelcontextprotocol.io/specification/draft/server/tools)｜[FastMCP OpenAPI 集成](https://gofastmcp.com/integrations/openapi)｜[OpenRouter Provider Analytics](https://openrouter.ai/)
- [课程幻灯片 lecture-02-tool-use.pdf](https://www.cmu-agents.com/slides/lecture-02-tool-use.pdf)｜[本讲视频](https://www.youtube.com/watch?v=jXChFB4JSyw&list=PLSN0qpDfUvTM&index=2)
