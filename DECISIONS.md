# SCUT Insight · 关键工程决策记录（DECISIONS）

> 仅记录经过真实官网采样、真机测试或对比验证的工程决定；所有数字均来自实际运行结果。

## D01 · 华工官网 TLSv1.2 兼容与合规低频采集
- **背景与现象**：在 Python 3.12（OpenSSL 3 默认 `SECLEVEL=2`）直接请求 `https://www.scut.edu.cn/en/Newsw/list.htm` 时，触发 `SSLError: SSLV3_ALERT_HANDSHAKE_FAILURE`。使用 `curl -Iv` 实测发现服务器仅协商 `TLSv1.2 / AES256-SHA`（证书 `CN=*.scut.edu.cn` 校验完全有效）。
- **决策**：在 `collector.py` 中实现 `LegacyTLSAdapter`（设置 `ctx.set_ciphers("DEFAULT:@SECLEVEL=1")` 同时严格保持 SSL 证书验证 `verify=True`），采集前检查 `robots.txt`（实测仅禁止 `/previous/`、`/2011/`、`/2014/`，`/en/Newsw/` 允许），采用单线程 1.2s–1.5s 间隔低频抓取，遇 403/429 立即中止并支持本地 HTML 导入兜底。
- **价值**：直接解决真实校园网旧 TLS 配置问题，同时提供课程报告“Challenges & Solutions”的一手工程素材。

## D02 · 正文提取实测：BeautifulSoup 定制规则胜过 Trafilatura
- **对照结果**：在真实华工英文新闻 HTML 上运行 `compare_extractors()` 发现，`Trafilatura` 会把页面底部的 6 行校园地址、联系电话、邮箱与版权声明（如 `381 Wushan Road...`、`sieinfo@scut.edu.cn`、`© 2025 South China University of Technology...`）全部混入每篇文章正文；而 `BeautifulSoup` 定向抽取 `.wp_articlecontent` + 过滤样板规则实现 **0 行页脚泄漏**，同时完整保留 `CO₂`、弯引号等原始字符。
- **决策**：采用 `BeautifulSoup`（`bs4-scut-v1.0`）作为主清洗器，保留 `compare_extractors()` 在每次 `build` 时输出统计数据供报告引用。

## D03 · 发布日期解析：列表页中文月份元数据 + 绝不编造
- **背景与现象**：华工英文新闻详情页（`page.htm`）本身不展示发布日期，真实发布日期位于列表页 `div.post-news .news-item .news_meta` 中，且使用中文月份格式（如 `十二月 04, 2026`、`十一月 28, 2026`）。
- **决策**：采集列表页时强制保留 `publication_date_raw` 并解析中文/英文/ISO 日期（`date_source="list_meta"`）；独立上传的本地 HTML 若无显式日期标签则返回 `publication_date=None`（`date_source="missing"`），绝不用采集日期替代。

## D04 · 段落级版本安全 ID 与 BM25 小样本 IDF 修正
- **决策**：`passage_id` 采用 `{article_id}-v{body_version}-p{ordinal}`；文章正文 `content_hash` 变更时自动递增 `body_version`，防止旧引用错误指向新正文。BM25 采用 `idf = log(1 + (N - df + 0.5) / (df + 0.5))` 保证小语料下 IDF 恒正，并加入多词短语邻近加分。

## D05 · 前端集成两处缺陷闭环
1. **真实批量导入空值问题**：原 `data.js` 调用 `api.importBatch(null, ...)` 且无文件选择控件；现补充真实多选 `<input type="file" accept=".html,.htm">`、动态槽位、FastAPI multipart 上传 + SSE 实时阶段流、单文件失败原因展示、失败文件重试与入库后立即可检索。
2. **Ask 引用编号点击定位**：原 `main.js` 中 `claims` 模式的 `[1]` 为不可点击 `<span>`；现改为 `<button class="cite cite-btn">`，点击后解析 `(article_id, passage_id)` 直接打开证据阅读器并聚焦对应段落；无 Key 时保留原句列表，并提供显式标注的固定验收响应开关用于无 Key 验收点击跳转。

## D06 · Codex 第一轮独立复核（`123f908`）闭环与 `v2` 冻结升级
- **B1 / L2（干净 Python 3.12 venv 安装）**：原 `README` 使用 `--no-build-isolation` 且 `requirements.txt` 未含 `setuptools`/`ruff`，在干净 venv 报 `BackendUnavailable`。已补入 `setuptools` 与 `ruff` 并改用 `python -m pip install --no-deps -e .`，已在全新隔离 venv 中验证通过。
- **S1 / L1（混排 `div/p` 漏导语与行内标签空格）**：Codex 逐篇审计发现 `c640a60252.html` 的 856 字符导语位于直属 `<div>`（混排于 `<p>` 前）被原分支跳过，另 4 篇因 `get_text(" ")` 在 `<sup>`/`<i>` 边界引入多余空格（如 `33 rd`）。升级至 `bs4-scut-v1.1`（按 DOM 顺序提取叶块并用 `get_text("", strip=False)` 保留行内自然拼接），恢复 `c640a60252` 导语（总段数 194 → 195）并消除 4 篇行内空格瑕疵；发布不可变新冻结版本 `scut-2026-12-10-v2`。
- **S2（冻结版本不可变与原子构建）**：`scut-insight build` 改为在隔离暂存库构建、校验 `failed == 0`、绑定 `corpus_sha256` 拒绝同版本号覆盖不同内容、非默认 `--db` 时自动隔离导出目录，全部通过后再原子替换目标库与导出文件；并把历史 `corpus_manifests` 与 `manifest.json["version_history"]` 持续继承到新暂存库，确保跨多版本构建和进程重启后历史版号仍不可重绑。
- **S3（SSE 中断一致性与同秒多文件无碰撞）**：批量导入执行与 SSE 观察连接完全解耦，后台任务始终完成入库与活动索引重建并支持重连回放事件流；每篇导入采用含完整 `batch_id` 与单调序号（`-f001-s0001`）的唯一版本号，外层 `try/finally` 保证异常亦不会卡死 SSE 终态 `done`。
- **S4 / M1 / M2 / M3**：搜索接口严格校验合法 `method` 枚举（未知方法返回 HTTP 400）；`upsert_article` 在 `unchanged` 分支同步返回已落库版本段落 ID；`?mock_ask=1` 允许显式切换回无 Key 原句列表并清除 URL 参数；日期解析引入真实公历校验（拒绝 `二月 31, 2026`）并支持 `2026年12月04日`。
