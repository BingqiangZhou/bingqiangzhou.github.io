---
title: "AI 编程订阅套餐对比网站盘点与套餐用量横评"
published: 2026-12-04
description: 盘点可以查询 AI 编程订阅套餐价格与用量的对比网站和官方数据源，科普各家额度口径，用统一口径复算 OpenCode Go、GLM、MiniMax、Kimi、DeepSeek 及云厂商、海外会员的真实可用量与每元单价，并给出按用量选档与省钱技巧。
category: 工具评测
tags: [效率工具, AI编程, OpenCode, DeepSeek, GLM]
---

> 把「月费」换算成「每百万 token 多少钱」，才看得清 AI 编程套餐的真实性价比 | 2026 年 12 月

---

## 一、去哪查编程套餐的价格与用量

AI 编程订阅（Coding Plan / Token Plan）各家计量口径完全不同：有的按请求次数、有的按积分、有的按美元额度、有的按 token，5 小时窗口、周窗口、月窗口的规则也各不相同。逐个翻官网很费时间，下面这些站点已经把主流套餐汇总到了一起。

| 站点 | 特点 | 覆盖范围 |
| --- | --- | --- |
| [codingplan.fyi](https://www.codingplan.fyi/) | 平台评分 + 套餐表 + 模型价格与额度表，带更新日志和月度横评文章，口径最细 | 53 个平台、204 个模型 |
| [wmpeng.github.io/codingplan](https://wmpeng.github.io/codingplan/) | 上一条的 GitHub Pages 版（同源数据），有平台详情页、套餐对比页 | 同上 |
| [i100.work](https://www.i100.work/) | 套餐价格表最全：首月 / 包月 / 包季 / 包年 + 5 小时 / 周 / 月请求数 | 109 档套餐 |
| [coding.mcppla.net](https://coding.mcppla.net/) | 国内 Coding Plan 性价比排行，标注计费单位（积分 / 请求 / Token） | 24 家平台 |
| [codingplan.org](https://codingplan.org/) | 平台横评 + 博客（最便宜套餐、单位成本分析） | 9 家平台 |
| [coding-plan.org](https://coding-plan.org/) | Coding / Token / Agent Plan 三类并排对比 | 11 家平台 |
| [agent-plan.cn](https://agent-plan.cn/codingplan) | 概念科普 + 排行 + 用量计算器，提醒跨厂商口径不可直接比 | 国内主流 |
| [codingplan.vwuxi.cn](https://codingplan.vwuxi.cn/) | Coding Plan 与 Token Plan 分开横评 | 11 大平台 |
| [tokenplan.vip](https://tokenplan.vip/) / [tokenplan.toolsetlink.com](https://tokenplan.toolsetlink.com/) | 偏 Token Plan 侧的充值、优惠、入口汇总 | 国内主流 |
| [guoneiapi.com](https://guoneiapi.com/guides/coding-plan-compare/) | 文字版对比指南，把额度规则讲得比较清楚 | GLM / Kimi / 火山 / 百炼 |
| [jia.je 知识库](https://jia.je/kb/software/coding_plan.html) | 个人知识库整理，模型 ID、档位门槛、接入点写得很细 | Kimi / MiniMax / 智谱 / 云厂商 |
| [julien.cloud/opencode-go-models](https://julien.cloud/opencode-go-models/) | 专门盯 OpenCode Go 的模型清单与价值排行 | OpenCode Go |

这类站点大多由个人维护，数据靠抓官网加社区实测，更新频率和口径差异很大，建议交叉核对。真正权威的还是官方页面：

- [OpenCode Go 控制台](https://opencode.ai/console/go)：每个模型的月美元额度与 5 小时请求估算；
- [GLM Coding Plan 文档](https://docs.bigmodel.cn/cn/coding-plan/overview)：积分抵扣系数，以及不同缓存命中率下的可用额度参考；
- [MiniMax Token Plan](https://platform.minimaxi.com/subscribe/token-plan)：各档月度 token 参考；
- [Kimi 会员价格](https://www.kimi.com/help/membership/membership-pricing) 与 [Kimi Code 会员权益](https://www.kimi.com/code/docs/kimi-code/membership.html)；
- [DeepSeek 定价页](https://api-docs.deepseek.com/quick_start/pricing/)。

---

## 二、为什么不能只看月费

用 Claude Code、Codex、OpenCode 这类工具写代码时，请求结构和聊天完全不同：

- 输入大头是上下文（系统提示、目录树、历史对话、已打开文件），会在多轮交互里反复发送；
- 输出占比极低，一轮往往只有几十到几百行 diff，占比常在 0.5% 左右；
- Prompt Cache 命中率极高，连续改一个项目时通常在 90%～99%。

于是套餐的计费口径直接决定了真实可用量：

- **按官方 API 价折算扣减（积分制 / 美元额度制）**：缓存命中按低价计，真实可用量极高；
- **按全量 token 计数（Token 制）**：读缓存也按 100% 扣月额度。

掘金上的一篇实测（49 家平台 137 档套餐，2026-11-23 数据）给出的极端案例是：百度千帆 Token Plan Lite 同样是 ¥39，Token 制只能跑 0.42 亿 token（等值官方按量价 ¥7.1），积分制能跑 6.84 亿 token（等值 ¥115），**相差约 16 倍**。

所以更有意义的指标是「每百万 token 多少钱」。本文统一采用的口径：缓存命中率 98%、输出占比 0.5%、汇率 1 USD ≈ 6.7 CNY、每月按 4.2 周。混合单价公式（每百万 token）：

```
混合价 = 0.995 × 98% × 缓存读价 + 0.995 × 2% × 输入价 + 0.5% × 输出价
```

套餐每月可用 token = 月额度 ÷ 混合价；每元可用 = 每月可用 token ÷ 月费。下面的表格都按这个公式复算，数字是「额度用满」的理想值。

### 2.1 怎么读各家的额度口径

各家套餐的「额度」根本不是同一种东西，直接比数字毫无意义：

| 口径 | 怎么扣 | 代表平台 | 换算要点 |
| --- | --- | --- | --- |
| 美元额度制 | 按模型的 token 单价扣美元额度 | OpenCode Go、Command Code | 额度 ÷ 混合单价 = 可用 token，缓存命中按缓存价扣，最透明 |
| 积分制 | 按模型抵扣系数把 token 折成积分 | GLM、阿里百炼、百度千帆、讯飞等 | 关键是「缓存命中系数」是否远低于输入系数 |
| Token 制 | 直接扣 token 月额度 | 部分云厂商 Token Plan | 读缓存也按 100% 扣，缓存命中率高时最吃亏 |
| 请求次数 | 按对话轮次或模型调用次数扣 | 火山方舟 Coding Plan、优云智算等 | 1 次用户侧请求约等于 15～20 次 API 请求，跨平台比较前要先对齐 |
| 模型系数 / 倍率 | 按模型系数折算成统一单位 | 方舟 Agent Plan（AFP）、TRAE 等 | 同一档套餐下换模型，可用额度会变 |

以 GLM 为例，官方给的积分公式是：

```
积分数 =（输入 Token × Input 系数 + 缓存命中 Token × Cached Input 系数 + 输出 Token × Output 系数）÷ 10000
```

| 模型 | Input 系数 | Cached Input 系数 | Output 系数 |
| --- | --- | --- | --- |
| GLM-5.4 | 4.6 | 1.1 | 16 |
| GLM-5.3 | 6.9 | 1.7 | 24 |
| GLM-5.3-Flash | 2.3（活动期 1.15） | 0.56（活动期 0.28） | 8（活动期 4） |

可以看到缓存命中系数只有输入系数的 1/4 左右——这就是「缓存打折」套餐在写代码场景下特别划算的原因。

---

## 三、当前主流套餐用量对比（2026 年 12 月）

### 3.1 官方口径一览

| 平台 / 套餐 | 月费 | 计量口径 | 窗口限制 | 主力模型 |
| --- | --- | --- | --- | --- |
| OpenCode Go | \$10（≈¥67） | 每模型美元额度 | 5 小时 = 月额度 20%，周 = 50% | GLM-5.3 / 5.3-Flash、Kimi K3.1 Pro / K3、DeepSeek V4.1 Flash / V4 Pro、MiniMax M3 / M3.1 Flash、MiMo、Hy4 等 30 余款 |
| OpenCode Go Plus | \$40（≈¥268） | 同上，额度更高（各模型倍数不同） | 同上 | 同上 |
| GLM Coding Plan Lite / Pro / Max | ¥118 / ¥538 / ¥1078（包季 8 折、包年 7 折） | 积分制，按模型抵扣系数扣减 | 5 小时 2,000 / 12,000 / 28,000 积分；每周 10,000 / 60,000 / 140,000 积分 | GLM-5.4、GLM-5.3、GLM-5.3-Flash |
| MiniMax Token Plan Plus / Max / Ultra | ¥49 / ¥119 / ¥469 | token 共享额度（文本 / 图像 / 语音） | 5 小时固定窗口 + 周窗口 | M3、M2.7、图像、语音（Hailuo 视频 Max 起） |
| Kimi 会员 Go / Plus / Pro / Max / Ultra | ¥49 / ¥99 / ¥199 / ¥699 / ¥1399（年付折合 ¥39 / ¥79 / ¥159 / ¥559 / ¥1119） | 月度共享额度池，官方不公布 token 数 | 新套餐：仅 5 小时滚动窗口，取消周限额；老套餐（Andante / Moderato / Allegretto / Allegro）保留周限额 | Plus 起可用 Kimi Code；K3.1 Pro、K3 需 Plus 及以上，1M 上下文与高速版需 Pro 及以上 |
| DeepSeek API（按量） | 用多少付多少 | token 计价，峰谷两档 | 并发 2,500 / 500 | deepseek-flash（V4.1 Flash）、deepseek-v4-pro |
| MiMo Token Plan | ¥39 起 | 积分制 | — | MiMo 系列 |

几个容易踩坑的规则：

- **GLM 非高峰 5 折**：高峰时段为周一至周五 14:00～18:00（UTC+8），其余时间按基础积分的 50% 抵扣；2026-11-24 至 12-24 调 GLM-5.3-Flash 额外再按 50% 结算，相当于额度翻倍。
- **OpenCode Go 的额度是「按模型」的**：同一档订阅下，GLM-5.3 的 Go 月额度是 \$200，Kimi K3.1 Pro 是 \$60，DeepSeek V4.1 Flash 是 \$100，不能相加。
- **Kimi 的月额度池是共享的**：Kimi Code 用超会影响网页端其他功能；额度用尽可开「加油包」按近似官方 API 价继续用。
- **5 小时窗口不等于每天上限**：它是任意连续 5 小时窗口内的最大额度，不能线性折算成天。

### 3.2 归一化对比：每元能买到多少 token

**OpenCode Go（\$10 ≈ ¥67）/ Go Plus（\$40 ≈ ¥268）**

| 模型 | 混合单价（\$/M） | Go 月额度 | Go 每月可用 | Go 每元可用 | Go Plus 月额度 | Go Plus 每月可用 |
| --- | --- | --- | --- | --- | --- | --- |
| Hy4-Flash | 0.0059 | \$100 | 169.8 亿 | 2.53 亿 | \$400 | 679.3 亿 |
| MiMo-V2.6-Flash | 0.0069 | \$60 | 86.8 亿 | 1.29 亿 | \$120 | 173.5 亿 |
| DeepSeek V4.1 Flash（谷） | 0.0089 | \$100 | 112.2 亿 | 1.68 亿 | \$200 | 224.5 亿 |
| DeepSeek V4.1 Flash（峰） | 0.0178 | \$100 | 56.1 亿 | 0.84 亿 | \$200 | 112.2 亿 |
| Hy3 | 0.0398 | \$60 | 15.1 亿 | 0.22 亿 | \$240 | 60.3 亿 |
| GLM-5.3-Flash | 0.0347 | \$60 | 17.3 亿 | 0.26 亿 | \$180 | 51.8 亿 |
| MiniMax M3.1 Flash | 0.0206 | \$20 | 9.7 亿 | 0.14 亿 | \$80 | 38.8 亿 |
| MiMo-V2.6-Pro | 0.0165 | \$15 | 9.1 亿 | 0.14 亿 | \$60 | 36.3 亿 |
| Hy4 | 0.0701 | \$60 | 8.6 亿 | 0.13 亿 | \$240 | 34.3 亿 |
| GLM-5.3 | 0.3034 | \$200 | 6.6 亿 | 0.098 亿 | \$400 | 13.2 亿 |
| DeepSeek V4 Pro（谷） | 0.0445 | \$15 | 3.4 亿 | 0.05 亿 | \$60 | 13.5 亿 |
| Kimi K3.1 Pro | 0.2848 | \$60 | 2.1 亿 | 0.031 亿 | \$120 | 4.2 亿 |
| Kimi K3 | 0.4272 | \$15 | 0.35 亿 | 0.005 亿 | \$60 | 1.4 亿 |

> DeepSeek 的峰谷按 UTC 01:00–04:00、06:00–10:00（周一至周五）划分，其余时间为谷时；实际可用量取决于你的用量落在峰时还是谷时。

**GLM Coding Plan（官方 98% 缓存命中率的周额度 × 4.2 周）**

| 套餐 | 月费 | GLM-5.4 | GLM-5.3 | GLM-5.3-Flash |
| --- | --- | --- | --- | --- |
| Lite | ¥118 | 3.3～6.6 亿 | 2.2～4.4 亿 | 6.6～13.3 亿（活动期翻倍） |
| Pro | ¥538 | 19.7～39.5 亿 | 13.1～26.3 亿 | 39.9～79.8 亿（活动期翻倍） |
| Max | ¥1078 | 46.1～92.2 亿 | 30.7～61.4 亿 | 93.1～186.2 亿（活动期翻倍） |

> 区间下限 = 全部落在高峰时段（1 倍积分），上限 = 全部落在非高峰（0.5 倍积分）。GLM-5.3-Flash 在 2026-12-24 前还能再翻一倍。

**MiniMax Token Plan（官方 M3 用量参考）**

| 套餐 | 月费 | 每月 M3 用量 | 每元可用 |
| --- | --- | --- | --- |
| Plus | ¥49 | 约 6 亿+ | 约 0.12 亿 |
| Max | ¥119 | 约 18 亿+ | 约 0.15 亿 |
| Ultra | ¥469 | 约 71 亿+ | 约 0.15 亿 |

**按量 API：100 元能买多少 token（同样口径）**

| 模型 | 输入 / 输出 / 缓存读（每百万 token） | 混合单价 | 100 元可用 |
| --- | --- | --- | --- |
| DeepSeek V4.1 Flash（谷） | \$0.15 / \$0.60 / \$0.003 | ¥0.060 | 16.8 亿 |
| DeepSeek V4.1 Flash（峰） | \$0.30 / \$1.20 / \$0.006 | ¥0.119 | 8.4 亿 |
| DeepSeek V4 Pro（谷） | \$0.66 / \$1.98 / \$0.022 | ¥0.298 | 3.4 亿 |
| MiniMax M4 | ¥5 / ¥20 / ¥0.3 | ¥0.492 | 2.0 亿 |
| Kimi K3.1 Pro | ¥13 / ¥68 / ¥1.3 | ¥1.866 | 0.54 亿 |
| GLM-5.3（OpenCode 目录价） | \$1.40 / \$4.40 / \$0.26 | ¥2.033 | 0.49 亿 |

**Kimi 会员**：官方只给「5 小时滚动窗口 + 月度共享额度池」，不公布 token 数。第三方估算的口径下，¥699 档跑 K3.1 Pro 约 34.5 亿 / 月（每元约 493 万 token）、跑 K3 约 29.5 亿 / 月——数量级明显低于同价位的 GLM Pro（¥538，GLM-5.3 每月 13～26 亿、Flash 40～80 亿），但 Kimi 的额度池是全功能共享的，不能只看编程这一项。

---

### 3.3 国内云厂商 Token Plan 入门价一览

除了模型原厂，国内外云厂商也都在卖编程套餐，特点是「一家聚合多家的模型」，入门价普遍很低，但要注意计费口径（数据整理自 coding.mcppla.net，更新于 2026-11-27；火山方舟 Coding Plan 价格取自官方文档）。

| 平台 | 入门价 | 计费单位 | 5 小时限额 | 每月限额 |
| --- | --- | --- | --- | --- |
| 百度千帆 Token Plan | ¥9.9（首月 ¥4.9） | 积分制 | — | 1,400 积分 |
| 联通云元景 Token Plan | ¥15 | Token 计费 | — | 6M token |
| 腾讯云 Hy Token Plan | ¥28 | 积分制 | — | 560 积分 |
| 阿里云百炼 Token Plan | ¥39（首月 ¥19.5） | 积分制 | — | 20,000 积分 |
| 小米 MiMo Token Plan | ¥39（首月 ¥34.3） | 积分制 | — | 4.1B 积分 |
| 火山方舟 Coding Plan | ¥40 | API 请求 | 约 1,200 次 | 18,000 次 |
| 火山方舟 Agent Plan | ¥40（首两月 ¥9.9） | 积分制（AFP） | 2,000 AFP | 20,000 AFP |
| 无问芯穹 Infini Coding Plan | ¥40（首月 ¥19.9） | API 请求 | 1,000 次 | 12,000 次 |
| 天翼云 Coding Plan | ¥40 | 请求次数 | 约 1,200 次 | 18,000 次 |
| 优云智算 Agent Plan | ¥49 | 请求次数 | 约 300 次 | 约 1,900 次 |
| 京东云 Token Plan | ¥69（首月 ¥55.2） | 积分制 | — | 17,250 Credits |
| 阶跃星辰 Step Plan | ¥99 | 积分制 | — | 1,600M 积分 |
| 科大讯飞 Astron Token Plan | ¥200（首月 ¥160） | 积分制 | 无限制 | 20,000 积分 |

云厂商套餐的两个常见陷阱：**一是缓存全量扣**，火山方舟 Coding Plan / Agent Plan、华为云、京东云的部分套餐读缓存不打折，95% 缓存场景下实际可用量会缩水好几倍；**二是限定用途**，例如阿里百炼 Token Plan 明确写了只能用于交互式编程工具，不能接自有脚本批量跑任务。

### 3.4 海外原厂会员与 IDE 会员

如果主力需求是 Claude、GPT、Gemini 这类海外旗舰模型，可以参考掘金那篇实测的折算结果（口径为 95% 缓存命中率、0.5% 输出占比，与本文 98% 略有差异；数据日期 2026-11-23）。

| 平台 / 档位 | 月费（折人民币） | 代表模型 | 95% 缓存月可用 | 等值官方按量价（倍数） |
| --- | --- | --- | --- | --- |
| Claude Pro | \$20（≈¥134） | Claude Opus 5.5 | 25.5 亿 | ¥8,019（60.0×） |
| Claude Max | \$100（≈¥668） | Claude Opus 5.5 | 92.7 亿 | ¥29,109（43.6×） |
| ChatGPT Plus | \$20（≈¥134） | GPT-6 Astra | 1.4 亿 | ¥1,562（11.7×） |
| ChatGPT Pro | \$100（≈¥668） | GPT-6 Astra | 16.5 亿 | ¥18,235（27.3×） |
| Google AI Pro | \$19.99（≈¥134） | Gemini 4 Neon | 4.5 亿 | ¥1,058（7.9×） |
| GitHub Copilot Pro | \$10（≈¥67） | Claude Sonnet 5.5 | 0.64 亿 | ¥100（1.5×） |
| GitHub Copilot Pro+ | \$39（≈¥261） | Claude Fable 5.2 | 0.93 亿 | ¥468（1.8×） |
| Cursor Ultra | \$200（≈¥1,336） | Claude Opus 5.5 | 7.5 亿 | ¥2,359（1.8×） |

两条规律很清晰：**原厂会员的折算倍数远高于第三方 IDE**（Claude Pro 能到 60×，Copilot、Cursor 只有 1×～2×）；代价是原厂会员都有 5 小时 / 每周滚动窗口限流，不适合一次性跑大批量自动化脚本，而且需要境外网络与外币支付。

---

## 四、套餐能用在哪：客户端兼容性

买之前先确认你常用的工具在不在白名单里——多数套餐只允许在官方支持的客户端中使用，自建服务或脚本批量调用可能被判定为滥用。

| 套餐 | 可用客户端 | 备注 |
| --- | --- | --- |
| GLM Coding Plan | ZCode、Claude Code、Codex、OpenCode、Cline、Kilo Code、Cursor、Qoder、WorkBuddy、CodeBuddy、TraeWork、千问办公、AutoClaw 等 20+ | 只在官方支持的工具里才扣套餐额度；OpenClaw 走次级调度，高负载会被排队限流 |
| OpenCode Go | OpenCode、Claude Code、Codex、Pi、Hermes、ZCode、Kilo Code CLI 等 | 要求客户端带稳定的 session 标识（`x-opencode-session`），部分老版本客户端会被降级；DeepSeek、Muse 系列需在隐私设置里放开区域 |
| MiniMax Token Plan | MiniMax Code 桌面端 / 网页版、OpenClaw、Claude Code、Cline 等任意 OpenAI 兼容工具 | 拿到 sk-cp Key 即可自由接入，10+ 工具已适配 |
| Kimi Code | Kimi Code CLI、VS Code 扩展、桌面端、第三方工具 | 所有登录设备与 API Key 共享同一配额；超 30 天不活跃的设备会自动解绑 |
| 云厂商 Token Plan | 各自支持的 IDE / CLI，需查文档 | 部分平台只支持指定工具，接自建服务有风控风险 |

---

## 五、按月用量反推该买哪档

先估一下自己的月消耗（用几天就能从各控制台的用量统计里看出来），再对照下表。成本按本文口径估算。

| 每月 token 消耗 | 主力模型是低价 Flash 类 | 主力模型是旗舰（GLM-5.3 / K3.1 Pro 等） |
| --- | --- | --- |
| 1 亿以内 | 按量最省：DeepSeek V4.1 Flash 谷时约 ¥6 / 亿，峰时约 ¥12 / 亿 | 按量也够：GLM-5.3 约 ¥20 / 亿（按 OpenCode 目录价折算），不必订阅 |
| 1～10 亿 | OpenCode Go ¥67（Flash 类模型可跑 17～170 亿）；或按量谷时 ¥60～¥600 | OpenCode Go ¥67（GLM-5.3 约 6.6 亿、Kimi K3.1 Pro 约 2.1 亿）；不够再叠 Go Plus ¥268 |
| 10～50 亿 | OpenCode Go ¥67 仍绰绰有余（Hy4-Flash 169 亿、DeepSeek Flash 56～112 亿） | GLM Pro ¥538（GLM-5.3 13～26 亿、GLM-5.4 20～40 亿、Flash 40～80 亿）或 Go Plus ¥268（GLM-5.3 约 13 亿） |
| 50 亿以上 | OpenCode Go / Go Plus + 按量谷时兜底 | GLM Max ¥1078（GLM-5.3 31～61 亿、Flash 93～186 亿），或拆成多个套餐并行 |

结论是：**用量小的时候按量最划算，用量大且模型便宜时 OpenCode Go 几乎无可替代，只有在必须用旗舰模型且要官方稳定性时才值得上 GLM Pro / Max。**

---

## 六、省钱技巧与常见误区

省钱技巧：

- **把重活挪到低价时段**：DeepSeek 谷时半价、GLM 非高峰 5 折、阿里百炼夜间 4～5 折、百度千帆夜间折扣，批量任务排到晚上跑能省一半。
- **善用首月 / 邀请优惠**：百炼首月 ¥19.5、方舟 Agent Plan 首两月 ¥9.9 / ¥49.9（活动已延长至 2027-03-31）、千帆首月 ¥4.9、无问芯穹首月 ¥19.9，适合低成本试错。
- **提高缓存命中率**：保持上下文前缀稳定（固定系统提示、少改目录结构、避免频繁切换会话），命中率从 70% 提到 95%，账单可能直接砍半。
- **组合使用**：日常用低价订阅跑量，突发批量任务用按量 API 兜底，避免为了峰值买高档套餐。

常见误区：

- **「缓存不打折 = 不划算」**：不一定。如果套餐总额度给得足够大，绝对折算倍数依然可观，关键看额度大小和缓存规则两个变量。
- **只看首月价**：首月半价、签到积分适合尝鲜，长期成本要看次月恢复后的原价额度。
- **把 5 小时窗口当成日上限**：它是滚动窗口，凌晨跑满 20% 额度后，接下来 5 小时就只剩窗口内剩余部分，不能线性折算。
- **忽略模型系数**：同一档套餐下换模型，可用额度会变（方舟按模型系数扣减、OpenCode Go 按模型给不同美元额度），别按「套餐总额度」规划用量。

---

## 七、结论与选型建议

1. **想要「量大管饱」**：OpenCode Go 是目前单位成本最低的入口。\$10 换到 \$60～\$200 的模型额度，跑 Hy4-Flash、MiMo-V2.6-Flash、DeepSeek V4.1 Flash 这类低价模型时，每元能买到 1～2.5 亿 token；跑旗舰的 GLM-5.3 也有 \$200 月额度（相当于订阅价的 20 倍），比 GLM 官方 Pro ¥538 便宜得多。代价是要用美元结算，且额度按模型分别计算。
2. **想要「旗舰模型 + 官方稳定性」**：GLM Coding Plan Pro 的 GLM-5.4 每月 20～40 亿 token，非高峰 5 折 + Flash 活动翻倍后实际更宽裕，还支持 20+ 编程工具；缺点是 5 小时积分窗口较紧，自动化批量任务容易被限。
3. **MiniMax 适合多模态**：Plus ¥49 就有约 6 亿 M3 用量，Max / Ultra 性价比基本持平；新发布的 M4（2.74 万亿参数、1M 上下文）API 定价只有 ¥5 / ¥20 / ¥0.3 每百万 token，是旗舰模型里最便宜的一档。
4. **按量兜底看 DeepSeek**：谷时价格是峰时的一半，V4.1 Flash 谷时 100 元能跑 16.8 亿 token，比绝大多数订阅套餐的「每元可用」都高——如果用量不大、又能把重活安排在谷时，按量反而更省。
5. **Kimi 的定位是「全家桶」**：Plus 起才能用 Kimi Code，新套餐取消了周限额但保留 5 小时窗口，额度池与网页端共享；纯编程性价比不如上面几家。

一句话总结：**先量自己的月消耗和缓存命中率，再看「每元可用 token」，最后才比月费**——顺序反了就容易为用不到的额度付费。

---

## 八、数据说明与参考链接

数据说明：

- 本文数据截至 **2026-12-04**，套餐价格与额度调整频繁，购买前请以各家官网为准；
- 归一化表格按缓存命中率 98%、输出占比 0.5%、汇率 6.7、每月 4.2 周估算，且假设额度用满；实际可用量受缓存命中率、峰谷时段占比、窗口限流影响；
- 近期变动提醒：GLM-5.3-Flash 额度翻倍活动到 2026-12-24；MiniMax M4 于 2026-12-03 发布；Kimi 会员在 2026 年 10 月改名为 Go / Plus / Pro / Max / Ultra；火山方舟 Agent Plan 首两月优惠延长至 2027-03-31。

参考链接：

- [OpenCode Go 控制台额度表](https://opencode.ai/console/go)
- [OpenCode Go 文档（额度规则与模型价格）](https://opencode.ai/v2/docs/console/go/)
- [GLM Coding Plan 套餐概览](https://docs.bigmodel.cn/cn/coding-plan/overview)
- [MiniMax Token Plan](https://platform.minimaxi.com/subscribe/token-plan)
- [Kimi 会员价格](https://www.kimi.com/help/membership/membership-pricing)
- [Kimi Code 会员权益](https://www.kimi.com/code/docs/kimi-code/membership.html)
- [DeepSeek 模型与定价](https://api-docs.deepseek.com/quick_start/pricing/)
- [写代码用 AI 编程套餐，为什么同价能差 16 倍？（掘金）](https://aicoding.juejin.cn/post/7711653953046315058)
