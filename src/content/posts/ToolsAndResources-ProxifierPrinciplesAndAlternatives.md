---
title: Proxifier 的作用、底层原理与开源替代方案
published: 2026-12-09
updated: 2026-12-09
description: Proxifier 不提供代理节点，而是把不支持代理的软件强制送进本地 SOCKS/HTTP 代理。本文梳理它的作用、Windows（LSP/WFP）与 macOS（Network Extension）底层原理，并整理 ProxyBridge、sing-box/Clash TUN、proxychains-ng 等开源替代。注：Antigravity 2.39.0 起已原生遵循系统代理，文中相应场景不再需要 Proxifier。
category: 工具评测
tags: [效率工具, Antigravity, macOS, 代理与网络]
abbrlink: proxifier-principles-and-alternatives
toc: true
---

:::warning[2026-12-08 更新：Antigravity 已不需要 Proxifier，也不再需要 TUN]
Antigravity 2.39.0（2026-12-08 发布）修复了「Windows 与 macOS 上的登录和后台请求忽略操作系统代理设置、只有设置代理环境变量才不会超时」的问题，官方更新日志原文：

> Fixed an issue where sign-in and backend requests on Windows and macOS ignored OS system proxy settings and timed out unless proxy environment variables were set.

修复之后，代理客户端只要打开**系统代理（System Proxy）** 就够了：Antigravity 会直接读系统代理设置来完成登录和模型请求，TUN 虚拟网卡和 Proxifier 按进程分流**都不再必要**。

本文的通用部分（Proxifier 的作用、底层原理、开源替代方案与选型表）依然成立，只有「专门给 Antigravity 配 Proxifier」这一个具体用例已经过时，相关段落可以当作历史背景看。
:::

之前写过一篇实战记录，介绍如何[在 Proxifier 中为 Antigravity 配置按进程分流](/posts/proxifier-antigravity-setup/)。这篇把视角拉远一点，系统梳理一下 Proxifier 到底解决什么问题、在操作系统底层是如何工作的，以及如果你不想折腾付费激活码或需要 Linux / UDP 支持，有哪些靠谱的开源替代方案。

## Proxifier 的作用是什么

**Proxifier** 是一款跨平台（Windows / macOS）的**系统级透明代理与分流客户端**。需要明确的是，它本身**不提供代理服务器**，而是作为本机的「流量调度器」，把应用程序发出的网络连接强制转发到你已有的 SOCKS4 / SOCKS5 / HTTP(S) 代理服务器上。

它主要解决五个常见痛点：

1. **让不支持代理的软件走代理**：很多桌面客户端、命令行工具、IDE 插件、数据库客户端或老旧软件，既没有内置代理配置，也不遵循系统的 HTTP 代理设置；Proxifier 可以让它们在「无感知」的情况下强制走代理。
2. **按进程 / 目标精准分流**：可以设定精细规则，例如只让 `git.exe` 或某个 IDE 进程走代理、其余全部直连（比如之前给 [Antigravity 配置单独分流](/posts/proxifier-antigravity-setup/)），也可以按目标域名、IP 段或端口决定直连、走代理还是直接阻断。
3. **代理链与容错**：支持多级串联代理（Proxy Chain，A → B → 目标），或配置主备故障自动切换（Failover）。
4. **防止 DNS 泄漏**：可以把域名解析交给远端代理完成，既避免本地 DNS 污染或泄漏，也能解析只有代理端才能访问的内网域名。
5. **实时连接监控与排错**：内置直观的 GUI 日志与连接列表，能实时看到每个进程正在连接哪些域名和 IP、命中了哪条规则以及流量情况，排查「到底哪个子进程没走代理」非常顺手。

## 底层实现原理

Proxifier 的核心原理是：**在操作系统网络栈中拦截（Hook / 重定向）应用程序发起的网络连接，将其改写为发往代理服务器的协议握手（如 SOCKS5 握手或 HTTP `CONNECT`）**。不同平台的底层实现机制有所不同：

### Windows 端：从 Winsock LSP 到 WFP 内核驱动

- **早期版本（Winsock LSP）**：通过注册 **LSP（Layered Service Provider）** 动态链接库，插入 Windows 的 Winsock 调用链，在用户态劫持应用的 `connect` / `WSAConnect` 等网络 API。但 LSP 已被微软废弃，而且对 UWP / 沙箱应用以及绕过 Winsock 的程序兼容性不佳。
- **现代版本（v4+，WFP 驱动 + Hook 混合）**：核心转向 **WFP（Windows Filtering Platform）** 内核级网络过滤驱动。它在内核的传输层 / ALE 层拦截 TCP 建连请求（同时天然拿到准确的进程路径与 PID），再把流量重定向到本地中转服务，封装后发往上游代理。
- **域名识别与远程解析**：当应用先发起 DNS 查询时，Proxifier 会拦截解析流程，或借助 **Fake-IP（虚拟 IP 映射）** 机制记录「域名 ↔ 临时 IP」的对应关系；待应用发起 TCP 连接时再还原出原始域名，直接把域名通过 SOCKS5 / HTTP 发给代理端解析，从而同时实现「按域名分流」与「远程 DNS 解析」。

### macOS 端：Network Extension 透明代理

- 早期版本依赖内核扩展（KEXT）；从 macOS Big Sur（11）起，苹果逐步废弃了网络 KEXT。
- 现代 Proxifier（v3+）全面迁移到苹果官方的 **Network Extension（`NETransparentProxyProvider`）** 框架，由系统内核将匹配规则的 TCP 流直接交给 Proxifier 透明接管并转发。

### 架构上的主要局限

Proxifier 的设计重心一直在 **TCP** 流量上，对原生 **UDP** 流量（例如 QUIC / HTTP3、语音通话、多数联机游戏）历来支持极弱或不支持，且官方没有提供 Linux 版本。

## 开源替代方案

按技术路线与使用场景，目前主流的开源替代可以分为四类：

### 1. 最直接的对标替代（按进程强制走 SOCKS/HTTP，带 GUI）

- **[ProxyBridge](https://github.com/InterceptSuite/ProxyBridge)**（Windows / macOS / Linux）
  - 目前定位最接近 Proxifier 的现代开源替代。底层分别采用 **WinDivert**（Windows）、**Network Extension**（macOS）和 **Netfilter NFQUEUE**（Linux）做内核级拦截，支持按进程精细配置规则，并且**原生支持 TCP 和 UDP（含 QUIC）**，同时提供 GUI 和 CLI。

### 2. 现代全能主流方案（TUN 虚拟网卡 + 规则分流）

过去常见的「代理工具 + Proxifier」组合，如今在很多场景下可以直接用支持 **TUN 模式**的代理客户端一站式替代：

- **核心引擎**：**[sing-box](https://github.com/SagerNet/sing-box)** / **[mihomo（原 Clash.Meta）](https://github.com/MetaCubeX/mihomo)**
- **常用开源 GUI**：**[Clash Verge Rev](https://github.com/clash-verge-rev/clash-verge-rev)**、**FlClash**、**[v2rayN](https://github.com/2dust/v2rayN)**（支持调用 sing-box / mihomo 内核）
- **原理与权衡**：在系统创建一张虚拟网卡（TUN），通过路由表在 IP 三层接管所有不走系统代理的流量，天然支持 **TCP + UDP**、Fake-IP 防泄漏，也支持通过 `PROCESS-NAME` 按进程名或路径分流。
- **与 Proxifier 的差异**：TUN 模式接管的是整机路由表，如果规则写得不够细，全机流量都绕进虚拟网卡容易干扰内网或特定本地服务（这也是之前在 [Antigravity 配置](/posts/proxifier-antigravity-setup/) 里改用按进程拦截的原因）；但如果本来就需要全局智能分流，TUN 方案更省心。

### 3. Windows 轻量 / 专项替代

- **[Netch](https://github.com/netchx/netch)**（Windows）
  - 基于 WinDivert / WFP / NF2 驱动实现按进程接管 **TCP + UDP**，最初主打游戏加速，也常被用来替代 Proxifier 的按进程分流功能（项目迭代较慢，但机制成熟）。
- **[proxychains-windows](https://github.com/shunf4/proxychains-windows)**（Windows）
  - 命令行工具，基于 DLL 注入与 API Hook，无需安装系统驱动，适合临时只让某一条终端命令走代理（例如 `proxychains4.exe git clone ...`）。

### 4. Linux / macOS 命令行与底层工具

- **[proxychains-ng](https://github.com/rofl0r/proxychains-ng)**（Linux / macOS）
  - 最经典的 CLI 代理工具，利用 `LD_PRELOAD`（macOS 为 `DYLD_INSERT_LIBRARIES`）劫持动态链接程序的 `connect` 调用。缺点是不支持 UDP，且对静态编译程序（如 **Go 编译的二进制文件**）以及开启了 SIP 保护的 macOS 系统自带程序无效。
- **[graftcp](https://github.com/hmgle/graftcp)**（Linux）
  - 基于 Linux `ptrace` 系统调用跟踪拦截连接，正好补齐 `proxychains-ng` 的短板——**对 Go、Rust 等静态编译程序同样有效**。
- **[redsocks](https://github.com/darkk/redsocks)**（Linux）
  - 配合 `iptables` / `nftables` 实现内核级透明代理，适合在 Linux 桌面或服务器上按全局、用户（UID）或 cgroup 转发到 SOCKS / HTTP。
- **[tun2proxy](https://github.com/tun2proxy/tun2proxy)** / **[tun2socks](https://github.com/xjasonlyu/tun2socks)**（跨平台，Rust / Go）
  - 偏底层的轻量命令行工具，职责非常纯粹：把一张 TUN 虚拟网卡的所有流量转换成 SOCKS5 / HTTP 代理流量，适合需要自行编排路由脚本的开发者。

## 选型参考

| 你的需求 | 推荐方案 |
| :--- | :--- |
| 想要一个 **Proxifier 风格**的跨平台 GUI 工具，把已有 SOCKS5 / HTTP 套给指定进程 | **ProxyBridge** |
| 日常科学上网 / 开发分流，希望一站式管理节点且同时兼容 TCP / UDP | **Clash Verge Rev / FlClash / sing-box**（开启 TUN 模式 + 进程规则） |
| 只需要在 Linux / macOS 终端临时代理一两条命令 | **proxychains-ng**（Go 等静态编译程序用 **graftcp**） |
| Windows 下不想装驱动，偶尔临时代理单个命令行程序 | **proxychains-windows** |
