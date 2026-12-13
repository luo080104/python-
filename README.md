<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.svg">
    <img src="./docs/assets/banner-dark.svg" alt="SCUT Insight — 华工英文新闻检索与证据阅读系统" width="100%">
  </picture>

  <br />
  <br />

  <p>
    <a href="https://github.com/luo080104/python-/actions/workflows/ci.yml">
      <img src="https://github.com/luo080104/python-/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" />
    </a>
    <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python 3.10+" />
    <img src="https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
    <img src="https://img.shields.io/badge/SQLite-Offline--First-003B57?logo=sqlite&logoColor=white" alt="SQLite Offline-First" />
    <img src="https://img.shields.io/badge/Tests-73%20Passed-2da44e?logo=pytest&logoColor=white" alt="73 Tests Passed" />
    <img src="https://img.shields.io/badge/Code%20Style-Ruff-D7FF64?logo=ruff&logoColor=black" alt="Ruff" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-d4af6a.svg" alt="MIT License" />
    </a>
  </p>

  <p>
    <strong>一句自然语言提问 → 定位真实华工英文新闻 → 高亮支持判断的英文原句 → 一键回跳官网核对</strong>
  </p>

  <p>
    <a href="https://scut-insight.snowy-bloom-8698.chatgpt.site/"><strong>在线搜新闻</strong></a> ·
    <a href="docs/V2.md">课堂版指南</a> ·
    <a href="#界面预览">界面预览</a> ·
    <a href="#核心亮点">核心亮点</a> ·
    <a href="#系统架构">系统架构</a> ·
    <a href="#快速开始windows--linux-离线零障碍">快速开始</a> ·
    <a href="#离线检索评测基准e1e5">离线评测 (E1–E5)</a> ·
    <a href="#python-命令行工具">CLI 工具</a> ·
    <a href="#项目目录">项目目录</a>
  </p>
</div>

---

> **项目定位**：*Information Processing – Final Project* 课程项目（非官方服务）
> **数据来源**：华南理工大学英文新闻网（https://www.scut.edu.cn/en/Newsw/list.htm），课堂评测用冻结语料 `scut-2026-12-10-v2`（**60 篇真实新闻 · 195 个清洗段落 · 2026-05-27 至 2026-12-04 · 0 缺日期 · 0 缺链接**）。

## SCUT Insight 2.6.2

[打开公开站](https://scut-insight.snowy-bloom-8698.chatgpt.site/) · [下载 2.6.2](https://github.com/luo080104/python-/releases/tag/v2.6.2) · [使用指南](docs/V26.md) · [开发者复核](docs/V262.md)

输入「华工合唱团有多少人登上国家大剧院舞台」，查看含 **43 young singers** 的原句。也可以搜「巴里孔子学院原计划几月揭牌」，点「追踪进展」对照计划和后续报道。时间轴使用报道发布日期。支持收藏原句、导出摘录，以及在新浏览器里核对并恢复收藏。

- **公开站**随版本内置 117 篇、412 段已核验新闻，覆盖 2024 至 2026 年。浏览器在本地检索，支持按主题和月份找新闻。增量数据来自 [公开清单](https://github.com/luo080104/python-/blob/news-data/latest.json)，网络不可用时保留内置数据。
- **课堂版**默认使用 60 篇冻结新闻。需要 117 篇只读数据库时，从 [发行页](https://github.com/luo080104/python-/releases/tag/v2.6.2) 下载带数据库的 Source.zip，解压后运行 `python start.py --extended`。可选 `--semantic` 需要另行下载模型。GitHub 自动生成的源码包只包含 60 篇课堂库。

[对照阅读与主题动效](docs/V261.md) · [历年新闻库与复现说明](docs/V21.md)

[在线搜新闻](https://scut-insight.snowy-bloom-8698.chatgpt.site/)　·　[按主题找](https://scut-insight.snowy-bloom-8698.chatgpt.site/#atlas)　·　[按月份找](https://scut-insight.snowy-bloom-8698.chatgpt.site/#overview)　·　[比较排名](https://scut-insight.snowy-bloom-8698.chatgpt.site/#lab)　·　[新闻来源](https://scut-insight.snowy-bloom-8698.chatgpt.site/#data)

**先试一句。** 搜索 “Confucius Institute in Bari” 时，保留双引号即可限定整段短语。打开报道，展开原句，收藏后可下载 JSON，用 [Python 脚本](reports/course/verify_evidence.py) 回查。公开站在浏览器内检索历年报道。完整采集、清洗、导入与离线实验使用 Python 课堂版。详见 [两种运行方式与验证记录](docs/V2.md)。

**先从解压后的项目根目录启动。** Windows x64 安装 Python 3.12 后运行 `Start-Windows.cmd`，macOS 或 Linux 使用 `python3.12 start.py`。出现 Uvicorn 启动提示后打开 [本机首页](http://127.0.0.1:8000/)。终端保持开启，按 Ctrl+C 停止。端口占用时可运行 `python start.py --port 8010`。启动器在项目下建立独立的 `.scut-local` 环境和可写课堂库，原库保持原样。轻量包首次运行需联网安装依赖。含 wheels 目录的 Windows x64 离线包按 windows.lock 验证依赖，需预装 64 位 Python 3.12。

**R13 书院日出**　打开书院阅览室，红日从屋檐后升起。正文可以直接阅读。切换同主题报道时保留天空，退出后重新进入才重播。开启「减少动效」时直接显示日出的最终画面。

**R12 动效**　横拖首页月刊封面，短拖松手会回弹。进入阅览室看版画、落印与原句标记。到「新闻来源」或「导入新闻」切换分类抽卡，也能从「史莱姆与灯板」试看原片。「按月份找」中点月份看红帆转向，点发文光谱切换数据。「比较排名」打开「看看哪些报道换了位置」，点「追踪名次」查看同一篇报道在两侧的位置。勾选「减少动效」可直接查看结果。[触控回归测试](reports/live/gesture_check.py)覆盖翻页、连续切换与图表定位。

**课堂入口**　[真实报道演示与节点](reports/course/README.md) · [分别查看公开集、网页、留出](reports/course/Results.md) · [R11 六个正式入口与史莱姆](docs/R11.md) · [R10 内页提案和复测](docs/R10.md) · [R9 课程核查与评分](docs/R9.md) · [R8 旋钮与动效试看](docs/R8.md) · [R7 动效与双端验收](docs/R7.md) · [R6 记录](docs/R6.md) · [R5 星图基线](docs/R5.md)

执行 `python start.py --check` 会从随包 HTML 在临时库重新构建语料、核对哈希，输出 Bari 的两次检索和原文区间。「新闻来源」支持选中全部报道中的任意一篇，查看正文 HTML 与两种清洗器统计。结果页支持按报道发布月份筛选。

课堂版首页默认读取包内的 60 篇、195 段真实新闻。用 **Confucius Institute in Bari** 试按黑色检索键，顶盖初始刻着“搜索”，按下后显示本次实际返回的篇数；在输入框按回车也能检索。点“直接看结果”可跳过动效。选中原句能就地展开上下文，点“收藏原句”后可从首页收藏夹回到同一句；双色绳用于束起或解开收藏。顶部“按主题找”可按主题逐页浏览报道。设置“减少动效”可以直接切换状态。

先试老师的示例问题 **What are the latest research achievements at SCUT?**。阅读器中展开“新闻摘要”，点击段号可定位原句。同段不同句可以分别收藏。「比较排名」可展开 BM25 与 TF-IDF 的名次对照，点一行核对原句。首页保持 BM25。

正式版中，首页检索台下方是华工月刊，可以翻页进入书院阅览室。检索选中的原句也能带进阅览室。在「比较排名」顶部点“看看哪些报道换了位置”，可追踪同一篇报道的名次。「按月份找」的红帆随月份移动，发文光谱与下方报道共用筛选条件。课堂版「导入新闻」提供分类卡柜和导入入口。

[六个原创内页提案](http://127.0.0.1:8000/studio/)可切换统一色板。用 `python reports/course/studio.py --out SCUT-Design.html` 可以生成独立版。

旋钮的指针显示本次返回篇数占当前语料的比例。「新闻来源」顶部点“史莱姆与灯板”，再选“试看灯板”或“试看史莱姆”，可以暂停、慢放、拖动时间条。选择文件后，试看会自动退出。

电脑和手机共用这套网页。宽屏并排展示排名与证据，窄屏使用全屏阅读面板。两端都可以在每条结果上直接打开官网网址。如果要用自己的手机实测，可将手机与电脑接入同一局域网，在电脑上把下方启动命令的 `--host` 设置为电脑的局域网 IPv4 地址（例如 `192.168.1.20`），再用手机浏览器访问该地址的 8000 端口。

线上界面使用本地词法检索。证据摘句保留原段 ID 和字符位置。单独复跑公开开发题可在服务启动后执行 `python reports/live/check.py`。逐题记录见 [公开网页诊断](reports/live/public-r7.json)。冻结 E1–E5 评测和私有留出成绩单独管理。

## 界面预览

<div align="center">
  <img src="./docs/assets/ui-atlas.png" alt="SCUT Insight Topic Atlas 国际合作主题" width="100%" />
  <sub><strong>主题星图（Topic Atlas）</strong>：基于 60 篇真实语料自动构建主题与关键词连线，支持无 API Key 完全离线搜索</sub>
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/ui-search-reader.png" alt="检索结果与固定焦点证据阅读器" width="100%" />
      <br />
      <sub><strong>检索排序 + 固定焦点证据阅读器</strong>：高亮命中英文原句，支持快捷键切换与官网核对</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/ui-data-center.png" alt="数据中心与原始 HTML 清洗对照" width="100%" />
      <br />
      <sub><strong>数据中心与真实 HTML 批量导入</strong>：展示原始 HTML → <code>bs4-scut-v1.1</code> 清洗对照与 SSE 实时导入流</sub>
    </td>
  </tr>
</table>

---

## 核心亮点

- **真数据、真清洗、零页脚污染**：内置 `LegacyTLSAdapter` 兼容校园网 `TLSv1.2 / AES256-SHA`（保持证书校验开启）；在 60 篇真实华工新闻上对比实测，定制规则 `BeautifulSoup (bs4-scut-v1.1)` 产出 **195 段 / 0 行页脚泄漏**，显著优于 `Trafilatura`（560 行含 360 行页脚/地址/版权污染）。
- **版本安全段落引用与不可变语料快照**：段落 ID 采用 `{article_id}-v{body_version}-p{ordinal}`，跨快照绑定规范化内容哈希 `corpus_sha256`（`9c5ca346...`），防止同版本号静默覆盖不同内容。
- **完全离线、零外部 CDN 依赖**：首次装完 Python 依赖后，无需任何 LLM API Key、**完全断网**即可启动 Web 界面、检索、阅读支持原句与测试本地 HTML 批量导入（SSE 解耦后台任务 + 断线可回放）。
- **可独立复现的 E1–E5 离线检索评测框架**：提供严格断网的 `benchmarks/run_eval.py`（支持 Article TF-IDF、Article BM25、Passage BM25、本地 `intfloat/multilingual-e5-small` 与全量 RRF 混合检索），含预测摘要/冻结语料强制完整性校验与 67 项自动化测试。

---

## 系统架构

```mermaid
flowchart LR
  A["SCUT English News<br/>(TLSv1.2 · robots.txt)"] --> B["collector.py<br/>低频合规采集 + 原始快照"]
  B --> C["cleaner.py<br/>bs4-scut-v1.1 清洗<br/>中英文日期 & 主题分类"]
  C --> D[("storage.py<br/>SQLite + Frozen JSON<br/>corpus_sha256 绑定")]
  D --> E["retrieval.py<br/>BM25 / TF-IDF 多粒度检索<br/>段落证据定位"]
  D --> F["benchmarks/run_eval.py<br/>离线 E1–E5 评测<br/>E5-small + RRF"]
  E --> G["app.py (FastAPI)<br/>/api/search · /api/ask<br/>/api/import (SSE)"]
  G --> H["frontend/<br/>零 CDN 主题星图 &<br/>固定焦点证据阅读器"]
```

---

## 快速开始（Windows / Linux 离线零障碍）

仓库已附带冻结的真实华工英文新闻 SQLite 数据库（[`data/processed/scut_insight.db`](./data/processed/scut_insight.db)）与冻结 JSON 快照（[`data/samples/corpus_frozen.json`](./data/samples/corpus_frozen.json)）。

以下是手动安装路径，已经使用快速启动器时可跳过。手动启动默认使用随包数据库，做导入实验前请将 SCUT_DB_PATH 指向副本。

### 1. 安装轻量运行环境（Python 3.10+，推荐 3.12）

**Windows (PowerShell)：**
```powershell
# 在解压后含 pyproject.toml 的项目目录运行
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m pip install --no-deps -e .
```

**macOS / Linux：**
```bash
# 在解压后含 pyproject.toml 的项目目录运行
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pip install --no-deps -e .
```

### 2. 一键启动系统

```bash
python -m scut_insight.cli serve --host 127.0.0.1 --port 8000
```

打开浏览器访问 `http://127.0.0.1:8000/`：
- 默认直连本地 FastAPI 后端与真实冻结语料 `scut-2026-12-10-v2`（无需 API Key、断网可用）。
- 调试参数：`?demo=1` 查看纯前端演示模式；`?slow=1` 观察首屏加载进度条；`?mock_ask=1` 在无 Key 时以固定响应验收 Ask 引用编号点击跳转。

---

## 离线检索评测基准（E1–E5）

详见 [`benchmarks/README.md`](./benchmarks/README.md) 与冻结协议 [`benchmarks/config.v1.json`](./benchmarks/config.v1.json)。

> **诚实声明**：下表为 16 题**公开开发集**（[`benchmarks/dev/`](./benchmarks/dev/)）在严格断网环境下的真实诊断数据（`run_id=dev-v1-ref`，独立复核 80 行 705 条候选结果完全一致）；正式留出集由独立复核方单独保管与评定，在此之前 `/api/lab/report` 保持返回 `available=false`。

| 方法 | 检索粒度 | Hit@3 | nDCG@5 | 首次展示句支持 | 命中文章但证据不足 | P50 延迟 (ms) |
|---|---|---:|---:|---:|---:|---:|
| **E1** Article TF-IDF | 文章 | 12/13 (92.3%) | 0.8947 | 7/13 (53.8%) | 5/12 (41.7%) | 2.11 |
| **E2** Article BM25 | 文章 | 12/13 (92.3%) | 0.9231 | 7/13 (53.8%) | 5/12 (41.7%) | 0.35 |
| **E3** Passage BM25 | 段落 | 12/13 (92.3%) | 0.9231 | 7/13 (53.8%) | 5/12 (41.7%) | 0.57 |
| **E4** `multilingual-e5-small` | 段落 | 13/13 (100.0%) | 1.0000 | 9/13 (69.2%) | 4/13 (30.8%) | 34.89 |
| **E5** Hybrid RRF (`E3+E4`) | 段落+融合 | 13/13 (100.0%) | 1.0000 | 8/13 (61.5%) | 5/13 (38.5%) | 36.15 |

<details>
<summary><strong>展开查看：安装锁定评测依赖、预置本地 E5 模型与断网复跑命令</strong></summary>

```bash
# 1. 安装 Linux CPU 参考精确依赖约束（不影响轻量 requirements.txt）
python -m pip install --extra-index-url https://download.pytorch.org/whl/cpu \
  -r requirements-bench.txt -c constraints-bench-linux-cpu.txt
python -m pip install --no-deps -e .

# 2. 一次性联网下载并校验锁定修订版 intfloat/multilingual-e5-small (614241f622f5...)
python benchmarks/run_eval.py prepare-model --config benchmarks/config.v1.json

# 3. 严格断网运行公开开发集排名与评分
HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
python benchmarks/run_eval.py rank \
  --corpus data/samples/corpus_frozen.json \
  --queries benchmarks/dev/queries.jsonl \
  --config benchmarks/config.v1.json \
  --out runs/dev_repro

python benchmarks/run_eval.py score \
  --run runs/dev_repro \
  --qrels benchmarks/dev/qrels.jsonl \
  --out runs/dev_repro/score
```

</details>

---

## Python 命令行工具

所有采集、清洗、入库、检索与统计逻辑均由独立 Python 模块实现，可直接通过 CLI 演示与复现：

```bash
# 1. 查看冻结语料统计与主题分布
python -m scut_insight.cli stats

# 2. 命令行直接检索（支持 BM25 / TF-IDF、类别/月份筛选与标题权重）
python -m scut_insight.cli search "international cooperation" --top-k 5
python -m scut_insight.cli search "What are the latest research achievements at SCUT?" --method bm25 --top-k 5
python -m scut_insight.cli search "marine nitrogen" --method tfidf --top-k 5

# 3. 低频合规重新采集华工英文官网（遵守 robots.txt 与 1.2s+ 请求间隔；默认跳过已缓存 HTML）
python -m scut_insight.cli fetch --raw-dir build/next-raw --max-articles 60 --max-pages 6 --delay 1.2

# 4. 从本地原始 HTML 快照重建 SQLite 数据库、输出 BeautifulSoup vs Trafilatura 清洗对照与 manifest
python -m scut_insight.cli build --raw-dir build/next-raw --db build/next.db --out-dir build/next-samples --version scut-next-local
```

### 自动化测试与代码检查

```bash
python -m pytest -v                         # 67 项 Python 单元/契约/集成/评测回归测试
ruff check src tests benchmarks             # 代码风格与静态检查
node --test frontend/tests/*.test.mjs       # 29 项引擎与动效测试，建议 Node.js 22.7+
```

<details>
<summary><strong>可选配置：启用 DeepSeek 引用式问答（无 Key 自动优雅降级）</strong></summary>

复制 `.env.example` 为 `.env`（`.env` 已被 `.gitignore` 排除，切勿提交密钥）：
```env
DEEPSEEK_API_KEY=your_key_here
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-chat
```
未配置 `DEEPSEEK_API_KEY` 时，基础检索、证据阅读器、总览图表、实验台与本地 HTML 导入均 100% 离线可用，“归纳回答”自动降级展示可点击核对的真实支持原句列表。

</details>

---

## 项目目录

<details>
<summary><strong>点击展开完整仓库结构</strong></summary>

```text
├── web/                              # 公开只读站的导出、检索与一致性检查
├── frontend/                         # 零外部 CDN 纯 HTML/CSS/ES Module 前端（主题星图 + 证据阅读器）
├── src/scut_insight/
│   ├── collector.py                  # 低频合规采集器（LegacyTLSAdapter + robots.txt 核验）
│   ├── cleaner.py                    # BeautifulSoup v1.1 正文清洗、Trafilatura 对照与日期解析
│   ├── storage.py                    # SQLite 事务存储、版本安全 passage_id、corpus_sha256 与历史版号不可变约束
│   ├── retrieval.py                  # Python BM25 / TF-IDF 多粒度检索与段落证据定位
│   ├── excerpts.py                   # 连续原句、字符区间和证据不足检查
│   ├── topics.py                     # 可追溯的阅读分类
│   ├── summary.py                    # 抽取式摘要
│   ├── config.py                     # 路径与环境设置
│   ├── models.py                     # 新闻与段落数据结构
│   ├── ask.py                        # 引用式问答、确定性引用校验与无 Key 优雅降级
│   ├── importer.py                   # 真实 HTML 多文件上传与解耦可回放 SSE 流
│   ├── app.py                        # FastAPI 接口服务与静态前端托管
│   └── cli.py                        # 命令行入口
├── benchmarks/
│   ├── run_eval.py                   # 离线 E1–E5 评测 CLI（prepare-model / rank / score）
│   ├── config.v1.json                # 冻结协议 v1 参数与模型/语料校验摘要
│   ├── dev/                          # 16 题公开开发集（queries.jsonl + qrels.jsonl）
│   └── README.md                     # 评测协议、依赖锁定与独立复跑指南
├── runs/dev/                         # 干净提交上的断网开发集实跑与评分产物
├── data/
│   ├── raw/                          # 60 篇原始 HTML 快照与采集索引（支持离线重洗）
│   ├── samples/                      # 冻结语料 JSON 与 manifest.json
│   └── processed/                    # 冻结 SQLite 数据库（scut_insight.db）
├── tests/                            # 67 项单元、契约、集成与评测边界回归测试
├── docs/                             # API 契约、视觉精修记录与 README 视觉素材
├── DECISIONS.md                      # 基于真实官网与实测数据的工程决策日志
├── requirements.txt                  # 轻量离线运行依赖（Windows 友好，零 PyTorch）
├── requirements-bench.txt            # 评测可选依赖
├── constraints-bench-linux-cpu.txt   # Linux x86_64 CPU 参考环境精确依赖锁定
└── reports/draft/                    # 英文项目报告骨架
```

</details>

---

<div align="center">
  <sub>Built with Python, FastAPI, SQLite &amp; rigorous reproducible evaluation · <a href="./DECISIONS.md">Engineering Decisions</a> · <a href="./docs/api_contract.md">API Contract</a></sub>
</div>