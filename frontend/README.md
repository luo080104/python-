# SCUT Insight 前端

华工英文新闻检索与原句核对的网页前端。纯 HTML、CSS 和原生 JavaScript 模块，不需要构建，也没有 npm 运行依赖。没有配置后端时，页面使用 `data/` 里的**虚构演示数据**，顶部会一直显示“演示数据”。

方案评审见 [方案评审.md](方案评审.md)，图文设计说明（参考素材与实现对照）见 [docs/设计说明.md](docs/设计说明.md)。

## 运行

ES 模块要求用 HTTP 打开页面，不能直接双击 `index.html`。Windows 和 macOS 的步骤相同：

```bash
cd frontend
python -m http.server 8000
```

然后在浏览器打开 `http://127.0.0.1:8000/`。

- `?slow=1`：每篇文章入索引前等待 150ms，方便观察加载过程（录屏用）。计数仍然是真实的。
- 页面右上角的“减少动效”开关和系统的“减少动态效果”设置都会关闭过渡动画。

接真实后端有两种方式：在 `index.html` 的 `<meta name="scut-api" content="">` 里填 API 根地址（例如 `/api`），或者在页面地址后加 `?api=http://127.0.0.1:5000/api`。后端与页面不同源时需要开启 CORS。

## 测试

```bash
cd frontend
node --test tests/
```

`tests/engine.test.mjs` 检查演示检索引擎的输入和输出：分词、查询解析、排序、筛选、空结果，以及标题权重和新近意图。

`tools/` 里的浏览器自测、截图和录屏脚本依赖 Playwright 和本机 Chrome，不属于页面运行依赖。在任意目录执行 `npm i playwright` 后，把脚本复制到该目录运行，第一个参数是页面地址，第二个参数是输出目录：

```bash
node check-desktop.mjs http://127.0.0.1:8000/ ./out
```

| 脚本 | 作用 |
|---|---|
| `check-desktop.mjs` | 桌面 1440×900 完整操作路径，逐步截图并输出页面错误 |
| `check-mobile.mjs` | 手机 390×844 操作路径，输出页面错误、页头位置与横向溢出 |
| `check-reduced-motion.mjs` | 减少动效模式下星图、阅读器与逐级返回 |
| `docshots.mjs` | 生成设计说明用的关键帧截图；`docs/images/` 中的对照图由这些截图与参考素材截帧经 ffmpeg 拼接 |
| `record.mjs` | 录制 `recordings/` 中的连续操作录屏（输出 webm，再用 ffmpeg 转 mp4） |

## 目录

```text
index.html            页面骨架：检索（星图 + 结果 + 阅读器）、总览、实验台、数据
css/app.css           全部样式；含 1100px / 900px / 760px 三档响应式与减少动效
js/main.js            启动加载、共享查询上下文、检索结果、视图切换、键盘
js/api.js             数据接口适配层：演示数据与真实后端返回同一结构
js/engine.js          演示模式的浏览器内 BM25（仅演示用，正式排序以后端为准）
js/atlas.js           主题星图：全景、沿连线推进、扇出、连到阅读器的路径
js/reader.js          证据阅读器：固定焦点切换原句，各视图共用
js/overview.js        总览：大字网格、月度柱图、类别分布、时间线
js/lab.js             实验台：标题权重旋钮与排名变化
js/data.js            数据：覆盖摘要与批量导入
js/util.js            DOM 与动效小工具
data/demo-corpus.json 22 篇虚构英文文本（source_url 为 null）
data/demo-import.json 导入演示批次：5 个文件，其中 1 个正文为空
tests/                检索引擎测试
tools/                浏览器自测、截图与录屏脚本（Playwright）
recordings/           操作录屏（两段 mp4）
docs/设计说明.md      图文设计说明：参考素材与实现对照
docs/images/          对照图与界面截图
```

## 键盘

| 按键 | 作用 |
|---|---|
| `/` | 聚焦搜索框 |
| `J` / `K` | 在结果之间移动 |
| `←` / `→` | 切换上一处／下一处原句 |
| `Esc` | 逐级返回：关闭阅读器 → 退出星图焦点 |
| 星图节点 `Tab` + `Enter` | 选中节点 |
| 旋钮 `←/→`（Shift 步长 10）、`Home/End` | 调节标题权重 |
| 总览柱图 `←/→` + `Enter` | 选择月份 |

## 接口契约（前端按此取数）

演示模式在 `js/api.js` 和 `js/engine.js` 中实现了同一套结构，替换成真实后端时不用改界面代码。

### `GET {api}/corpus`

```json
{
  "corpus_version": "2026-12-18-a",
  "demo": false,
  "articles": [{
    "article_id": "稳定唯一 id",
    "title": "英文标题",
    "publication_date": "2026-04-16 或 null",
    "source_url": "官网原文地址或 null",
    "topic": "科研进展 | 国际合作 | 人才培养 | 校园活动（每篇一个主类别）",
    "brief": "简介",
    "keywords": ["星图第二圈节点，来自后端关键词提取"],
    "passages": [{ "passage_id": "稳定 id", "ordinal": 1, "text": "原文段落" }]
  }]
}
```

响应带上 `Content-Length` 时，启动动画显示真实字节百分比；没有这个头时只显示阶段名称。

### `GET {api}/search?q=&topic=&month=YYYY-MM&title_weight=0.3`

```json
{
  "status": "ok | empty | blank | no_reliable_evidence",
  "query": "原始查询",
  "parsed": { "own": ["原句中的词"], "added": ["词表扩展的词"], "terms": ["全部检索词"], "recency": false },
  "cutoff": "语料最新发布日期",
  "results": [{
    "article_id": "d07", "rank": 1, "score": 0.93,
    "title_score": 0.8, "body_score": 1.0,
    "evidence": ["按原文顺序的支持段落 id"],
    "best": "最佳原句的 passage_id 或 null",
    "hit": ["用于高亮的已归一化词"]
  }]
}
```

`title_score` 和 `body_score` 只用于实验台在同一查询内比较，不能当作相关概率展示。

### `POST {api}/ask`，请求体 `{q, topic, month}`

```json
{ "status": "cited_answer | insufficient_evidence | missing_api_key",
  "claims": [{ "text": "结论", "passage_ids": ["p1"] }],
  "evidence": [{ "article_id": "d07", "passage_id": "d07-p2" }] }
```

### `POST {api}/import`（multipart，字段 `files`），返回 `{batch_id}`；再读 `GET {api}/import/{batch_id}/events`（SSE）

每条事件：`{file, index, stage, reason?, article_id?}`，`stage` 取值为 `received | parsed | cleaned | indexed | searchable | failed`。失败事件带 `reason`，`searchable` 事件带入库后的 `article_id`。最后一条是 `{stage: "done", summary: {submitted, searchable, failed: [{file, reason}]}}`。前端收到 `done` 后会重新读取 `/corpus`。

## Anti 接入真实数据需要提供

1. **`/corpus`、`/search` 两个接口**，字段如上。`passage_id` 在同一文章版本内必须稳定，文章更新时旧 id 不能指向新原文。
2. **三组真实响应样本**：成功、无结果、无可靠证据，用来替换 `data/` 里的演示数据做验收。
3. **每篇文章的 `topic` 和 `keywords`**，并注明来源（规则、人工或模型）。星图节点和连线完全由这两个字段生成，关键词质量直接决定星图能不能读。建议每篇 2–4 个，跨文章的写法要统一（`joint programme` 不要同时出现 `joint program`）。
4. **`source_url` 用规范化后的官网地址。** 缺失时返回 `null`，前端会显示“无官网链接”，不会伪造链接。
5. **`publication_date` 缺失时返回 `null`**，不要用采集日期代替。总览会单独统计缺日期的篇数。
6. **静态托管**：Flask 直接把 `frontend/` 作为静态目录，并在 `index.html` 的 meta 里填 `/api`。这样同源，不需要处理 CORS。
7. **（建议）原始快照接口** `GET {api}/articles/{id}/raw`，返回原始 HTML 片段和清洗后的段落，用来在数据页演示“从网页到段落”。课程要求演示采集过程。
8. **（可选）`/import` 和 SSE 事件**：没有这一项时，数据页只保留演示批次。
9. **（可选）`GET {api}/lab/report`**：Codex 复跑后的指标（命中数／总数、nDCG@5、引文错误计数、P50/P95）。没有时，实验台只显示说明，不显示任何数字。

## 已验证与未验证

已验证（本机 Chrome，Playwright 自动操作与截图）：

- 1440×900 与 1280×800 桌面：星图焦点 → 扇出 → 阅读器 → 原句切换 → Esc 返回；检索、归纳回答降级状态、空结果；总览月份和类别筛选；实验台旋钮键盘调节；批量导入与失败项。全程无控制台错误。
- 390×844 手机模拟：单栏布局、星图焦点列表、全屏阅读器及返回、结果页。
- 减少动效模式：所有流程即时完成，没有报错。
- `node --test tests/`：7 项通过。

未验证：

- Safari、Firefox 和 Windows Edge 真机；Windows 中文字体下长标题的换行。
- 屏幕阅读器实际朗读效果（已提供 aria 标签和键盘路径，没有用 VoiceOver 或 NVDA 实测）。
- 真实后端与真实语料：目前没有可用的接口，接入后需要用真实长标题和长段落复查。
- 500 篇以上的星图：关键词节点会明显变多，标签避让是按顺序贪心放置，到时可能需要只显示篇数最多的前 N 个关键词。
