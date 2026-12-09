---
title: 【工具分享】AppleDB：查询苹果固件构建号与 RC/正式版标记
published: 2026-12-09
description: AppleDB 是社区维护的苹果固件数据库，可按构建号查到版本名、RC/beta 标记、支持机型与签名状态。本文以 iPadOS 26.7.4 为例，记录一次「苹果发布页没标 RC、设备刷新收不到更新、最后靠它的 rc 字段确认真相」的排查，并整理了它的数据来源、查询方式与时效边界。
tags: [工具分享, Apple]
abbrlink: appledb-firmware-database
toc: true
---

这两天在追 iPadOS 26.7.4 的更新，被一个细节绊了一下。

苹果开发者发布页上，同一天挂出的两条记录是这样的：「iPadOS 27.3 RC (24C65)」明明白白写着 RC，而「iPadOS 26.7.4 (23H226)」没有任何标记。加上几个追踪站把它标成「正式版」，我就默认它已经公开推送，拿着 11 英寸 iPad Pro 反复刷新软件更新页——刷不出来。后来去查了 AppleDB，`rc: true` 摆在那里：它是候选版，不是正式版。

这次排查里，它是唯一一个把版本性质说清楚的地方。顺手把这个工具整理一下。

## AppleDB 是什么

一个社区维护的开源苹果固件库，作者是 emiyl，数据放在 GitHub 的 `littlebyteorg/appledb` 仓库，目前收录了 1900 多款设备、18000 多个固件版本。网页端在 `appledb.dev`，接口在 `api.appledb.dev`。

它**不是苹果官方项目**，这一点要先说清楚。它的价值在于：数据全部来自苹果公开的发布渠道，只是把散落在各处的构建号、机型映射、发布类型整理成了一份可查询的结构化数据。

## 数据从哪来

- **OTA 资产目录**：设备检查更新时访问的 Pallas 服务（`gdmf.apple.com`）和 `mesu.apple.com` 清单，会按机型返回可用的构建号、版本号、发布类型、下载地址和哈希值。`deviceMap`、`signed` 这些字段基本都源自这里。
- **恢复固件（IPSW）**：`updates.cdn-apple.com` 上的整包链接，用来补全校验值和签名状态。
- **苹果文档**：发布说明、安全公告（`support.apple.com/149xxx`）的链接，抓来填进 `releaseNotes`、`securityNotes` 字段。
- **社区贡献**：机型参数、芯片、上市与停产日期这类静态信息靠人工整理和纠错。

## 怎么查

### 网页端

打开 `appledb.dev`，按构建号、版本号或机型搜索即可。单条记录有固定的短地址，例如 `appledb.dev/firmware/iPadOS/23H226`。

### API

路径格式是 `/ios/{系统名};{build}.json`，其中系统名用它的内部标识：`iOS`、`iPadOS`、`macOS`、`watchOS`、`tvOS`、`visionOS`。注意 iPhone 写 `iOS`、iPad 写 `iPadOS`，虽然记录里 `osType` 都标成 iOS。分号在 URL 里要转义成 `%3B`。

按系统挑一条即可。

**Windows（PowerShell）**

```powershell
Invoke-RestMethod -Uri "https://api.appledb.dev/ios/iPadOS%3B23H226.json" |
  Select-Object version,build,rc,beta,released
```

**macOS / Linux（bash / zsh，装了 jq）**

```bash
curl -s "https://api.appledb.dev/ios/iPadOS%3B23H226.json" \
  | jq '{version, build, rc, beta, released}'
```

**macOS / Linux（没有 jq，用系统自带的 Python 格式化）**

```bash
curl -s "https://api.appledb.dev/ios/iPadOS%3B23H226.json" \
  | python3 -m json.tool | head -n 20
```

**任意平台（Python 3，一条命令直接取字段）**

```bash
python3 -c "import json,urllib.request as u; r=u.Request('https://api.appledb.dev/ios/iPadOS%3B23H226.json', headers={'User-Agent': 'Mozilla/5.0'}); d=json.load(u.urlopen(r)); print({k: d.get(k) for k in ('version','build','rc','beta','released')})"
```

这里必须带 `User-Agent`。`urllib` 的默认 UA 是 `Python-urllib/3.x`，直接被这个 CDN 返回 403——我实测过，裸请求挂掉，换成浏览器 UA 就正常。curl 和 PowerShell 没这个毛病。

**不想装任何东西**：把 JSON 地址直接粘进浏览器地址栏，Chrome、Edge、Firefox 都会格式化显示，效果和 `python3 -m json.tool` 差不多。

PowerShell 返回的是对象，看起来是这样：

```
version  : 26.7.4 RC
build    : 23H226
rc       : True
beta     : False
released : 2026-12-07
```

`jq` 那条则直接吐出 JSON：

```json
{
  "version": "26.7.4 RC",
  "build": "23H226",
  "rc": true,
  "beta": false,
  "released": "2026-12-07"
}
```

顺便说一句，正式版记录里 `rc`、`beta` 两个键根本不存在，所以 `jq` 那行会输出 `null`，`python3 -m json.tool` 里也翻不到这两个字段——**查不到，本身就是信息**。

按机型标识反查设备同理，路径换成 `/device/{标识}.json` 就行，比如 `/device/iPad8,1.json` 会返回「iPad Pro 11-inch (1st generation) Wi-Fi、芯片 A12X、型号 A1980」。我就是靠这个确认手里这台机器对应的是 `iPad8,1` 到 `iPad8,8`。

### 值得看的字段

| 字段 | 含义 |
| --- | --- |
| `version` | 版本名，带 `RC` 或 `beta N` 后缀 |
| `rc` / `beta` | 布尔标记，正式版这两个都不出现 |
| `deviceMap` | 这个构建覆盖的机型标识列表 |
| `signed` | 当前是否还在苹果签名列表里，决定能不能刷 |
| `sources` | 苹果 CDN 上的 OTA / IPSW 地址，附哈希 |
| `released` | 入库日期，**不等于**公开发布日期 |
| `securityNotes` | 安全公告链接，安全更新会挂在这里 |

## RC 到底怎么判

这个库的字段是「有值才写」：**正式版里 `rc` 和 `beta` 两个键通常压根不存在**，读取时缺省即为否；RC 写 `"rc": true`，测试版写 `"beta": true`，两者互斥。26.7.4 特意写出了 `"beta": false`，就是为了说明「我是 RC，不是 beta」。

拿几个已知样本一对比就很清楚：

| 版本 | build | `version` 字段 | `rc` | `beta` |
| --- | --- | --- | --- | --- |
| iPadOS 26.7.3（正式版） | 23H131 | `26.7.3` | 无此键 | 无此键 |
| iPadOS 27.2.1（正式版） | 24B156 | `27.2.1` | 无此键 | 无此键 |
| iPadOS 27.3（RC） | 24C65 | `27.3 RC` | `true` | 无此键 |
| iPadOS 27.3 beta 3 | 24C5058a | `27.3 beta 3` | 无此键 | `true` |
| iPadOS 26.7.4 | 23H226 | `26.7.4 RC` | `true` | `false` |

所以最稳的判法是：**version 后缀和布尔字段一起看，两边一致再下结论**。26.7.4 的 version 写着 `26.7.4 RC`、`rc` 也是 true，交叉验证成立；而 26.7.3 的 version 是干净的 `26.7.3`，也没有 `rc` 键，才是真正的正式版。

## 这次为什么会误判

复盘一下，坑有三层：

1. **苹果自己的页面没标**。同批的 27.3 写明了 RC，26.7.4 却是光秃秃的构建号，看起来就像正式版。
2. **媒体口径互相矛盾**。国内自动稿说它「面向所有支持 iPadOS 26 的 iPad，可在设置里检查安装」，国内 beta 追踪站标成「正式版」，而德国、巴西的站点直接写成「iPadOS 26.7.4 RC」。
3. **我自己的错**：把「苹果没标注」当成了「已确认是正式版」。

补一个有意思的细节：这个构建确实已经划进了我这台机器的范围。`deviceMap` 里包含 `iPad8,1` 到 `iPad8,8`，也就是 11 英寸 iPad Pro（第 1 代）的全系型号；同代的 12.9 英寸 iPad Pro（第 3 代）反而不在这批里。所以不是设备不被支持，而是这一版还没到公开推送的阶段。

## 时效与边界

- **新构建入库很快**，通常几分钟到几小时；RC 和 beta 尤其快。
- **API 比数据库略慢**。它是一份静态数据，托管在仓库的 `gh-pages` 分支上，靠提交时重新生成，可能落后几十分钟。
- **字段回填偏慢**。安全公告、发布说明这类链接，经常要等苹果挂公告或维护者手动补，滞后几天很正常。
- **`released` 是入库日期**。26.7.4 在 12 月 7 日就入库了，但到今天普通用户的设置里仍然刷不出来。这条尤其容易误读。
- **它判不了「公开推送开没开」**。这要看两个更靠前的信号：设备里「设置 → 通用 → 软件更新」有没有出现，以及苹果安全性发布页（`support.apple.com/zh-cn/100100`）有没有新增条目。

## 小结

AppleDB 替代不了苹果的发布节奏，也不能告诉你「现在能不能升级」。但当你需要确认「这个构建号到底是什么性质、覆盖哪些机器、还在不在签名」时，它是最快的交叉验证源——这次它就是唯一一个没有含糊其辞的地方。

顺带记一笔后续：26.7.4 目前只有 iPadOS 一侧的 RC，iOS 26.7.4 还没出现，按节奏大概率会和 12 月 15 日（北京时间）的 iOS 27.3 正式版一起补齐。到时候再查一次 23H226，看它的 version 会不会从 `26.7.4 RC` 变成干净的 `26.7.4`，就能验证「同一个 build 直接转正」这个猜测。
