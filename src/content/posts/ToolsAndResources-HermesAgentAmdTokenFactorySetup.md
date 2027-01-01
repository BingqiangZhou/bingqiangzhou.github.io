---
title: AMD Token Factory 接入 Hermes：获取 API Key 与避坑配置
published: 2027-01-01
description: 继 Agnes 与 NVIDIA NIM 之后，实测把免费的 AMD 中国站 Radeon Token Factory（含 DeepSeek-V4.1-Flash）接入 Hermes：注册即得 rc- API Key（附首兑积分提示的备用解锁法）、新用户两周活动期与 4 RPM 基础限速规则及降级链配置。
category: 工具评测
tags: [效率工具, Agent, Hermes, AMD, Token Factory]
toc: true
abbrlink: hermes-amd-token-factory-setup
---

> 这是「免费模型后端接力」第三篇，前作是 [Hermes 接入 Agnes](/posts/hermes-agent-agnes-setup/) 和 [Hermes 接入 NVIDIA NIM](/posts/hermes-agent-nvidia-nim-setup/)（基础配置见 [Hermes 配置笔记](/posts/toolsandresources-hermesagentconfiguration/)）。本文流程已实测跑通；额度与限速规则随官方动态调整，具体数值以你自己账号的 `/v1/usage` 实时返回为准。

## 一、为什么接第三棒：定位与名字防雷

接第三棒的理由很直接：**它免费，而且直接有 DeepSeek-V4.1-Flash 可用**。当前线上托管的是 `1214` build，控制台卡片标题显示为 `DeepSeek-V4.1-Flash-1214`，但 API 调用时 `model` 字段要填的是不带后缀的 `DeepSeek-V4.1-Flash`。

前两篇用下来的感受是：Agnes 虽然免费、响应也快，但 `agnes-3.0-flash` 模型能力不够——跑 Hermes 稍微复杂一点的多轮工具调用或推理任务就有些吃力，所以想换模型能力更强的后端；NVIDIA NIM 则是首 token 经常要等十几秒到几分钟，而且像前作里写的那样，DeepSeek 系模型在 NIM 上架没几天就整体下架了，现在目录里能用的模型也不是 DeepSeek。AMD Radeon Token Factory 正好补上了这个空位——它是跑在 AMD GPU 上的托管免费模型池，兼容 OpenAI `/v1/chat/completions` 与 Anthropic `/v1/messages`，不用自己开 GPU 实例。注册后直接拿 `rc-` Key 就能免费调 1M 上下文、支持图像输入和工具调用的 `DeepSeek-V4.1-Flash`。

四个基本属性先记住：

- 只在中国站：`developer.amd.com.cn` 独占，全球站没有这个免费池，Base URL 为 `https://developer.amd.com.cn/radeon/api/v1`。
- 不开实例、默认不扣云积分：它用独立的每日用量刻度 `pts` 计账；真正的卡点往往是每分钟请求数（RPM）和模型共享并发，而不是每日 pts。
- 非生产服务：官方定位为试用与开发，无 SLA，模型会随时上下线，禁止转售。
- 别搜混名字：Hermes 内置的 `nebius-token-factory`（`NEBIUS_API_KEY`）是海外 Nebius 的同名产品，跟 AMD 无关；AMD 的 Token Factory 在 Hermes 里**没有内置 provider，要走 `custom`**。它也不等于限时活动的「Token Lab」或实例上按小时扣费的模型服务。

![AMD 官方文档中的 Token Factory 控制台演示](/assets/images/2027/20270101/amd-token-factory-console-demo.webp)

*图：官方「操作演示：Token Factory」页动图（密钥已脱敏）。顶部「您的 API 密钥」卡片给 Base URL 与 Key，下方为模型卡片；卡片标题不一定是可调用的模型 ID。*

## 二、获取 API Key：注册进页面就能直接复制

先按我的真实体验纠正一些旧教程和新教程容易带偏的节奏：**我实测注册完之后，进入 Token Factory 页面就直接显示了接口地址和 API 密钥，全程没有遇到「先兑换一次积分」的要求，也没开任何 GPU 实例。** 官方《Token Factory》指南写的「复制 API Key 就能发请求」就是默认流程。

### 2.1 正常流程：三步拿到 Key（大多数人直接这样走）

1. 打开 <https://developer.amd.com.cn/> 注册/登录（手机或邮箱验证码，或魔搭、CSDN、GitHub 授权）。新成员默认会送 100 ADP 开发者积分，但这笔积分放着不用也不影响你拿 Key。
2. 直接打开 Token Factory 页面 <https://developer.amd.com.cn/radeon/tokenfactory>：如果还没登录 Radeon Cloud 控制台，按页面提示点「使用 AMDAI 登录」完成授权即可（登录后开发者账号会自动关联到 Radeon Cloud，头像菜单「设置 → AMDAI 账号」里能看到绑定状态）。
3. 看页面顶部的「您的 API 密钥」卡片：上面直接写着**接口地址**（`https://developer.amd.com.cn/radeon/api/v1`）和 **API 密钥**。密钥默认掩码隐藏，点「显示密钥」查看，或者直接点「复制」——Key 以 `rc-` 开头（`rc-` 加 48 位十六进制），一把 Key 就能调 Token Factory 里的所有模型。

这把 `rc-` Key 只能调 Token Factory 的推理与用量接口，不能用它去开 GPU 实例或登录 JupyterLab（凭证分类见 3.1）。万一以后泄露要换 Key，按官方《认证》页说明：新版界面暂无重生成按钮，需进「设置 → 界面 → 使用经典版」→ `Profile` → `Regenerate Key` 重新生成，旧 Key 随即（约 1 分钟内）失效。

> **如果碰到「审核中」怎么办**：大多数账号注册后直接就能用，少数账号会被要求人工/风控审核——审核期间页面拿不到 Key，调接口会返回 `403` 且 `code: account_not_verified`。这种情况等审核通过即可；着急的话把注册邮箱发到 `member-service@mail.developer.amd.com.cn` 催审，或填反馈表 <https://developer.amd.com.cn/feedbackform>。

### 2.2 备用情况：如果页面提示「先兑换积分再创建密钥」

我这次实测没遇到这一步，但 2026 年 12 月下旬确实有一部分社区新用户被它拦过（例如 `liaoyk` 在 12-25 的账号就需要先兑积分才能看到 Key）。查控制台前端代码（2027-01-01）也能确认原因：这是一个由**服务端按账号下发的条件开关 `keyRedeemRequired`**，不是所有新用户都会触发的统一门槛（很可能与注册渠道、风控策略或灰度批次有关）。

当账号命中这个开关时，原本显示 Key 的卡片会变成一张提示卡，前端中文语言包原文是：

> `key.redeemFirst`：先兑换任意额度的积分，再创建 API 密钥。
> `key.redeemFirstWhy`：为了防止批量注册滥用，第一次创建 API 密钥前需要在“积分与用量”页面成功兑换一次积分，数量不限。已有密钥的用户不受影响。

所以：**如果你的页面已经直接显示了 `rc-` Key，本节直接跳过，一分钱积分都不用花。** 万一你看到的是上面这张提示卡，按下面最省的四步解锁即可——注意「数量不限」意味着兑 **1 个云积分**就算达标，全程不用开实例：

1. 打开兑取算力页 <https://developer.amd.com.cn/points/redeem>，数量填 `1` 点立即兑换。
   - 兑换前看一眼表单当前换算比例：官方文档写 `1:1`（1 开发者积分换 1 小时算力，每天最多兑 20 分），但 12-25 有社区用户反馈公告提 `10:1` 调整、表单仍显示 `1:1`，下单页显示什么就是什么（兑换不可撤销）。
2. 复制整串优惠码：用页面的复制按钮复制那串**很长的随机字符码**。它不是 `DP-` 开头的码，弹窗占位符里的 `RDN-XXXX` 也只是示意格式，完整粘贴即可。
3. 入账到 Radeon Cloud：回控制台右上角账号菜单 → 积分与用量 → 兑换积分，粘贴优惠码点「兑换」（官方注 5 分钟内到账）。这一步不启动 GPU 实例，换到的云积分一分都不会少。
4. 刷新 Token Factory 页面：兑换记录被识别后，`keyRedeemRequired` 限制解除，顶部卡片就会正常显示你的 `rc-` API Key（格式为 `rc-` 加 48 位十六进制），点「复制」即可。

有效期记两个数：**优惠码自兑换起 30 天有效**，**入账后的云积分 90 天有效**——拿到码尽快兑进账户，别囤着。

![Radeon Cloud 积分与用量页](/assets/images/2027/20270101/amd-token-factory-credits-usage.webp)

![兑换积分弹窗](/assets/images/2027/20270101/amd-token-factory-redeem-dialog.webp)

*图：官方「积分」指南页截图（仅遇到积分兑换需求时参考）。注意「积分与用量」页上半部分的开实例积分余额与下半部分的 Token Factory 每日模型用量是两套账，分开展示。*

## 三、额度、限速与凭证：一次把账算清

### 3.1 三本账与四类凭证（报错的一半原因在这里）

![三本账与四类凭证对照图（本文自绘）](/assets/images/2027/20270101/amd-token-factory-ledgers-keys.webp)

看上面的图就够分清，正文只补三条高频踩坑：

- `rc-` Key 只认推理网关 `/radeon/api/v1/...`：平台管理接口（如 `/api/profile/...`）只认浏览器会话 Cookie，给它发 `rc-` 会回 `401 Login required`；管理实例的 CLI 令牌是 `rcc_` 开头，实例模型服务用卡片上的 `sk-` Key，三者互不通用。
- 字段里的 `_usd` 不是美元：`/v1/usage` 的 `daily_cost_limit_usd` 以及报错里的 `maximum $N` 实际单位全是 pts。pts 是计量刻度，不是钱，也不会扣你的云积分余额。
- 两种「积分」别混：ADP 开发者积分只用来换优惠码；Radeon Cloud 云积分用来开 GPU 实例（按小时扣，官方口径约 1 积分/GPU·小时、以实例规格为准）或开启下面的「积分兑换」翻倍档。

### 3.2 三档限速规则：2026-12-21 基础额度 20 → 4 RPM 已生效

老教程写的「基础档 20 RPM」已经过时。控制台 Token Factory 页顶部公告原文：

> 此前公告的基础额度速率调整已于 2026 年 12 月 21 日生效：基础额度（未使用积分兑换且不在新用户活动有效期内的情况）的速率上限（RPM）由每分钟 20 次调整为每分钟 4 次。

注意括号里对**基础额度**的限定：只有**既没开积分兑换、也不在新用户活动期内**，才算基础档、限速 4 RPM。三档速查：

| 档位 | 触发条件 | RPM | 每日 pts | 云积分扣费 |
| --- | --- | --- | --- | --- |
| 基础档 | 未开积分兑换，且不在活动期 | **4**（12-21 起） | 样本见过 1 或 5，随账号/时期变化 | 0 |
| 积分兑换档 | 打开「积分兑换」开关 | **30** | 基础档的 **2 倍** | 每天首次调用扣 **1 个云积分**；不调用不扣 |
| 新用户活动期 | 在两周活动有效期内 | 样本 **60** | 样本 **5**（高于兑换档） | 0（页面提示不用开积分兑换） |

三条补充规则：

- 积分不足不报错：开着积分兑换但云积分不够时，当天自动按基础档走，请求不会被拒绝。
- 每日重置时间：按北京时间每天 00:00 重置（以 `/v1/usage` 的 `daily_reset_at` 为准；早期 11 月曾有过 24h 滚动样本）。
- 别把数值写死：基础档官方注明会随用户量动态调整，写脚本一律以 `/v1/usage` 返回的 `rpm_limit` 和 `daily_cost_limit_usd` 实时值为准。

### 3.3 新用户活动期：两周从什么时候开始算？

新用户活动期约为两周（14 天），从**账号注册 / 开通**起算，**不是从第一次调用模型 API 起算**。

注意事项：

- 按自然时间流逝、不对齐 0 点：注册/开通后不用也在倒数，精确到秒。哪怕一直没调模型，到期照样结束，别注册完搁置太久。
- 活动期内额度更高：公开样本为 60 RPM + 每日 5 pts（高于积分兑换档），页面会提示无需打开积分兑换，期间保持开关关闭即可。
- 截止时间自己查最准：看 `/v1/usage` 返回的 `new_user_campaign_until`（即控制台页面显示的截止时间），到期前最后 3 天页面也会弹倒计时提醒。
- 到期后落到哪：默认掉回基础档（4 RPM + 基础 pts，这是「两周后突然变卡」最常见的原因）；如果到期时已打开积分兑换且云积分充足，则继续按兑换档（30 RPM + 2 倍基础额度）走。

### 3.4 拿到 Key 后：三条命令摸清自己账号

下面命令都在跑 Hermes 的 Linux 服务器 / macOS / WSL 终端里用 bash 执行（Windows 原生 PowerShell 用户建议在 WSL 里执行）：

```bash
export RADEON_API_KEY="rc-你的完整Key"
BASE="https://developer.amd.com.cn/radeon/api/v1"

# 1. 查你这个 Key 可用的模型 ID 与费率（只取 id，别抄卡片标题）
curl -s $BASE/models -H "Authorization: Bearer $RADEON_API_KEY"

# 2. 查你自己的限速档位、剩余 pts 与新用户活动截止时间
curl -s $BASE/usage -H "Authorization: Bearer $RADEON_API_KEY"

# 3. 发一次最小对话测试链路
curl -s $BASE/chat/completions \
  -H "Authorization: Bearer $RADEON_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"DeepSeek-V4.1-Flash","reasoning_effort":"low","max_tokens":500,"messages":[{"role":"user","content":"用一句话介绍你自己"}]}'
```

看返回时记住三点：

- `/v1/usage` 重点看：`rpm_limit`（网关计量层的每分钟请求上限，对应响应头 `X-RateLimit-Limit-User-RPM`）、`daily_cost_limit_usd` / `daily_cost_remaining_usd`（今日 pts 上限/剩余）、`daily_reset_at`（下次重置时间）、`new_user_campaign_until`（活动截止时间）以及 `tf_credits_paid_today`（今天是否为翻倍扣过云积分）。数据与控制台「积分与用量」页一致。
- `model` 只填 `/v1/models` 里的 `id`：`DeepSeek-V4-Flash` 的卡片标题是 `DeepSeek-V4-Flash-0731`，官方明确说不能当模型 ID。`max_tokens` 别给 16/32，思考模型会把预算先花在 `reasoning` 上导致 `content` 为空（给 `500` 或不传）。
- 两个冷知识：`/v1/models` 返回裸 `{ "data": [...] }`（无顶层 `object` 字段，Hermes 只读 `id` 和 `context_length`，不受影响）；`/v1/models/utilization` 返回的 `idle`/`busy`/`full` 负载仅供展示，官方明确说不能用来预测 429。

## 四、给 Hermes 挑模型：只信硬约束，别信卡片标签

先剔除不走对话接口的条目（`dengweimoe` 12-29 实测列表里混了不少）：

- `Qwen3-Embedding-8B`：走向量接口 `/v1/embeddings`，发给对话接口报 `400 embedding_model_not_chat`。
- `OmniVoice`：语音合成，走 `/v1/audio/speech`，按字符计费且仅限非商用，发对话报 `400 tts_model_not_chat`。
- `MinerU2.5-Pro`（OCR 解析）与 `Clef` / `d3` / `d3-flash`（决策分类，走 `/v1/systemone`）：都不是通用聊天模型。

给 Hermes 选主力或 fallback，只从「支持 `/chat/completions` 且支持 `tools`」的模型里挑。只想直接用首选 `DeepSeek-V4.1-Flash` 的读者可以跳过下面这张表（5.2 的配置已经按它的参数配好了），等以后换模型或碰到 400/422 报错再回来查。

特别注意：表里列的全是 AMD Token Factory 这个端点的网关限制，不是模型权重本身的通用限制——换到 NVIDIA NIM 或别家托管的同系模型（比如 fallback 里的 `z-ai/glm-5.3-flash`）时，以对方网关的参数校验为准。下面按各模型官方专页（2027-01-01 核对）整理：

| 模型 `model` ID | 实际窗口 | 图片输入 | `reasoning_effort` 与默认思考 | 角色与特殊限制 | Hermes 定位 |
| --- | --- | --- | --- | --- | --- |
| `DeepSeek-V4.1-Flash` | 1,048,576（1M） | ✅ | 默认关；全 7 档（`none` 到 `max`）都收 | `system` 不限位置条数；`tools` ✅；`experimental` | 综合首选（1M + 视觉 + 工具） |
| `DeepSeek-V4-Flash` | 1,048,576（1M） | ❌ 纯文本 | 默认关；全 7 档 | `system` 不限；`tools` ✅；0.14/0.28 pts/1M | 纯文本首选 |
| `Qwen3.8-Flash-Next` | 262,144 | ❌ 纯文本（卡片 `vision:true` 虚标） | 默认开；`none`/`minimal` 可跳思考，其余档收 | `tools` 与 `response_format` 不可同用（400 `response_format_with_tools`）；输入 ≥128K 限 1 并发 | 费率最省（0.03666/0.07333）、`stable`，但要关视觉 |
| `Qwen4-35B-A3B` | 1,048,576（1M） | ✅ | 默认开；`medium` 映射成 `high`，`none` 关 | `tools` ✅；`response_format` 只支持 `json_object` | 视觉备选，交互建议配 `low` 避免 `medium` 变 `high` |
| `GLM-5.3-Flash` | 262,144（权重 1M 被服务端限在 256K） | ❌ 纯文本（发图 400 报误导性路径错误） | 思考关不掉；只收 `low`/`medium`/`high`，其他值 422 | 不能发 `developer` 角色（422） | 参数黑名单多，Hermes 里必须配 `reasoning_overrides` |
| `Hy4.1-flash` | 1,048,320 | ✅ | 默认开；收 `none`/`medium` 及以上，传 `low`/`minimal` 报 400 | `tool_choice: "required"` 不强制调工具 | 视觉备选；2026-12-24 起取代旧 `Hy4-flash` |
| `Qwen3.8-27B` | 262,144 | ✅ | 默认落 `xhigh`；收 `none`/`low`/`medium`/`xhigh`，`high` 报 400 | `system` 最多 1 条且最前；角色必须 `system`（否则 400） | 不建议当 Hermes 主力 |

表外补充两点就够：一是 MiniCPM 系、`Gemma-4-31B-IT`、`ROCm-Handbook-27B` 等对 `system` 条数或角色更敏感，且小参数模型跑复杂工具链偏吃力，新手不用优先考虑；二是 `medium` 是唯一在全部上表模型里都不报错的思考档位，而 `none` 在 GLM（422）和混元上会直接报错——这一点决定了下面的 Hermes 配置写法。

## 五、接入 Hermes：一份配置搞定主力与 Fallback

先确认版本别太旧：`hermes --version`，必要时 `hermes update`。

下面配置分两步走：**先把 AMD 的 Key 手动写进 `.env`（5.1），然后合并配置（5.2）——合并有两条路，二选一即可，不用都做**：要么把整段 YAML 发给 Hermes 让它自己合并（省事路线 A），要么自己手动合并进 `config.yaml`（手动路线 B）。两条路做完，都在会话里输入 `/new` 开个新会话即可生效。

### 5.1 第一步：把 AMD 的 Key 写进 `.env`

在终端执行：

```bash
hermes config set RADEON_API_KEY rc-你的完整Key
```

全大写 `UPPER_SNAKE` 形式的变量名会被 Hermes 自动写进 `~/.hermes/.env`（Windows 为 `%USERPROFILE%\.hermes\.env`），不会把明文落进 `config.yaml`。你也可以直接打开 `.env` 手动加一行 `RADEON_API_KEY=...`（Linux/macOS 建议 `chmod 600`）。如果你用了多 Profile（`hermes -p xxx`），Key 要写进对应 profile 自己的 `.env` 里。

> **能不能直接把 Key 发给 Hermes，让它连 Key 带配置一起写？** 能，它确实做得到；但出于 Key 安全考虑，还是手动把 Key 写进 `.env` 更好一点：明文 Key 一旦发进聊天窗口，就会进入模型上下文并留在会话记录里（如果当前会话用的还是别家网关的模型，Key 还会经过那家厂商的服务器）。手动在终端写 Key 就没有这层暴露。所以推荐的分工是：Key 手动落盘，其余配置交给 Hermes 改。

### 5.2 第二步：合并配置（路线 A 与路线 B 二选一）

下面这一段完整 YAML 对应我当前的方案：**AMD（`DeepSeek-V4.1-Flash`）当主力，NVIDIA 第一 fallback、Agnes 第二 fallback**（按模型能力强弱排——NIM 虽然首 token 慢，但能力比现在的 `agnes-3.0-flash` 更能扛复杂任务）。

`providers` 里三家都声明好不代表平时会调用它们：只有主力会跑日常请求，fallback 平时零请求、零消耗。

```yaml
model:
  provider: custom:amd
  default: DeepSeek-V4.1-Flash
  # 这里不要写死 context_length / supports_vision，也不要残留 base_url / api_key（原因见 5.3）

providers:
  amd:
    api: https://developer.amd.com.cn/radeon/api/v1
    key_env: RADEON_API_KEY
    transport: chat_completions
    default_model: DeepSeek-V4.1-Flash
    models:
      DeepSeek-V4.1-Flash:
        context_length: 1048576
        supports_vision: true
      DeepSeek-V4-Flash:
        context_length: 1048576
        supports_vision: false
      Qwen3.8-Flash-Next:
        context_length: 262144
        supports_vision: false
      Qwen4-35B-A3B:
        context_length: 1048576
        supports_vision: true
      GLM-5.3-Flash:
        context_length: 262144
        supports_vision: false
      Hy4.1-flash:
        context_length: 1048320
        supports_vision: true
      Qwen3.8-27B:
        context_length: 262144
        supports_vision: true
  agnes:
    api: https://apihub.agnes-ai.com/v1   # 国际站；国内站改 https://api.agnes-ai.cn/v1，必须与 Agnes Key 所属站一致
    key_env: AGNES_API_KEY
    transport: chat_completions
    default_model: agnes-3.0-flash
    models:
      agnes-3.0-flash:
        context_length: 524288
  nvidia:
    api: https://integrate.api.nvidia.com/v1
    key_env: NVIDIA_API_KEY
    transport: chat_completions
    default_model: z-ai/glm-5.3-flash     # 以 nvidia /v1/models 当前返回的模型 ID 为准
    models:
      z-ai/glm-5.3-flash:
        context_length: 1048576

agent:
  reasoning_effort: medium         # 全局兜底：AMD 各模型都接受 medium
  reasoning_overrides:             # 注意：这段用 YAML 写，不要走 config set 点路径（模型名带小数点）
    DeepSeek-V4.1-Flash: none      # DeepSeek 官方默认不思考，改 none 恢复直答；想轻度思考改 low
    DeepSeek-V4-Flash: none
    Qwen3.8-Flash-Next: none
    Qwen4-35B-A3B: low             # medium 在 Qwen4 上会被映射成 high
    GLM-5.3-Flash: low             # GLM 只收 low / medium / high，绝不能给 none
    Hy4.1-flash: medium            # 混元不收 low / minimal

fallback_providers:
  - provider: nvidia               # 第一 fallback：内置 provider，自动读 NVIDIA_API_KEY
    model: z-ai/glm-5.3-flash      # 若 NIM 目录调整下架了这个模型，跟上面 providers.nvidia 同步改
  - provider: custom:agnes         # 第二 fallback：引用上面的 providers.agnes，自动继承地址、key_env 和 transport
    model: agnes-3.0-flash
```

> **只有 AMD 一家 Key，或只缺其中一家 Key？先做减法再合并：**
> - 只用 AMD 一家：把上面的 `fallback_providers:` 整段删掉，`providers` 里的 `agnes`、`nvidia` 两段也删掉，其余原样使用。
> - 只有其中一家 fallback 的 Key：只保留对应的那条 fallback 和它的 `providers` 条目。千万不要保留自己没配 Key 的 fallback 条目，否则触发降级时只会稳定吃 401。
> - 变量名对不上怎么办：`key_env` 的值就是 `.env` 里的环境变量名，不非得叫 `AGNES_API_KEY`。前作 Agnes 篇如果按平铺写法配过，Key 存在 `.env` 的 `HERMES_MODEL_API_KEY` 里——最干净的做法是单独加一行独立变量（终端跑 `hermes config set AGNES_API_KEY 你的AgnesKey`，同样会自动写进 `.env`），把各家 Key 分开命名互不影响。确认 `HERMES_MODEL_API_KEY` 里只有 Agnes 一家的 Key 且地址同站时，也可以直接把这条 `key_env` 写成 `HERMES_MODEL_API_KEY`。`NVIDIA_API_KEY` 同理，缺了就在终端跑 `hermes config set NVIDIA_API_KEY nvapi-你的Key`。

**路线 A（省事）：把整段 YAML 发给 Hermes 让它自己合并**

把上面整段 YAML 原样复制下来，连同下面这句话一起发给你当前会话里的 Hermes：

> 「请把下面这段 YAML 合并进我的 `~/.hermes/config.yaml`：`model`、`agent`、`fallback_providers` 按段合并（`fallback_providers` 整体替换为我给的列表），`providers` 下的 `amd`、`agnes`、`nvidia` 分别合并进对应的同名条目（若我原本没配 Agnes 或 NVIDIA，按我上面给你的减法要求处理）。同时检查 `model` 段，删掉残留的 `base_url`、`api_key`、`context_length`、`supports_vision`。保留我其他未提及的顶层配置和 provider 条目，不要改动 `.env` 里的任何 Key。改完用 YAML 解析检查一遍缩进与格式是否正确。」

它改完后，你在会话里输入 `/new` 开个新会话即可生效。

**路线 B（手动）：自己改 `config.yaml`**

用 `hermes config edit`（或编辑器打开 `~/.hermes/config.yaml`），按上面的合并规则把这段 YAML 合进去（同名子项合并字段，别整文件覆盖掉你原有的其他配置）。其中顶层 `model` 指针也可以用命令改（`unset` 不存在的键不会报错）：

```bash
hermes config unset model.base_url
hermes config unset model.api_key
hermes config unset model.context_length
hermes config unset model.supports_vision
hermes config set model.provider custom:amd
hermes config set model.default DeepSeek-V4.1-Flash
hermes config set agent.reasoning_effort medium
```

`providers`、`agent.reasoning_overrides` 和 `fallback_providers` 直接改 YAML（带小数点的模型名会被点路径拆坏，数组键也不支持 `config set`）。改完在会话里输 `/new` 开新会话即可生效；万一 `/new` 后仍未生效（个别常驻 Gateway 进程缓存了旧环境变量），再补跑一次 `hermes gateway restart`。

**两条路做完后，跑这三步验收：**

1. 新会话里输 `/model`：确认当前是 `custom:amd` 下的 `DeepSeek-V4.1-Flash`；输 `/reasoning`：确认 DeepSeek 的思考档位是 `none`；
2. 随便让它调用一个工具（比如查看当前目录文件）：确认 function calling 正常走通；
3. 在终端跑 `hermes fallback list` 看降级顺序与 Key 解析状态，再跑 `hermes fallback check --live`（会真实发最小请求逐条验证你配的 fallback 能不能通）。

会话内想临时换一个 AMD 模型用（不改全局默认），直接输三段式 `/model custom:amd:Qwen3.8-Flash-Next`；想永久改默认模型跑 `hermes config set model.default <模型ID>` 即可。

### 5.3 关键细节：为什么这么写，以及后续怎么调

**1. 字段写法与全局窗口（避免被两套教程搞混）**

对照 Hermes 源码 `hermes_cli/config_providers.py` 与运行时解析规则：

- v12 `providers` 字典的标准字段是 `api`、`transport`、`default_model`；兼容别名 `base_url`/`url`、`api_mode`、`model` 也都能识别。但如果同一个条目里两套都写了，别名 `base_url`、`api_mode`、`model` 反而优先于 `api`、`transport`、`default_model`——所以一格只用一套，别混写。
- `providers.<名字>` 下的 `default_model` 只是这个 provider 自己的兜底模型，不会让它变成全局主力。谁是全局默认只看顶层 `model.default`（以及会话里临时 `/model` 指定的模型）。
- 不设全局 `model.context_length` 的原因：`providers.amd.models` 里已经按模型写准了窗口（优先从这里读），如果全局写死 1M，切到只有 262K 的 `GLM-5.3-Flash` 时会背着 1M 假窗口跑到超窗报错。
- 地址只写到 `/v1`（不要补 `/chat/completions`）；旧的 `custom_providers` 列表会和新的 `providers` 字典合并，不会互相顶掉；`supports_vision` 写不带引号的布尔值。

**2. 为什么 `reasoning_effort` 用 `medium` 兜底再加覆盖表**

Hermes 的 `custom` 端点只发顶层字符串 `reasoning_effort`（不发 AMD 会报 400 的对象式思考参数），协议本身开箱兼容。但有个默认行为：你不显式设置时，Hermes 也会默认补 `medium`，把 AMD 官方「默认不思考直答」的 DeepSeek 两款模型强行带进思考模式（首字变慢，还白白多耗按输出计费的思考 token）。

`medium` 在第四章那 7 个 AMD 模型上都不会报错，所以拿它当全局兜底最安全；再用 `reasoning_overrides` 按模型名把 DeepSeek 拨回 `none`、给 GLM 和混元指定各自能收的值。注意这张覆盖表只管写进去的模型名；切到内置 `nvidia` provider 时，发参由 `nvidia` 自己的 provider 配置决定。`model.max_tokens` 默认不用设，交给端点决定上限即可。

**3. 后续计划：AMD 掉到 4 RPM 后怎么换主力顺序**

如果后面 AMD 活动到期掉回基础档 4 RPM（多轮工具调用容易排长队撞 429），而届时 `agnes-3.1-flash` 已发布，我打算改成 `agnes-3.1-flash 主力 → AMD（第一 fallback）→ NVIDIA（第二 fallback）`——让新版 Agnes 顶住日常交互速度，把 DeepSeek 和 NIM 留作后备。届时只需改三处（改完同样输 `/new` 生效）：

1. 在 `providers.agnes.models` 下给 `agnes-3.1-flash` 补上 `context_length` 和 `supports_vision`（以届时官方公布的参数为准，别直接抄 `agnes-3.0-flash` 的数值），并把 `providers.agnes.default_model` 改成 `agnes-3.1-flash`；
2. 执行 `hermes config set model.provider custom:agnes` 和 `hermes config set model.default agnes-3.1-flash`；
3. 把 `fallback_providers` 换成 AMD 在前、NVIDIA 在后：

```yaml
fallback_providers:
  - provider: custom:amd          # 引用 providers.amd，自动读它的地址和 RADEON_API_KEY
    model: DeepSeek-V4.1-Flash
  - provider: nvidia
    model: z-ai/glm-5.3-flash
```

**4. 这套降级链你最该知道的四件事**

- 同一轮最多自动切一次 fallback：主模型失败切到第 1 个 fallback 后，如果它在同一轮里也失败，Hermes 会在它上面普通重试直到报错，不会在同一轮里继续自动跳第 2 个；下一条用户消息进来才重置回主模型。所以「NVIDIA 第一、Agnes 第二」主要是跨轮次/重试时的两级缓冲，不是一句话自动连跳三家跑完。同理别在链里堆一串同站不同模型指望一次轮询完。
- fallback 支持命名引用，也支持内联写法：上面用 `provider: custom:agnes` 引用 `providers.agnes`（写 `provider: agnes` 也行），地址和 Key 只在一处维护。如果临时要指向一个没写进 `providers` 的自定义端点，也可以内联写 `- provider: custom` + `model` + `base_url` + `key_env`，此时地址和 Key 要在这条 fallback 里写全。不同 `base_url` 之间的熔断冷却互相隔离，AMD 撞限冷却不会连累 Agnes 或 NVIDIA。
- 窗口认 `providers.*.models`，不认 `fallback_providers` 条目上的 `context_length`（对前作写法的源码级更正）：切到 fallback 时压缩器按实际路由的 `base_url + model` 去 `providers` 字典里匹配窗口。用命名引用时地址直接继承自 `providers.agnes`，天然能对上声明的 512K；内联写法时 `base_url` 要和 `providers` 里的写一致。另外长会话从 1M 的 AMD 切到 512K 的 Agnes 时留意超窗，必要时先 `/compress`。
- 定时任务别写死 provider：固定了 provider/model 的 cron 任务不走 `fallback_providers`，只有未固定来源的任务才继承。

## 六、429 不是一回事：分型处置与 Hermes 参数联动

免费池的 429 至少有三类成因，处置错了就是白等：单模型并发满了你去换 Key，或者日额度空了你在原地死等 60 秒。

![429 分型与处置流程（本文自绘）](/assets/images/2027/20270101/amd-token-factory-429-triage.webp)

### 6.1 怎么辨认是哪种 429

AMD 的报错信封有两种：平台准入层放在 `detail.error` 里，网关计量层放在顶层 `error` 里。官方文档专门提醒不要只按 `code` 判断（同一个「每分钟超限」在两个层给的 `code` 不同），统一按 HTTP `429` + `Retry-After` 响应头（单位是秒）处理。

| 类型 | 辨认特征 | 换同站其他模型有用吗 | 正确动作 |
| --- | --- | --- | --- |
| A. 单模型并发池满 | `code: model_concurrency_rate_limit_exceeded`（在 `detail.error` 或顶层），提示「N 秒后重试」 | 有用（只卡这一个模型的池子） | 按 `Retry-After` 等几秒重试，或换其他模型 |
| B. RPM 超限 | 平台层 Key 级每分钟超限：`code: token_rate_limit_exceeded`（`detail.error` 内）；网关账号级 RPM 超限：`code: rate_limit_exceeded` 且 `message` 含 `Rate limit exceeded`（顶层） | 基本没用（同 Key/账号共享计数） | 按 `Retry-After` 等当前窗口恢复（60 秒滑窗） |
| C. 当日 pts 耗尽 | `message` 含 `Daily usage limit exceeded`（`code` 也是 `rate_limit_exceeded`） | 没用（当日总预算没了） | 查 `/v1/usage` 的 `daily_reset_at` 等重置，或跨 provider fallback |
| 附：Key 并发或长输入并发满 | `token_concurrency_rate_limit_exceeded`（每 Key 并发典型值 8）；`large_prompt_concurrency_rate_limit_exceeded`（`Qwen3.8-Flash-Next` ≥128K 输入限 1 并发） | 并发限自己 Key 换模型没用 | 按 `Retry-After` 等（Key 并发实测约 15～22 秒；长输入 `Retry-After: 30`） |

响应头里也会直接带剩余额度，例如 `X-RateLimit-Remaining-User-RPM`（当前分钟剩余次数）和 `X-RateLimit-Remaining-User-Daily-USD`（剩余 pts，单位仍是 pts）；带 `Reset` 的头是 Unix 时间戳，而 `Retry-After` 是剩余秒数，写脚本别混。

### 6.2 Hermes 联动：`fallback.min_switch_reset_seconds` 与压缩阈值

Hermes 有个参数专门控制「主模型说 N 秒后恢复时，是原地等还是立刻切 fallback」：

```yaml
fallback:
  min_switch_reset_seconds: 30
```

默认值是 `0`（达到降级条件立刻切）。怎么设取决于谁当主力：

- 配合你「AMD 主力 → NVIDIA 第一 fallback」的顺序：设成 `30` 的理由是，AMD 撞到单模型并发 429 通常只让你等 6～22 秒，原地等这几秒就能恢复，比切去首 token 很慢的 NIM 更划算，也保住了 prompt 缓存。换句话说：NIM 是用来接「真扛不住的故障」的，不是用来接「几秒钟的小抖动」的。
- 如果你更想要「一撞 429 马上换人接管、不想原地等」：把值保持默认 `0`（或设 `10` 这类小值）即可，Hermes 会更早切去 fallback。

窗口与压缩的两个连带影响：

- 262K 模型压缩阈值被抬到 0.75：Hermes 对窗口小于 512K 的模型有压缩阈值下限 0.75 的保护，`Qwen3.8-Flash-Next`、`GLM-5.3-Flash`（262,144）设默认 `0.5` 也会到约 75%（约 19.6 万 token）才压缩。
- 1M 模型在免费池里别背几十万 token：1M 窗口默认 `0.5` 要到约 52 万 token 才压缩，每轮都带着巨大上下文请求又慢又费 pts。长任务及时 `/compress` 或开新会话，或在 `config.yaml` 里按模型子串调早压缩阈值（同样用 YAML 编辑）：

```yaml
compression:
  model_thresholds:
    DeepSeek: 0.35
```

## 七、常见报错速查与使用红线

### 7.1 报错速查表

| 报错 / 现象 | 根因与处理 |
| --- | --- |
| `401` 且 `Login required` | 把 `rc-` Key 发到了只认 Cookie 的平台接口；只调 `https://developer.amd.com.cn/radeon/api/v1/...` |
| 其他 `401` 认证失败 | Key 复制不全/多空格，或混用了实例 `sk-` Key、`rcc_` CLI 令牌；用卡片「复制」按钮重拿 `rc-` Key |
| 报找不到 provider（`Unknown provider`）或请求没走 AMD | `model.provider` 漏了 `custom:` 前缀（应写 `custom:amd`），或 `config.yaml` 里 `providers.amd` 缩进错位没被读到；跑 `hermes config get model` 核对 |
| Key 本身没错，但改了 `.env` 后仍报 `401` | 当前会话或常驻 Gateway 还拿着旧环境变量；`/new` 没刷到就执行 `hermes gateway restart` 后再开新会话 |
| `403` `code: account_not_verified` | 账号未过审；等审核，超期发注册邮箱到 `member-service@mail.developer.amd.com.cn` |
| 提示「先兑换任意额度的积分」（非必现） | 命中服务端开关 `keyRedeemRequired` 的部分账号才会遇到（我实测未触发）；遇到了再按 2.2 节兑 1 分并入账 Radeon Cloud |
| 兑换报「代码无效」或「账号状态异常」 | 代码无效：优惠码复制不全、超 30 天或已使用；账号异常：检查「设置 → AMDAI 账号」是否已绑定，必要时邮件客服（附注册手机号） |
| `404` 找不到路径 | Base URL 写错站（用了全球站）或漏了 `/v1`；固定用 `https://developer.amd.com.cn/radeon/api/v1` |
| `400 System message must be at the beginning` / `developer` 角色报错 | 撞上 `Qwen3.8-27B`、MiniCPM（`system` 限 1 条置首）或 GLM 拒收 `developer`；主力换 `DeepSeek-V4.1-Flash` |
| `422` 或 `400` `reasoning_effort` 报错 | 给 GLM 发了 `none`/`minimal`/`xhigh` 等（它只收 `low`/`medium`/`high`），或给混元发了 `low`/`minimal`；用 `reasoning_overrides` 修正 |
| `400 unsupported_parameter`（`thinking` / `reasoning.enabled`） | 自建客户端发了对象式思考参数；改用顶层 `reasoning_effort` 字符串（Hermes custom 默认就是对的） |
| `400 tts_model_not_chat` / `embedding_model_not_chat` | 把 `OmniVoice`、Embedding 或决策模型当聊天模型调；只用支持 `tools` 的对话模型 `id` |
| `400 response_format_with_tools` | `Qwen3.8-Flash-Next` 同时传了 `response_format` 和 `tools`；去掉 `response_format`，把格式要求写进提示词 |
| 发图 `400`（含 GLM 报 `--allowed-local-media-path`） | 模型在此端点是纯文本（卡片 `vision` 虚标）；换 `DeepSeek-V4.1-Flash` 等真视觉模型并核对 `supports_vision` |
| 200 但 `content` 为空、`finish_reason: "length"` | `max_tokens` 被思考 token 耗尽；调大或不传 `max_tokens`，或降低思考档位 |
| 429 但卡片负载显示 `Idle` | 撞的是你自己的 RPM 或日 pts，而非模型并发；查 `/v1/usage` 对照第六节处理 |
| 昨天能调的模型今天报 `not supported` | 平台无通知上下线或改名；重新拉 `/v1/models` 核对最新 `id` 并同步修改 YAML |

### 7.2 使用条款与隐私红线（官方《API 使用条款》）

1. 一人一号一 Key：明确禁止用邮箱点号、`+tag` 别名或批量注册开小号多开 Key，查到会停 Key。
2. 禁止转售与共享：不能包装成公开代理、网关或自己的产品给别人用（官方原话：任何人都能免费自己注册）。
3. 别发敏感与机密数据：条款要求不要处理个人、健康、金融等敏感数据，也不要发送机密内容——公司未公开代码、生产密钥、客户资料都别往里发。
4. 平台会记录内容：官方会记录提示词与模型输出及元数据。内容目前只滚动保留约两天，之后删除内容、保留用量核算所需元数据；官方承诺不用于训练、不出售、不提供给第三方自用。
5. 非生产无 SLA：上游开源权重本身的许可证仍约束输出使用；个人学习、原型验证和非关键定时任务很合适，别当唯一生产命脉。

## 八、三家横向对比与总结

结合三家的规则口径与实际使用体感整理如下（额度与限速会动态调整，具体以你账号 `/v1/usage` 和控制台实时显示为准）：

| 维度 | Agnes | NVIDIA NIM | AMD Token Factory |
| --- | --- | --- | --- |
| 拿 Key 门槛 | 注册直接有额度 | 注册拿 `nvapi-` Key | 实测注册进页面直接可见 `rc-` Key（少数账号可能遇审核或首兑积分提示） |
| Hermes 接入 | `custom` / `custom:agnes` | 内置 `nvidia` | 自定义 `custom` 或 `custom:amd` |
| 核心限制 | 当前 `agnes-3.0-flash` 模型能力偏弱，复杂 Agent 任务吃力（免费档 RPM 也会动态调整） | 首 token 慢、排队与并发，DeepSeek 已下架 | 活动到期后基础档 4 RPM（12-21 起）+ 模型共享并发 + 每日 pts |
| 计量与扣费 | 请求/日配额 | 免费试用额度策略 | `pts` 日额度（`_usd` 是字段名遗留），默认不扣云积分 |
| 我的定位 | 当前排第二 fallback；等 `agnes-3.1-flash` 发布后可试当主力 | 当前排第一 fallback（按模型能力排在 Agnes 前）；切 `agnes-3.1-flash` 主力后退居末端兜底 | 活动期/30 RPM 当主力；掉回 4 RPM 后转第一 fallback（排在 NVIDIA 前） |

具体怎么配、以后怎么切换，直接照 5.2 和 5.3 操作即可。一句话总结这套思路：平时优先让模型能力够强的免费模型当主力，按模型能力强弱排 fallback 顺序，再按限速档位决定哪段时间谁顶在前面。

## 参考资料

**AMD 官方入口与文档**（核对日期：2027-01-01）

- 入口：[AMD 开发者计划中国站](https://developer.amd.com.cn/) · [Radeon Cloud 控制台](https://developer.amd.com.cn/radeon/) · [Token Factory 控制台](https://developer.amd.com.cn/radeon/tokenfactory) · [开发者积分兑取算力](https://developer.amd.com.cn/points/redeem)
- 指南：[快速上手](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/quickstart/) · [Token Factory 指南](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/guides/token-factory/) · [控制台操作演示](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/walkthroughs/token-factory/) · [登录与账号审核](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/guides/login/)
- 积分与凭证：[开发者计划与积分规则](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/guides/developer-program/) · [Radeon Cloud 积分](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/guides/credits/) · [认证与 Key 轮换](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/api/authentication/)
- 接口与配额：[用量和配额 `/v1/usage`](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/api/usage/) · [限流与 `Retry-After`](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/api/rate-limits/) · [列出模型](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/api/models/) · [模型负载](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/api/model-utilization/) · [聊天补全](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/api/chat-completions/)
- 模型目录与专页：[模型总览](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/overview/) · [DeepSeek-V4.1-Flash](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/deepseek-v4-1-flash/) · [DeepSeek-V4-Flash](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/deepseek-v4-flash/) · [Qwen3.8-Flash-Next](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/qwen3-8-flash-next/) · [Qwen4-35B-A3B](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/qwen4-35b-a3b/) · [Qwen3.8-27B](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/qwen3-8-27b/) · [GLM-5.3-Flash](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/glm-5-3-flash/) · [Hy4.1-flash](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/models/hy4-1-flash/)
- 条款与排障：[API 使用条款](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/api/terms/) · [常见问题](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/resources/faq/) · [疑难排查](https://amd-aim.github.io/radeon-cloud-docs/zh-cn/resources/troubleshooting/)
- 控制台前端公开文案：`https://developer.amd.com.cn/radeon/static/redesign/locales/zh.json`（`tfCredits.*`、`key.redeemFirst*`、`notice.tf.*`）与 `components/credit_notice.js`（活动到期前 3 天提醒逻辑）

**Hermes Agent 官方文档与源码**

- 文档：[AI Providers（自定义端点、`providers:`、`/model` 语法）](https://hermes-agent.nousresearch.com/docs/integrations/providers/) · [Fallback Providers](https://hermes-agent.nousresearch.com/docs/user-guide/features/fallback-providers) · [`cli-config.yaml.example`](https://github.com/NousResearch/hermes-agent/blob/main/cli-config.yaml.example)
- 源码（provider 与密钥）：[`plugins/model-providers/custom/__init__.py`](https://github.com/NousResearch/hermes-agent/blob/main/plugins/model-providers/custom/__init__.py) · [`hermes_cli/config_providers.py`](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/config_providers.py) · [`hermes_cli/config_env_routing.py`](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/config_env_routing.py) · [`hermes_cli/fallback_config.py`](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/fallback_config.py)
- 源码（fallback 路由、窗口与视觉）：[`agent/route_binding.py`](https://github.com/NousResearch/hermes-agent/blob/main/agent/route_binding.py) · [`agent/chat_completion_helpers.py`](https://github.com/NousResearch/hermes-agent/blob/main/agent/chat_completion_helpers.py) · [`agent/backend_identity.py`](https://github.com/NousResearch/hermes-agent/blob/main/agent/backend_identity.py) · [`agent/image_routing.py`](https://github.com/NousResearch/hermes-agent/blob/main/agent/image_routing.py)

**社区公开实测记录**（文中非官方实测数字与时间戳来源）

- ModelScope `liaoyk`（2026-12-26，含 12-25 数据）：触发「首兑积分」门槛的实例、活动期 `5 pts / 60 RPM` 样本与模型并发 429 原文：<https://modelscope.cn/posts/441593>
- ModelScope `dengweimoe`（2026-12-30 发布，12-29 测试）：控制台规则原文（12-21 起基础档 20 → 4 RPM、积分翻倍档规则）、18 个模型中 14 个可对话与延迟分布：<https://modelscope.cn/posts/442132>
- 其他社区额度与历史对照样本（基础档 `1 pts / 4 RPM`、三本账与凭证报错实测、2026-11-01 早期 `20 RPM` 与滚动 24h 重置口径）：<https://modelscope.cn/posts/441433> · <https://modelscope.cn/posts/441890> · <https://jidan.si/free/181-amd-tokenfactory-free-api-daily-1usd>

**同系列前作**

- [Hermes Agent 配置笔记](/posts/toolsandresources-hermesagentconfiguration/) · [Hermes Agent 接入 Agnes AI](/posts/hermes-agent-agnes-setup/) · [Hermes Agent 接入 NVIDIA NIM](/posts/hermes-agent-nvidia-nim-setup/)
