// 数据接口适配层。界面只调用这里导出的函数；演示模式与真实后端返回同一结构。
// 真实后端：页面地址带 ?api=http://127.0.0.1:5000/api，或 index.html 的 <meta name="scut-api"> 填写地址。
// 未配置地址时使用演示数据，界面顶部会持续显示“演示数据”标记。

import { DemoEngine } from './engine.js';

const params = new URLSearchParams(location.search);
const API = params.get('demo') === '1'
  ? ''
  : (params.get('api') || document.querySelector('meta[name="scut-api"]')?.content || '');
export const DEMO = !API;
export const MOCK_ASK = params.get('mock_ask') === '1';
// 仅用于演示与录屏：?slow=1 时每篇文章入索引前等待，便于观察加载阶段；不影响计数真实性
const SLOW = params.get('slow') === '1' ? 150 : 0;

let engine = null;
let corpus = null;

/**
 * 带进度读取 JSON。服务器给出 Content-Length 时报告真实字节进度，否则只报告阶段。
 * @param {string} url 地址
 * @param {(p:{loaded:number,total:number|null})=>void} onBytes 进度回调；total 为 null 表示不可测量
 * @returns {Promise<any>} 解析后的 JSON
 */
async function fetchJSON(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || null;
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onBytes({ loaded, total });
  }
  return JSON.parse(new TextDecoder().decode(await new Blob(chunks).arrayBuffer()));
}

/**
 * 载入语料并（演示模式下）建立浏览器内索引，过程中逐步报告进度。
 * @param {(e:{stage:'download'|'index'|'ready', done:number, total:number|null})=>void} onProgress
 * @returns {Promise<{corpus_version:string, demo:boolean, note?:string, articles:object[]}>} 语料
 */
export async function loadCorpus(onProgress) {
  const url = DEMO ? 'data/demo-corpus.json' : `${API}/corpus`;
  corpus = await fetchJSON(url, ({ loaded, total }) => onProgress({ stage: 'download', done: loaded, total }));
  const n = corpus.articles.length;
  if (DEMO) {
    engine = new DemoEngine([]);
    for (let i = 1; i <= n; i++) {
      engine.build(corpus.articles.slice(0, i));
      onProgress({ stage: 'index', done: i, total: n });
      await new Promise(r => setTimeout(r, SLOW));
    }
  } else if (SLOW > 0 && n > 0) {
    for (let i = 1; i <= n; i++) {
      onProgress({ stage: 'index', done: i, total: n });
      await new Promise(r => setTimeout(r, Math.min(SLOW, 40)));
    }
  } else {
    onProgress({ stage: 'index', done: n, total: n });
  }
  onProgress({ stage: 'ready', done: n, total: n });
  return corpus;
}

/** @returns {object[]} 当前全部文章（导入后会增加） */
export const articles = () => corpus.articles;

/** @returns {string} 当前语料版本号 */
export const readOnly = () => Boolean(corpus?.read_only);
export const corpusHash = () => corpus?.corpus_sha256;
export const corpusVersion = () => corpus?.corpus_version || '';

/**
 * 按 id 取文章。
 * @param {string} id article_id
 * @returns {object|undefined}
 */
export const article = id => corpus.articles.find(a => a.article_id === id);

/**
 * 按 passage_id 反查所属文章与段落。
 * @param {string} pid passage_id
 * @returns {{article:object, passage:object}|null}
 */
export function findPassage(pid) {
  for (const a of corpus?.articles || []) {
    const p = a.passages.find(x => x.passage_id === pid);
    if (p) return { article: a, passage: p };
  }
  return null;
}

/**
 * 检索。返回结构见 engine.js 中 DemoEngine.search 的说明；真实后端须返回同一结构。
 * @param {{q:string, topic?:string|null, month?:string|null, title_weight?:number, method?:"bm25"|"tfidf"}} req 查询条件
 * @returns {Promise<object>} 检索响应
 */
export async function search(req) {
  if (DEMO) return engine.search(req);
  const u = new URL(`${API}/search`, location.href);
  for (const [k, v] of Object.entries(req)) if (v != null && v !== '') u.searchParams.set(k, v);
  const res = await fetch(u);
  if (!res.ok) throw new Error(`search → HTTP ${res.status}`);
  return res.json();
}

/**
 * 引用式回答。无 API Key 时返回 missing_api_key 并附可核对原句；stub_cited=true 或 ?mock_ask=1 用于验收引用点击跳转。
 * @param {{q:string, topic?:string|null, month?:string|null, stub_cited?:boolean}} req 查询条件
 */
export async function ask(req) {
  const stub = req.stub_cited !== undefined ? Boolean(req.stub_cited) : MOCK_ASK;
  const payload = { ...req, stub_cited: stub };
  if (!DEMO) {
    const res = await fetch(`${API}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`ask → HTTP ${res.status}`);
    return res.json();
  }
  const r = engine.search(req);
  const evidence = r.results.slice(0, 3).filter(x => x.best).map(x => ({ article_id: x.article_id, passage_id: x.best }));
  return { status: evidence.length ? 'missing_api_key' : 'insufficient_evidence', claims: [], evidence };
}

export async function labReport() {
  if (DEMO) return { available: false };
  return fetchJSON(`${API}/lab/report`, () => {});
}

/**
 * 获取单篇文章的原始 HTML 片段与清洗后段落对照（仅真实后端支持）。
 * @param {string} id article_id
 */
export async function fetchRawArticle(id) {
  if (DEMO) return null;
  const res = await fetch(`${API}/articles/${encodeURIComponent(id)}/raw`);
  if (!res.ok) throw new Error(`raw → HTTP ${res.status}`);
  return res.json();
}

/**
 * 批量导入。演示模式回放 data/demo-import.json；真实后端上传多文件并按 SSE 事件推进。
 * @param {File[]|null} files 用户选择的文件
 * @param {(e:object)=>void} onEvent 阶段事件回调
 * @returns {Promise<{submitted:number, searchable:number, failed:{file:string, reason:string}[]}>}
 */
export async function importBatch(files, onEvent) {
  if (!DEMO) return importReal(files, onEvent);
  const batch = await fetchJSON('data/demo-import.json', () => {});
  const stages = ['received', 'parsed', 'cleaned', 'indexed'];
  const failed = [];
  let ok = 0;
  for (const [index, f] of batch.files.entries()) {
    for (const stage of stages) {
      if (f.status === 'failed' && stage === 'cleaned') {
        onEvent({ file: f.file, index, stage: 'failed', reason: f.reason });
        failed.push({ file: f.file, reason: f.reason });
        break;
      }
      onEvent({ file: f.file, index, stage });
      await new Promise(r => setTimeout(r, 140));
    }
    if (f.status === 'ok') {
      corpus.articles.push(f.article);
      engine.build(corpus.articles);
      onEvent({ file: f.file, index, stage: 'searchable', article_id: f.article.article_id });
      ok++;
    }
    await new Promise(r => setTimeout(r, 120));
  }
  return { submitted: batch.files.length, searchable: ok, failed };
}

/**
 * 真实后端导入：校验文件列表非空，上传后按 SSE 事件推进，收到 done 事件后重载语料。
 * @param {File[]} files 待上传文件
 * @param {Function} onEvent 同 importBatch
 */
async function importReal(files, onEvent) {
  const list = Array.from(files || []);
  if (!list.length) throw new Error('请先选择至少一个 HTML 文件');
  const form = new FormData();
  list.forEach(f => form.append('files', f));
  const res = await fetch(`${API}/import`, { method: 'POST', body: form });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`import → HTTP ${res.status}${detail ? ` (${detail})` : ''}`);
  }
  const { batch_id } = await res.json();
  return new Promise((resolve, reject) => {
    const es = new EventSource(`${API}/import/${batch_id}/events`);
    // The server replays this job from its first event after a reconnect.
    // Listen on the same batch and apply each file stage exactly once.
    const seen = new Set();
    let disconnectTimer;
    function stop() { clearTimeout(disconnectTimer); es.close(); }
    function interrupted() {
      stop();
      reject(new Error(`无法继续读取批次 ${batch_id} 的进度。请先在资料室核对已入库的文章。`));
    }
    es.onmessage = m => {
      const e = JSON.parse(m.data);
      if (e.stage !== 'done') {
        const key = e.index + '/' + e.stage;
        if (!seen.has(key)) {
          clearTimeout(disconnectTimer);
          disconnectTimer = undefined;
          seen.add(key);
          onEvent(e);
        }
        return;
      }
      stop();
      fetchJSON(`${API}/corpus`, () => {}).then(c => { corpus = c; resolve(e.summary); }, reject);
    };
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) { interrupted(); return; }
      if (!disconnectTimer) disconnectTimer = setTimeout(interrupted, 30000);
    };
  });
}
export const supportsHybrid=true;
