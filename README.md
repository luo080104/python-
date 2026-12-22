# SCUT Insight

**用中文查华工英文新闻，直接读到回答问题的那一句。**

[打开融合版](https://luo080104.github.io/python-/fusion/)　·　[下载离线版](https://luo080104.github.io/python-/fusion/SCUT-Insight-Fusion.zip)　·　[运行 Python 版](#运行-python-版)　·　[检索实验](benchmarks/README.md)　·　[![CI](https://github.com/luo080104/python-/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/luo080104/python-/actions/workflows/ci.yml)

<a href="https://luo080104.github.io/python-/fusion/">
  <img src="docs/assets/fusion-motion.webp" width="100%" alt="黄铜检索键翻转，右侧是广州国际校区的湖面与长桥倒影。点击打开检索台。">
</a>

SCUT Insight is a bilingual search and reading tool for South China University of Technology’s English news. Search in Chinese or English, jump to a sentence, and check it against the archived source. No sign-in is required.

## 先问一个问题

> 华工合唱团多少人参演？

[打开这次检索](https://luo080104.github.io/python-/fusion/#results)会看到 **2 篇**相关报道。第一篇的英文原句写着 **43 young singers**。前者是报道数量，后者才是参演人数。

[核对这句英文](https://luo080104.github.io/python-/fusion/#verify/c640a61176-v1-p1/182/311)　·　[读完整报道](https://luo080104.github.io/python-/fusion/#read/c640a61176-v1-p1/182/311)　·　[查看校方原文](https://www.scut.edu.cn/en/2026/1208/c640a61176/page.htm)

<a href="https://luo080104.github.io/python-/fusion/#results">
  <img src="docs/assets/fusion-evidence.jpg" width="100%" alt="桌面和手机上的同一条检索结果，展开原段后仍然高亮 43 young singers。">
</a>

| 想做什么 | 从这里开始 |
| --- | --- |
| 找校园报道 | [广州国际校区](https://luo080104.github.io/python-/fusion/#gzic)可以直接查看提到校区英文全称的报道。 |
| 沿主题浏览 | 在[按主题找](https://luo080104.github.io/python-/fusion/#atlas)点选「国际合作」，沿发光的连线打开报道。 |
| 读两篇文章 | 在[书院阅览室](https://luo080104.github.io/python-/fusion/#room)按年月浏览，点「双篇对读」逐句比较。 |
| 看检索排序 | 在[比较排名](https://luo080104.github.io/python-/fusion/#rank)调整标题权重，看同一篇报道在 BM25 和 TF-IDF 下的位置。 |
| 查收录质量 | [馆藏检查](https://luo080104.github.io/python-/fusion/#audit)用本地存档复核段落、日期、链接和标题等信息。 |

## 2.6.4 · 一次检索，逐句核对

- 搜 **开学典礼或毕业典礼**，可同时找到两场典礼。英文 `OR` 也能用。引号内的原文会按整段短语匹配。
- 问 **第四届国际文化节有多少位老师**，会看到人数口径的提醒。报道只给出师生合计。换成 **第三届暑期学校有多少位国际教师**，原句里会突出显示 14 位国际教师。
- 一篇报道可以切换不同原句。收藏、复制、核对和阅读都跟随选中的句子。主题和月份可单独清除，排序方法保持不变。

[本次更新与复现步骤](docs/V264.md) · [融合版离线下载](https://luo080104.github.io/python-/fusion/SCUT-Insight-Fusion.zip) · [经典版单文件](https://luo080104.github.io/python-/SCUT-Insight.html)

## 选择版本

| 版本 | 适合的用途 | 数据 |
| --- | --- | --- |
| [融合版源码](fusion/README.md) | 在浏览器中检索、摘录和核对，或自行构建单文件版 | 117 篇、412 段、874 句，最近收录日期为 2026-12-04 |
| [经典网页 2.6.4](https://luo080104.github.io/python-/) | 保留旧版界面、原有入口和使用说明 | [独立站快照](https://luo080104.github.io/python-/snapshot.json) |
| [Python 课堂版](CLASSIC.md) | 采集、清洗、SQLite、FastAPI 和离线检索评测 | 默认使用冻结的 60 篇、195 段语料 |

融合版在浏览器中检索**标题与正文**。中文查询会用词表和问句规则匹配英文表达。若证据不足，建议展开上下文核对。网页不会自动收录采集分支的新增稿件，演示样例和公开开发集评测的统计范围各自独立。

## 运行 Python 版

推荐 Python 3.12。Windows 可以运行 `Start-Windows.cmd`，也可在仓库根目录执行以下命令。

```sh
python start.py
```

要在本机使用网页同款 117 篇只读快照，运行 `python start.py --extended` 或双击 `Start-Extended.cmd`。首次启动需要安装依赖。浏览器访问 `http://127.0.0.1:8000/`。部署、导入与评测方法见[经典版指南](CLASSIC.md)，接口说明见 [API 文档](docs/api_contract.md)。

## 构建融合版

只需 Python 3.10+ 和 Node.js 22。构建脚本使用 Python 标准库，Node.js 用于检查打包后的脚本语法。

```sh
python fusion/tools/offline.py
```

- `fusion/build/site/` 是可部署的静态目录。
- `fusion/release/SCUT-Insight-Fusion.zip` 包含离线 HTML 和中文说明。
- [设计与交互](fusion/DESIGN.md) · [浏览器复核](fusion/QA.md) · [课程演示](reports/course/README.md) · [公开实验说明](reports/course/Results.md)

## 来源与许可

这是学生课程项目，非华南理工大学官方网站。新闻来自[华工英文新闻网](https://www.scut.edu.cn/en/Newsw/list.htm)，收录范围有限，引用请以原文为准。原文核对比较的是本地保存的片段，无法证明官网此刻可访问。

代码采用 [MIT](LICENSE) 许可。新闻和第三方素材的权利归原权利人所有。融合版字体许可见 [SIL OFL](fusion/src/FONT-LICENSE.txt)。
