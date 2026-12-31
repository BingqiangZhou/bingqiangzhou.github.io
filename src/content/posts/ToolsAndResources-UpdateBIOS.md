---
title: "Update BIOS"
published: 2019-10-25
description: "今天更新了bios系统，最底层的bios管理的功能太少了，甚至都没有官网上说的固件管理，最后各种尝试了很久，这里记录一下。"
category: 实践记录
tags: [硬件与具身, PC硬件]
---

今天更新了 bios 系统，最底层的 bios 管理的功能太少了，甚至都没有官网上说的固件管理，最后各种尝试了很久，这里记录一下。



根据这篇文章来， [HP 筆記型電腦 -- 更新 BIOS](https://support.hp.com/cn-zh/document/c04483563)

其中：第三步：打開硬件診斷 UEFI 功能表
选用【通過 Windows 8 訪問 UEFI】

最后更新 bios 这个步骤时，按【f9 设备启动方式】选择【从文件中启动】，在 hpbiosupdate 文件夹中找到 HpBiosUpdate.efi，点击启动，再从按文章中的步骤 4 的第 4 步开始进行下一步。