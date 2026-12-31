---
title: "解决 Gemini for Windows 必须开 TUN 才能登录：一行配置开启系统代理解析"
published: 2026-12-17
description: "Gemini for Windows 桌面客户端只开系统代理时登录必卡：浏览器授权成功，客户端换取 Token 却直连失败，Task 里选择本地文件夹的功能也出不来。根因是底层原生 curl 模块默认绕过系统代理，在 sys_preferences.json 里加一行 EnableProxyResolver: true 即可让它重新遵循系统代理，不必长期挂 TUN。"
category: 实践记录
tags: [开发与运维, 效率工具, AI前沿, Gemini, 代理与网络]
abbrlink: gemini-windows-enable-proxy-resolver
---

很多人在 Windows 上安装官方的 Gemini 桌面客户端后，都会遇到一个让人摸不着头脑的登录问题：代理软件已经开启了“系统代理”，点击登录后跳转浏览器也顺利完成了 Google 账号授权，页面明确显示 Authorization flow complete；可回到客户端一看，界面却一直卡死转圈，或者直接弹出登录失败。

此时只要把代理软件切到 TUN 模式（虚拟网卡接管全局流量），登录立刻就能通过。但对不少日常只开系统代理、不想长期挂着 TUN 网卡干扰局域网或本地开发服务的人来说，每次登个客户端都要切一次模式实在太折腾。

同样的原因还会连累另一个功能：现在 Gemini 客户端的 Task 已经支持选择本地文件夹，如果不开启下面这个开关，这个功能同样出不来。

其实，这并不是代理规则配错了，而是 Gemini for Windows 底层原生模块的一个默认行为导致的。不需要开 TUN，只需在本地配置文件里加上一行开关，就能让它老老实实走 Windows 系统代理。

:::tip[最省事的做法：把本文地址交给 Agent]
可以直接把这篇文章的地址（浏览器地址栏里的链接）发给具备本地文件读写权限的 Agent（如 Claude Code、Cursor 等），让它照着本文的步骤把 `EnableProxyResolver` 打开，你只需要关掉 TUN、重新登录。想自己动手的话，下面有手动编辑和 PowerShell 一键写入两种方式。
:::

## 为什么浏览器授权成功了，客户端却连不上？

Gemini for Windows 的外层虽然是 Electron（Chromium + Node.js）架构，渲染界面本身会自动跟随 Windows 系统代理，但它在底层负责 OAuth Token 交换（登录鉴权）的部分，并没有走 Chromium 网络栈，而是交给了一个基于原生 curl 封装的本地模块。

这个原生模块存在一个容易踩坑的默认设定（并非 v1.27.4 才出现的新问题，只要走登录流程就会撞上；本文以当前版本 v1.27.4 为例）：

- **默认关闭系统代理解析**：原生模块启动时不会主动去读 Windows 系统代理设置，而是直接回退到 `CURLOPT_NOPROXY = "*"`（强制直连、绕过代理）。
- **忽略环境变量**：即使你在系统里配置了 `HTTP_PROXY` 或 `HTTPS_PROXY`，该模块同样不会读取。

这就导致整个登录流程在最后一公里“断了档”：

- **前半段（浏览器授权）**：浏览器正常走系统代理，所以账号验证顺畅通过，提示 Authorization flow complete。
- **后半段（客户端换取 Token）**：授权回调传回客户端后，底层原生模块试图直连 Google 鉴权接口，流量被直接拦截，最终导致登录失败（客户端日志中通常会记录 `callback 4`）。

而 TUN 模式之所以能治好这个问题，是因为它直接在操作系统网络层虚拟出一张网卡，不管应用层有没有声明走代理，强行把所有进程流量接管进代理通道，相当于用“硬拽”的方式绕过了客户端的默认直连设定。

## EnableProxyResolver 的作用

好在 Google 已经在原生模块里预留了对应的配置项：`EnableProxyResolver`。

当把本地配置文件里的 `EnableProxyResolver` 设为 `true` 后，原生模块在发起网络请求前会主动调用 Windows Proxy Resolver，自动读取当前生效的 Windows 系统代理地址（日志中会变为 `Proxy type resolved to FIXED`），从而顺畅完成 Token 交换（返回 `callback 0`）。换句话说，开启这一个开关，就能把客户端“修”回正常遵循系统代理的状态——登录能过，Task 里选择本地文件夹的功能也会随之出现。

:::note[“让 AI 开启 EnableProxyResolver”指的是什么]
网上有人分享经验时提到“让 AI 开启 EnableProxyResolver”，指的并不是在 Gemini 聊天框里用自然语言下指令，而是指让具备本地文件读写权限的 AI 编程工具（如 Claude Code、Cursor 等）直接帮你去修改本地配置目录里的 JSON 文件。当然，手动改起来也只需要半分钟。
:::

## 具体配置步骤

### 1. 彻底退出 Gemini 客户端

修改配置前，务必确保客户端进程已经完全结束，否则重启时可能会被内存中的旧状态覆盖或无法加载新配置。

- 右键点击 Windows 任务栏右下角系统托盘里的 Gemini 图标，选择**退出（Quit）**。
- 打开任务管理器，在“详细信息”或“进程”中确认已没有残留的 `Gemini.exe`。

### 2. 创建或修改 sys_preferences.json

Gemini for Windows 的本地系统偏好配置文件位于以下路径：

```text
%LOCALAPPDATA%\Google\Gemini\Config\sys_preferences.json
```

你可以通过以下任意一种方式完成修改：

#### 方式一：手动编辑（最直观）

按 `Win + R` 打开“运行”，输入 `%LOCALAPPDATA%\Google\Gemini\Config` 并回车（如果 `Config` 文件夹不存在，可以先进入 `%LOCALAPPDATA%\Google\Gemini` 手动新建一个名为 `Config` 的文件夹）。

检查目录下是否已有 `sys_preferences.json` 文件：

- **如果文件不存在**：新建该文件，写入以下内容并保存（注意使用 UTF-8 无 BOM 编码）：

```json
{
  "EnableProxyResolver": true
}
```

- **如果文件已存在**：用记事本或代码编辑器打开，保留原有配置项，在最外层大括号内新增 `"EnableProxyResolver": true`（注意与上一行之间补上英文逗号）。

#### 方式二：使用 PowerShell 一键写入（推荐）

下面的脚本会自动处理目录不存在的情况；如果 `sys_preferences.json` 已经存在，它会安全合并该字段而不会覆盖你原有的其他配置，同时以无 BOM 的 UTF-8 格式保存：

```powershell
$dir = "$env:LOCALAPPDATA\Google\Gemini\Config"
$file = Join-Path $dir "sys_preferences.json"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

$utf8NoBom = New-Object System.Text.UTF8Encoding $false

if (Test-Path $file) {
    $json = Get-Content $file -Raw | ConvertFrom-Json
    $json | Add-Member -NotePropertyName "EnableProxyResolver" -NotePropertyValue $true -Force
    $content = $json | ConvertTo-Json -Depth 10
} else {
    $content = "{`n  `"EnableProxyResolver`": true`n}"
}

[System.IO.File]::WriteAllText($file, $content, $utf8NoBom)
```

执行完成后，可以运行下面的命令检查文件内容是否为合法的 JSON：

```powershell
Get-Content "$env:LOCALAPPDATA\Google\Gemini\Config\sys_preferences.json"
```

### 3. 关闭 TUN 并测试登录

1. 关闭代理软件的 TUN 模式，仅保留常规的**系统代理**。
2. 重新启动 Gemini for Windows，点击登录并按提示完成浏览器授权。
3. 授权完成后切回客户端，通常在 1 到 2 秒内就会顺利加载进入主对话界面，不再无限转圈。
4. 顺手确认一下 Task 里选择本地文件夹的入口是否已经出现。

## 改完后还是登不上？几个常见排查点

如果按照上述步骤修改后依然卡在登录阶段，可以按以下顺序快速检查：

1. **确认 JSON 语法与编码**：手动编辑时最容易漏掉逗号、多出尾随逗号，或者在 Windows 记事本中误存成 `sys_preferences.json.txt`（未开启“显示文件扩展名”时尤其常见）。
2. **核对代理分流规则**：确保当前代理配置中，`oauth2.googleapis.com`、`accounts.google.com` 以及 `gemini.google.com` 均走代理节点，且出口地区位于支持 Gemini 服务的区域。
3. **确认系统代理端口已生效**：打开 Windows 设置 → 网络和 Internet → 代理，确认“手动设置代理”处于开启状态，且地址和端口与你本地代理软件监听的端口一致。

## 写在最后

Gemini for Windows 目前仍处于密集迭代期，不排除后续官方版本会直接将系统代理解析改为默认开启。在那之前，这行小小的 `EnableProxyResolver` 配置就是兼顾桌面客户端体验与轻量系统代理环境的最佳解法——既不用为了一个应用常驻虚拟网卡，也不必每次登录都来回切换网络模式。

最后再提一句最省事的做法：直接把这篇文章的地址发给 Agent（Claude Code、Cursor 等具备本地文件读写权限的 AI 编程工具），让它照着上面的步骤把 `EnableProxyResolver` 打开，你只需要关掉 TUN、重新登录即可。
