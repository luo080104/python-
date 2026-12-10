# SCUT Insight · 锁定后端 API 契约（v0.1）

后端框架：**FastAPI**（同源托管 `frontend/`，页面 `<meta name="scut-api" content="/api">`）。启动后可在 `http://127.0.0.1:8000/docs` 查看交互式 OpenAPI 文档。

## 1. `GET /api/corpus`
返回当前冻结/活跃语料全量文章与段落，响应头含 `Content-Length` 供前端展示真实字节进度。
- `corpus_version`: string
- `demo`: `false`
- `articles[]`: `article_id`, `title`, `publication_date` (`YYYY-MM-DD | null`), `source_url` (`string | null`), `topic` (`科研进展 | 国际合作 | 人才培养 | 校园活动`), `topic_source`, `brief`, `keywords[]`, `keyword_source`, `body_version`, `passages[{passage_id, ordinal, text}]`

## 2. `GET /api/search?q=&topic=&month=YYYY-MM&title_weight=0.3&method=bm25`
- `status`: `"ok" | "empty" | "blank" | "no_reliable_evidence"`
- `query`: string
- `parsed`: `{ own: string[], added: string[], terms: string[], recency: boolean }`
- `cutoff`: 语料最新发布日期（作为“最近/最新”时间参照）
- `latency_ms`: float
- `results[]`: `article_id`, `rank`, `score`, `title_score`, `body_score`, `evidence: string[]`, `best: string | null`, `hit: string[]`

## 3. `POST /api/ask`
请求体：`{ "q": "...", "topic": null, "month": null, "stub_cited": false }`
- 无 API Key 且有命中：`status = "missing_api_key"`，`claims = []`，`evidence = [{article_id, passage_id}]`
- 无命中：`status = "insufficient_evidence"`，`claims = []`，`evidence = []`
- `stub_cited = true`（或 `?mock_ask=1`）或配置 `DEEPSEEK_API_KEY`：`status = "cited_answer"`，`stub: boolean`，`claims: [{text, passage_ids, citations: [{article_id, passage_id}]}]`，`evidence: [{article_id, passage_id}]`

## 4. `POST /api/import` + `GET /api/import/{batch_id}/events`（SSE）
- `POST /api/import`（`multipart/form-data`，字段 `files`）：返回 `{ "batch_id": "...", "submitted": N }`
- `GET /api/import/{batch_id}/events`（`text/event-stream`）：每条事件 `data: {"file", "index", "stage", "reason"?, "article_id"?}`，`stage ∈ {received, parsed, cleaned, indexed, searchable, failed}`；结束事件 `{"stage": "done", "summary": {"submitted", "searchable", "failed": [{"file", "reason"}]}}`。

## 5. 辅助接口
- `GET /api/articles/{article_id}/raw`：返回原始 HTML 片段与清洗后段落，用于演示“从网页源码到正文段落”。
- `GET /api/status`：返回当前 `manifest`、LLM 可用状态及最近导入日志。
- `GET /api/lab/report`：返回基准评测 JSON（未生成时返回 `{"available": false}`，绝不返回虚构数字）。
