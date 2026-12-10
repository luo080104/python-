// 入口：启动加载、共享查询上下文、检索结果、视图切换与键盘操作。

import { $, h, highlight, fmtDate, pulse, motionOK } from './util.js';
import * as api from './api.js';
import { Reader, TOPIC_COLOR } from './reader.js';
import { Atlas } from './atlas.js';
import { Overview } from './overview.js';
import { Lab } from './lab.js';
import { DataCenter } from './data.js';

// 共享查询上下文：检索、星图、总览、实验台共用；切换视图时保留
const state = { q: '', topic: null, month: null, w: .3, res: null, sel: null, view: 'search' };
const TOPICS = ['科研进展', '国际合作', '人才培养', '校园活动'];
const EXAMPLES = ['international cooperation', 'latest research achievements', 'UNU Global AI Network', '海洋', 'Confucius Institute'];

// ── 减少动效开关：页面开关与系统设置任一开启即生效 ──
const mt = $('motionToggle');
mt.checked = localStorage.getItem('scut-motion') === 'reduce';
const applyMotion = () => { document.documentElement.dataset.motion = mt.checked ? 'reduce' : ''; localStorage.setItem('scut-motion', mt.checked ? 'reduce' : ''); };
mt.addEventListener('change', applyMotion);
applyMotion();

// ── 证据抽屉：星图、总览、手机端结果共用一个阅读器实例 ──
const drawerEl = $('drawer');
let drawerReturn = null;
const drawerReader = new Reader(drawerEl, { onClose: () => closeDrawer() });
const drawer = {
  /**
   * 打开抽屉并显示文章。
   * @param {string} id article_id
   * @param {object} ctx 见 Reader.show
   */
  open(id, ctx) {
    drawerReturn = drawerReturn || document.activeElement;
    drawerEl.hidden = false;
    drawerReader.show(id, ctx);
    requestAnimationFrame(() => drawerEl.classList.add('open'));
  },
  /** 关闭抽屉（动画结束后隐藏）。 */
  close() {
    if (drawerEl.hidden) return;
    drawerEl.classList.remove('open');
    setTimeout(() => { if (!drawerEl.classList.contains('open')) drawerEl.hidden = true; }, motionOK() ? 550 : 0);
  },
  isOpen: () => !drawerEl.hidden && drawerEl.classList.contains('open'),
  focusRect: () => drawerReader.focusRect(),
};

/** 关闭抽屉：星图打开的交给星图逐级返回，其他来源关闭后把焦点还给打开它的元素。 */
function closeDrawer() {
  if (atlas.level === 'article') { atlas.closeArticle(); drawerReturn = null; return; }
  drawer.close();
  drawerReturn?.focus?.({ preventScroll: true });
  drawerReturn = null;
}

const atlas = new Atlas({ stage: $('stage'), svg: $('atlas'), fan: $('fan'), crumbs: $('crumbs'), canvas: $('stars'), drawer, link: $('link') });
const paneReader = new Reader($('readerPane'));

/**
 * 从任意视图打开一篇文章的证据（总览、归纳回答、导入结果使用）。
 * @param {string} id article_id
 * @param {object} [ctx] 见 Reader.show
 */
function openArticle(id, ctx = { note: 'browse' }) { drawerReturn = document.activeElement; drawer.open(id, ctx); }

const ctx = { state, openArticle, goSearch, refreshCorpus: () => refreshCorpus() };
const overview = new Overview($('v-overview'), ctx);
const lab = new Lab($('lab'), ctx);
const dataCenter = new DataCenter($('dataGrid'), ctx);

// ── 启动（参考 ⑦）：同一场景先出背景，细线沿搜索框描边表示真实进度，就绪后节点亮起、内容在原位出现 ──
async function boot() {
  const warm = sessionStorage.getItem('scut-warm') && new URLSearchParams(location.search).get('slow') !== '1';
  const body = document.body;
  const line = $('bootline');
  const rect = $('traceRect');
  const box = $('qform').getBoundingClientRect();
  rect.setAttribute('width', box.width - 1.2);
  rect.setAttribute('height', box.height - 1.2);
  const L = rect.getTotalLength();
  rect.style.strokeDasharray = L;
  /** 把 0–1 的真实进度画到描边上。 @param {number} p 进度 */
  const trace = p => { rect.style.strokeDashoffset = L * (1 - p); };
  trace(0);
  $('stage').classList.add('bg-ready');
  // 缓存命中：直接进入可交互态，不重放加载动画
  if (warm) body.classList.remove('booting');

  let built = false;
  const corpus = await api.loadCorpus(e => {
    if (e.stage === 'download') {
      const measurable = e.total != null;
      trace(measurable ? .3 * e.done / e.total : .15);
      line.replaceChildren('载入语料 ', h('b', {}, measurable ? `${Math.round(100 * e.done / e.total)}%` : '…'));
    } else if (e.stage === 'index') {
      if (!built) { atlas.build(api.articles()); built = true; }
      trace(.3 + .7 * e.done / e.total);
      atlas.light(api.articles().slice(0, e.done).map(a => a.article_id));
      line.replaceChildren('建立索引 ', h('b', {}, String(e.done)), ` / ${e.total} 篇`);
    }
  });
  trace(1);
  const last = corpus.articles.map(a => a.publication_date).filter(Boolean).sort().at(-1) || '未知';
  line.replaceChildren(h('b', {}, '可搜索'), ` · ${corpus.articles.length} 篇 · 语料截至 ${last}${api.DEMO ? '（演示数据）' : ''}`);
  sessionStorage.setItem('scut-warm', corpus.corpus_version);
  body.classList.remove('booting');
  const q = $('q');
  q.disabled = false;
  $('qbtn').disabled = false;
  q.placeholder = '用英文或中文主题词提问，如 international cooperation';
  updateBadge();
  $('examples').replaceChildren(...EXAMPLES.map(x => h('button', { class: 'chip', type: 'button', onclick: () => { q.value = x; goSearch(x); } }, x)));
  q.focus({ preventScroll: true });
  overview.render();
  lab.render();
  dataCenter.render();
  route();
}

/** 顶栏语料标记与页脚说明：演示数据始终显式标注。 */
function updateBadge() {
  const arts = api.articles();
  const dates = arts.map(a => a.publication_date).filter(Boolean).sort();
  const latest = dates.at(-1) || '未知';
  const b = $('corpusBadge');
  b.textContent = `${api.DEMO ? '演示数据 · ' : ''}${arts.length} 篇 · 截至 ${latest}`;
  b.classList.toggle('demo', api.DEMO);
  b.title = api.DEMO ? '虚构英文文本，非华南理工大学真实新闻。接入真实语料见 README。' : `真实华工英文新闻冻结语料（${api.corpusVersion()}）`;
  $('footNote').textContent = api.DEMO ? '演示数据：虚构英文文本，非华工真实新闻，无官网链接。' : `真实语料 · ${api.corpusVersion()} · 截至 ${latest}`;
  $('stage').querySelector('.lede').textContent = `用一句话提问，在已收录的 ${arts.length} 篇英文新闻里找到相关报道，读到支持判断的原句，再打开官网核对。`;
  $('bootline').replaceChildren(h('b', {}, '可搜索'), ` · ${arts.length} 篇 · 语料截至 ${latest}${api.DEMO ? '（演示数据）' : ''}`);
}

/** 导入新文章后：星图重绘并保持点亮，检索与各视图重新计算。 */
function refreshCorpus() {
  atlas.build(api.articles(), true);
  atlas.light(api.articles().map(a => a.article_id));
  updateBadge();
  overview.render();
  lab.render();
  if (state.q) runSearch({ scroll: false });
}

// ── 检索 ──

/**
 * 发起检索（来自搜索框、示例、总览或数据页）。
 * @param {string} q 查询
 * @param {{topic?:string|null, month?:string|null}} [filters] 可选筛选；不传则保留当前筛选
 */
function goSearch(q, filters) {
  state.q = q.trim();
  if (filters) Object.assign(state, filters);
  $('q').value = state.q;
  show('search');
  runSearch({ scroll: true });
}

/**
 * 执行检索并渲染结果。主按钮即时回应，结果就绪即展示。
 * @param {{scroll:boolean}} opt scroll 为 true 时把视线带到结果区
 */
async function runSearch({ scroll }) {
  const btn = $('qbtn');
  btn.setAttribute('aria-busy', 'true');
  try {
    const res = await api.search({ q: state.q, topic: state.topic, month: state.month, title_weight: state.w });
    state.res = res;
    state.sel = res.results[0]?.article_id || null;
    renderResults();
    atlas.match(res.results.length ? new Set(res.results.map(r => r.article_id)) : null);
    if (scroll) $('results').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' });
  } catch (err) {
    renderError(err);
  } finally {
    btn.removeAttribute('aria-busy');
  }
}

/** 渲染结果区：解释、筛选、归纳回答入口、结果列表与右侧阅读器。 */
function renderResults() {
  const res = state.res;
  const sec = $('results');
  sec.hidden = false;
  const { parsed } = res;
  $('resTitle').textContent = res.status === 'blank' ? '请输入问题' : `“${res.query}” · ${res.results.length} 篇`;

  // 查询解释：用户能看到系统实际用了哪些词、是否扩展、是否按新近程度调整
  const ex = [];
  if (res.status === 'no_reliable_evidence') ex.push('找到相关报道，但没有足够可靠的支持原句，请打开原文核对。');
  if (parsed.own.length) ex.push('检索词 ', h('code', {}, parsed.own.join(' ')));
  if (parsed.added.length) ex.push('；词表扩展 ', h('code', {}, parsed.added.join(' ')));
  if (parsed.recency) ex.push(`；识别到“最新”：仅在命中集合内参考发布时间，语料截至 ${res.cutoff}`);
  if (res.results.length) ex.push(`。按相关度排序：正文原句 BM25 为主，标题权重 ${state.w.toFixed(2)}。`);
  $('resExplain').replaceChildren(...ex);

  // 筛选：主类别 + 来自总览的月份
  const f = $('filters');
  f.replaceChildren(
    ...[null, ...TOPICS].map(t => h('button', { class: 'chip', 'aria-pressed': String(state.topic === t), onclick: () => { state.topic = t; runSearch({ scroll: false }); } }, t || '全部类别')),
    ...(state.month ? [h('button', { class: 'chip', 'aria-pressed': 'true', title: '移除月份筛选', onclick: () => { state.month = null; runSearch({ scroll: false }); } }, `${state.month} ×`)] : []));

  $('askBox').replaceChildren(res.results.length ? h('button', { class: 'secondary', onclick: e => runAsk(e.currentTarget) }, '归纳回答 · 每条结论附原句') : '');

  const list = $('list');
  if (!res.results.length) {
    paneReader.renderEmpty();
    const arts = api.articles();
    const dates = arts.map(a => a.publication_date).filter(Boolean).sort();
    list.replaceChildren(h('li', { class: 'empty' },
      h('h3', {}, res.status === 'blank' ? '还没有输入问题' : `没有找到与 “${res.query}” 相关的已收录新闻`),
      h('p', {}, `当前收录 ${arts.length} 篇（${dates[0]} 至 ${dates.at(-1)}）${state.topic || state.month ? '，且启用了筛选条件' : ''}。可以换个英文说法，或从下面的主题开始。`),
      h('div', { class: 'chips' }, ...(state.topic || state.month ? [h('button', { class: 'chip', onclick: () => { state.topic = null; state.month = null; runSearch({ scroll: false }); } }, '清除筛选')] : []),
        ...EXAMPLES.slice(0, 3).map(x => h('button', { class: 'chip', onclick: () => goSearch(x) }, x)))));
    return;
  }
  list.replaceChildren(...res.results.map(r => {
    const a = api.article(r.article_id);
    const best = a.passages.find(p => p.passage_id === r.best);
    return h('li', {}, h('button', { class: 'res', 'aria-pressed': String(r.article_id === state.sel), dataset: { id: r.article_id }, onclick: () => select(r.article_id, true) },
      h('span', { class: 'rk' }, String(r.rank).padStart(2, '0')),
      h('span', { class: 'm', style: `--c:${TOPIC_COLOR[a.topic]}` }, h('span', { class: 'tp' }, a.topic), ` · ${fmtDate(a.publication_date)}${r.evidence.length ? ` · 命中 ${r.evidence.length} 处原句` : ' · 仅标题命中'}`),
      h('span', { class: 'tt' }, highlight(a.title, r.hit)),
      a.brief && h('span', { class: 'br' }, a.brief),
      best && h('span', { class: 'sn' }, highlight(best.text, r.hit)),
      h('span', { class: 'u' }, a.source_url || '演示数据 · 无官网链接')));
  }));
  select(state.sel, false);
}

/**
 * 选中一条结果：宽屏在右侧阅读器显示；窄屏打开全屏抽屉，返回时回到原位置。
 * @param {string} id article_id
 * @param {boolean} user 是否由用户点击触发
 */
function select(id, user) {
  state.sel = id;
  document.querySelectorAll('#list .res').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  const r = state.res.results.find(x => x.article_id === id);
  const c = { terms: r.hit, evidence: r.evidence, focus: r.best };
  if (innerWidth <= 900) { if (user) openArticle(id, c); return; }
  paneReader.show(id, c);
}

/**
 * 归纳回答：无 Key 时保留支持原句列表；cited_answer 中每个引用编号均可点击打开对应文章并定位支持段落。
 * @param {HTMLButtonElement} btn 触发按钮
 * @param {{stub_cited?:boolean}} [opts] stub_cited=true 用于在无外部生成服务时用固定响应验收引用跳转
 */
async function runAsk(btn, opts = {}) {
  if (btn) btn.disabled = true;
  try {
    const reqPayload = { q: state.q, topic: state.topic, month: state.month };
    if (opts.stub_cited !== undefined) reqPayload.stub_cited = Boolean(opts.stub_cited);
    const r = await api.ask(reqPayload);
    const msgMap = {
      cited_answer: r.stub
        ? '以下为固定接口验收响应（未调用外部大模型 API），点击每个编号可打开对应报道并定位支持原句。'
        : '以下结论均来自已收录新闻，点击每个编号可打开对应报道并定位支持原句。',
      insufficient_evidence: '已收录新闻中没有足够证据回答这个问题。',
      missing_api_key: '未配置生成服务，暂不生成归纳。以下是检索到的支持原句，可逐条核对：',
    };
    const msg = msgMap[r.status] || '已返回证据核对结果。';
    const terms = state.res?.parsed?.terms || [];

    // 建立 passage_id -> article_id 映射（优先使用接口返回的 evidence / citations，兜底查语料）
    const pidToArt = new Map();
    for (const ev of r.evidence || []) {
      if (ev.passage_id && ev.article_id) pidToArt.set(ev.passage_id, ev.article_id);
    }
    for (const c of r.claims || []) {
      for (const cit of c.citations || []) {
        if (cit.passage_id && cit.article_id) pidToArt.set(cit.passage_id, cit.article_id);
      }
    }

    const resolveTarget = pid => {
      const aid = pidToArt.get(pid);
      if (aid && api.article(aid)) return { aid, pid };
      const found = api.findPassage(pid);
      return found ? { aid: found.article.article_id, pid: found.passage.passage_id } : null;
    };

    // 统一编号表：同一 passage_id 在整个回答中保持同一引用编号 [1], [2]...
    const orderedPids = [];
    const citeIndex = pid => {
      let idx = orderedPids.indexOf(pid);
      if (idx < 0) { orderedPids.push(pid); idx = orderedPids.length - 1; }
      return idx + 1;
    };

    const makeCiteBtn = pid => {
      const num = citeIndex(pid);
      const target = resolveTarget(pid);
      const art = target ? api.article(target.aid) : null;
      return h('button', {
        type: 'button',
        class: 'cite cite-btn',
        title: art ? `打开《${art.title}》并定位支持段落 ${pid}` : `定位段落 ${pid}`,
        'aria-label': art ? `引用 ${num}：打开 ${art.title} 支持段落` : `引用 ${num}`,
        disabled: !target,
        onclick: () => {
          if (!target) return;
          openArticle(target.aid, { terms, evidence: [target.pid], focus: target.pid });
        },
      }, `[${num}]`);
    };

    const makeEvidenceRow = (aid, pid, i) => {
      const art = api.article(aid);
      const pas = art?.passages.find(p => p.passage_id === pid);
      return h('button', {
        type: 'button',
        onclick: () => openArticle(aid, { terms, evidence: [pid], focus: pid }),
      }, h('span', { class: 'cite' }, `[${i + 1}]`), pas ? pas.text : pid);
    };

    const listEl = r.claims?.length
      ? h('ol', { class: 'claims' }, r.claims.map(c =>
        h('li', { class: 'claim-item' },
          h('span', { class: 'claim-text' }, c.text, ' '),
          ...(c.passage_ids || []).map(pid => makeCiteBtn(pid)))))
      : h('ol', {}, (r.evidence || []).map((e, i) => h('li', {}, makeEvidenceRow(e.article_id, e.passage_id, i))));

    const exitStub = e => {
      const u = new URL(location.href);
      if (u.searchParams.has('mock_ask')) {
        u.searchParams.delete('mock_ask');
        history.replaceState(null, '', u.pathname + u.search + u.hash);
      }
      runAsk(e.currentTarget, { stub_cited: false });
    };

    const extraBar = (!api.DEMO && r.status === 'missing_api_key' && (r.evidence || []).length > 0)
      ? h('div', { class: 'ask-actions' },
        h('button', {
          type: 'button',
          class: 'secondary',
          onclick: e => runAsk(e.currentTarget, { stub_cited: true }),
        }, '用固定验收响应测试引用点击跳转（无 Key）'))
      : (r.stub
        ? h('div', { class: 'ask-actions' },
          h('span', { class: 'stub-tag' }, r.note || '固定接口验收响应（未调用大模型）'),
          h('button', {
            type: 'button',
            class: 'secondary',
            onclick: exitStub,
          }, '切回无 Key 原句列表'))
        : false);

    $('askBox').replaceChildren(h('div', { class: 'box' }, h('p', { class: 'st' }, msg), listEl, extraBar));
  } catch (err) {
    if (btn) btn.disabled = false;
    $('askBox').replaceChildren(h('div', { class: 'box' }, h('p', { class: 'st' }, `归纳回答请求失败：${err.message}`)));
  }
}

/** 检索失败时的显式状态（后端不可达等），不把异常显示成空结果。 @param {Error} err 错误 */
function renderError(err) {
  $('results').hidden = false;
  $('resTitle').textContent = '检索服务暂时不可用';
  $('resExplain').textContent = String(err.message || err);
  $('list').replaceChildren(h('li', { class: 'empty' }, h('h3', {}, '请求没有完成'), h('p', {}, '检查后端是否启动，或稍后重试。已收录数据不受影响。')));
}

$('qform').addEventListener('submit', e => {
  e.preventDefault();
  pulse($('qbtn'));
  goSearch($('q').value, { topic: null, month: null });
});

// ── 视图切换（地址栏 #overview 等可直达）──

/** @param {'search'|'overview'|'lab'|'data'} v 视图名 */
function show(v) {
  if (state.view !== v) { atlas.reset(); drawer.close(); }
  state.view = v;
  for (const s of ['search', 'overview', 'lab', 'data']) $('v-' + s).hidden = s !== v;
  document.querySelectorAll('.tabs button').forEach(b => (b.dataset.view === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (v === 'search') paneReader.relayout();
  if (v === 'overview') overview.enter();
  if (v === 'lab') lab.render();
  if (location.hash.slice(1) !== v) history.replaceState(null, '', v === 'search' ? location.pathname + location.search : '#' + v);
}
/** 按地址栏 hash 打开视图。 */
const route = () => show(['overview', 'lab', 'data'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'search');
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
addEventListener('hashchange', route);

// ── 键盘 ──
addEventListener('keydown', e => {
  const typing = e.target.closest?.('input, select, textarea, .knob');
  if (e.key === 'Escape') {
    if (atlas.escape()) return;
    if (drawer.isOpen()) { closeDrawer(); return; }
    if (typing) e.target.blur();
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); show('search'); $('q').focus(); $('q').select(); return; }
  const reader = drawer.isOpen() ? drawerReader : (state.view === 'search' ? paneReader : null);
  if (reader && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    reader.step(e.key === 'ArrowRight' ? 1 : -1);
    atlas.drawLink();
    return;
  }
  if (state.view === 'search' && state.res?.results.length && (e.key === 'j' || e.key === 'k')) {
    const ids = state.res.results.map(r => r.article_id);
    const i = Math.max(0, Math.min(ids.length - 1, ids.indexOf(state.sel) + (e.key === 'j' ? 1 : -1)));
    select(ids[i], false);
    document.querySelector(`#list .res[data-id="${ids[i]}"]`)?.focus();
  }
});

boot().catch(err => {
  $('bootline').textContent = `语料载入失败：${err.message}。请确认用 HTTP 服务打开本页（见 README）。`;
  console.error(err);
});
