---
title: "免费 GPU 算力去哪找：ModelScope Notebook、Colab、Kaggle 与其他平台盘点（2027 核验）"
published: 2027-01-01
description: "整理 ModelScope Notebook、Google Colab、Kaggle、飞桨 AI Studio、阿里云 PAI、腾讯云 Cloud Studio、华为 HiDevLab、超算互联网、Hugging Face ZeroGPU 等免费算力的现行额度、会话与存储限制，核对官方文档纠正 P100 退役、Studio Lab 关闭新用户注册等过时信息。"
category: 工具评测
tags: [深度学习, 效率工具, ModelScope, Colab, Kaggle]
abbrlink: free-gpu-notebook-resources
---

翻了一下博客，2019 年写过一篇 [《ai studio、colab、kaggle免费的算力》](/posts/toolsandresources-usefreegputraining/)，只零星记了百度 AI Studio、Colab 和 Kaggle 三家，**ModelScope Notebook（魔搭 Notebook）一直没单独写过**，旧文里的命令和规则如今也大多过时了。

2027-01-01 我把各平台的官方文档、计费说明和近期官方公告重新核了一遍。2026 年下半年变化很大（P100 退役、AWS 免费 Notebook 关闭新用户、HF Spaces 改规则等，文末「旧教程常见过时信息排雷清单」有集中对照）。本文数字优先采用官方口径，社区实测单独注明；免费政策随时会变，动手前以你自己控制台显示为准。

## 一、先看结论：按场景 30 秒选平台

先分清三类「免费算力」，别把它们混为一谈：

1. **通用 Notebook / 云 IDE**：给你 Linux 终端和 Jupyter/VS Code，能装包跑自定义训练，适合学习与微调（魔搭、Colab、Kaggle、飞桨、PAI-DSW）。
2. **Demo 应用托管**：请求来了才分配 GPU，用完释放，适合挂推理演示，不适合跑几小时的训练循环（魔搭创空间 xGPU、Hugging Face ZeroGPU）。
3. **推理 API / 平台积分**：给调用次数、Token 或积分，不是 GPU 机时（如魔搭「魔粒」）。

按你的主要需求直接选：

- **人在国内 + 想要长期免费 CPU 调代码 + 偶尔用大显存 GPU** → **ModelScope Notebook**：CPU 长期免费，36 小时 24G 显存 GPU 攒着集中跑，用完不自动扣阿里云的钱。
- **每天都需要一点 GPU 做课程作业 / 入门练习** → **飞桨 AI Studio**：每日启动项目送 8 点算力（约 V100 16G 16 小时），每天刷新、长期可持续。
- **每周要稳定十几到几十小时、想双卡或打比赛** → **Kaggle Notebooks**：T4x2 双卡、周配额 30 小时起步，但仅限个人非商业用途。
- **快速验证开源脚本、依赖 Google Drive、有海外网络** → **Google Colab**：最方便，但 GPU 配额黑盒、随时可能分不到卡。
- **从没用过阿里云 PAI、想集中薅几周 A10 24G** → **阿里云 PAI-DSW 免费试用**：先查新客资格再领（每月折合约 35.8 小时 A10、3 个月有效、超时不停自动扣费）。
- **只想挂个模型 Demo 给别人玩 / 不用 GPU 只跑 CPU** → Demo 选 **魔搭创空间（CPU / xGPU）** 或 **HF ZeroGPU**；纯 CPU 选 **GitHub Codespaces**、**DeepNote** 或 **Oracle Always Free**。想体验国产 NPU 再看华为 HiDevLab 或超算互联网。

### 1. 三大主角直接对比：ModelScope vs Colab vs Kaggle

| 对比项 | ModelScope Notebook | Google Colab 免费档 | Kaggle Notebooks |
| --- | --- | --- | --- |
| 网络要求 | 国内直连 | 需能访问 Google | 需能访问 Kaggle |
| 免费额度 | CPU 长期免费；GPU **36 小时**一次性初始额度 | **动态配额**，官方不公布小时数 | GPU **每周 30 小时或更高**；TPU 另有配额 |
| GPU 与显存结构 | 8 核 CPU、32G 内存、**单卡 24G 显存** | 通常 T4 **16G**（型号随库存浮动） | **T4x2**：单卡 16G × 2（P100 已退役） |
| 跑 7B～14B 模型体验 | 单卡 24G 较宽裕，新手少折腾 | 16G 偏紧，常需量化或小 batch | 超 16G 模型需双卡切分，但适合并行跑任务 |
| 单次会话与空闲 | 官方写 ≤10h（部分实测 4h），空闲 >1h 关 | ≤12h，空闲或关浏览器会停 | CPU/GPU 12h、TPU 9h；空闲约 20～60 分钟超时 |
| 存储与数据 | `/mnt/workspace` 100G 持久盘（CPU/GPU 共享） | `/content` 临时盘，可挂载 Google Drive | `/kaggle/working` 20G（保存版本才留存）+ `/kaggle/input` 只读数据 |
| 模型与依赖下载 | **Hugging Face 外网受限**，优先用魔搭 SDK；PyPI 走国内镜像 | 可直连 Hugging Face / GitHub / PyPI | 验证手机号开 Internet 后可直连；部分竞赛强制关网 |
| 扣费与条款边界 | 免费额度耗尽后 GPU 停止执行，不自动转按量 | 免费档不扣费（没有余额就不会产生按量账单） | 需手机验证（部分情况身份核验）；仅限个人非商业用途 |

### 2. 其他平台速查

**国内通用算力与试用包：**

| 平台 | 免费额度与加速卡 | 关键限制 | 一句话提醒 |
| --- | --- | --- | --- |
| [飞桨 AI Studio](https://aistudio.baidu.com/) | 每日送 8 点算力：V100 16G 约 16h 或 32G 约 8h（另有 A100/DCU 等机型） | 关浏览器后还跑 **10 分钟**才回收；非公开项目连续 **180 天**不运行永久删除 | 适合每日学习打卡，用完去「我的项目」手动中止 |
| [阿里云 PAI-DSW 免费试用](https://help.aliyun.com/zh/pai/product-overview/free-trial-guide) | 750 CU-Hour（每月 250，3 个月有效）；A10 24G 理论总量约 107h，单月上限约 35.8h | 要求从未创建过 DSW/DLC/EAS 实例的新实名用户，先领后用、当月未用完作废；扩容系统盘停机也收费 | 额度耗尽/到期未停机**自动转按量扣费**，不是「750 卡时」 |
| [腾讯云 Cloud Studio](https://cloudstudio.net/) 免费基础型 | 每月赠送体验时长（官方未公布固定分钟数）；HAI GPU 可用显存约 15G | 动态库存可能开不了机、地域固定不可迁移；关标签 10 分钟或每日 02:00 自动关机 | 只持久化 `/workspace`，无 SSH 与自定义公网端口 |
| [华为 HiDevLab](https://hidevlab.huawei.com/home) | 初始 **100 卡时昇腾 NPU**，用完后可在卡时管理申请追加 | CANN / `torch_npu` 生态，非 CUDA 即插即用；停机超 **2 周**删环境清数据 | 适合国产 NPU 开发尝鲜，用完手动关机确认 |
| [超算互联网 SCNet](https://www.scnet.cn/) | 快速体验包：100 卡时异构加速卡 + 500G 存储 + 1000 万 Tokens | 异构卡含非 NVIDIA 芯片；图形提交的作业需手动停止 | 从活动落地页领取，支持 Slurm 与 Notebook |

**Demo 托管、活动与积分（不能当自由训练机）：**

| 资源 | 免费内容 | 当前状态与门槛 |
| --- | --- | --- |
| [AMD × 魔搭激励计划 2.0](https://modelscope.cn/events/247) | 活动期内符合条件的新 ADP 关联用户曾发 **100 小时** AMD GPU（社区实测 192G 显存） | 报名已于 **2026-12-31 23:59** 截止（核对时页面显示报名截止），已注册 ADP 老用户不重复发，**别当今天必领福利** |
| [魔搭创空间 xGPU](https://www.modelscope.cn/brand/view/xGPU) | Beta 测试期间按请求动态分配 GPU，免费 | 需「应用搭子 LV2 勋章」资格；有空间数量与免费时长上限、低频自动休眠 |
| [魔搭魔粒](https://modelscope.cn/docs/magicube/intro) | 每日登录 200 + 绑阿里云 50（短期 24h 有效）及互动/资料奖励 | 抵扣 API-Inference 调用和 AIGC 专区生成/训练，**不能兑换通用 Notebook 机时** |
| [Hugging Face ZeroGPU](https://huggingface.co/docs/hub/en/spaces-zerogpu) | 使用别人的 Space 免费；满 30 天且验证邮箱的免费个人账号可托管最多 2 个 | RTX PRO 6000 Blackwell 动态切分；免费账号每日 5 分钟 GPU 配额，单次函数默认 60 秒，仅限 Gradio |

## 二、ModelScope Notebook 详解：国内直连、长期免费 CPU、100G 持久盘

[ModelScope Notebook](https://www.modelscope.cn/docs/notebook/intro) 底层与阿里云 PAI-DSW 合作，内置 Jupyter 与 VS Code Web-IDE，预装魔搭模型开发包和算法库，默认 `root` 账号。它最适合国内开发者的地方在于：**国内直连快、CPU 8 核 32G 长期免费、100G 持久化存储挂载在 `/mnt/workspace` 且 CPU/GPU 共享**。代价是 GPU 初始免费额度只有 36 小时，而且外网访问受限。

入口：桌面浏览器打开 [我的 Notebook](https://modelscope.cn/my/mynotebook)。

### 1. 免费额度、扣费边界与存储规则

- **36 小时是一次性初始额度，用完不会按月刷新。** 官方文档给出的额度用尽后路径是：切到长期免费的 CPU 环境继续开发、把文件导出回本地，或自行去阿里云 PAI-DSW 开通商业版（付费）。
- **重点：免费额度耗尽不会自动扣你的阿里云余额。** 按官方规则，魔搭免费 GPU 额度用完后是「无法在 GPU 环境中继续运行代码」，**不会自动变成按量计费的云服务器**；只有你自己去 PAI-DSW 额外开通付费实例，才会产生按量账单。这一点和第五节「阿里云官方 750 CU 试用包」用完不停就自动扣费完全不同（如果你另行开通了阿里云侧的后付费实例或试用包，则按阿里云侧规则计费）。
- **只有 `/mnt/workspace` 持久化。** `/tmp`、`/root` 和系统盘其他目录的文件在实例关闭后会被清除；CPU 与 GPU 实例共享这份存储，切到 CPU 后 `.ipynb`、代码、模型缓存和 checkpoint 都还在。用 `du -sh /mnt/workspace` 查占用。
- **默认 `pip install` 装的包关机后也可能丢。** 系统 Python 的库目录不在 `/mnt/workspace` 下，按目录规则实例关闭后不保证保留。不要指望「装一次永久用」，靠 `requirements.txt` 每次开机重装最稳（见下文）。
- **免费存储无 SLA。** 账号 **365 天以上无活动**平台可能清除持久存储；因违规被风控封禁会清空存储。不要放唯一一份权重或隐私数据。
- **显存与卡型看实例，不看手机弹窗。** 官方文档只写「24G 显存」而未锁具体卡型号。有[社区实测帖](https://www.modelscope.cn/posts/441501)记录端内弹窗把显存/时长写成了 32G/100h（混淆了 36h 常规 GPU 与 100h AMD 活动实例），以「我的 Notebook」列表和开机后的 `nvidia-smi` 为准。

### 2. 开通绑定与额度查看

1. 用**桌面浏览器**登录魔搭（没有账号先注册），进入 [我的 Notebook](https://modelscope.cn/my/mynotebook)，点击「关联阿里云账号，获取免费资源」。手机端授权页偶尔打不开，用电脑最稳。
2. 登录你的**中国站阿里云账号**，在授权页面**勾选全部选项**——官方特别强调漏勾会导致授权失败。若授权页提示过期或失败，回魔搭重新发起一次授权。
3. 授权成功后免费初始资源即开通。剩余 GPU 时长在「我的 Notebook」右上角的资源倒计时区域查看。
4. 后续再用不用重复绑定，但要**确保绑定的阿里云账号处于登录态**。

### 3. 会话与关机规则

- **单次运行时长**：官方最新介绍页写「单次运行最大时长不超过 **10 小时**」，但部分 2026-12 社区实测帖记录遇到 **4 小时**上限。策略可能随实例或活动调整，**按 1～2 小时或每个 epoch 落盘 checkpoint**。
- **空闲超时**：空闲超过 **1 小时**无活动自动关闭，平台优先保障交互式计算。
- **关机纪律**：关掉浏览器网页不等于停机，只要没触发空闲/时长上限，额度照样消耗。不用时在「我的 Notebook」手动停止；额度耗尽瞬间未保存的文件可能丢失，改完随手保存。

### 4. 最省额度的用法：CPU 预处理 + GPU 冲刺

在魔搭把免费资源用出价值的核心姿势是：**下载模型、解压清洗数据、把代码调通全在免费的 CPU 实例里做；切到 GPU 实例只跑训练和推理；跑完关机或切回 CPU 整理结果。** 因为两者共享 `/mnt/workspace`，中间文件直接接力，36 小时 GPU 不用浪费一分钟在下载和解压数据上。Colab 和 Kaggle 也可以先用 CPU 运行时预处理来省 GPU 配额。

**本地数据怎么传进 Notebook？**

- **小文件**（代码、几 MB 的小数据）：直接在 JupyterLab 左侧文件树拖进 `/mnt/workspace` 或使用上传按钮。
- **大文件与批量数据集**：优先传到**魔搭数据集仓库**后在 Notebook 里用官方 SDK 拉取（国内直连快，也不受外网受限影响）；临时大压缩包可在 CPU 实例里分卷下载/解压。不要指望在实例里直接挂 Google Drive 或从 Hugging Face 直链下载——官方明确写了外网访问受限，包括 Hugging Face。

**实战：环境检查与模型缓存落到持久盘**

开机先做这几行检查，确认卡型、持久盘余量以及预装 PyTorch 能不能跑你的目标模型：

```bash
# 查看显卡型号与显存；如果右上角 CUDA Version 较低，升级 PyTorch 时别超过驱动支持范围
nvidia-smi

# 查看持久盘容量与占用
df -h /mnt/workspace
du -sh /mnt/workspace

# 查看预装 torch / CUDA 版本（社区有 torch 2.1.2 的镜像，跑新模型前务必确认版本要求）
python -c "import torch; print(torch.__version__, torch.version.cuda, torch.cuda.is_available())"
```

用 `modelscope` SDK 下载模型时，把 `cache_dir` 指到 `/mnt/workspace` 下（默认缓存在用户目录，关机就没，重下还费时间）：

```python
from modelscope import snapshot_download

# 先拿一个小模型验证通路；正式用时换成你的目标模型 ID
model_dir = snapshot_download(
    "damo/nlp_structbert_sentence-similarity_chinese-tiny",
    cache_dir="/mnt/workspace/cache/modelscope",
)
print("Model downloaded to:", model_dir)
```

**依赖、框架版本与训练输出：**

- **依赖安装**：在 `/mnt/workspace/requirements.txt` 维护依赖，每次开 GPU 先执行（系统目录的包关机后可能丢）：

  ```bash
  pip install -r /mnt/workspace/requirements.txt -i https://mirrors.aliyun.com/pypi/simple/
  ```

  想省去每次安装，也可以在持久盘建虚拟环境（`python -m venv /mnt/workspace/.venv`）并把包装在里面；只要基础镜像的 Python 小版本不变就能复用，换镜像后重建即可。
- **PyTorch 版本太旧怎么办**：如果 `torch` 低于目标模型要求（比如预装 2.1.x 但新模型要求更高），先用国内 PyPI 镜像源在持久盘虚拟环境里装匹配驱动 CUDA 上限的版本，小样本跑通后再开正式训练。
- **训练输出与下载**：把 `output_dir`、checkpoint 目录统一指向 `/mnt/workspace/outputs/<实验名>`。小文件在文件树右键下载；大权重先打包再下载回本地校验，或推回魔搭模型仓库做云端备份。

### 5. Web-IDE（VS Code）与灵感流

不想在单元格里写大段工程代码，点右上角 **Web-IDE** 入口可进入基于 VS Code 的在线编辑器，支持断点 Debug、Terminal 和自动补全，与 Jupyter 共享同一实例的文件（官方说明 Web-IDE 在基于 PAI-DSW 的免费 Notebook 上提供）。

想直接跑别人写好的案例而不配环境，可以逛魔搭 [Gallery 灵感流](https://modelscope.cn/gallery)：社区 Notebook 和作品支持一键在线运行，具体可用 CPU/GPU 机型以页面实时入口为准。

## 三、Google Colab 免费档：最灵活，但配额最黑盒

Google Colab 的优势是零配置、和 Google Drive 打通、开源项目常附「Open in Colab」按钮（需要能正常访问 Google 的网络环境）。它的核心规则是[官方 FAQ](https://research.google.com/colaboratory/faq.html) 反复强调的**动态限制**：

- **GPU 型号不锁定**：免费版提供 NVIDIA T4 访问，但「受配额限制和可用性约束」（subject to quota restrictions and availability），GPU/TPU 型号会随时间变化。
- **配额不公开**：不像 Kaggle 写每周 30 小时，Colab 不公布免费额度小时数和固定重置时间，限额随你近期用量和整体供需浮动。
- **会话与后台**：单次最多 **12 小时**（取决于库存和使用模式，空闲会更早超时）；免费档不支持关浏览器后的后台执行，交互停止后 VM 随后删除（后台执行最长 24 小时属于付费 Pro+ 能力）。
- **可能直接分不到卡**：高峰或近期用量大时，点 GPU 会报 `You cannot currently connect to a GPU due to usage limits in Colab`，只能切 CPU 或等恢复。**连续断开重连刷卡只会加重限制**，不会提高成功率。

### 1. 上手与文件持久化

菜单选「代码执行程序（Runtime）→ 更改运行时类型 → T4 GPU」，运行下面这段同时挂载 Drive 和检查显卡：

```python
from google.colab import drive
import torch

drive.mount("/content/drive")
print(torch.cuda.is_available())
if torch.cuda.is_available():
    print(torch.cuda.get_device_name(0))
```

- **分清两个目录**：`.ipynb` 文件本身保存在你的 Google Drive 里，但运行时的本地工作目录 `/content` 是临时盘（Drive 挂载后位于 `/content/drive/MyDrive`）。内存和磁盘大小不固定，用 `!free -h`、`!df -h` 现场查，别按旧教程写死容量。
- **不要直接在 Drive 目录上训练小文件数据集**：网络挂载小文件 IO 慢且可能断连。把数据解压到本地 `/content/data` 训练，checkpoint 定期复制回 Drive：

  ```python
  import shutil
  from pathlib import Path

  dst = Path("/content/drive/MyDrive/checkpoints/exp01")
  dst.mkdir(parents=True, exist_ok=True)
  shutil.copy2("/content/runs/exp01/last.pt", dst / "last.pt")
  ```

### 2. 合规与使用边界

[Colab FAQ 的 Restricted activities](https://research.google.com/colaboratory/faq.html) 明确禁止加密货币挖矿、DoS、密码破解、P2P/Torrent、多账号绕过限制、用容器化绕过反滥用等；对没有正 Compute Units 余额的免费运行时，还限制 SSH 远程控制、绕过 Notebook UI 主要跑网页界面等行为。把它当交互式实验本用，别挂长期代理或服务，离开前把 `/content` 里的产物同步回 Drive。

## 四、Kaggle Notebooks：每周 30 小时、双 T4，规则更「竞赛化」

Colab 像随手草稿本，Kaggle 则是**版本化、围绕数据集与竞赛运转的 Notebook 平台**。它每周配额写得更明确，但规则也更「竞赛化」。

### 1. P100 退役与 T4x2 双卡：别照旧教程选机器

[Kaggle 官方公告](https://www.kaggle.com/discussions/product-announcements/735239)确认 **P100 已于 2026-09-15 退役**，原 P100 实例自动切换到 **T4x2**。官方员工在该帖评论区补充：**目前常规免费加速就是 T4x2**，L4 仅限少数指定竞赛。

- **T4x2 是两张 16G，不是一张 32G**：两张 T4 各 16GB 显存（配 4 核 CPU、29GB 内存）。跑超过 16G 显存的模型必须做切分（如 `device_map="auto"`）或数据并行，单张卡塞不下。
- **双精度（FP64）用户注意**：P100 双精度强，T4 主打推理与混合精度、FP64 偏弱；跑 FP64 科学计算迁到 T4x2 不一定更快。
- **文档滞后别困惑**：[Kaggle Notebooks 文档](https://www.kaggle.com/docs/notebooks)正文仍残留 P100 和 TPU v3-8 字样。以编辑器 **Settings → Accelerator** 下拉框为准——TPU 目前第三方实测界面常见 TPU v5e-8，会话上限 **9 小时**，有独立周配额。TPU 需要 JAX / PyTorch XLA / TensorFlow 对应代码，普通 PyTorch CUDA 脚本不能直接跑，部分新用户选 TPU 还会触发 Persona 身份核验。

### 2. 配额与硬件规格

来自 [Efficient GPU Usage Tips](https://www.kaggle.com/docs/efficient-gpu-usage) 与 [Notebooks 技术规格](https://www.kaggle.com/docs/notebooks)：

| 项目 | 官方口径 |
| --- | --- |
| GPU 周配额 | 每周重置，**30 小时或更高**（随需求与资源浮动）；剩余时长与重置倒计时看账号配额面板 |
| 配额入口 | 编辑器 Settings / Session 面板、`kaggle.com/notebooks`、个人主页或左下角 Active Events |
| CPU 配置 | 4 核 CPU、30GB 内存 |
| T4x2 GPU 配置 | 2×T4（各 16G 显存）、4 核 CPU、29GB 内存 |
| 会话总上限 | CPU / GPU **12 小时**，TPU **9 小时** |
| 磁盘 | `/kaggle/working` 共 **20GB**（保存版本才保留输出）；其他路径为临时 scratchpad |
| 排队与镜像 | 忙时免费 GPU 会排队；官方镜像约两周更新一次，可在 Settings → Session options 固定原始环境防包升级 |

### 3. 空闲超时与「关网页还在烧时长」

官方两份文档对空闲超时的说法不一致：`docs/notebooks` 写交互编辑 **20 分钟**无修改/执行结束会话，`docs/efficient-gpu-usage` 写交互会话 **60 分钟**空闲超时。无论哪个生效，**直接关浏览器标签页都不会立刻停机器**，可能继续空烧周配额。

正确做法：

- **交互调试**：用完点 Stop 或在左下角 Active Events 手动结束会话再关网页。
- **完整训练**：用 **Save & Run All**（老教程叫 Commit）在干净会话里从头跑完，产物自动存为该版本的 Output。不要靠反复 Commit 来存 checkpoint（每次都从头重跑全部代码很浪费）；交互训练时定时写 checkpoint 到 `/kaggle/working`，最后用 Save & Run All 固化可复现版本。

### 4. 网络验证、数据挂载与非商业条款

- **手机号验证**：官方主文档没单列，但课程与社区教程一致反馈——**新账号需验证手机号才能开启 Internet 和 GPU**；Settings 里找不到 Internet 开关就先验证手机号，部分情况还有额外身份核验。
- **联网与离线装包**：开启 Internet 后可 `!pip install`。但部分代码竞赛提交时强制关闭 Internet，需改用编辑器右侧的 **Dependency Manager** 配置离线依赖（它会先构建一个装依赖的 Notebook 供你的代码使用）。
- **输入与输出路径**：挂载的数据集、竞赛数据、模型和其他 Notebook 的输出都在 `/kaggle/input/...` 下且**只读**；自己生成的文件放 `/kaggle/working/`。执行 Quick Save 或 Save & Run All 生成版本后，输出才会保留。
- **串流水线省配额**：A Notebook 保存后的 Output 可以在 B Notebook 里点 `Add Input` 直接挂载。比如用 CPU 会话预处理特征存成文件，再用 GPU 会话只挂载特征训练，预处理不用反复烧 GPU 时长。
- **非商业条款红线**：[Kaggle 使用条款](https://www.kaggle.com/terms)（2025-06-22 版）明确服务仅供「**自己的内部、个人、非商业用途**」（your own internal, personal, non-commercial use）并禁止挖矿。适合学习、竞赛和研究原型，不适合跑公司业务或对外卖推理。

## 五、国内直连的其他免费算力

### 1. 飞桨 AI Studio（星河社区）：每日送算力卡，长期可续

按[官方算力卡说明](https://ai.baidu.com/ai-doc/AISTUDIO/nk39v9kec)，现在的规则按「算力点」理解即可（不用再看旧文的 package.txt 教程）：

- **点数换算**：**1 点 = V100 16GB 用 2 小时，或 V100 32GB 用 1 小时**。官方概述还列有 A100 和国产 DCU 资源，其他机型具体扣几点看启动页标注。
- **每日送 8 点**：创建或 Fork 一个 Notebook 项目并点「启动环境」，每日赠送 8 点（约 **V100 16G 16 小时或 V100 32G 8 小时**），在个人中心「算力卡管理」查明细。受邀新用户（注册 48h 内）助力可再获 10 点/人，新用户完成新手任务另有 100 点；比赛活动也会发兑换邀请码。
- **计费与停机**：选定 GPU 启动环境即计费，按分钟计（不足 1 分钟舍去），每 6 分钟汇总。**关闭浏览器后还会继续跑 10 分钟**才自动中止；想马上停止扣点，去「我的项目」列表手动中止。
- **180 天清理红线**：按[官方项目说明](https://ai.baidu.com/ai-doc/AISTUDIO/0k3e2tfzm)，**连续 180 天未运行的非公开项目会被永久不可逆删除**（连同项目数据，公开项目不受影响）。长期不用的代码和数据下载备份到本地。
- **适合谁**：国内直连、想每天都有稳定 GPU 练习量的人。镜像默认围绕 PaddlePaddle 预装，也可自装 PyTorch（注意驱动与 CUDA 版本匹配）。

### 2. 阿里云 PAI-DSW 免费试用：750「计算时」不是 750 卡时

[阿里云官方免费试用指南](https://help.aliyun.com/zh/pai/product-overview/free-trial-guide)（2026-10-19 更新）最容易被标题党误读：

- **资格严、先领后用**：指南「领取限制」写明仅面向**从未创建过 DSW、DLC、EAS 实例**的新实名用户（比部分概述文字更严，按这个口径理解最稳），同一实名所有账号仅一次机会，**先领再用，一旦先用过实例就不能再领**。建议登录[阿里云试用中心](https://free.aliyun.com/?product=1395)确认资格后再动手。
- **与魔搭免费 Notebook 的关系**：魔搭 Notebook 底层也是 PAI-DSW（走魔搭合作通道发免费额度）。如果你本来就想要阿里云官方这份 750 CU 试用包，**先去试用中心查资格再决定开通顺序**，避免先创建 DSW 实例后影响新客判定（具体以阿里云系统判定为准）。
- **CU-Hour 怎么折算**：总计 **750 CU，有效期 3 个月，每月发 250 CU**，首尾非完整月合并计算，完整月**未用完月末作废**。
  - 支持的 A10 机型 `ecs.gn7i-c8g1.2xlarge`（A10 24G 显存、8 vCPU、30 GiB 内存）消耗 **6.991 CU/小时** → 官方算出的理论总量约 `750 ÷ 6.991 ≈ 107.28 小时`，但受每月 250 CU 限制，单月满算约 **35.76 小时**（首尾合并月按合并额度）。
  - 另支持 CPU 机型 `ecs.g6.xlarge`（0.573 CU/h）与 `ecs.gn6v-c8g1.2xlarge`（14.553 CU/h）；同一时间只能运行 1 个试用实例，可在指定地域间换库存。
- **三个真实扣费坑**：
  1. **额度用完或到期后实例还在运行，自动转按量付费**从阿里云余额扣钱；免费实例在控制台也会「显示价格」，别凭页面标价猜有没有扣费。
  2. **免费只含 100 GB 系统盘**：手动扩容的部分即使停机也持续收费，彻底停止计费要删除实例。
  3. **闲置关机与账单都有滞后**：官方有 3 小时低利用率自动关机策略但**不保证触发**；账单延迟可达数小时，停机后收到的扣费通知可能是之前资源的结算。

:::tip[领 PAI 试用包的稳妥姿势]
先领资格后开机；调脚本优先用免费 CPU 规格（0.573 CU/h），确认无误再切 A10（6.991 CU/h），能在 250 CU 月额度里多跑近 10 倍时长。设好到期提醒，用完立刻停实例，需要彻底免存储费就删除实例。
:::

### 3. 腾讯云 Cloud Studio：分清三套体系，别混了

腾讯云旧教程里「免费 GPU」常把三套东西混在一起：

1. **高性能工作空间「免费基础型」（GPU，走 HAI）**
   - 规则见[使用 GPU 开发](https://cloud.tencent.cn/document/product/1039/111290)和[高性能工作空间 FAQ](https://cloud.tencent.cn/document/product/1039/116080)。每月发放一定体验时长（官方未写固定分钟数，以当月发放为准），用完等下月、不支持续费。
   - 可用显存约 **15G**（官方 FAQ 提示 8B 模型约需 16G，基础型容易 OOM）。关浏览器标签 **10 分钟**后自动关机，每日 02:00 或用满时长也自动关机；去 [GPU 工作空间列表](https://ide.cloud.tencent.com/dashboard/gpu-workspace)手动关机。
   - **库存与功能限制**：共享预热池动态库存，可能开不了机；地域创建后固定，**下次开机该区没卡就开不了且不支持迁移地域**。只持久化 `/workspace`；不支持 SSH、自定义公网端口和应用存档（网页预览只能用平台端口转发链接）；只对 GitHub 做了网络加速，**没有 Hugging Face 加速**。
2. **新版「机时」体系（CPU 与多种 GPU）**
   - 见[机时购买](https://cloud.tencent.com/document/product/1039/131894)（2026-08-11 更新）。首次绑定腾讯云账号赠机时（官方不同镜像页写 20 或 50，以到账为准）。GPU 按抵扣因子扣：T4 是 1.2 机时/小时（16G），A10 是 3.3（24G），更高档卡抵扣更快。
   - **坑**：赠送机时或资源包耗尽会**自动转后付费，从腾讯云余额扣钱**，账单延迟约 2 小时。
3. **CNB「云原生开发-GPU / 云原生构建-GPU」**
   - 已于 **2026-08-01** 起取消免费额度（见[公告报道](https://finance.sina.com.cn/stock/estate/integration/2026-07-01/doc-inifiaeq0889278.shtml)），2025 年前的免费 CNB 教程已不适用。

### 4. 华为 HiDevLab：100 卡时昇腾 NPU，免费追加要申请

想体验国产昇腾 NPU 或大模型推理适配，可用 [HiDevLab](https://hidevlab.huawei.com/home)（规则见其更新于 2026-12-31 的[常见问题页](https://hidevlab.huawei.com/support/frequentlyQuestion?businessScene=%E5%9C%A8%E7%BA%BF%E5%BC%80%E5%8F%91&anchor=%E5%8D%A1%E6%97%B6%E9%85%8D%E9%A2%9D)）：

- **是 NPU，不是 CUDA GPU**：预置 CANN、vLLM、SGLang、PyTorch 等镜像。PyTorch 通常走 `torch_npu`，部分 CUDA 专用算子或第三方包需要换成昇腾适配版，**不是 CUDA 代码零修改直接跑**。
- **卡时规则**：初始 **100 卡时**（1 NPU 用 1 小时约扣 1 卡时；主要开放 1 NPU，多卡限额需提工单）。免费阶段**不能充值买卡时**，用完后在「个人中心 → 卡时管理 → 获取卡时」提交申请，一般 **3 个工作日内**处理。初始额度耗尽会自动停环境。
- **开发体验**：内置 WebIDE（VS Code），也支持通过 SSH 把本地 VS Code、TRAE 等 AI IDE 连上去；`share_assets` 有只读预置模型/数据集，`/workspace` 上限 300GB，下载限速 10 MB/s。
- **扣费与数据保留**：按环境运行时长扣卡时、关机不扣（首页虽写断开连接释放，但建议**手动关机并确认列表状态为已关机**）。系统按连接/利用率/连续运行时长（默认最长连续运行不超过 10 天）自动回收。**停机超 1 周提醒、超 2 周删除环境清数据**，重要文件及时推 Git 或下载。

### 5. 超算互联网（SCNet）：100 卡时异构算力体验包

国家超算互联网（[scnet.cn](https://www.scnet.cn/)）官方[快速体验文档](https://ax.ac.sugon.com/help/docs/mainsite/activity/invite/quick-test/index.html)提供了一份核心节点体验包：

- **内容与领取**：含 **100 卡时异构加速卡 + 500G 分布式存储 + 1000 万 Tokens** 模型 API 额度；提交优质体验反馈还有机会再得最高 1000 卡时等奖励。注册登录后从对应活动落地页点「领取算力资源」（团队子账号找管理员），领取前确认落地页仍开放及具体可选卡型。
- **使用方式与计费差别**：支持 Notebook 容器（可用 VS Code / PyCharm 远程连）和 Slurm 作业提交。**命令行和模板提交的作业算完自动停止；图形提交的作业需要手动停止，否则持续计费。**
- **硬件提醒**：「异构加速卡」包含不少国产 GPGPU/DCU 芯片，不一定是 NVIDIA CUDA 卡，选资源时看清芯片与软件栈。

## 六、应用托管与推理额度：免费，但不是给你随便跑训练机的

### 1. 魔搭创空间（xGPU）与魔粒体系

根据魔搭 2026-10-20 更新的[《魔搭平台免费资源list》](https://modelscope.cn/headlines/article/1409)，创空间与魔粒的规则如下：

**创空间（Studios）与 xGPU**（见 [xGPU 说明](https://www.modelscope.cn/brand/view/xGPU)）：

- 创空间 **CPU 资源完全免费**；免费用 GPU 需要 **xGPU 资格**（「应用搭子 LV2 勋章」自动授予，见[勋章介绍](https://www.modelscope.cn/brand/view/Medal_Introduction)）。
- xGPU **按实时请求调度 GPU**，计算完即释放，适合用 Gradio 挂推理应用。Beta 期免费但有空间数量、卡型时长与用户体验时长上限，单次请求越短越容易调度成功，低频访问会自动休眠。
- 老的「创空间普惠 700 小时 GPU 激励（1000 小时 AMD GPU 激励计划）」官方已明确**下线**，旧帖不用再试。

**魔粒（Magicube）**：它是平台积分，用来买模型调用次数和 AIGC 生成/训练，**不能换成通用 Notebook 的 GPU 小时**（详见[魔粒官方文档](https://modelscope.cn/docs/magicube/intro)和[我的魔粒](https://modelscope.cn/magicube/usage)）。

- **获取（须先验证邮箱）**：每日登录领 **200 短期魔粒** + 绑定阿里云额外 **50**（共 250，有效期 **24 小时**）；收藏/喜欢等互动、发布 AIGC 作品也有少量短期奖励。首次验证邮箱、编辑个人介绍、配置主页精选各送 **50 长期魔粒**（有效期 **90 天**），邀请好友、内容达到浏览/下载门槛另有长期魔粒奖励（具体档位见官方文档表格）。
- **消耗**：API-Inference 平均参考为轻量模型 **0.5 魔粒/次**、主流 **1**、旗舰 **2**（250 魔粒约合 **125～500 次**调用，主流约 250 次），多模态生成按模型页标注；AIGC 专区可生图/生视频/训 LoRA（高阶训练与申请制模型训练各为 ×4，同时开为 ×7）。
- **扣减规则**：优先扣最快过期的魔粒；系统原因失败全额返还，**用户主动取消任务时训练照扣、推理全退**。

### 2. Hugging Face ZeroGPU 与普通 Spaces：规则已大改

Hugging Face Spaces 规则在 2026 年有较大变化（见 [Spaces Overview](https://huggingface.co/docs/hub/en/spaces-overview)、[Using GPU Spaces](https://huggingface.co/docs/hub/en/spaces-gpus)、[Spaces ZeroGPU](https://huggingface.co/docs/hub/en/spaces-zerogpu)）：

**普通 CPU Spaces 不再人人免费创建：**

- 虽然 `CPU Basic`（2 vCPU、16GB 内存、50GB 磁盘）标价是 $0，但文档明确：**新建 Gradio 或 Docker Space（即使跑在 CPU 上）要求付费计划**（个人 PRO / 组织 Team 及以上）。**纯静态 Static Space 仍对所有人免费**。
- 因此「免费建个 Gradio CPU Space 挂小工具」的旧说法，对新的免费个人账号已经失效。

**ZeroGPU：适合推理 Demo，满足条件可免费托管：**

- **硬件与配额**：底层动态分配 **NVIDIA RTX PRO 6000 Blackwell**——默认 `large` 为半卡 **48GB 显存**（耗 1× 配额），`xlarge` 为整卡 **96GB 显存**（耗 2× 配额、更易排队）。
- **使用端每日配额**（按实际 GPU 占用时间计，自当天首次使用起 24 小时重置；剩余配额也影响排队优先级）：

  | 用户类型 | 每日 GPU 配额 | 队列优先级 |
  | --- | --- | --- |
  | 未登录访客 | 2 分钟 | 低 |
  | 免费账号 | 5 分钟 | 中 |
  | PRO / Team 成员 | 40 分钟 | 最高 |
  | Enterprise 成员 | 60 分钟 | 最高 |

  用别人的 ZeroGPU Space 对所有人免费；PRO 及以上超每日配额后可用预付 credits 续跑（$1 约合 10 分钟 GPU 时间）。
- **托管门槛**：已验证邮箱且**注册满 30 天**的免费个人账号可免费托管最多 **2 个** ZeroGPU Space（PRO 最多 10 个）。
- **技术限制**：仅限 **Gradio SDK（4+）** 与指定 Python/PyTorch 版本组合；用 `@spaces.GPU` 装饰函数，单次默认最长运行 **60 秒**（`duration` 可设上限，按实际占用计配额，**预期时长填得越短排队优先级越高**）；不支持 `torch.compile`（官方建议用 AOT 编译替代）。

官方代码结构如下（模型在模块顶层放 `cuda`，被装饰函数执行时才拿到真实 GPU）：

```python
import gradio as gr
import spaces
from diffusers import DiffusionPipeline

pipe = DiffusionPipeline.from_pretrained("your-org/your-model").to("cuda")

@spaces.GPU(duration=90, size="large")
def generate(prompt):
    # duration=90 表示最长允许跑 90 秒，不是固定扣 90 秒配额
    return pipe(prompt).images[0]

gr.Interface(fn=generate, inputs="text", outputs="image").launch()
```

## 七、没有 GPU 需求时的免费 CPU 环境

数据清洗、跑批处理脚本、跑测试、做轻量 Web 原型，纯 CPU 免费环境往往比抢免费 GPU 更省心：

| 平台 | 免费内容（官方口径） | 主要限制与坑 | 适合场景 |
| --- | --- | --- | --- |
| [DeepNote Free](https://deepnote.com/pricing) | 永久免费；最多 5 个项目、3 个编辑者；Basic 机器（2 vCPU、5GB 内存）不限量 | 15 分钟无活动休眠；7 天版本历史；GPU、后台与定时执行属付费档 | 协作数据分析、轻量 Notebook |
| [GitHub Codespaces](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces)（个人 Free） | 每月 120 小时计算时间（对应默认 2 核小规格口径，选大核机器消耗更快）+ 15 GB-月存储 | 超限按价计费，务必把预算/spend limit 设为 `$0`；GPU 机型[官方说明](https://docs.github.com/en/enterprise-cloud@latest/codespaces/developing-in-a-codespace/getting-started-with-github-codespaces-for-machine-learning)仍仅限小范围试用、未 GA | 云端写代码、跑仓库测试 |
| [Oracle Cloud Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | ARM A1 每月前 **1,500 OCPU 小时 + 9,000 GB 小时**（Always Free 租户折合共 **2 OCPU / 12GB 内存**，非旧文 4 核 24G）+ 最多 2 台 1G 内存 AMD Micro + 200GB 块存储 | **无 GPU**；限主区域、常抢不到容量；7 天低负载可能被回收；ARM 部分包无现成 wheel | 自建常驻轻量服务、定时任务 |
| [Lightning AI Free](https://lightning.ai/pricing) | $0 档含 **1 个免费 CPU Studio**（4 小时需重启），FAQ 称无需信用卡（需手机号防滥用） | CPU Studio 有 4 小时重启限制；GPU 按 credits 计费，免费档赠送点数在官网文案与对比表中口径不一 | 临时 CPU 调试，别当免费 GPU |

注：Oracle 的 30 天 $300 试用金是新客体验权益，和 Always Free 分开计算；选 Always Free 规格时认准控制台的 `Always Free-eligible` 标签。

## 八、旧教程常见过时信息排雷清单（2026–2027）

这张表可以单独收藏，专门用来鉴别搜索引擎里的旧教程：

| 旧教程 / 网传说法 | 2027-01-01 核查结果 | 依据 |
| --- | --- | --- |
| Kaggle 选 P100；文档写着 P100 / TPU v3-8 就能选到 | P100 已于 **2026-09-15** 退役并自动切 T4x2（L4 仅限少数竞赛）；官方 docs 未同步，TPU 型号与配额以后台下拉框为准 | [P100 退役公告](https://www.kaggle.com/discussions/product-announcements/735239) |
| 去 AWS SageMaker Studio Lab 免 AWS 账号、免绑卡白嫖 T4 | **Studio Lab 不再向新客户开放**；现有客户可继续正常使用，但官方不再规划新功能 | [AWS 官方文档](https://docs.aws.amazon.com/sagemaker/latest/dg/studio-lab-availability-change.html) |
| HF 免费个人号可直接建 CPU Gradio Space | 新建 Gradio/Docker Space（含 CPU）需付费计划，Static 免费；ZeroGPU 满足条件（满 30 天、验证邮箱）可免费托管 2 个 | [Spaces Overview](https://huggingface.co/docs/hub/en/spaces-overview) |
| HF ZeroGPU 是 A10G/T4，免费配额与托管照旧 | 底层已切到 RTX PRO 6000 Blackwell；免费账号每日 5 分钟 GPU 配额，`large` 为 48G 半卡 | [ZeroGPU 文档](https://huggingface.co/docs/hub/en/spaces-zerogpu) |
| 魔搭领 700 小时创空间免费 GPU | 创空间普惠 700h（1000h AMD 计划）已下线；现免费 GPU 部署走 xGPU 资格 | [AMD × 魔搭 2.0 活动页](https://modelscope.cn/events/247) |
| 魔搭绑 AMD 现在人人必得 100 小时 192G | 2.0 报名截止 **2026-12-31 23:59**（核对时已截止），已注册 ADP 老用户不重复发 | [AMD × 魔搭 2.0 活动页](https://modelscope.cn/events/247) |
| 魔搭免费 GPU 每月刷新 36h / 显存 32G | 官方写的是**初始**免费限额 **36 小时**、显存 **24G**、内存 32G；用完不刷新 | [魔搭 Notebook 介绍](https://www.modelscope.cn/docs/notebook/intro) |
| 阿里云 PAI 送 750 小时免费 GPU | 是 **750 CU-Hour**（每月 250、3 个月有效、月末作废），A10 理论总量约 **107.28h**、单月上限约 35.8h | [PAI 免费试用指南](https://help.aliyun.com/zh/pai/product-overview/free-trial-guide) |
| 腾讯云 / CNB 每月固定送几万分钟免费 GPU | CNB 云原生开发-GPU / 构建-GPU 免费额度 **2026-08-01 取消**；Cloud Studio 免费基础型按当月体验时长与动态库存发放，新版机时用完自动转后付费 | [Cloud Studio 机时购买](https://cloud.tencent.com/document/product/1039/131894)、[CNB 调整报道](https://finance.sina.com.cn/stock/estate/integration/2026-07-01/doc-inifiaeq0889278.shtml) |
| OpenBayes 注册就送几十小时免费 GPU | 现行 FAQ 承诺的是 **50GB 永久免费存储**；算力先扣账号算力配额、再扣余额。送没送机时看「账号设置 → 资源使用状况」 | [OpenBayes FAQ](https://openbayes.com/docs/faq/) |
| Saturn Cloud 每月免费 GPU 小时训练 | 官网主价格页已转向 Dedicated / Serverless Token 推理端点，自助实例另列页面，不宜再当免费 GPU Notebook 推荐 | [Saturn Cloud Pricing](https://www.saturncloud.io/pricing/) |

## 九、通用省钱与防丢数据工作流

这几条跨平台通用习惯，能避开绝大多数「额度没了、权重丢了、被扣费了」的事故：

1. **环境可重建，代码进 Git**：依赖写进 `requirements.txt` 并锁关键版本，重要代码定期导出或推仓库。10 分钟能重建环境，就不怕云端容器被回收。
2. **Checkpoint 频率高于平台超时**：各平台单次会话上限多在 10～12 小时，但空闲超时和动态回收会来得更早。按 15～30 分钟或每个 epoch 保存 checkpoint，并写到持久目录。
3. **一张表记牢「哪里会丢、哪里会留」**：

   | 平台 | 关机 / 断连后易丢的位置 | 需要主动用对 / 保存的位置 | 外部归档 |
   | --- | --- | --- | --- |
   | ModelScope Notebook | `/mnt/workspace` 以外的目录（含默认 pip 系统目录） | `/mnt/workspace`（100G，CPU/GPU 共享） | 本地下载、魔搭模型/数据集仓库 |
   | Google Colab | `/content` 本地盘 | 挂载后的 `/content/drive/MyDrive/...` | 本地磁盘、云存储 |
   | Kaggle | `/kaggle/working` 以外 scratchpad；未保存版本的文件 | `/kaggle/working`（20G，Quick Save / Save & Run All 形成版本后保留） | Kaggle Dataset、Output 挂给下个 Notebook |
   | 腾讯云 Cloud Studio | `/workspace` 以外的路径 | `/workspace`（仅该目录变更持久化） | 下载到本地、推 Git |
   | 华为 HiDevLab | 停机超 2 周被删的环境 | 环境内 `/workspace` | GitCode / GitHub、本地下载 |

4. **关机后回列表确认「已停止」**：关闭浏览器标签页不等于关机，各平台空闲超时普遍还有几十分钟，后付费实例更是会一直计费。手动停完刷新列表确认状态。
5. **免费存储不存唯一副本和隐私数据**：平台明说免费存储无 SLA，甚至设了 180 天或 2 周的闲置清理期。把产物及时备份到自己手里。
6. **守住平台规则**：不开小号刷额度、不写脚本绕过空闲检测「保活」、不挖矿、不把免费 Notebook 当生产后端。账号一旦被封，云端数据往往一起清零。
