# SCUT Insight · 融合版

[直接打开](https://luo080104.github.io/python-/fusion/) · [书院阅览室](https://luo080104.github.io/python-/fusion/#room) · [离线 ZIP](https://luo080104.github.io/python-/fusion/SCUT-Insight-Fusion.zip) · [校验值](https://luo080104.github.io/python-/fusion/SHA256SUMS.txt) · [返回仓库](../README.md)

用中文或英文搜索华工英文新闻，展开上下文，核对原段，保存英文摘录。书院阅览室打开时会自动日出。点击湖光或长桥只切换取景，日出沿用同一个进度。手机端的取景按钮在插图下方。

## 使用

搜「开学典礼或毕业典礼」可查两场活动。点原句上方的左右按钮换句，收藏和核对会跟着选中的原句走。遇到师生合计、线上线下合计或直播次数时，注意区分所问人数和报道提供的数字。[2.6.4 更新说明](../docs/V264.md)

1. [点此查看合唱团的两篇报道](https://luo080104.github.io/python-/fusion/#results)。找到 **43 young singers**，展开原段并进入原文核对。
2. 在 [按主题找](https://luo080104.github.io/python-/fusion/#atlas) 中选择一颗星。连线会指向相应的报道卡片。
3. 在阅览室点「校区报道」，或查「GZIC」。这两处都应匹配到含英文全称 Guangzhou International Campus 的 9 篇报道。
4. 页尾或手机菜单提供「减少动效」。系统启用减少动态效果时，界面会自动采用静止构图。

离线使用时先完整解压，再用允许本地 HTML 与 JavaScript 的浏览器打开文件。收藏保存在当前浏览器中，换设备、移动离线文件或清理浏览器数据前，请先在「我的收藏」导出 JSON。联网访问校方原文时可能遇到页面迁移或访问限制。

## 从源码重建

在仓库根目录运行，需 Python 3.10 以上版本和 Node.js 22，构建不访问网络。

```sh
python fusion/tools/build.py
python fusion/qa/check.py
python fusion/tools/offline.py
```

第三条命令也会执行前两步。只需要 ZIP 时可直接运行第三条。

| 路径 | 作用 |
| --- | --- |
| [src/core/query.mjs](src/core/query.mjs) | 解析双语问法、同义词和活动届次，合并不同查询组，按人群和单位核对数量。 |
| [src/core/search.mjs](src/core/search.mjs) | 对标题和正文检索。BM25 与 TF-IDF 参与排序，短语、词表与问句规则辅助查找原句。 |
| [src/verify.js](src/verify.js) · [src/core/integrity.js](src/core/integrity.js) | 从保存的网页片段核对收录段落和记录字段。 |
| [src/reading.js](src/reading.js) · [src/shore.js](src/shore.js) | 双篇对读、校园取景和实时水面倒影。 |
| [src/bank.js](src/bank.js) · [src/caustics.js](src/caustics.js) | 结果页金线建筑与检索台周边水光。 |
| [src/instrument.js](src/instrument.js) · [src/desk.js](src/desk.js) | 黄铜旋钮、触控和动画调度。 |
| [qa](qa/) | 构建、视口、键盘、触摸、可访问性与动效回归。 |

## 数据边界

本目录固化了融合版所用的浏览器检索代码、117 篇新闻与核对索引。`src/news.json` 和 `src/source-index.json` 要成对使用。60 篇保留完整网页快照作为核对来源，55 篇使用网页节选，另有 2 篇来自校方补核。融合版只打包段落核对所需的片段。

公开快照的最近收录日期为 2026-12-04。列表第 11 至 14 页未完整收录。`news-data` 采集分支、旧站、课程用冻结库和本目录独立维护。融合版不写入它们，也不把网页示例当成检索基准分数。

[设计与动效](DESIGN.md) · [测试范围与复现](QA.md) · [代码许可](src/LICENSE.txt) · [字体许可](src/FONT-LICENSE.txt)
