---
title: Hermes Agent 接入 NVIDIA NIM 做 Fallback：GLM 5.3 Flash、1M 上下文与免费试用
published: 2026-11-29
description: 定时早报又撞上 Agnes 的 429 限流，引入 NVIDIA NIM（GLM 5.3 Flash）做 Hermes Agent 的 fallback 兜底：原生内置 nvidia provider 极简接入、对比 Agnes 的区别、1M 上下文校准，以及为什么它并发更宽却因首 token 极慢只适合当 fallback。
category: 工具评测
tags: [Agent, Hermes, GLM, 芯片算力]
toc: true
abbrlink: hermes-agent-nvidia-nim-setup
---

> 试用政策与模型目录核对于 2026 年 11 月；NVIDIA 的政策和模型目录调整频繁，模型 ID 一律以 `/v1/models` 实际返回为准。

上一篇文章我把 Agnes AI 配成了 [Hermes Agent 的模型后端](/posts/hermes-agent-agnes-setup/)——免费、不限时长、日常响应也快，代价是免费档限速偏紧。结果**今天的定时早报又撞上了 429 限流**，多轮抓源总结连续发请求直接把 RPM 打满了。

不想让无人值守的早报动不动断更，我决定引入第二个免费后端做 **fallback 兜底**：NVIDIA 官方的 `build.nvidia.com`（NVIDIA NIM 托管 API）。一个 Key 能调目录里一大批开源模型（GLM、Llama、Qwen、Kimi 等），免费试用，而且**并发与速率限制比 Agnes 宽松不少**；本文以智谱的 **GLM 5.3 Flash**（320B MoE、1M 上下文、原生多模态、支持工具调用）为例。

不过先亮明实测后的定位：**Agnes 继续当主力，NVIDIA 只做 fallback**。原因很现实——虽然 NVIDIA API Key 的并发限制比 Agnes 高，但实测**首个 token 速度很慢，经常要干等一两分钟才开始吐字**，日常交互根本扛不住；反过来，放进 `fallback_providers` 给早报这类后台定时任务兜底却刚刚好，多等一两分钟完全无感，只要能顺利把早报发出来就行。另外，NVIDIA 免费试用条款写明**输入输出会被记录**，跑公开资讯没问题，敏感内容别发。

下面按「拿 Key → 选模型并验通 → 配成 Fallback（含完整双后端与切换方式）→ 1M 上下文校准 → 实测体感与试用边界 → 报错与踩坑」的顺序走一遍。

## 一、拿到 NVIDIA 的 API Key

前置条件同上一篇：Hermes Agent 已经装好，所有配置文件都在 `~/.hermes/` 下。

和 Agnes 不同，NVIDIA 只有国际一套服务，没有国内外站之分，不存在 Key 与 Base URL 混用报 401 的坑：

| 项目 | 地址 |
| --- | --- |
| 门户 | `build.nvidia.com` |
| API Key 管理 | `build.nvidia.com/settings/api-keys` |
| API Base URL | `https://integrate.api.nvidia.com/v1` |

注册拿 Key 只需三步：

1. 打开 `build.nvidia.com`，右上角 **Login → Create Account**，邮箱验证即可，不绑卡。名称字段只支持英文和数字，国内用户可能被要求手机号验证；
2. 登录后进入 **Settings → API Keys**，点 **Generate API Key**，起个名字并自选过期时间；
3. 生成的 Key 以 `nvapi-` 开头，**只展示一次**，立刻复制保存；泄露了随时可在同一页面撤销重建。

> **网络提示**：国内网络访问 `build.nvidia.com` 可能不稳定，注册拿 Key 这一步该走代理就走代理。Hermes 跑在海外服务器上，调用 `integrate.api.nvidia.com` 直连即可，不需要挂代理。

## 二、选模型并验通：只信 `/v1/models`，别抄死教程

先把一个亲身教训放前面：本文初稿原本用 DeepSeek V4.1 Flash，写到一半 DeepSeek 系列就从 NVIDIA 托管 API 整体下架了（V4 Pro → V4 Flash → V4.1 Flash → 全部消失）。目录调整这么频繁，**任何教程写死的模型 ID 都有时效性，包括这一篇**。

拿到 Key 后，直接问 API 查当前可用目录：

```bash
export NVIDIA_API_KEY="nvapi-你的KEY"

curl https://integrate.api.nvidia.com/v1/models \
  -H "Authorization: Bearer $NVIDIA_API_KEY"
```

返回 JSON 里的 `data[].id` 就是当前可调用的全部模型 ID，配置时照抄完整字符串，不要按网页 URL 凭记忆猜（网页 URL 用短横线 `glm-5-3-flash`，API ID 可能带小数点 `glm-5.3-flash`）。

当前目录里，国产 flash 档是免费试用的甜点位，本文选了智谱的 **GLM 5.3 Flash**（目录里还有 Qwen、Kimi 等模型，按同样方法查到 ID 替换即可）：

| 项目 | 参数 |
| --- | --- |
| 模型 ID | `z-ai/glm-5.3-flash`（以 `/v1/models` 返回为准） |
| 架构 | 320B MoE，激活约 18B |
| 上下文窗口 | 1,048,576 |
| 最大输出 | 约 128K |
| 多模态 | 文本 + 图像输入（GLM-5 系列首个原生多模态，单次最多 8 张图） |
| 工具调用 | 支持（OpenAI 兼容 tool-calling） |
| 许可 | MIT 开源 |

进 Hermes 配置前，先发一条最小请求确认 Key 和模型都通（注意这一步就可以顺便感受一下首 token 延迟）：

```bash
curl https://integrate.api.nvidia.com/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $NVIDIA_API_KEY" \
  -d '{"model":"z-ai/glm-5.3-flash","messages":[{"role":"user","content":"你好"}]}'
```

返回 200 和一段 JSON 就说明链路通了。

## 三、接入 Hermes：配成 Agnes 的 Fallback

配置前先弄清楚 **NVIDIA NIM 和上一篇 Agnes AI 在 Hermes 里的根本区别**：

| 对比维度 | Agnes AI（上一篇） | NVIDIA NIM（本篇） |
| --- | --- | --- |
| 是否 Hermes 原生内置 | **否**（不在 `PROVIDER_REGISTRY` 中） | **是**（内置一等 provider：`nvidia`） |
| Base URL | 必须手填（国内 `.cn` / 国际 `.com` 分站） | 内置默认 `https://integrate.api.nvidia.com/v1`，无需手填（本地 NIM 才需 `NVIDIA_BASE_URL` 覆写） |
| API Key 环境变量 | 无内置名：平铺写法占 `HERMES_MODEL_API_KEY`，字典写法自定义 `key_env` | 原生绑定 `NVIDIA_API_KEY`，不占通用 `HERMES_MODEL_API_KEY` 槽位 |
| 接入方式 | 必须走自定义端点（`model.provider: custom` 或 `providers:` 字典） | 直接用内置 `nvidia` provider，无需设 `custom` |

正因为 `nvidia` 是内置 provider、绑定独立环境变量 `NVIDIA_API_KEY`，**把它加进 Hermes 根本不会覆盖你原来配好的 Agnes**。

动手之前先定一条贯穿全篇的**实操原则：只手工配模型密钥，其余全交给 Hermes 自己改**。

- **为什么密钥必须手工配**：把明文 API Key 直接发进聊天窗口，Key 会经过当前主力模型（Agnes）的上下文并留在对话记录里；因此在终端敲命令写 `.env`（以及初次配置模型凭据）永远自己手动做，守住凭据边界；
- **其余配置全部交给 Agent**：只要 Key 落盘且当前模型能正常对话，后面加 `fallback_providers`、整理 `providers:` 字典、起 `model_aliases` 别名、校准 `context_length`、调压缩阈值、跑 `hermes fallback check --live` 验证，**全都可以直接用自然语言交代给 Hermes 自己改 `config.yaml` 并自检**。下文贴出的 YAML 片段，主要用来核对它改得对不对（也方便习惯手改的读者直接复制）。

### 3.1 最简做法：不动 Agnes 主力，直接把 NVIDIA 配成 Fallback

按照上面的原则，不动 Agnes 主力、只把 NVIDIA 配成 fallback 只需要两步：

**第一步（手动）：在终端把 Key 存进 `~/.hermes/.env`**

```bash
hermes config set NVIDIA_API_KEY nvapi-你的KEY
```

大写环境变量名会被 `hermes config set` 自动路由到 `~/.hermes/.env`，既不会明文落进 `config.yaml`，也**完全不会碰**之前 Agnes 用的 `HERMES_MODEL_API_KEY` 和 `model.*` 配置。

**第二步（交给 Hermes）：在对话里让它配好 `fallback_providers` 并自检**

Key 落盘后，直接在飞书或命令行会话里和 Hermes 说一句：

> 「我已经在 `.env` 配好了 `NVIDIA_API_KEY`，帮我把内置 `nvidia` 的 `z-ai/glm-5.3-flash`（`context_length: 1048576`）加进 `fallback_providers`，**不要动当前主力 Agnes 的配置**，改完顺手跑一下 `hermes fallback check --live` 验证。」

它改完后，`~/.hermes/config.yaml` 末尾应该多出下面这段（想手改也可以用交互式 `hermes fallback` 或 `hermes config edit`；`fallback_providers` 是数组键，**不能**用 `hermes config set` 点路径写入）：

```yaml
fallback_providers:
  - provider: nvidia
    model: z-ai/glm-5.3-flash
    context_length: 1048576
```

因为 `nvidia` 是内置 provider，写 `provider` 和 `model` 就会自动读取默认网关和 `NVIDIA_API_KEY`，`context_length` 直接绑在这条 fallback 上，**完全不影响主模型 Agnes 的 512K 窗口**（如果哪天你想反过来以 NVIDIA 为主、把**非内置的 Agnes** 放进降级链，官方标准写法则是 `provider: custom` 并补全 `base_url`、`key_env` 和 `context_length`）。

手动验证命令同样简单，不用进会话试错：

```bash
hermes fallback list           # 查看当前降级链
hermes fallback check --live   # 逐条发最小请求验证连通性
```

### 3.2 Fallback 到底是怎么工作的？

很多人配完降级链会担心两件事：「平时会不会乱切去慢吞吞的 NVIDIA？」「切过去一次之后，后面是不是就一直卡在 NVIDIA 上回不来了？」

Hermes Agent 的 fallback 机制设计得很克制，核心是**失败兜底 + 按轮次生效（per-turn，非永久切换）**：

1. **每次新请求都先调主模型**：不管是你在聊天窗口发的下一条消息，还是明天早上的下一次定时早报，Hermes **一律从主模型（Agnes）开始调用**。主模型正常时，NVIDIA 根本不会被触发；
2. **只有主模型真失败了才切 fallback**：遇到 429 限速或 5xx 服务端错误时，Hermes 会先跑完主模型自带的重试；重试耗尽（或遇到 401/403 鉴权失败、404、连续返回空/畸形响应等不可重试错误）时，才会按顺序激活 `fallback_providers`，带着当前对话上下文把**这一轮**继续跑完；
3. **本轮结束自动回到主模型**：同一轮对话最多触发一次降级切换；**到了下一条用户消息或下一次任务，会自动重置回主模型（Agnes）重新开始**，绝不会因为偶发一次 429 就把整个会话锁死在备选模型上。

几个配套的实操细节：

- **定时任务不要写死 provider**：固定了 provider/model 的 cron 任务不走降级链，只有未固定的任务才继承——想让早报撞 429 后自动落到 NVIDIA，定时任务定义里别把 provider 写死；
- **防频繁抖动**：Agnes 撞 429 通常等 1 分钟就能恢复，如果主力限速响应里带了恢复时间，可以配 `fallback.min_switch_reset_seconds`（例如 `60`），让 Hermes 在「很快恢复」时不切去慢吞吞的备选、原地等主力回来；
- **Prompt 缓存提醒**：触发降级切换会重置 prompt 缓存，长会话切过去时缓存需重新计算。

### 3.3 进阶整理：完整双后端配置（固定 1M 窗口 + 随时手切）

如果除了自动降级，你还想顺便把 Agnes 从平铺写法迁进 `providers:` 字典、再起一组 `model_aliases` 别名方便会话里随时 `/model glm` 手切试用，同样遵循上面的原则：**先把 `AGNES_API_KEY` 和 `NVIDIA_API_KEY` 手动存进 `~/.hermes/.env`，剩下的配置整理直接贴给 Hermes 自己改**，改完对照下面这份完整结构核对即可：

```yaml
model:
  provider: custom:agnes              # 非内置自定义 provider 规范写法（部分版本也兼容裸写 agnes）
  default: agnes-3.0-flash

providers:
  agnes:
    api: https://api.agnes-ai.cn/v1   # 按你注册的站选国内或国际地址
    key_env: AGNES_API_KEY
    models:
      agnes-3.0-flash:
        context_length: 524288
      agnes-3.0-pro:
        context_length: 1000000
  nvidia:
    api: https://integrate.api.nvidia.com/v1
    key_env: NVIDIA_API_KEY
    models:
      z-ai/glm-5.3-flash:
        context_length: 1048576

model_aliases:
  agnes:
    model: agnes-3.0-flash
    provider: custom:agnes            # 若加载器认不出命名 provider，改写 provider: custom + base_url + key_env
  glm:
    model: z-ai/glm-5.3-flash
    provider: nvidia

fallback_providers:
  - provider: nvidia
    model: z-ai/glm-5.3-flash
    context_length: 1048576
```

对应的 `~/.hermes/.env` 里两个 Key 各占一行：

```bash
AGNES_API_KEY=你的AGNES_KEY
NVIDIA_API_KEY=nvapi-你的KEY
```

这样整理完有三个好处：

1. **会话内零改动秒切**：平时默认走 Agnes，想临时跑一下 GLM 5.3 Flash 时在会话里输 `/model glm` 或启动时跑 `hermes chat --model glm`，凭证始终跟着目标 provider 走，不会把 A 家的 Key 发到 B 家网关；
2. **`hermes config set model.provider` 切换不互相覆盖**：因为各家的地址、Key 和窗口都已经放进独立槽位（`providers.agnes` + `AGNES_API_KEY`、内置 `nvidia` + `NVIDIA_API_KEY`），之后只改 `model.provider` 和 `model.default` 就只是在切换指针，不会顶掉另一家；
3. **窗口跟模型走**：不用每次换模型重新改全局 `model.context_length`。

> **三个命令行实操细节**：
> - **别用点路径写带小数点的模型 ID**：像 `z-ai/glm-5.3-flash`、`agnes-3.0-flash` 名字里带 `.`，跑 `hermes config set providers.nvidia.models.z-ai/glm-5.3-flash.context_length 1048576` 会被按点号拆成嵌套键，交给 Hermes 直接改 YAML 或用 `hermes config edit` 最稳；
> - **从旧平铺 `custom` 迁过来要清残留**：如果你之前按上一篇 3.1 用平铺 `custom` 配的 Agnes，现在改成内置 `nvidia` 或 `providers:` 字典后，记得跑一次 `hermes config unset model.base_url`、`model.api_key`、`model.context_length`——因为 `hermes config set` 只是单键写入，不会自动清理旧平铺字段，残留的 `model.base_url` 会导致切了 provider 却还往旧网关发请求（用交互式 `hermes model` 切换则会自动清理）；
> - **只想隔离试玩、一点不动原配置**：可以直接开独立 Profile（各自一套 `config.yaml` 和 `.env`）：
>   ```bash
>   hermes -p nvidia config set NVIDIA_API_KEY nvapi-你的 KEY
>   hermes -p nvidia config set model.provider nvidia
>   hermes -p nvidia config set model.default z-ai/glm-5.3-flash
>   ```
>   平时用 `hermes -p nvidia` 启动即可，默认 profile 里的 Agnes 原封不动。

## 四、上下文长度：校准到 1048576，但别改错主模型

Hermes 会按「显式配置 → 探测 `/models` → 内置模型表与缓存 → 兜底默认值（常见 128K / 256K）」的顺序解析上下文窗口。目录里新上架的模型如果探测不到或没命中内置表，就会落回保守的兜底值；而 GLM 5.3 Flash 的实际窗口是 1M，窗口不准会导致压缩触发点和 `/usage` 仪表盘一起跑偏。

这里有一个**非常容易踩的坑**：

> **千万别顺手跑 `hermes config set model.context_length 1048576`！**
> `model.context_length` 改的是**当前主模型**的全局窗口。主力还是 Agnes（512K）时跑这条命令，会把 Agnes 的窗口硬盖成 1M，导致迟迟不触发压缩、直接撞 `context length exceeded`。

正确做法是**把 1M 窗口绑在 NVIDIA 自己身上，不动主模型**——这项修改不涉及任何密钥，直接对话让 Hermes 改就行，只要提醒它写对位置：

- **纯 fallback 用法（3.1）**：直接把 `context_length: 1048576` 写在 `fallback_providers` 对应条目下（3.1 已写）；
- **双后端字典用法（3.3）**：写在 `providers.nvidia.models.z-ai/glm-5.3-flash.context_length` 下，并在 `fallback_providers` 条目里一并标明；
- **独立 Profile 试玩**：只有当你真的在独立 profile 里把 NVIDIA 当主模型跑时，才用 `hermes -p nvidia config set model.context_length 1048576`。

几个要点：

- 实际数字是 **1024 × 1024（1024²）= 1048576**，不是整 1000000；
- 窗口和输出是两个数：标称窗口 1,048,576，单次最大输出约 128K，长输出任务记得留余量；
- 窗口大于 512K，上一篇提到的「窗口小于 512K 时压缩阈值强制抬到 0.75」的保护对它不生效，默认 `0.50` 可直接用。不过 1M × 0.5 意味着要攒到约 512K tokens 才触发第一次压缩——介意长任务上下文过大的话，可以在 `compression.model_thresholds` 里按模型名子串给 `glm` 单独设一个更低的阈值（写法见上一篇 5.1 节）。

## 五、实测体感与免费试用边界：为什么它只能当 Fallback

配置本身不难，真正决定用法的是实测体感和免费试用条款。

### 5.1 实测体感：并发比 Agnes 宽，但首 token 慢到扛不起主力

用下来有两个很现实的短板，决定了它只能稳稳待在 fallback 位：

1. **首 token 延迟极高**：NVIDIA 的限速确实比 Agnes 宽松（官方不再公布固定数值，论坛可查的历史基准约 40 RPM，对比 Agnes 免费档动态 10 RPM 上下宽裕得多），但实际发请求时**首 token 响应非常慢，经常要干等一两分钟才吐出第一个字**。日常对话拿它当主力根本等不起；
2. **免费试用无 SLA，端点偶发波动**：论坛里从 DeepSeek 时期到换成 GLM 5.3 Flash 之后，都有长请求约 5 分钟被 `504 Gateway Timeout` 掐断、或 `/v1/models` 正常但对话接口超时的反馈。

放到我们的场景里看，两家的短板刚好错开：

- **Agnes AI**：免费无限期、日常首字响应快，适合扛交互和定时任务主力；缺点是 RPM 低，早报这种连续七八次工具调用的任务偶尔会撞 429；
- **NVIDIA NIM**：并发/限速宽松、模型多、1M 窗口大，但首 token 极慢且无 SLA——放进 `fallback_providers` 给早报兜底，平时用不到它，真撞上 Agnes 429 重试耗尽时自动切过来，后台任务多等一两分钟完全无感，早报照常准时送到飞书。

> **顺带一提 `auxiliary.*`**：压缩摘要、网页提取这些辅助任务默认跟随主 provider（Agnes），也可以单独指定模型。鉴于 NVIDIA 首字太慢，不建议把交互链路上的摘要/标题任务单独切去 NVIDIA，老老实实让它专职做主模型的 fallback 就好。

### 5.2 免费试用政策与数据条款

和 Agnes 的「免费无限期、纯限速」不同，NVIDIA NIM 的试用条款有几点值得提前知道：

- **credits 时代已经结束**：网上大量旧教程还在写「注册送 1000 免费 credits、90 天过期」，官方论坛已确认取消 credits 制度，改为纯限速试用，别按 credits 心智规划用量；
- **限速动态变化、不绑卡**：免费加入 NVIDIA Developer Program 即可在会员期内持续试用，限速按模型和时段动态调整，以控制台为准；
- **输入输出会被记录**：NIM 每个模型页都明示输入与输出会被记录，用于提供试用体验和改进产品服务（对应试用条款第 3.3 节）。抓公开新闻做早报毫无压力，但密码、私有笔记、内部文档这类敏感内容不要发过去。

## 六、高频报错与踩坑清单

### 高频报错速查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `401 Unauthorized` | Key 错误、过期或被撤销 | 到 `build.nvidia.com/settings/api-keys` 重新生成 |
| `404 model not found` | 模型 ID 写错或已下架（如抄了旧教程里的 DeepSeek） | 以 `/v1/models` 实际返回照抄完整 ID，含 `z-ai/` 前缀 |
| `404` 且路径里带 `/chat/completions` | Base URL 写成了完整端点 | 只保留到 `/v1`（用内置 `nvidia` 时根本不用写） |
| 切到内置 `nvidia` 却仍报错或发往旧地址 | 之前平铺 `custom` 留下的 `model.base_url` 未清 | 执行 `hermes config unset model.base_url`（顺手清 `model.api_key`） |
| 长时间无响应或 `504 Gateway Timeout` | 免费端点首字慢、容量波动，或长请求约 5 分钟被网关掐断 | 别拿它当交互主力；长任务控制上下文长度 |
| `429 Too Many Requests` | 撞到试用限速 | 等一会儿再 `/retry` |

### 踩坑备忘

1. **守住密钥边界，其余放心交给 Agent**：API Key 一律自己在终端写入 `.env`（别把明文 Key 发进聊天窗口），剩下的改 `fallback_providers`、整理 `providers:`、调 `context_length`、跑 `fallback check` 都可以直接交代给 Hermes 自己完成；
2. **只当 fallback 时别折腾 `model.provider`**：`nvidia` 是内置 provider，存好 `NVIDIA_API_KEY` 再配 `fallback_providers` 就能直接兜底，完全不用动正在跑的 Agnes；
3. **别拿它当日常主力**：并发限额虽然比 Agnes 宽，但首 token 常等一两分钟，适合无人值守的早报兜底，不适合交互对话；
4. **模型 ID 一律以 `/v1/models` 为准**：NVIDIA 目录调整很勤（DeepSeek 已整体下架），且网页 URL 用短横线、API ID 可能带小数点；
5. **带小数点的模型 ID 别用 `config set` 点路径写入**：例如 `z-ai/glm-5.3-flash` 会被按 `.` 拆成嵌套键，写进 `providers.*.models.*` 请让 Hermes 直接改 YAML 或用 `hermes config edit`；
6. **`fallback_providers` 不能用 `hermes config set` 配**：数组键不支持点路径，用对话交给 Hermes、交互式 `hermes fallback` 或 `hermes config edit`，配完跑 `hermes fallback check --live` 验通；
7. **`context_length` 是 `1048576`（1024²），且别误改 `model.context_length`**：作为 fallback 时必须写在 `fallback_providers` 条目或 `providers.nvidia.models` 下，执行 `hermes config set model.context_length 1048576` 会把主模型 Agnes 的 512K 窗口盖成 1M；
8. **credits 已成历史、输入输出会被记录**：别按旧教程的 1000 credits 算额度，也别往免费端点发敏感内容。

## 参考链接

- NVIDIA NIM 全量模型目录（100+ 模型）：<https://build.nvidia.com/models>
- GLM 5.3 Flash 模型页（含 API Reference / Model Card）：<https://build.nvidia.com/z-ai/glm-5-3-flash>
- NVIDIA NIM GLM 5.3 Flash 上手文档（1M 窗口说明）：<https://docs.nvidia.com/nim/large-language-models/2.1.4/get-started/advanced/get-started-glm-5.3-flash>
- NVIDIA API Keys 管理页：<https://build.nvidia.com/settings/api-keys>
- NVIDIA API 试用条款（第 3.3 节为数据收集条款）：<https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf>
- NVIDIA 论坛对试用数据收集的官方说明：<https://forums.developer.nvidia.com/t/clarification-on-trial-api-use/334275>
- credits 改限速试用的官方说明：<https://forums.developer.nvidia.com/t/request-more-4-000-credits-option-on-build-nvidia-com/344567>
- DeepSeek 系列从目录下架的论坛讨论：<https://forums.developer.nvidia.com/t/deepseek-v4-pro-flash-removed/379558>
- 端点波动历史例证（DeepSeek 时期）——playground retries exhausted：<https://forums.developer.nvidia.com/t/deepseek-ai-deepseek-v4-1-flash-fails-even-in-official-playground-retries-exhausted-3-3/384299>
- 端点波动历史例证（DeepSeek 时期）——playground 200 但开发者 API 401：<https://forums.developer.nvidia.com/t/nvidia-nim-deepseek-v4-1-flash-api-timeout-playground-http-200-developer-api-http-401/388020>
- GLM 5.3 Flash 长请求 504 反馈：<https://forums.developer.nvidia.com/t/z-ai-glm-5-3-flash-returning-http-504-api-provider-internal-error/389401>
- NVIDIA NIM FAQ：<https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317>
- Hermes Agent 配置文档：<https://hermes-agent.nousresearch.com/docs/user-guide/configuration>
- Hermes 模型配置：<https://hermes-agent.nousresearch.com/docs/user-guide/configuring-models>
- Hermes fallback providers 降级链：<https://hermes-agent.nousresearch.com/docs/user-guide/features/fallback-providers>
- 同系列文章：[Hermes Agent 配置笔记](/posts/toolsandresources-hermesagentconfiguration/)、[Hermes Agent 接入 Agnes AI](/posts/hermes-agent-agnes-setup/)、[让 Hermes Agent 自己升级自己](/posts/hermes-agent-upgrade-guide/)
- 同系列后续：[AMD Token Factory 接入 Hermes：获取 API Key 与避坑配置](/posts/hermes-amd-token-factory-setup/)（免费算力接力第三棒：免费调用 DeepSeek-V4.1-Flash，与 NIM、Agnes 互相兜底）
