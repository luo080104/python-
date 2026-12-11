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
    <img src="https://img.shields.io/badge/Tests-37%20Passed-2da44e?logo=pytest&logoColor=white" alt="37 Tests Passed" />
    <img src="https://img.shields.io/badge/Code%20Style-Ruff-D7FF64?logo=ruff&logoColor=black" alt="Ruff" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-d4af6a.svg" alt="MIT License" />
    </a>
  </p>

  <p>
    <strong>一句自然语言提问 → 定位真实华工英文新闻 → 高亮支持判断的英文原句 → 一键回跳官网核对</strong>
  </p>

  <p>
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
> **数据来源**：华南理工大学英文新闻网（https://www.scut.edu.cn/en/Newsw/list.htm），当前冻结语料 `scut-2026-12-10-v2`（**60 篇真实新闻 · 195 个清洗段落 · 2026-05-27 至 2026-12-04 · 0 缺日期 · 0 缺链接**）。

## 界面预览

<div align="center">
  <img src="./docs/assets/ui-atlas.png" alt="SCUT Insight Topic Atlas 首页星图" width="100%" />
  <sub><strong>主题星图首页（Topic Atlas）</strong>：基于 60 篇真实语料自动构建主题与关键词连线，支持无 API Key 完全离线搜索</sub>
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
- **可独立复现的 E1–E5 离线检索评测框架**：提供严格断网的 `benchmarks/run_eval.py`（支持 Article TF-IDF、Article BM25、Passage BM25、本地 `intfloat/multilingual-e5-small` 与全量 RRF 混合检索），含预测摘要/冻结语料强制完整性校验与 37 项自动化测试。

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

### 1. 安装轻量运行环境（Python 3.10+，推荐 3.12）

**Windows (PowerShell)：**
```powershell
git clone https://github.com/luo080104/python-.git
cd python-
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m pip install --no-deps -e .
```

**macOS / Linux：**
```bash
git clone https://github.com/luo080104/python-.git
cd python-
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
python -m scut_insight.cli fetch --max-articles 60 --max-pages 6 --delay 1.2

# 4. 从本地原始 HTML 快照重建 SQLite 数据库、输出 BeautifulSoup vs Trafilatura 清洗对照与 manifest
python -m scut_insight.cli build --version scut-2026-12-10-v2
```

### 自动化测试与代码检查

```bash
python -m pytest -v                         # 37 项 Python 单元/契约/集成/评测回归测试
ruff check src tests benchmarks             # 代码风格与静态检查
node --test frontend/tests/engine.test.mjs  # 7 项前端演示引擎测试（可选，需 Node.js 18+）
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
├── frontend/                         # 零外部 CDN 纯 HTML/CSS/ES Module 前端（主题星图 + 证据阅读器）
├── src/scut_insight/
│   ├── collector.py                  # 低频合规采集器（LegacyTLSAdapter + robots.txt 核验）
│   ├── cleaner.py                    # BeautifulSoup v1.1 正文清洗、Trafilatura 对照与日期解析
│   ├── storage.py                    # SQLite 事务存储、版本安全 passage_id、corpus_sha256 与历史版号不可变约束
│   ├── retrieval.py                  # Python BM25 / TF-IDF 多粒度检索与段落证据定位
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
├── tests/                            # 37 项单元、契约、集成与评测边界回归测试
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