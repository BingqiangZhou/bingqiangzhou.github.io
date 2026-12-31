---
title: Hermes Agent 官方手机端：从下载到配置的完整流程
published: 2026-12-17
description: Hermes Mobile 是 Hermes Agent 的官方手机端，2026 年 12 月 16 日上架 iOS 和 Android。从下载、系统要求，到 Hermes Cloud 与自建网关两条配置路线：更新、后台网关、Tailscale Serve / Cloudflare Tunnel 隧道、Nous Portal OAuth、SSH 模式、手机连接、推送配对与排错。
category: 实践记录
tags: [Agent, Hermes, iOS]
toc: true
abbrlink: hermes-agent-mobile-setup
---

> 信息核对于 2026 年 12 月 17 日，Hermes Mobile 刚上架一天。命令和界面文案以官方 Hermes Mobile 文档为准，项目迭代快，细节以文档和 App 内提示为准。

Hermes Agent 终于有官方手机 App 了。**Hermes Mobile** 在 12 月 16 日（美东时间）结束内测，上架 App Store 和 Google Play，iPhone、iPad 和 Android 都能装；它紧跟在 12 月 8 日 v1.0.0（「The Olympus Release」）重做 Desktop 和 Webapp 之后，把移动端这块拼图补上了。之前想在手机上和 Hermes 打交道，只能走消息网关（飞书、微信、Telegram 那些）；现在多了一条原生 App 的路。

先说清楚它是什么：**Hermes Mobile 是一个客户端，不是把 Agent 塞进手机**。它连的是你电脑或服务器上那个 Hermes gateway，或者 Nous 托管的 Hermes Cloud。同一个 gateway 同时服务 Desktop、Webapp、CLI、TUI 和消息通道，所以手机、电脑、浏览器看到的是同一批会话、记忆、技能和 routines。

这篇按「是什么 → 下载 → 两条配置路线 → 使用 → 安全 → 排错」走一遍，自建网关的六步都给可直接复制的命令。

## 一、它是什么，不是什么

手机端把 Hermes 的能力收成几个入口：

- **Chat**：在手机上发任务、接着电脑上的对话聊，支持文字和实时语音；
- **Routines**：说一句话就能建定时任务；
- **通知里批准**：任务需要确认时推一条通知，锁屏上直接回；
- **Machines**：Hermes Cloud、台式机、笔记本放在同一个列表里；
- **Providers**：每个对话可以切不同模型（Nous Portal、ChatGPT、Anthropic、Google 等）；
- **Connections**：接 Notion、Slack、Asana、Canva 这类服务。

```
Hermes Mobile（iOS / Android）
        │  HTTPS：Tailscale Serve / Cloudflare Tunnel
        ▼
Hermes Gateway（Webapp，默认 127.0.0.1:9120）   ← 自建：电脑 / 服务器
        │                                         或 Hermes Cloud（Nous 托管）
        ▼
Hermes Agent 核心（模型 + 工具 + 记忆 + 技能 + routines）
```

一句话：**没有可达的 gateway，App 里就没有 Agent 可聊**。所以「配置」的核心只有两件事——要么在 Nous 那边开一个 Cloud 实例，要么把自己机器上的网关安全地暴露给手机。

## 二、下载与设备要求

| 平台 | 系统要求 | 下载 |
| --- | --- | --- |
| iPhone / iPad | iOS / iPadOS 26.0 及以上 | [App Store](https://apps.apple.com/us/app/hermes-agent-by-nous-research/id6807440627) |
| Android | Android 9（API 28）及以上 | [Google Play](https://play.google.com/store/apps/details?id=ai.nousresearch.hermes.mobile) |
| 总览页 | — | [hermesagent.com/mobile](https://hermesagent.com/mobile) |

下载前先确认三件事：

1. **地区**：官方 FAQ 写明，除受限辖区外，App Store 和 Google Play 覆盖的地区都能下，**但 iOS 中国大陆区不提供**——国区 Apple ID 搜不到，得换非国区账号；Android 走 Google Play，国行手机得先解决 Google Play 的问题。手机系统版本不够的话，官方给的退路是网页版 `portal.nousresearch.com`。
2. **认准官方**：开发者是 **Nous Research**，Android 包名 `ai.nousresearch.hermes.mobile`。只从官方页面 `hermesagent.com/mobile` 的链接跳转下载；别在名字相似的非官方 App 里登录或填 API key，已经填过的，去 [portal.nousresearch.com](https://portal.nousresearch.com) 把 key 吊销。
3. **费用**：App 免费下载。内购和订阅只跟 **Hermes Cloud** 和 Portal credits 有关；连自己自建的 Hermes 不需要订阅。

## 三、路线 A：Hermes Cloud，几分钟搞定

不想自己架隧道、也不想让电脑一直开着，就走这条：

1. 打开 App，用 **Apple 或 Google 账号登录**（对应到 Nous Portal 账号）；
2. 选套餐——免费档只含免费模型、按量付费；付费档每月带一个 Cloud agent；
3. 自动在 Hermes Cloud 上拉起一个实例，给它起个名字；
4. 开始聊天。

Hermes Cloud 的套餐在官网列得很清楚：**Free**（免费模型、按量付费）、**Plus \$20 / 月**、**Super \$100 / 月**、**Ultra \$200 / 月**。App 内购价和官网可能不一致，以商店页面为准。

Cloud 机器和自建服务器不互斥：可以并排加在同一个 App 里，所有 Agent 显示在同一个列表。

## 四、路线 B：自建网关，六步

这是官方文档的 self-hosted 流程：前两步（更新、后台网关）两条连接方式共用，之后有两条路可选——**HTTPS 隧道 + Nous Portal OAuth**（官方 mobile 指南的推荐路线，第 3~5 步），或者 **SSH 模式**（App 内置，填 SSH 账号就能连，可以跳过第 3、4 步，见第 5 步末尾）。之前按博客里那几篇 Hermes 配置笔记把 Hermes 跑在服务器上的，基本就是在原有基础上加一条隧道和一个 OAuth 注册。

### 第 1 步：更新 Hermes，装上手机连接器

```bash
hermes update
```

默认安装下，更新到最新版会自动安装并启用官方插件 **`hermes-mobile-app-connector`**，设备配对和端到端加密的推送预览都靠它。三种情况不会自动装：关了 `security.allow_lazy_installs`、以前禁用或删过这个插件、插件目录下载失败。检查一下：

```bash
hermes plugins list
# 缺失或被禁用时手动补：
hermes plugins install hermes-mobile-app-connector
hermes plugins enable hermes-mobile-app-connector
hermes gateway restart --detach
```

### 第 2 步：让网关在后台常驻

手机连的是主机上的 Hermes gateway，它得一直跑着：

```bash
hermes gateway status
# 还没装服务的话：
hermes gateway install
hermes gateway start
```

在 Hermes Desktop 里是：**Settings → System → Startup**，打开 **Run Hermes in the background at login**。

各平台的差异：

- **Linux（systemd）**：`hermes gateway install` 会先尝试免 sudo 的 `loginctl enable-linger <user>`，让用户服务在退出登录后还活着、开机自启；被系统拒绝时再手动 `sudo loginctl enable-linger $USER`；
- **macOS（launchd）**：装一个 LaunchAgent（`~/Library/LaunchAgents/ai.hermes.gateway.plist`），登录时启动；
- **Windows（任务计划程序）**：触发条件是**登录时**不是开机时——重启后要登录进桌面，网关才会起来。

### 第 3 步：架一条私有 HTTPS 隧道

如果你打算走 SSH 模式（见第 5 步末尾），这一步和第 4 步可以跳过。走 HTTPS 隧道的话，这一步是安全上的关键：**`webapp.host` 保持绑定在 `127.0.0.1:9120`**（纯 HTTP），前面用 **Tailscale Serve** 或 **Cloudflare Tunnel** 终止 HTTPS。官方文档特别警告：**永远不要把 9120 端口直接端口转发到公网**——明文暴露会泄露 session token、登录流量和完整的 Agent 控制权。

**选项 A：Tailscale Serve（推荐，仅 tailnet 内可达）**

```bash
tailscale serve status          # 先看已有路由，别覆盖掉占着 443 的应用
tailscale serve --bg 9120       # 把 127.0.0.1:9120 挂到 https://<machine>.<tailnet>.ts.net
tailscale serve status
```

- 主机和手机都装 Tailscale 并登录同一个 tailnet；新 tailnet 默认开启 MagicDNS；
- tailnet 还没启用 Serve 或 HTTPS Certificates 的话，`tailscale serve` 会打印一个浏览器审批链接，点开批准一次，再重跑命令；
- 记下输出里的 `https://<machine>.<tailnet>.ts.net`，第 5 步要用；
- **别用 `tailscale funnel`**：funnel 会把服务暴露到公网，`serve` 才只允许 tailnet 内设备访问；
- 启用 HTTPS 证书会把 `*.ts.net` 主机名写进公开的证书透明日志，但外人连不上 serve 端点。

**选项 B：Cloudflare Tunnel（推荐，手机不用装 VPN）**

前提是一个免费 Cloudflare 账号，外加一个托管在 Cloudflare DNS 的域名（没域名就用上面的 Tailscale Serve，`.ts.net` 免费）。

1. Cloudflare 控制台 → **Networking → Tunnels → Create a tunnel**，起个名字（比如 `hermes`）；
2. **Setup Environment** 里选主机系统和架构，把 **Install and Run** 的命令在 Hermes 主机上跑一遍，`cloudflared` 会装成后台服务；连上后点 **Continue**；
3. 隧道 **Routes** 标签 → **Add route → Published application**，选子域名（`https://<your-hostname>`），**Service URL** 填 `http://127.0.0.1:9120`（cloudflared 和 Webapp 同机时 `webapp.host` 保持 `127.0.0.1`），点 **Add route**；
4. 两个坑：
   - 用**命名隧道（named tunnel）**，别用快速隧道 `cloudflared tunnel --url ...`——`trycloudflare.com` 地址每次重启都会变，注册好的 Nous Portal OAuth 回调就废了；
   - **不要在这条路由前面再套 Cloudflare Access**：Hermes Mobile 和 Desktop 需要直达 Webapp 的 Nous Portal OAuth 门，多一层 Cloudflare Access 登录墙会挡死；
5. `cloudflared` 跑在局域网里另一台机器或容器上（不是同机 `127.0.0.1`）时，要把 Webapp 绑到可达的接口，并把代理的 IP 或子网加进 `~/.hermes/config.yaml` 的 `dashboard.trusted_proxies`。

### 第 4 步：启用 Nous Portal OAuth 和 Web access

认证强烈建议用 **Nous Portal OAuth**，不要用用户名密码（basic auth 官方明确不推荐，只当离线 / 隔离 LAN 的兜底）。注册第 3 步拿到的 `https://` 地址有两种做法。

**在 Hermes Desktop 里：**

1. **Settings → Providers**（Accounts 标签）登录 **Nous Portal**，确认显示 **Connected**；
2. **Settings → Machines → Web access** → 选 **My own URL** → 粘贴 `https://<your-hostname>` → 点 **Start**；
3. Hermes 会自动注册 Nous OAuth 客户端，状态变成 **Running**（「Served through your URL.」）。

**在 CLI 里（无头服务器 / 纯终端主机）：**

```bash
hermes auth add nous
hermes webapp register --public-url https://<your-hostname>
hermes webapp --host 127.0.0.1 --port 9120 --no-open
hermes gateway restart --detach   # Webapp 已经在 9120 上跑过的话，重启网关让 public_url 和 OAuth 注册生效
hermes webapp --status
```

确认 `hermes webapp --status` 打印 `Serving at http://127.0.0.1:9120` 再往下走。

### 第 5 步：在手机上连接

**走 Tailscale Serve：**

1. 手机打开 Tailscale，确认状态是 **Connected**，能看到主机 peer；
2. 打开 Hermes Mobile，点 **Connect to a Self-Hosted Server**；
3. **Direct** 下填完整地址 `https://<machine>.<tailnet>.ts.net`（**不要带端口**），Hermes 会自动检测到 Nous Portal 登录，把 **Method** 切成 **Browser**；
4. 点 **Connect**，用 Nous 账号登录，勾选要在手机上出现的 agents。

**走 Cloudflare Tunnel：**

1. Hermes Mobile → **Connect to a Self-Hosted Server**；
2. **Direct** 填 `https://<your-hostname>`（不带端口）；
3. 点 **Connect**，用 Nous 账号登录，选 agents。

注意两点：自建连自己的网关不需要订阅，但**仍然要有一个 Nous 账号**来做 OAuth 登录；地址里不要带 `:9120`——Tailscale Serve 和 Cloudflare Tunnel 都在 443 上终止 HTTPS。

**另一种连法：SSH 模式（可跳过第 3、4 步）**

官方 App 还内置了 SSH 连接方式——Google Play 的页面描述写的就是「家庭 Wi-Fi、Tailscale、HTTPS 或 SSH」四种。走 SSH 的话，第 3 步的隧道和第 4 步的 OAuth 注册都可以省掉：

- 在 App 连接自建服务器的界面选 **SSH**（内测版本里叫 **SSH & Mosh**，不同版本叫法可能略有差异）；
- 填 SSH 主机地址、端口（默认 22）、用户名，用服务器上已有的 SSH 账号认证（密码或私钥）；
- 首次连接会要求确认主机密钥指纹，核对后再信任；主机以后换了密钥会直接拒绝连接，需要手动清掉已保存的 host key；
- 它不需要 Tailscale Serve / Cloudflare Tunnel，也不用把 9120 暴露出去：App 通过 SSH 在主机上执行 `hermes gateway attach --json`（网关没跑时加 `--start` 临时拉起一个，空闲约 10 分钟后自行退出），把 gateway 的 loopback 端口转发到手机，再用 `hermes gateway tickets --serve --json` 换一次性 ticket 访问。细节在开发者文档《Gateway over SSH: client contract》里。

几个注意点：

- 前提是手机能 SSH 到主机（同一 Wi-Fi、Tailscale 内网或公网 SSH 都行），并且非交互 SSH 的 PATH 里能找到 `hermes`——可以先在电脑上验证 `ssh user@host hermes gateway attach --json` 能返回 JSON；
- 官方 mobile 指南目前只写了 HTTPS 隧道 + OAuth 这一条路，SSH 模式在 App 里有，文档没展开；
- SSH 凭据存在手机里，手机丢了等于主机 SSH 失守：用专用账号 + 私钥 + passphrase，手机设好锁屏。

最后说一下**扫码**：官方 App 没有扫码连接入口，官方文档和商店描述里都没提。网上能看到「扫码配对」的，是第三方客户端或插件（比如 Hermes-Relay），别把它们的步骤套到官方 App 上。

### 第 6 步：配对推送通知

连上之后，推送要单独和 `hermes-mobile-app-connector` 插件配对：

1. Hermes Mobile → **Settings → Notifications** → 拉到底部 **Instances** → 点你的服务器 → 系统弹窗时允许通知 → 点 **Set up notifications**；
2. 配对成功后状态卡显示 **Paired on this device.**（`THIS DEVICE: Paired`、`PLUGIN: Up to date`、`SERVER PLATFORM: Connected`）；
3. **Notify Me About** 选要推送的事件：**Agent Replies**、**Approvals & Questions**、**Automations & Deliveries**、**Gateway Status**；
4. **Message Sources → Desktop Messages** 选 **Always / Only when I'm away / Never**。选 **Only when I'm away** 时，你人在电脑前就不发常规提醒，但审批和问题照发；
5. 需要子代理完成提醒的话，单独打开 **Sub-agent Completions**；
6. 点 **Send Test** 验证送达。

推送预览是端到端加密的：Agent 端用 **AES-256-GCM** 加密，只在手机上解密，推送中继和系统推送服务读不到内容；加密不可用时宁可不发正文，只发无内容提醒。锁屏表现：Android 用私有可见性加通用锁定预览；iOS 在锁屏或解密密钥不可用时回退成无内容的通用提醒。

## 五、配好之后能干什么

几个最能体现手机端价值的点：

- **通知里批准**：Agent 要跑需要确认的操作时，审批直接变推送，锁屏上点一下就行。之前必须坐到电脑前处理的事，路上也能批；
- **Routines**：直接说「每个工作日早上 7 点，把日程、要处理的邮件和天气发我」，它就建成定时任务。注意交付默认进 Hermes 的 inbox，要推到手机得在通知里勾 **Automations & Deliveries**；
- **语音**：实时免提对话，也可以发语音消息；
- **多 Agent 和群聊**：每个 Agent 有独立的名字、头像、技能和记忆，可以把多个 Agent 拉进同一个群聊；
- **桌面端同步**：电脑上开头的对话，手机上接着聊；
- **系统集成**：锁屏和灵动岛的 Live Activity 显示哪些 Agent 在干活；Siri、快捷指令、控制中心、操作按钮都能发起对话或语音；支持分享扩展；Face ID 锁 App；
- **iPhone 数据访问**：经授权后 Agent 可以读日历、提醒事项、通讯录、位置、闹钟和计时器、Apple 健康；每个 Agent 初始权限为零，逐个授权；健康数据只读，不会改也不会删。

## 六、安全：几个不要省的地方

- **9120 绝不裸奔**：要么走 SSH 模式，要么只走 Tailscale Serve / Cloudflare Tunnel / 终止 TLS 的反向代理并配 Nous Portal OAuth；
- **不用 `tailscale funnel`**，**不在 Cloudflare Tunnel 前面套 Cloudflare Access**；
- **只装官方 App**：凭证只输入给 Nous Research 发布的 App；输错地方立刻去 portal 吊销 key；官方 App 没有扫码连接入口，带扫码配对的是第三方客户端或插件；
- **审批模式**：默认 `smart`，由一个模型自动放行它认为低风险的命令。想让每一步都人工确认，在主机上执行：

  ```bash
  hermes config set approvals.mode manual
  ```

- **SSH 模式收好 SSH 凭据**：用专用账号 + 私钥 + passphrase，别把 root 密码填进 App；
- 能批准动作的手机等同于主机的 shell 访问权，手机本身要设锁屏密码，App 再开 Face ID 锁。

## 七、故障排查

| 现象 | 先查什么 | 处理 |
| --- | --- | --- |
| 手机连不上 | 手机 Tailscale 是否 Connected、主机是否唤醒并已登录 | 确认后台运行开启；主机上 `hermes gateway status` 应为 enabled + active (running) |
| Web access 不是 Running | `hermes webapp --status` 是否输出 `Serving at http://127.0.0.1:9120` | 显示 `Unavailable` 或 gateway 未运行时，按提示的原因处理后 `hermes gateway restart` |
| 地址被拒 / 连不上 | 地址里是不是带了 `:9120` | 去掉端口，只填 `https://<your-hostname>` |
| 通知配对失败或插件缺失 | `hermes plugins list` 里 `hermes-mobile-app-connector` 是否安装且启用 | `hermes plugins install hermes-mobile-app-connector && hermes plugins enable hermes-mobile-app-connector && hermes gateway restart --detach`，再重试 Set up notifications |
| Cloud 推送不响 | Cloud 网关的版本 | 升到 v1.0.6 及以上（上架当天的补丁修了 Hermes Cloud 的移动推送），然后重跑一遍 mobile setup |
| SSH 模式连不上 | 用电脑执行 `ssh user@host hermes gateway attach --json` 能否返回 JSON | 确认该账号非交互 SSH 的 PATH 里有 `hermes`；首次连接先完成 host key 信任；网关没跑时 App 会用 `attach --start` 拉起 |
| 旧教程让你开 9119 dashboard | 9119 的旧 dashboard 已弃用 | 统一用 9120 的 Webapp |

## 八、费用与订阅的几个细节

- **App 免费，自建免费**。Hermes Agent 本身是 MIT 开源，自己跑只需要付硬件和模型费用；订阅和 credits 只跟 Hermes Cloud 和 Nous Portal 有关；
- **Cloud 套餐**：官网列的是 Free（仅免费模型、按量付费）、Plus \$20 / 月、Super \$100 / 月、Ultra \$200 / 月；App 内购价和官网可能不一致，以商店页面为准；
- **取消订阅**要去 App Store 或 Google Play 里取消，删 App 不会取消订阅；取消后已付费周期内仍可用，Cloud agent 不会被删，之后从账户 credits 扣；
- **换手机恢复**：iOS 在 App 内商店点 **Restore Purchases**；Android 用同一 Google 账号和 Nous 账号自动同步；
- **套餐或 credits 不见了**：多半是登成了第二个 Nous 账号（比如用了 Apple 的 Hide My Email），退出后用 portal 里显示的那个邮箱重新登录；
- **App 内商店是隐藏的**：账号已经有网页订阅或未结清网页账单时，内购入口会被故意藏起来，避免重复扣费——去 portal 管理网页订阅。

## 参考链接

- Hermes Mobile 官方文档：<https://hermesagent.com/docs/user-guide/mobile>
- Hermes Mobile 产品页：<https://hermesagent.com/mobile>
- App Store：<https://apps.apple.com/us/app/hermes-agent-by-nous-research/id6807440627>
- Google Play：<https://play.google.com/store/apps/details?id=ai.nousresearch.hermes.mobile>
- Nous Portal：<https://portal.nousresearch.com>
- Hermes Agent 仓库：<https://github.com/NousResearch/hermes-agent>
