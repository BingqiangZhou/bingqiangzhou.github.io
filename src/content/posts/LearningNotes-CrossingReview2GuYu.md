---
title: RSI 是 NeoLab 的机会、教授与夜店男模、灭火器还是砖头：谷雨的 10 个 AI Aha Moments
published: 2026-11-18
updated: 2026-12-29
description: 《十字路口》2026 年终 AI 复盘系列第二期整理：嘉宾谷雨（NeoCognition 联合创始人）分享 10 个 Aha Moments——RSI 反而是新实验室的机会（Recursive 与 Mirendil 的发布改变了认知）、Computer Use 到泛化临界点与 ApprenticeBench、Scaling Law 永远值得相信、公开说 Memory Notes 不行结果被打脸、学术会议体系坍塌、十年后教授与夜店男模谁地位高、创业别急着造灭火器先卖砖头、教授和 PhD 创业成了随大流的事、在 B 站把 AI 僵尸片当电影看、Personal Agent 真的有用。
category: 见闻纪要
tags: [AI前沿, Agent, 财商与商业, Personal Agent]
abbrlink: crossing-2026-review-2-gu-yu
collection: crossing-2026-review
collectionOrder: 2
---

[上一篇](/posts/crossing-2026-review-1-zhuang-minghao/)是第一期庄明浩的笔记，本篇为同系列第二期——**《RSI 可能是 NeoLab 的机会、PA 真的有用、创业要造灭火器还是砖头？｜对话谷雨》**（全长 41 分钟，[小宇宙链接](https://www.xiaoyuzhoufm.com/episode/6af00645b4a4e20202f67440)，[系列导读](/posts/crossing-2026-review-series/)）。素材为节目音频全文机器转录，专有名词按公开信息与官方文字稿校正。

**嘉宾谷雨**：NeoCognition 联创（31 岁，INTP，天蝎），南大本硕、俄亥俄州立大学（OSU）计算机博士，曾在微软研究院做语言智能体实习，播客 Ungrounded 联合发起人。NeoCognition 是硅谷 AI 实验室，做 Continual Learning（持续学习）方向的自主学习 Agent，2026 年 4 月出 stealth，种子轮 4000 万美元（Cambium Capital、Walden Catalyst 领投），CEO 为其导师 OSU 教授苏煜（Yu Su）；团队 17 全职 + 4 实习，将启动 A 轮。OSU NLP 组也是 benchmark 名门：MMMU、Mind2Web（2023 年 5 月发，LM 时代最早 computer use/web agent benchmark）、与清华合作的 AgentBench 均出自该组。

Koji 指出这期与多数不同：**前四个全是「模型进化推翻旧判断」，后六个讲随之松动的世界**（学术、地位、创业）。题眼：**aha moment 就是你惊讶——原来的认知被改变了**。

## 一、RSI：大厂的创新者窘境，反而成了 NeoLab 的机会（01:13）

上月还说「搞不懂创业公司为何做 RSI」，被 **Recursive、Mirendil** 打脸——确有逻辑。原判断：① RSI 是模型叙事要追前沿模型厂（除 OpenAI、Anthropic 其他都还在赶）；② recursive 需先有自研模型起点。但 **Mirendil 一人搞三个多月，pre-training model 比 Kimi K3 还强**。

- **为何现在成立**：AI 写 training infra/recipe 终超人是共识——**届时大厂积累的 infra 和 recipe 反成累赘**。例：国内某模型厂朋友说大家都知道 OpenAI 的 Score Centering 有用（或提一两个点），但适配自家 infra 代价太大不愿做；从零创业公司无包袱，AI 搜新 recipe/infra 随时换、随时丢。
- **NeoLab 加速度**：Koji 总结变动期 infra/SOP/组织成型即难调，NeoLab 加速度更大——前提是融到钱（full stack 极耗资源，两家都拿了很多钱）。还看好 **Jeff Dean 的 Discovery Loop**；国内也有一些可观察。

## 二、Computer Use：Opus 5.5 一升级，我们几个月的活白干了（04:28）

computer use agent 今年**快解决了——真泛化了**：操作层从去年底到今年初基本解决（主因 coding 训练规模上去泛化到软件/网页）；下一个是 **cognitive level**——知道怎么处理时操作能做对，难在不懂业务处理（公司内部流程、convention、审批链）。

- **白干的活**：初创花数月攻 reliability（做一次错一次），跑多次挑对的封装 reusable skill 搭 pipeline；现在 Opus 5.5 直接实现流程还自纠错，这套不要了。
- **ApprenticeBench（刚发布）**：为评估「部署到生产后持续迭代自己」自建（无现成榜）。场景：**建筑会计报账 100 题**，各含不同公司规则/workflow/审批；**100 题非独立，在 stream 里连续做**，前题反馈知识是后题前提（边干边学）。
  - **long-horizon 观**：现榜 bias 是专找极难做半天的任务，难找难 scale；终局是 **lifelong intelligence**——不是报一周账，而是**菜鸟变老员工的几个月到一两年**，能 scale 才到终身智能。
  - **分数与防刷**：首版最强近 80 分（榜首 Fable 5.1 72%，API 榜最高 70%），提分靠 continual learning。题未公开没法刷；背下虚构公司规则也没用——**测 meta level 能力，真刷上去「也算积德了」**。

## 三、为什么 Scaling Law 永远值得你相信（13:10）

OpenAI 连破前沿数学：2024 以为靠 formal verification/Lean 信号才行，去年纯 informal 拿 IMO 金牌，今年放大 50–100 倍基本都能 informal 解决——两年前觉得没形式化信号让 LLM 嫁接自己像「左脚踩右脚」、上限低，**又是 bitter lesson：还是信 scaling**。

- **数学家虚无与意义**：Koji 说数学家（智力最顶尖群）觉智力突然不重要。谷雨认同替代解释：**过程中探索的方法与 know-how 比结果重要**——如运动员追极限虽没机器快仍对人有益；数学或像棋类成为人挑战智力的活动。
- **拼豆自习室**：大自习室一人一格，几百种颜色拼豆 + 图纸按小时收费、付费劳作像安静工厂——「可引进公司，拿付费来上班」。

## 四、Continual Learning：我公开说过 Memory Notes 不行——被打脸了（16:18）

上半年他还到处说 memory notes 不靠谱（rewrite 不是 reliable optimization algorithm），结果 scale 上去就行——**memory notes 路线做 continual learning 上限被低估**（同 computer use）。他仍认为它不算可靠优化算法、以前被模型写 notes 能力 bottleneck，现模型强上限可观；但目前真正强的只有 Anthropic、OpenAI。前四共同教训：**更信模型 scaling，且迭代更快**。

## 五、学术会议体系快要坍塌了，然后呢（17:55）

2023 年起趋势，2026 到临界点：**评价、投稿、会议系统彻底崩塌**。自证：一年半没投论文（优先级低），半年多没审稿/当 AC（「不尊重我的时间」）——AC 一批 16 篇拿得出手或只一两篇，AI slop 下数论文无意义。

- **怎么招人**：不看论文，聊做过的事与对业务的理解 + research presentation（「体现逻辑表达、QA 反应、理解力」）。
- **新体系与教职**：最好评估是真同行评议（非无门槛审稿），如美国教职 candidate job talk 由有 taste 的 senior 教授评；但体系滞后，中美仍按惯性走，教职优先级靠后（机会与钱：去 Frontier/Neo/Star Lab 钱多，学校待遇差资源少事难做）。

## 六、大学教授与夜店男模：十年后，谁的社会地位更高（21:37）

传播最广的玩笑他当真：**智力不再稀缺，长相身材更值钱**。人类智力领先史短——文明前体力值钱，机械时代后脑力值钱；AI 是「数字世界的机械」，脑力贬值后情绪价值等短期难替代的更贵。**旁证**：全球最好卖两种减肥药收入超模型公司收入。

- **PhD 建议与创业动机**：问值不值得读博，答「不给建议，自己开心就好」；「想读就读，不需要理性论证——想做去做就是理性」。他创业三因：① 从未想去大厂（「没一秒钟想过」），厌固定作息、要灵活、不分工作周末边界；② 要大 ownership 做想做事（「很难为别人工作」）；③ 对风险无概念、不计代价。父母无世俗/结婚要求给足安全感。

## 七、创业做 NeoLab：火烧起来的时候，该造灭火器还是先卖砖头（25:34）

反省：苏煜组在校口碑靠 vision/taste（不从「拿锤子找钉子」套 paper，而从 fundamental 技术问题出发，故 LM agent 开创多），但创业成了 **SISP（solutions in search of problems）**——**「我们成了拿锤子找钉子的人」**。

- **自洽 ≠ 闭环**：学术技术内自洽即可，startup 必须**和 market 闭环**。continual learning 是 fundamental 问题，但产品形态、客户问题、business value 是这一年学费——「纸上得来终觉浅，做事时易困在 bias 里」。
- **YC 砖头论**：**头上着火的人先用砖头拍火，不等你造灭火器**——solid 团队造灭火器时卖砖头已卖 100 个。具体毛病：发布标准过高、总想 solid；该先发不成熟品跑闭环甚至先吹牛（「太本分」）——fake it till you make it 极致是马斯克。
- **高中直接工作**：合理（教育资源富处高中可做真价值事），但不会大众化（要求太高）。

## 八、教授和 PhD 们创业，怎么成了随大流的事（30:44）

过去创业长期是非主流路径；过去一年他频繁听到「大家都创业，我周围都创业，我也想去」——**创业何时成了随大流**？原因还是趋利、钱太多。

- **种子轮与估值冲击**：他今年 6 月才知道国内投这么多钱。硅谷 agent startup 拿 4000 万美元种子轮已算大（常见是 500 万、1000 万美元），过去国内厉害老师创业也就这个数；但今年上半年国内一些所谓 new lab 直接 **20 亿美金估值起步**。他猜可能因为房地产的钱没了去处（这个科技老师看得更清楚）。
- **态度与压力性质**：鼓励创业创新对社会是好事，让掌握前沿技术、有想法的年轻人无压力拿到足够资本尝试也是好事。多数不签回购、不对赌（他自己也不会签），压力不是个人财务，而是「我会不会浪费几年时间」。

## 九、AI 电影：我居然在 B 站看入迷了，忘了它是 AI 拍的（32:47）

最近几个月视频生成到了他没想到的高度：**能做两小时左右、前后高度一致的电影**。他在 B 站看 up 主**龙小胖**做的香港僵尸片：他小时候喜欢林正英（去世早），这片相当于把林正英「搬回来」拍新僵尸片——两个多小时，七八个角色的人脸、情节、衣着从头到尾完全一致；而大半年前几分钟的 AI 视频人脸还在不断变。现在真能当故事、当电影沉浸看。**弹幕都在讨论剧情**：B 站标注了 AI 创作，大家知道是 AI 做的，但没人 care 是不是 AI 做的，只 care 拍得好不好——**大家最终在乎 deliverable 长什么样，而非它怎么产生的**。这很利好创作者，如 Alex Wang 所说：人人都可以把自己想做的东西做出来。

- **彩蛋一（记忆换算力的科幻小说）**：Koji 好友前两天写了部科幻小说（idea 是他的、AI 帮了大忙写作），主题悲伤：未来算力越来越贵、人已永生，想换更多算力享受生活只能用记忆去换——记忆是数据，模型进化仍需吃更多人的记忆数据。（谷雨顺手打广告：「关于怎么更好地做记忆，可以关注苏煜老师组后续的工作。」）
- **彩蛋二（行情对比）**：去年拍 AI 短剧的朋友，60 分钟剧本报价 7 万人民币；现在 AI 一天能写 100 个。绕回「什么值钱」：**未来人只需要两件事——审美（决定正确方向、前进路线）和美（情绪价值）**。

## 十、你可别说，Personal Agent 还真的挺有用（36:25）

Personal Agent 突然起来，谷雨强调**主要不是技术临界点**（虽与 coding 更强、computer use 能后台操作软件网页有关），而是**两个产品设计**：

1. **Persistent 会话而非 session-based**：ChatGPT、Claude 那种说一事开一窗的会话管理不像助手；要像微信聊天一样**每个对象一个从头到尾的单独会话**，才有「人」的感觉（Muse 就是单独会话）。
2. **拟人化形象**：都搞卡通形象——如 Muse 那个毛绒形象做各种 PR。至于 proactiveness 早不是新技术：OpenClaw 出来就有，ChatGPT、Claude 的 schedule task 也能定时看邮件推送，本质仍是产品与交互体验。

他自用 **Muse 和 Instinct** 两个：主要帮看邮件、看消息（国内服务平台连不上，外卖、订酒店机票不好用）。看邮件这事关键：邮件多，它真能挑出需要 prioritize 的重点推送。最终会收敛到一个——现在装两个是尝鲜，真形成依赖后一个就够。

## 尾声：明年会发生什么

- **一定会发生（先开玩笑）**：「我们公司被高价收购了。」认真版：明年我会再老一岁——AI 不能让时光倒流。
- **年度关键词框架**：2024–2025 是 language model、VL、multimodal；2025 底–2026 是 coding；**2026 到明年，得做 Continual Learning**。
- **预测（非必然）**：明年可能真会出现一个来自 RSI 创业公司的最强模型——至少前沿、SOTA 级。拭目以待。

[下一篇](/posts/crossing-2026-review-3-zhao-chenyang/)是系列第三期：SGLang 核心贡献者、RadixArk 创始成员赵晨阳的 10 个 Aha Moments——用 Kimi 加速 Kimi、评估是 RSI 的核心，以及从《大明王朝 1566》里读出的权责对等。
