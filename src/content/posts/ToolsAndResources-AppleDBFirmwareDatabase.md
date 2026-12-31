---
title: AppleDB：查询苹果固件构建号与 RC/正式版标记
published: 2026-12-09
updated: 2026-12-24
description: AppleDB 是社区维护的苹果固件数据库，可按构建号查到版本名、RC/beta 标记、支持机型与签名状态。本文以 iPadOS 26.7.4 为例，记录一次「苹果发布页没标 RC、设备刷新收不到更新、最后靠它的 rc 字段确认真相」的排查，并整理了它的数据来源、查询方式与时效边界。
category: 工具评测
tags: [Apple生态, iOS]
abbrlink: appledb-firmware-database
toc: true
---

前两天在追 iPadOS 26.7.4 的更新，被一个细节绊了一下。

苹果开发者发布页上，同一天挂出的两条记录是这样的：「iPadOS 27.3 RC (24C65)」明明白白写着 RC，而「iPadOS 26.7.4 (23H226)」没有任何标记。加上几个追踪站把它标成「正式版」，我就默认它已经公开推送，拿着 11 英寸 iPad Pro 反复刷新软件更新页——刷不出来。后来去查了 AppleDB，`rc: true` 摆在那里：当时它是候选版，不是正式版。

这次排查里，它是唯一一个把版本性质说清楚的地方。顺手把这个工具整理一下。

## AppleDB 是什么

一个社区维护的开源苹果固件库，作者是 emiyl，数据放在 GitHub 的 `littlebyteorg/appledb` 仓库，目前收录了 1900 多款设备、18000 多个固件版本。网页端在 `appledb.dev`，接口在 `api.appledb.dev`。

它**不是苹果官方项目**，这一点要先说清楚。它的价值在于：数据全部来自苹果公开的发布渠道，只是把散落在各处的构建号、机型映射、发布类型整理成了一份可查询的结构化数据。

## 数据从哪来

- **OTA 资产目录**：设备检查更新时访问的 Pallas 服务（`gdmf.apple.com`）和 `mesu.apple.com` 清单，会按机型返回可用的构建号、版本号、发布类型、下载地址和哈希值。`deviceMap`、`signed` 这些字段基本都源自这里。
- **恢复固件（IPSW）**：`updates.cdn-apple.com` 上的整包链接，用来补全校验值和签名状态。
- **苹果文档**：发布说明、安全公告（`support.apple.com/149xxx` 这类编号链接）抓来填进 `releaseNotes`、`securityNotes` 字段。
- **社区贡献**：机型参数、芯片、上市与停产日期这类静态信息靠人工整理和纠错。

## 怎么查

### 网页端

打开 `appledb.dev`，按构建号、版本号或机型搜索即可。单条记录有固定的短地址，例如 `appledb.dev/firmware/iPadOS/23H226`（正式版）和 `appledb.dev/firmware/iPadOS/23H226-RC`（对应的 RC 记录）。

### API

路径格式是 `/ios/{系统名};{build}.json`，其中系统名用它的内部标识：`iOS`、`iPadOS`、`macOS`、`watchOS`、`tvOS`、`visionOS`。注意 iPhone 写 `iOS`、iPad 写 `iPadOS`，虽然记录里 `osType` 都标成 iOS。分号在 URL 里要转义成 `%3B`。

这里的 `{build}` 是查询用的键：当 RC 和正式版是同一个构建号时，正式版用 `{build}`，RC 记录的键会加上 `-RC` 后缀（如 `iPadOS;23H226-RC`）；如果正式版换了构建号（如 27.3 RC 是 `24C65`、正式版是 `24C69`），则各用各的构建号。不确定有哪些键时，可以拉 `https://api.appledb.dev/ios/` 索引，它返回 `"系统;构建号"` 字符串的数组。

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

PowerShell 返回的是对象，12 月 24 日复查时的输出是：

```
version  : 26.7.4
build    : 23H226
rc       : False
beta     : False
released : 2026-12-14
```

`jq` 那条则直接吐出 JSON：

```json
{
  "version": "26.7.4",
  "build": "23H226",
  "rc": false,
  "beta": false,
  "released": "2026-12-14"
}
```

发文当天查 `23H226` 返回的还是上面那个 `26.7.4 RC`，正式版发布后才指向 `26.7.4`；想查当时那份 RC 数据，把地址里的 `23H226` 改成 `23H226-RC` 即可。

按机型标识反查设备同理，路径换成 `/device/{标识}.json` 就行，比如 `/device/iPad8,1.json` 会返回 `name`（`iPad Pro 11-inch (1st generation) Wi-Fi`）、`model`（`A1980`）等字段。我就是靠这个确认手里这台机器对应的是 `iPad8,1`。

### 值得看的字段

| 字段 | 语意 |
| --- | --- |
| `version` | 版本名：RC 带 `RC` 后缀（如 `26.7.4 RC`），测试版带 `beta N`，正式版是干净的版本号 |
| `build` | 构建号，与 URL 键对应；正式版与 RC 同构建号时，两条记录的 `build` 相同 |
| `rc` / `beta` | 布尔标记：`true` 分别表示 RC、beta；正式版两者均为 `false`（部分早期记录省略键，缺省按 `false` 读） |
| `deviceMap` | 这个构建支持的设备硬件标识列表（如 `iPad8,1`），可用 `/device/{标识}.json` 反查具体机型 |
| `signed` | 当前还在苹果签名列表里的设备标识列表（`deviceMap` 的子集），某台机器不在里面就不能再刷这个包 |
| `sources` | 固件下载来源列表（OTA / IPSW），含苹果 CDN 地址与哈希；IPSW 文件名里也带版本号和构建号 |
| `released` | 这条构建记录自身的发布日期（RC 记 RC 发布日、正式版记正式版发布日），不代表对你机型开放推送的时间，个别记录可能暂未填写 |
| `releaseNotes` | 苹果版本更新说明链接 |
| `securityNotes` | 苹果安全公告链接，安全更新会挂在这里；回填可能滞后，刚发布时为空不代表不是正式版 |

## RC 到底怎么判

最稳的判法是：**`version` 后缀和布尔字段一起看，两边一致再下结论**。布尔字段看值是不是 `true`，不要只看键名存不存在——现在正式版记录一般会把 `rc` 和 `beta` 都显式写成 `false`，早期部分记录省略键也按否处理。

拿几个样本在 12 月 24 日拉取对比：

| 版本 | 接口文件名（`/ios/` 下） | `version` 字段 | `rc` | `beta` |
| --- | --- | --- | --- | --- |
| iPadOS 26.7.3（正式版） | `iPadOS;23H131.json` | `26.7.3` | `false` | `false` |
| iPadOS 27.3（RC） | `iPadOS;24C65.json` | `27.3 RC` | `true` | `false` |
| iPadOS 27.3 beta 3 | `iPadOS;24C5058a.json` | `27.3 beta 3` | `false` | `true` |
| iPadOS 26.7.4（RC 记录） | `iPadOS;23H226-RC.json` | `26.7.4 RC` | `true` | `false` |
| iPadOS 26.7.4（正式版） | `iPadOS;23H226.json` | `26.7.4` | `false` | `false` |

可以看到，同一构建号 `23H226` 从 RC 转到正式版后，`build` 没变，`version` 变成了干净的 `26.7.4`，`rc` 也变成了 `false`；正式版 IPSW 文件名里同样不带 `RC`（如 `iPad_Pro_A12X_26.7.4_23H226_Restore.ipsw`），翻 `sources` 也能顺手佐证。

## 这次为什么会误判

复盘一下，坑有三层：

1. **苹果自己的页面没标**。同批的 27.3 写明了 RC，26.7.4 却是光秃秃的构建号，看起来就像正式版。
2. **媒体口径互相矛盾**。国内自动稿说它「面向所有支持 iPadOS 26 的 iPad，可在设置里检查安装」，国内 beta 追踪站标成「正式版」，而德国、巴西的站点直接写成「iPadOS 26.7.4 RC」。
3. **我自己的错**：把「苹果没标注」当成了「已确认是正式版」。

补一个关于机型的细节（发文时把标识区间读错了，一并更正）：这个构建的 `deviceMap` 一共 14 个标识，对应 5 款机型——`iPad8,1`–`4` 是 11 英寸 iPad Pro（第 1 代），`iPad8,5`–`8` 是 12.9 英寸 iPad Pro（第 3 代），`iPad11,1`–`2`、`iPad11,3`–`4`、`iPad11,6`–`7` 分别是 iPad mini（第 5 代）、iPad Air（第 3 代）和 iPad（第 8 代）。我手里这台 `iPad8,1` 就在里面，当时刷不到纯粹是因为它还是 RC。

## 时效与边界

- **新构建入库很快**，通常几分钟到几小时；RC 和 beta 尤其快。
- **API 比数据库略慢**。它是一份静态数据，托管在仓库的 `gh-pages` 分支上，靠提交时重新生成，可能落后几十分钟。
- **字段回填偏慢**。安全公告、发布说明、甚至 `released` 日期都可能晚于正式版发布才补齐，刚发版时这几个字段为空不能直接当成「还没发布」。
- **`released` 不等于推送时间**。它只是这条构建记录的发布日期（比如 RC 记录上是 12 月 7 日），到了这个日期不代表你的机器已经开始收到更新。
- **它判不了「公开推送开没开」**。这要看两个更靠前的信号：设备里「设置 → 通用 → 软件更新」有没有出现，以及苹果安全性发布页（[support.apple.com/zh-cn/100100](https://support.apple.com/zh-cn/100100)）有没有新增条目。`signed` 只说明苹果还在签这个包，不等于正在面向你推送。

## 小结

AppleDB 替代不了苹果的发布节奏，也不能告诉你「现在能不能升级」。但当你需要确认「这个构建号到底是什么性质、覆盖哪些机器、还在不在签名」时，它是最快的交叉验证源——这次它就是唯一一个没有含糊其辞的地方。
