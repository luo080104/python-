# SCUT Insight · 锁定后端 API 契约（v0.2 · 修订自 Codex 复核）

后端框架：**FastAPI**（同源托管 `frontend/`，页面 `<meta name="scut-api" content="/api">`）。启动后可在 `http://127.0.0.1:8000/docs` 查看交互式 OpenAPI 文档。

## 1. `GET /api/corpus`
返回当前活跃语料全量文章与段落，响应头由 Starlette `JSONResponse` 自动计算精确 UTF-8 `Content-Length` 供前端展示真实字节进度。
- `corpus_version`: string（冻结版本由 `scut-insight build` 绑定至唯一 `corpus_sha256`，拒绝静默改写不同内容；Web 批量导入会生成独立 `local-<timestamp>-<batch>` 版本号）
- `corpus_sha256`: string（按文章 ID 与段序规范化排序后的确定性 SHA-256 摘要，用于跨快照与评测集绑定校验）
- `demo`: `false`
- `articles[]`: `article_id`, `title`, `publication_date` (`YYYY-MM-DD | null`), `source_url` (`string | null`), `topic` (`科研进展 | 国际合作 | 人才培养 | 校园活动`), `topic_source`, `brief`, `keywords[]`, `keyword_source`, `body_version`, `content_hash`, `passages[{passage_id, ordinal, text}]`

每篇还包含 `summary[]`，最多两条从正文自动抽取的完整句。每条同下方 `excerpt` 的段落 ID、起止位置和文本格式。无法安全抽取时为空数组。这个字段只在读取时生成，不改变冻结评测输入。

## 2. `GET /api/search?q=&topic=&month=YYYY-MM&title_weight=0.3&method=bm25`
- **合法 `method` 枚举**：目前仅允许 `"bm25"` 与 `"tfidf"`；传入未实现方法（如 `"dense"`）严格返回 **HTTP 400**（绝不静默回退并回显未实现方法名）。
- `status`: `"ok" | "empty" | "blank" | "no_reliable_evidence"`
- `method`: 实际执行的算法名；`granularity`: `"passage+title"`；`title_weight`: 实际生效权重
- `parsed`: `{ own: string[], added: string[], terms: string[], recency: boolean, research_overview: boolean }`
- `cutoff`: 语料最新发布日期（作为“最近/最新”时间参照）
- `latency_ms`: float
- `results[]`: `article_id`, `rank`, `score`, `title_score`, `body_score`, `evidence: string[]`, `best: string | null`, `hit: string[]`

R9 增加可选 `evidence_notice`。值 `numbers_only` 表示只识别到数字，`missing_detail` 表示前四篇候选的重点段落缺少问题所需的费用线索或具名奖项。候选列表保持可查。未触发提示也不能证明问题可答。

`research_overview` 只对带有时间要求的宽泛科研问题启用。此时总分为原词法分的 25%、论文或发现线索 35%、以截止日为基准且半衰期 45 日的日期分 30%、科研分类 10%。网页搜索默认 BM25，实验台另可按同一标题权重比较 TF-IDF。

V1 网页结果增加可选的 `excerpt`。它包含 `passage_id`、`start`、`end`、`text`。位置按 Unicode 码点计数，左闭右开，原段落切片必须等于 `text`。仅标题命中时可为 `null`。存在摘句时 `best` 指向该段。文章排序先完成，再选句。无 Key 的相关摘录和固定验收引用复用同一摘句。Ask 遇到只匹配年份，或候选段落缺少明确询问的费用线索、具名奖项时，返回 `insufficient_evidence`。Search 仍允许浏览相关资料。

## 3. `POST /api/ask`
请求体：`{ "q": "...", "topic": null, "month": null, "stub_cited": false }`
- 无 API Key 且有命中：`status = "missing_api_key"`，`claims = []`，`evidence = [{article_id, passage_id}]`
- 无命中：`status = "insufficient_evidence"`，`claims = []`，`evidence = []`
- `stub_cited = true`（或 `?mock_ask=1`；前端点击“切回无 Key 原句列表”会显式发送 `stub_cited: false` 并清除 URL 参数）或配置 `DEEPSEEK_API_KEY`：`status = "cited_answer"`，`stub: boolean`，`claims: [{text, passage_ids, citations: [{article_id, passage_id}]}]`，`evidence: [{article_id, passage_id}]`

## 4. `POST /api/import` + `GET /api/import/{batch_id}/events`（解耦后台任务 + 可回放 SSE）
- `POST /api/import`（`multipart/form-data`，字段 `files`）：立即启动独立后台异步任务并返回 `{ "batch_id": "...", "submitted": N }`。
- `GET /api/import/{batch_id}/events`（`text/event-stream`）：纯观察者流，从第 0 条事件起回放历史并实时推送至 `done`。**即使客户端在 `indexed` 阶段断开连接，后台任务仍会原子完成 SQLite 入库与活动检索索引重建；重连同一 `batch_id` 可回放完整事件流（不返回 404），SQLite 与活动索引永不分离。**
- 每条事件：`data: {"file", "index", "stage", "reason"?, "article_id"?}`，`stage ∈ {received, parsed, cleaned, indexed, searchable, failed}`；结束事件 `{"stage": "done", "summary": {"submitted", "searchable", "failed": [{"file", "reason"}]}}`。

## 5. 辅助接口
- `GET /api/articles/{article_id}/raw`：返回清洗后段落、原始快照片段 `raw_html_excerpt`（从正文容器起，缺失则从文件头起，最多 3500 个字符）、起点 `raw_html_start`（Unicode 码点，0 起算）与 `cleaner_comparison`（两种提取器对该快照的复算，缺快照为 null）。
- `GET /api/status`：返回当前 `manifest`（含 `corpus_sha256`）、LLM 可用状态及最近导入日志。
- `GET /api/lab/report`：返回基准评测 JSON（未生成时返回 `{"available": false}`，绝不返回虚构数字）。
