# 融合版复核记录

2026-12-22　·　[在线使用](https://luo080104.github.io/python-/fusion/)　·　[返回说明](README.md)

本页记录开发者在 Linux、Chromium 156 上复核的结果。手机和平板使用浏览器触摸与视口模拟。网页测试、公开开发集的检索评测及独立留出评测分开统计。本轮未运行私有评测。网页数值不代表实体设备性能或国内网络可用率。

## 检索和原句

- 运行 `node fusion/qa/evidence.mjs`，对 65 个问题、两种排序和三种标题权重核对原句位置。两条课程指定检索的排序与原始引擎一致。另从全部 874 个句段各提取一个字面查询，复测两种排序。
- 运行 `python fusion/qa/results.py --executable-path /usr/bin/chromium`，可检查同篇换句、收藏、核对、回读、筛选及数字提示。请使用本机浏览器可执行文件路径。
- [完整发布与复现说明](../docs/V264.md)

## 界面与动效

- 从「书院阅览室」进入会自动日出。操作区保留「双篇对读」和「校区报道」。切换湖光与长桥沿用同一轮日出的进度。开启「减少动效」则显示静止画面。
- 320、390、1440 等宽度检查了标题、题字、取景按钮与内容区。窄屏取景按钮在插图下方。
- 以新访客状态分别打开检索结果、校区查询、原文核对、阅读、主题、阅览室、长桥、排序、馆藏检查。桌面与手机共 18 次通过。核对页将 HTML 实体解码后比对，阅读页标出同一句 **43 young singers**。
- `qa/check.py` 核对 117 篇新闻、412 个段落、874 个句子区间以及 15 项静态资源。浏览器的分文件版替换为内嵌资源后，与单文件版逐字节一致。

## 浏览器检查

| 项目 | 覆盖范围与观察 |
| --- | --- |
| 布局与操作 | 170 种布局，3,958 个控件。四类视口下 106 项交互断言通过。 |
| 主题与排序 | 五种宽度下共点击 50 颗星。主题与排名连线合计 632 帧、2,408 次位置采样，端点偏差均小于 1.2 CSS 像素。 |
| 动态背景 | 两种视口下 59 项行为检查。21 种宽度分别检索 4 个示例，复核 84 组布局。 |
| 可读性 | 静态画面抽样 913 个文字框，动态画面在 44 帧中抽样 1,268 个文字框。截图采样只反映所选时刻与区域。 |
| 无障碍 | axe-core 4.11.1 扫描 28 个页面与弹层状态，所选 A、AA 规则未检出自动违规项。键盘、读屏、渐变背景等仍需人工判断。 |

## 复现

从仓库根目录开始。构建只需 Python 3.10+ 和 Node.js 22。运行浏览器脚本另需 Linux、`/usr/bin/chromium`、中文字体和下列 Python 包。测试使用本地文件和进程内的 `.test` 地址。

```sh
python fusion/tools/offline.py
python -m pip install playwright pillow numpy
python fusion/qa/links.py
python fusion/qa/static_bundle.py
python fusion/qa/geometry.py
python fusion/qa/interactions.py
python fusion/qa/tracking.py
python fusion/qa/waterlight.py
python fusion/qa/contrast.py
python fusion/qa/water_contrast.py
```

用 `python fusion/qa/access.py /path/to/axe.min.js` 复现自动扫描，参数为本地 axe-core 文件。录屏脚本还需要 FFmpeg。动效采样数量会随浏览器调度变化，检查关注的是连线落点、顺序与中断后的状态。

## 发布核验

GitHub Pages 发布后，逐项请求融合版入口、15 个资源、离线 ZIP 和校验文件，并比对内容摘要。18 个文件全部匹配。原站入口和快照也与发布前一致。可查阅[在线校验值](https://luo080104.github.io/python-/fusion/SHA256SUMS.txt)。

| 产物 | SHA-256 |
| --- | --- |
| `build/site/index.html` | `04fc233fd6124128eaca097f81a3068172b33d6a357b8a0e7277660da1b0164d` |
| `release/SCUT-Insight-Fusion.html` | `ba277dbb9c70a6bd2b1a6f67014aa979758fd914c5779262974f2fa3070d0995` |

[课程公开实验](../reports/course/Results.md)使用独立的冻结语料，不能把这份网页检查表换算成 F1 或准确率。
