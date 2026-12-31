---
title: 让 Hermes Agent 自己升级自己
published: 2026-11-29
description: 把这篇文章的链接发给 Hermes，它就能把自己升级好：自己查版本、用 systemd-run 在独立单元里发起升级、结束回合等在途回合收尾、重启网关并核对版本。服务器上部署的 Hermes 不用 SSH、不用手动敲命令，v0.23.2 → v0.23.5 实操记录。
category: 实践记录
tags: [Agent, Hermes]
toc: true
abbrlink: hermes-agent-upgrade-guide
---

> 实操于 2026 年 11 月，以 v0.23.5 为准。命令和日志都来自一台 Ubuntu 服务器上用 git 安装的 Hermes。

今天把服务器上的 Hermes 从 v0.23.2 升到了 v0.23.5。整个过程我没碰 SSH，也没敲一条命令——在飞书里跟它说了要升级，它自己查版本、自己发起升级、自己核对结果，最后还写了一篇复盘笔记。这篇就是照着它的复盘重新整理的，顺便把「怎么让任何一台服务器上的 Hermes 自己升级好」讲清楚。

「让 Hermes 自己升级自己」这个说法，我在[接入 Agnes 那篇](/posts/hermes-agent-agnes-setup/)里就写过，但当时有个最关键的点没有讲：**升级命令不能在它自己的会话里直接跑**，否则升级和会话会互相等待，卡死不动——这个坑 11 月 11 日踩过一次。正确做法是让它把升级交给 systemd 托管，这正是本文的核心。

:::tip[一句话结论]
升级本身只要一条命令，难点不在命令，而在「由谁来执行」：必须让它在脱离 agent 会话的独立 systemd 单元里跑。做到了这一点，剩下的就可以全部交给 Hermes——你只需要把这篇文章发给它。
:::

## 太长不看版：把这篇文章发给它就行

**最省事的用法**：在飞书（或其他消息入口）里，把这篇文章的链接发给 Hermes，加一句「照这篇文章把自己升级到最新版」，剩下的它自己会完成。对部署在服务器上的 Hermes 来说格外方便——**不需要 SSH 远程连接服务器，也不需要自己敲任何命令**。

它接手后会走完整个过程：

1. **查当前版本**：`git -C ~/.hermes/hermes-agent describe --tags`。git 安装的 Hermes，仓库里的 tag 就是权威版本号，秒级返回；
2. **发起升级**：`systemd-run --user --collect $(command -v hermes) update --yes`，把升级放进一个独立于会话的 systemd 单元，拿到返回的单元名（如 `run-xxx.service`），然后**立刻结束回合**，不守在会话里等；
3. **升级自动进行**：会话一空闲，升级器等到「在途回合全部结束」，依次拉取代码、切换到新版本、重启网关、做 fleet 版本核对——本次全程约 3 分钟；
4. **核对结果**：几分钟后新开一个回合问它「升级好了吗」，它用 `journalctl --user -u run-xxx.service --no-pager` 查日志汇报。日志末尾出现 `Fleet version check: ... up to date` 就是成功。

前提只有一个：Hermes 是 git 安装的，网关跑在用户级 systemd 里（`hermes gateway install` 默认就是这样装的）。其他安装形态怎么办，见第七节。

> 为什么必须绕道 systemd：升级器要等「在途回合全部结束」才动手，而会话里发起的升级进程，回合一结束就会被清理——两头互相等待，就是死锁。systemd 单元不随会话结束被杀，死锁就不存在了，详见第三节。

## 一、这次升级的结果

| 项目 | 内容 |
| --- | --- |
| 起始版本 | v0.23.2（仓库停在 commit `ae2a81ccc0`） |
| 目标版本 | v0.23.5（commit `a428f5344f`），stable 通道当时的最新版 |
| 耗时 | 约 3 分 23 秒（16:00:17 启动，16:03:40 完成） |
| 结果 | default profile 的 `hermes-gateway` 重启到了新 commit，fleet 版本核对显示 up to date |

表里有两个词先解释一下：Hermes 支持同时维护几套配置，每一套叫一个 **profile**，`default` 是默认那套；本机所有在跑的网关服务合起来叫 **fleet**，升级的最后一步就是逐个核对它们是不是都跑在了新版本上。

## 二、Hermes 是怎么升级的

先弄清三个词，后面会反复用到：

- **网关（gateway）**：Hermes 的常驻后台服务。你在飞书里发的消息、它调用的工具，都在网关里跑。装好之后它就一直待在后台，相当于一个不下班的值班员；
- **回合（turn）**：你发一条消息，Hermes 思考、调用工具、回复，回复发完算一个回合；
- **在途回合**：还没结束的回合。

### 升级 = 切代码 + 重启网关

我的 Hermes 是 git 安装的：源码放在 `~/.hermes/hermes-agent`，命令行里的 `hermes` 只是一个 73 字节的启动脚本，真正干活的是 `~/.hermes/bin/hermes`。所以「升级」说白了就是两件事——把 git 仓库切到新版本的 tag（可以理解成给某个 commit 贴的版本号标签），再把正在跑的网关重启。

`hermes update` 背后按顺序做了这几件事：

1. 检查 fleet，找到正在跑的网关服务（这次是 default profile 这一个）；
2. 清理 git 里冗余的 pack 文件（这次释放了 15 MB）；
3. **等所有在途回合结束**（最多等约 1885 秒），避免拉代码或重启把进行中的对话截断；
4. fetch 远端、切到目标 commit 并 pull 更新源码，随后重启网关；
5. 重启之后做一次 fleet 版本核对，确认每个网关都跑在新 commit 上。

### 为什么要等，而不是直接重启

网关是常驻服务，里面可能正有对话和工具调用在进行。硬重启会把会话拦腰截断，丢掉还没落盘的上下文。所以升级器选择「先等在途回合都收尾，再重启」——用一点等待时间，换会话数据的安全。

这个设计本身很合理，但正是它引出了下面的坑。

## 三、真正的坑：不能在自己的会话里跑升级

打个比方。网关是一家正在营业的店，`hermes update` 是装修队，装修队的规矩是**等店里所有客人走光才开工**，免得打断客人的谈话。

现在你是在 agent 会话里叫的装修队，也就是在店里叫的。麻烦来了：

1. **你自己就是客人**。你这个回合还没结束，装修队就不开工；
2. **店规是打烊清场**。Hermes 在回合结束时，会清理这个会话里启动的所有后台进程，装修队也在其中。

于是两头堵死：你不走，装修队不动工；你一走，装修队被清场。这就是死锁。

```mermaid
flowchart TB
    subgraph good["✅ 用 systemd-run 发起"]
        direction TB
        G1["Hermes 发起升级，进程交给 systemd"] --> G2["立刻结束回合"]
        G2 --> G3["会话清场，管不到 systemd 里的进程"]
        G3 --> G4["升级继续：拉代码 → 重启网关 → 核对版本"]
    end
    subgraph bad["❌ 在会话里直接跑"]
        direction TB
        B1["Hermes 启动 hermes update"] --> B2["升级器开始等：在途回合全部结束"]
        B2 --> B3["可当前回合就是这个会话<br/>回合不结束，升级就一直等"]
        B3 --> B4["回合一结束<br/>会话的后台进程被清理，升级被杀"]
    end
```

换成技术语言，是这三件事凑到了一起：

- 升级命令如果由 agent 会话里的后台进程执行，它的生命周期就绑定在当前会话上；
- Hermes 在回合结束时会清理会话内的后台进程（对应 `agent_close`）；
- `hermes update` 必须等在途回合结束才能重启网关，而当前回合正是这个会话本身。

结果就是：回合不结束，升级永远等不到；回合一结束，进程被杀，升级永远完不成。

### 解法：把装修队挂到「物业」名下

物业就是 systemd——Linux 的服务管理器，开机自启、看日志、重启服务都归它管，它管理的每一个服务叫一个「单元」。把升级进程交给用户级 systemd 托管，它的生命周期就和 agent 会话脱钩了：会话结束、清场，都管不到它。

于是分工变简单了：agent 只负责「发起」和「事后查日志」。发起之后立刻结束回合，会话一空闲，升级器等的条件就满足了，自己接着往下跑。

## 四、三步操作

### 第 1 步：确认当前版本

```bash
git -C ~/.hermes/hermes-agent describe --tags
```

这次输出 `v0.23.2`。

为什么不用 `hermes --version`：实测它会挂起超过 30 秒；而 git 仓库里的 tag 就是权威的版本来源，查询零副作用，秒级返回。

### 第 2 步：在独立的 systemd 单元里执行升级

```bash
systemd-run --user --collect $(command -v hermes) update --yes
```

执行后马上会返回一个单元名，比如 `run-xxx.service`，记下来给第 3 步用。

三个参数各管一件事：

| 参数 | 作用 |
| --- | --- |
| `--user` | Hermes 网关本身就跑在用户级 systemd 里，升级要重启的也是用户单元，这样权限和日志归属是一致的 |
| `--collect` | 单元一结束就自动回收，不留僵尸单元；日志仍然可以用 journalctl 回查 |
| `--yes` | 非交互执行。升级器中途如果弹确认提示，在没有终端可以交互的环境里会直接挂死 |

`$(command -v hermes)` 的作用是先把 `hermes` 命令的完整路径解析出来，再交给 systemd 执行，避免在 systemd 的环境里找不到命令。

### 第 3 步：用 journalctl 看进度，别守在会话里等

```bash
journalctl --user -u run-xxx.service --no-pager
```

`run-xxx.service` 换成第 2 步返回的单元名。

为什么要离开会话去查日志：单元日志按单元归档，等待、拉取、重启、核对的全过程都能事后复盘；而在会话里反复轮询，会让回合一直不结束，反而拖慢升级器正在等的那一步。

这次日志里的关键几行：

```
Waiting up to 1885s for in-flight turns
Pulling updates
✓ Update complete!  (v0.23.2 → v0.23.5)
Fleet version check: default @ a428f534 up to date
```

## 五、怎么确认升级成功：三条证据缺一不可

| 证据 | 怎么看 | 说明什么 |
| --- | --- | --- |
| 1. 源码 tag | `git -C ~/.hermes/hermes-agent describe --tags` 输出 `v0.23.5` | 磁盘上的源码已经切到了目标版本 |
| 2. 升级器日志 | 单元日志里出现 `✓ Update complete! (v0.23.2 → v0.23.5)` | 升级程序自己认为做完了 |
| 3. fleet 核对 | 日志末尾 default 网关在新 commit 上、标记 up to date，pid 也变了 | 正在运行的网关真的换了版本 |

为什么要三条都看：源码 tag 只代表磁盘上的状态，日志只代表「升级程序自认为完成」，只有 fleet 核对通过，才能证明「正在运行的网关」确实跑在了新版本上。pid 变了，说明旧进程确实退出了。

## 六、万一要回滚

git 安装最大的好处是：版本就是一个 commit，任何历史版本都回得去。

```bash
# 1. 切回旧版本（tag 本地就有，不需要联网）
git -C ~/.hermes/hermes-agent checkout v0.23.2

# 2. 重启网关（我的网关单元名是 hermes-gateway.service，已设为开机自启）
systemctl --user restart hermes-gateway

# 3. 验证：看 pid 变了没有，再确认 tag
systemctl --user status hermes-gateway
git -C ~/.hermes/hermes-agent describe --tags
```

三点说明：

- **为什么不用 `hermes update` 回滚**：更新器只认通道内最新的 tag（stable 通道就是最近的 stable 版），往回退只能手动 `git checkout`；
- **跨大版本回滚注意依赖**：像这次 v0.23.2 ↔ v0.23.5 这种小版本互切通常直接重启即可；但如果跨了较大版本、Python 依赖有变动，重启报错时需在仓库目录同步重装一次依赖（例如 `uv sync`）；
- **更新窗口内别手动动仓库**：fetch、切换、pull 正在进行的时候，不要对这个仓库做 git 操作，免得和更新器互相踩踏。

## 七、几个常见疑问

### 为什么用 systemd-run，而不是 nohup 或 setsid

三者都能让进程脱离会话，差别在善后。`nohup` / `setsid` 的日志要自己重定向到文件，没有按单元归档，也不会自动回收。`systemd-run` 多给三样东西：用 journalctl 按单元查日志、`--collect` 结束即回收，以及和网关自身（`hermes-gateway.service`）同一套管理通道——排查、重启、回滚都走用户级 systemd，不用记两套办法。

### 最多要等多久

升级器给的兜底上限是约 1885 秒，也就是 31 分钟；实际等多久，取决于当前最长的在途回合什么时候收尾。这次全程只花了几分钟，因为 agent 把回复发出去、回合一结束，升级器等的条件就满足了。

所以正确姿势是：发起之后立刻结束回合，别守着轮询——轮询本身会让回合一直不结束，越等越慢。

### 网关重启后，飞书里的会话会丢吗

不会。会话历史存在磁盘上的 `state.db` 里，网关只是入口，重启之后原会话接着聊，只有重启那几秒的消息不会被处理。这次升级的复盘对话本身就是跨过升级继续下来的，上下文没有断。

### 不是 git 安装的，怎么更新

- **安装器装的**：重跑一行命令 `curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash`；
- **Docker**：拉取 `nousresearch/hermes-agent:stable` 镜像，重建容器；
- **Microsoft Store**：自动更新；
- **安装器版桌面 App**：随下一个捆绑版本更新。

### 中途失败了怎么办

- **fetch / pull 失败**（多半是网络问题）：直接重跑第 2 步那条命令。git 的切换是原子的，失败时工作区还留在原版本，可以放心重试；
- **重启后网关没起来**：先 `journalctl --user -u hermes-gateway` 看日志，再按第六节的方法回滚。

## 参考链接

- Hermes Agent 仓库：<https://github.com/NousResearch/hermes-agent>
- 各版本发行说明（v0.23.3 / v0.23.4 / v0.23.5）：<https://github.com/NousResearch/hermes-agent/releases>
- 官方文档（更新机制与 CLI 参考）：<https://hermes-agent.nousresearch.com/docs>
- 同系列文章：[Hermes Agent 配置笔记](/posts/toolsandresources-hermesagentconfiguration/)、[Hermes Agent 接入 Agnes AI](/posts/hermes-agent-agnes-setup/)、[Hermes Agent 接入 NVIDIA NIM 做 Fallback](/posts/hermes-agent-nvidia-nim-setup/)

> 一句话总结：把这篇文章发给 Hermes，它自己就能升级好——核心是把升级放进和 agent 会话解耦的 systemd 单元里：先让会话收回合，再让升级接着跑，死锁就解开了；而版本不过是一个 commit，随时回得去。
