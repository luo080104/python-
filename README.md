# SCUT Insight · 华工英文新闻检索与证据阅读系统

> 课程项目（Information Processing – Final Project）· 非官方服务  
> 数据来源：华南理工大学英文新闻网（https://www.scut.edu.cn/en/Newsw/list.htm）

**SCUT Insight** 是一个以 Python 为核心的信息采集、清洗、存储、索引、检索与证据阅读系统：用户输入自然语言问题后，系统在本地离线语料中检索并排序真实华工英文新闻，在固定焦点证据阅读器中定位支持判断的英文原句，并支持一键打开华工官网原文核对。

---

## 一、Windows / Linux 本地零障碍复现

仓库已附带冻结的真实华工英文新闻 SQLite 数据库（`data/processed/scut_insight.db`）和原始快照清单（`data/samples/manifest.json`）。
- **首次安装依赖需要联网**（安装 Python 依赖包）；
- **依赖就绪后，无需任何外部 API Key、完全断网即可启动系统、检索、浏览星图、核对支持原句并测试本地 HTML 批量导入**（点击“打开官网原文”跳转华工官网时需联网）。

### 1. 环境准备（Python 3.10+，推荐 3.12）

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

打开浏览器访问：`http://127.0.0.1:8000/`

- 默认连接本地真实 FastAPI 后端与真实冻结华工语料（无“演示数据”标签）。
- 如需查看原前端虚构演示模式：`http://127.0.0.1:8000/?demo=1`
- 如需观察首屏真实加载进度动画：`http://127.0.0.1:8000/?slow=1`
- 如需在无 DeepSeek API Key 时用固定响应测试 Ask 引用编号点击跳转：`http://127.0.0.1:8000/?mock_ask=1`（或在无 Key 原句列表下方点击测试按钮）。

---

## 二、Python 命令行工具（课程核心链路独立展示）

所有采集、清洗、入库、检索与统计逻辑均由 Python 独立模块实现，可通过命令行直接演示：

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
python -m scut_insight.cli build --version scut-2026-12-10-v1
```

---

## 三、自动化测试

```bash
# Python 单元测试、契约测试与集成测试（含真实 HTML 批量导入 SSE 与 Ask 引用校验）
python -m pytest -v

# 前端演示引擎测试（可选，需 Node.js 18+）
node --test frontend/tests/engine.test.mjs
```

---

## 四、可选配置：启用 DeepSeek 生成式问答

复制 `.env.example` 为 `.env`（`.env` 已被 `.gitignore` 排除，切勿提交密钥）：
```env
DEEPSEEK_API_KEY=your_key_here
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-chat
```
未配置 `DEEPSEEK_API_KEY` 时，基础检索、证据阅读器、总览图表、实验台与本地 HTML 导入均 100% 离线可用，“归纳回答”自动降级展示可点击核对的真实支持原句列表。

---

## 五、目录结构

```text
├── frontend/                   # 集成后的纯 HTML/CSS/ES Module 前端（零外部 CDN 依赖）
├── src/scut_insight/
│   ├── collector.py            # 低频合规采集器（含 LegacyTLSAdapter 与 robots.txt 核验）
│   ├── cleaner.py              # BeautifulSoup 正文清洗、Trafilatura 对照、中英文日期解析与关键词提取
│   ├── storage.py              # SQLite 事务存储、版本安全 passage_id、原始快照与 manifest
│   ├── retrieval.py            # Python BM25 / TF-IDF 多粒度检索、词表透明扩展与新近意图处理
│   ├── ask.py                  # 引用式问答、Python 确定性引用校验与无 Key 优雅降级
│   ├── importer.py             # 真实 HTML 多文件上传与 SSE 实时阶段流
│   ├── app.py                  # FastAPI 接口服务与静态前端托管
│   └── cli.py                  # 命令行入口
├── data/
│   ├── raw/                    # 原始 HTML 快照与采集索引（支持离线重洗与对照演示）
│   ├── samples/                # 冻结语料 JSON 与 manifest.json
│   └── processed/              # 冻结 SQLite 数据库（scut_insight.db）
├── tests/                      # 单元、契约、集成测试与真实/空正文 HTML 夹具
├── docs/                       # 锁定接口契约与视觉交接记录
├── DECISIONS.md                # 基于真实官网与实验数据的关键工程决策
└── reports/draft/              # 英文项目报告骨架
```