import { openFolio, storyFor } from './folio.js';
import { bindHints } from "./hints.js";
import { yearsOf, yearChoice, paginate } from './archive-tools.js';
import { intaglio } from './scene-studies.js';
import { stopCollectionMotion, lightAtlas } from './collection-motion.js';
// 入口：启动加载、共享查询上下文、检索结果、视图切换与键盘操作。

import { $, h, highlight, fmtDate, motionOK } from './util.js';
import { bindShelf, renderShelf, bindTransfer } from './bookmarks.js';
import { bindDesk } from './edition.js';
import * as api from './api.js';
import { excerptRange } from './excerpt.js';
import { Reader, TOPIC_COLOR } from './reader.js';
import { Atlas } from './atlas.js';
import { Overview } from './overview.js';
import { Lab } from './lab.js';
import { openRoom, showIssue, showCatalog } from './collection.js';
import { DataCenter } from './data.js';

// 共享查询上下文：检索、星图、总览、实验台共用；切换视图时保留
const state = { q: '', topic: null, month: null, w: .3, res: null, sel: null, view: 'search' };
const TOPICS = ['科研进展', '国际合作', '人才培养', '校园活动'];
const EXAMPLES = ['巴里孔子学院', 'international cooperation', 'latest research achievements', 'UNU Global AI Network', '海洋', 'Confucius Institute'];

// ── 减少动效开关：页面开关与系统设置任一开启即生效 ──
const mt = $('motionToggle');
try { mt.checked = localStorage.getItem('scut-motion') === 'reduce'; } catch {}
const applyMotion = () => {
  const mode = mt.checked ? 'reduce' : '';
  document.documentElement.dataset.motion = mode;
  try { localStorage.setItem('scut-motion',mode); } catch {}
};
mt.addEventListener('change', applyMotion);
mt.addEventListener('change', stopCollectionMotion);
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',stopCollectionMotion);
applyMotion();

// ── 证据抽屉：星图、总览、手机端结果共用一个阅读器实例 ──
const drawerEl = $('drawer');
let drawerReturn = null;
let drawerFrame = 0;
const drawerReader = new Reader(drawerEl, { openRoom, onClose: () => closeDrawer() });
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
    proofObserver.disconnect();
    proofObserver.observe(drawerReader.focusBox);
    drawerEl.scrollTop = 0;
    drawerEl.querySelector('.close')?.focus({ preventScroll: true });
    cancelAnimationFrame(drawerFrame);
    drawerFrame = requestAnimationFrame(() => drawerEl.classList.add('open'));
  },
  /** 关闭抽屉（动画结束后隐藏）。 */
  close() {
    if (drawerEl.hidden) return;
    cancelAnimationFrame(drawerFrame);
    drawerEl.classList.remove('open');
    setTimeout(() => { if (!drawerEl.classList.contains('open')) drawerEl.hidden = true; }, motionOK() ? 550 : 0);
  },
  isOpen: () => !drawerEl.hidden && drawerEl.classList.contains('open'),
  focusRect: () => drawerReader.focusRect(),
  passageId: () => drawerReader.focusBox?.dataset.pid,
};

/** 关闭抽屉：星图打开的交给星图逐级返回，其他来源关闭后把焦点还给打开它的元素。 */
function closeDrawer() {
  if (atlas.level === 'article') { atlas.closeArticle(); drawerReturn = null; return; }
  drawer.close();
  drawerReturn?.focus?.({ preventScroll: true });
  drawerReturn = null;
}

const atlas = new Atlas({ stage: $('stage'), svg: $('atlas'), fan: $('fan'), crumbs: $('crumbs'), canvas: $('stars'), drawer, link: $('link') });
drawerEl.addEventListener('scroll', () => atlas.drawLink(), {passive:true});
const proofObserver = new ResizeObserver(() => atlas.drawLink());
const paneReader = new Reader($('readerPane'), {openRoom});

/**
 * 从任意视图打开一篇文章的证据（总览、归纳回答、导入结果使用）。
 * @param {string} id article_id
 * @param {object} [ctx] 见 Reader.show
 */
function openArticle(id, ctx = { note: 'browse' }) {
  if (state.view === 'search' && ctx.focus && innerWidth > 900 && !$('results').hidden) {
    const origin = document.activeElement;
    state.sel = id;
    document.querySelectorAll('#list .res').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
    paneReader.show(id, ctx);
    paneReader.offerReturn(origin);
    paneReader.focusBox.focus();
    return;
  }
  drawerReturn = document.activeElement;
  drawer.open(id, ctx);
}

bindShelf($('savedShelf'));
window.addEventListener('scut-bookmarks', () => renderShelf($('savedShelf'), openArticle));

const deskDial = bindDesk({ dial: $('pressDial'), input: $('q'), label: $('dialAction'), submit: q => goSearch(q, { topic: null, month: null }, true) });
$('skipDial').addEventListener('click', () => {
  ++searchSequence;
  deskDial.skip();
  $('skipDial').hidden = true;
  $('results').scrollIntoView({block:'start'});
  $('reviseQuery').focus({preventScroll:true});
});
$('reviseQuery').addEventListener('click', () => {
  $('q').focus({preventScroll:true});
  $('q').scrollIntoView({block:'center', behavior: motionOK() ? 'smooth' : 'instant'});
});
for (const id of ['jumpStats', 'jumpTimeline']) {
  const link = $(id);
  link.addEventListener('click', e => {
    e.preventDefault();
    const target = document.querySelector(link.hash);
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start', behavior: motionOK() ? 'smooth' : 'instant'});
  });
}
$('browseMonths').addEventListener('click', () => { show('overview'); window.scrollTo(0, 0); });

const ctx = { state, openArticle, goSearch, refreshCorpus: () => refreshCorpus() };
const overview = new Overview($('v-overview'), ctx);
const lab = new Lab($('lab'), ctx);
const dataCenter = new DataCenter($('dataGrid'), ctx);

// ── 启动（参考 ⑦）：同一场景先出背景，细线沿搜索框描边表示真实进度，就绪后节点亮起、内容在原位出现 ──
window.addEventListener('scut-source', e => {
  if ($('room').open) $('room').close();
  if (drawer.isOpen()) closeDrawer();
  show('data');
  dataCenter.openSource?.(e.detail?.id,e.detail?.pid);
});

async function boot() {
  let warm = false;
  try { warm = sessionStorage.getItem('scut-warm') && new URLSearchParams(location.search).get('slow') !== '1'; }
  catch { /* Private browsing may disable storage. */ }
  const body = document.body;
  const line = $('bootline');
  const rect = $('traceRect');
  const box = $('qform').getBoundingClientRect();
  rect.setAttribute('width', Math.max(0, box.width - 1.2));
  rect.setAttribute('height', Math.max(0, box.height - 1.2));
  const L = rect.getTotalLength();
  rect.style.strokeDasharray = L;
  /** 把 0–1 的真实进度画到描边上。 @param {number} p 进度 */
  const trace = p => {
    const phase = Math.min(1, Math.max(0,p));
    rect.style.strokeDashoffset = L * (1 - phase);
    document.querySelector('.press-dial').style.setProperty('--progress', phase);
  };
  trace(0);
  // Keep the real search screen in place on slow connections. A fast boot
  // never paints the additional border or interrupts the user's typing.
  const meter = document.querySelector('.machine-title');
  const guide = h('span', {class:'load-count'});
  meter.append(guide);
  const timer = setTimeout(() => {
    if (body.classList.contains('booting')) body.classList.add('reading-index');
  }, 260);
  $('stage').classList.add('bg-ready');
  // 缓存命中：直接进入可交互态，不重放加载动画
  if (warm) body.classList.remove('booting');

  let built = false;
  const corpus = await api.loadCorpus(e => {
    if (e.stage === 'download') {
      const measurable = e.total > 0;
      guide.textContent = measurable ? '下载 ' + Math.min(100, Math.round(100*e.done/e.total)) + '%' : '载入新闻…';
      trace(measurable ? .3 * e.done / e.total : .15);
      line.replaceChildren('载入新闻 ', h('b', {}, measurable ? `${Math.min(100, Math.round(100 * e.done / e.total))}%` : '…'));
    } else if (e.stage === 'index') {
      if (!built) { atlas.build(api.articles()); built = true; }
      trace(e.total ? .3 + .7 * e.done / e.total : 1);
      guide.textContent = e.done + ' / ' + e.total + ' 篇';
      atlas.light(api.articles().slice(0, e.done).map(a => a.article_id));
      line.replaceChildren(api.DEMO ? '建立索引 ' : '可供检索 ', h('b', {}, String(e.done)), ` / ${e.total} 篇`);
    }
  });
  clearTimeout(timer);
  guide.remove();
  body.classList.remove('reading-index');
  trace(1);
  if (api.readOnly()) {
    const tab = document.querySelector('.tabs [data-view=data]');
    const labels = tab.querySelectorAll('.glass-label,.glass-refraction');
    if (labels.length) labels.forEach(el => el.textContent = '新闻来源');
    else tab.textContent = '新闻来源';
    document.querySelector('.import-title h2').textContent = '来源与核对';
    document.querySelector('.import-title p').textContent = '检查已收录的新闻，或逐篇核对原网页与正文。检查范围不含官网实时可用性。';
  }
  const last = corpus.articles.map(a => a.publication_date).filter(Boolean).sort().at(-1) || '未知';
  line.replaceChildren(h('b', {}, '可搜索'), ` · ${corpus.articles.length} 篇 · 最新报道 ${last}${api.DEMO ? '（演示数据）' : ''}`);
  try { sessionStorage.setItem('scut-warm', corpus.corpus_version); } catch {}
  body.classList.remove('booting');
  const q = $('q');
  if (corpus.semantic_ready && api.supportsHybrid) {
    const opt=h('input',{type:'checkbox',id:'semanticMode'});
    $('bootline').after(h('label',{class:'semantic-switch'},opt,'跨语言语义搜索 · 本机 E5'));
  }
  if(!api.DEMO && corpus.articles.length>=2) {
    document.querySelector('.atlas-entry').after(h('button',{type:'button',class:'folio-entry',onclick:()=>openFolio()},'对照读新闻 ↗'));
  }
  if (!api.DEMO) bindTransfer($('transfer'));
  if (!api.DEMO) bindHints(q,corpus,term=>goSearch(term,{topic:null,month:null}));
  q.disabled = false;
  q.placeholder = api.DEMO ? '输入英文问题或中文主题词' : '英文问题、中文主题词或“精确短语”';
  $('pressDial').disabled = false;
  deskDial.paint();
  updateBadge();
  $('examples').replaceChildren(...EXAMPLES.map(x => h('button', { class: 'chip', type: 'button', onclick: () => { q.value = x; goSearch(x); } }, x)));

  overview.render();
  route();
}

/** 顶栏语料标记与页脚说明：演示数据始终显式标注。 */
function updateBadge() {
  const arts = api.articles();
  const dates = arts.map(a => a.publication_date).filter(Boolean).sort();
  const latest = dates.at(-1) || '未知';
  deskDial.setCorpus(arts.length);
  const b = $('corpusBadge');
  b.textContent = `${api.DEMO ? '演示数据 · ' : location.protocol === 'file:' ? '离线版 · ' : ''}${arts.length} 篇 · 截至 ${latest}`;
  b.classList.toggle('demo', api.DEMO);
  b.title = api.DEMO ? '虚构英文文本，非华南理工大学真实新闻。接入真实语料见 README。' : `真实华工英文新闻冻结语料（${api.corpusVersion()}）`;
  $('footNote').textContent = api.DEMO ? '演示数据：虚构英文文本，非华工真实新闻，无官网链接。' : `SCUT Insight 2.6.4 · ${arts.length} 篇 · 截至 ${latest}`;
  $('rangeLabel').textContent = dates.length ? dates[0].slice(0,7).replace('-','.') + ' — ' + latest.slice(0,7).replace('-','.') : '';
  showIssue(arts);
  if (dataCenter.flow) showCatalog(arts);
  renderShelf($('savedShelf'), openArticle);
  $('bootline').replaceChildren(h('b', {}, '可搜索'), ` · ${arts.length} 篇 · 最新报道 ${latest}${api.DEMO ? '（演示数据）' : ''}`);
}

/** 导入新文章后：星图重绘并保持点亮，检索与各视图重新计算。 */
function refreshCorpus() {
  atlas.build(api.articles(), true);
  atlas.light(api.articles().map(a => a.article_id));
  updateBadge();
  overview.render();
  if (state.view === 'lab') lab.render();
  if (state.q) runSearch({ scroll: false });
}

// ── 检索 ──

/**
 * 发起检索（来自搜索框、示例、总览或数据页）。
 * @param {string} q 查询
 * @param {{topic?:string|null, month?:string|null}} [filters] 可选筛选；不传则保留当前筛选
 */
function goSearch(q, filters, fromDial = false) {
  state.q = q.trim();
  if (filters) Object.assign(state, filters);
  $('q').value = state.q;
  deskDial.paint();
  show('search');
  runSearch({ scroll: true, fromDial });
}

/**
 * 执行检索并渲染结果。主按钮即时回应，结果就绪即展示。
 * @param {{scroll:boolean}} opt scroll 为 true 时把视线带到结果区
 */
let searchSequence = 0;
let askSequence = 0;
async function runSearch({ scroll, fromDial = false }) {
  $('skipDial').hidden = true;
  const request = ++searchSequence;
  ++askSequence;
  const btn = $('pressDial');
  btn.setAttribute('aria-busy', 'true');
  deskDial.search(state.q, '检索中');
  try {
    const res = await api.search({ q: state.q, topic: state.topic, month: state.month, title_weight: state.w,
      method:$('semanticMode')?.checked?'hybrid':'bm25' });
    if (request !== searchSequence) return;
    deskDial.search(state.q, '本次返回 · 篇', res.results.length);
    state.res = res;
    state.sel = res.results[0]?.article_id || null;
    renderResults();
    atlas.match(res.results.length ? new Set(res.results.map(r => r.article_id)) : null);
    btn.removeAttribute('aria-busy');
    if (fromDial && motionOK()) {
      $('skipDial').hidden = false;
      await deskDial.untilSettled();
      if (request === searchSequence) $('skipDial').hidden = true;
    }
    if (scroll && state.view === 'search' && request === searchSequence && $('q').value.trim() === state.q) $('results').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' });
  } catch (err) {
    if (request === searchSequence) {
      deskDial.search(state.q, '检索失败');
      renderError(err);
    }
  } finally {
    if (request === searchSequence) btn.removeAttribute('aria-busy');
  }
}

/** 渲染结果区：解释、筛选、归纳回答入口、结果列表与右侧阅读器。 */
function renderResults() {
  const res = state.res;
  const sec = $('results');
  sec.hidden = false;
  const { parsed } = res;
  $('resTitle').textContent = res.status === 'blank' ? (res.query.trim() ? '没有识别出可检索的词' : '请输入问题') : `“${parsed.phrase || res.query}” · ${res.results.length} 篇`;

  // 查询解释：用户能看到系统实际用了哪些词、是否扩展、是否按新近程度调整
  const ex = [], visible = [];
  if (res.status === 'no_reliable_evidence' && !res.evidence_notice) visible.push('找到相关报道，但没有足够可靠的支持原句，请打开原文核对。');
  if (parsed.alternatives) visible.push('匹配任意一组即可，按各组最高分归一化后合并去重。');
  if (parsed.required?.length) ex.push('报道须同时匹配 ', h('code',{},parsed.required.join(' · ')), '。');
  if (parsed.phrase) visible.push('精确检索 · 仅匹配标题或同一句中的连续短语，忽略大小写和空白差异。');
  if (parsed.own.length && !parsed.phrase) ex.push('检索词 ', h('code', {}, parsed.own.join(' ')), '。');
  if (parsed.added.length) ex.push('扩展词 ', h('code', {}, parsed.added.join(' ')), '。');
  if (res.intent && !res.evidence_notice) visible.push(h('strong',{class:'intent-label'},'优先查找'+res.intent+'的原句。'));
  if (res.fallback==='unavailable') visible.push('语义索引暂不可用，已使用关键词搜索。');
  if (res.method==='hybrid') {
    ex.push('本机 E5 语义候选与关键词排名合并。相似原句仅供核查。');
  } else if (parsed.research_overview) {
    visible.push('优先展示近期论文与研究发现，按报道发布日期计算，最新报道 ' + res.cutoff + '。');
  } else {
    if (parsed.recency) visible.push('排序参考报道发布日期，最新报道 ' + res.cutoff + '。');
    if (res.results.length) ex.push('按相关度排序，正文按 ' + (res.method==='tfidf'?'TF-IDF':'BM25') + ' 计分，标题权重 ' + state.w.toFixed(2) + '。');
  }
  if (res.evidence_notice) {
    const reason = res.evidence_message || (res.evidence_notice === 'missing_year'
      ? '首篇报道不能确认 ' + res.cutoff.slice(0,4) + ' 年度的获奖数量。'
      : res.evidence_notice === 'missing_day'
      ? '报道中的发布时间和出访区间无法确定揭牌的具体日期。'
      : res.evidence_notice === 'missing_action'
      ? '当前范围内未找到能核实这项信息的原句。'
      : res.evidence_notice === 'numbers_only'
      ? '只识别到数字，试试补充英文主题词。'
      : '前四篇的重点段落缺少所问的具体信息。');
    const branch = res.results[0]?.matched_query;
    const scope = branch ? '「'+branch+'」' : '';
    visible.unshift(h('strong', {class:'evidence-warning'}, scope + '证据不足 · ' + reason));
  }
  if (ex.length) visible.push(h('details',{class:'query-details'},
    h('summary',{},'查看匹配词与排序依据'),h('div',{},ex)));
  $('resExplain').replaceChildren(...visible);

  // Use article publication dates, independent of event dates in the text.
  const f = $('filters');
  const focused = f.contains(document.activeElement) ? document.activeElement : null;
  const months = [...new Set(api.articles().map(a => a.publication_date?.slice(0,7)).filter(Boolean))].sort().reverse();
  const years=yearsOf(api.articles());
  const selectedYear=state.month?.slice(0,4)||'';
  const year=yearChoice(years,selectedYear,value=>{
    state.month=value||null;
    runSearch({scroll:false});
  });
  const month = h('select', {class:'chip month-filter','aria-label':'按报道发布日期筛选月份',
    onchange: e => { state.month = e.target.value || selectedYear || null; runSearch({scroll:false}); }},
    h('option',{value:''}, '全部月份'), months.filter(m=>m.startsWith(selectedYear)).map(m => h('option',{value:m}, m)));
  month.value = state.month?.length===7 ? state.month : '';
  f.replaceChildren(
    ...[null, ...TOPICS].map(t => h('button', { class: 'chip', 'aria-pressed': String(state.topic === t), onclick: () => { state.topic = t; runSearch({ scroll: false }); } }, t || '全部类别')),
    ...(years.length>1 ? [year,month] : [month]));
  if (focused) (focused.classList.contains('year-filter') ? year : focused.tagName === 'SELECT' ? month : f.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true});

  $('askBox').replaceChildren(res.method!=='hybrid' && res.results.length ? h('button', { class: 'secondary', onclick: e => runAsk(e.currentTarget) }, api.readOnly() ? '汇总相关原句' : '归纳回答 · 每条结论附原句') : '');

  if(!api.DEMO && res.results.length && api.articles().length>=2) {
    const first=res.results[0], story=storyFor(first.article_id);
    $('askBox').append(h('button',{type:'button',class:'secondary folio-open',
      onclick:()=>openFolio(first.article_id,first.excerpt,res.results)},
      story?'追踪进展 · '+story.name+' ↗':'对照两篇报道 ↗'));
  }
  const list = $('list');
  list.nextElementSibling?.remove();
  if (!res.results.length) {
    paneReader.renderEmpty();
    const arts = api.articles();
    const dates = arts.map(a => a.publication_date).filter(Boolean).sort();
    list.replaceChildren(h('li', { class: 'empty' },
      h('h3', {}, res.status === 'blank' ? (res.query.trim() ? '试试英文关键词或已支持的中文主题词' : '还没有输入问题') : `没有找到与 “${res.query}” 相关的已收录新闻`),
      h('p', {}, `当前收录 ${arts.length} 篇（${dates[0]} 至 ${dates.at(-1)}）${state.topic || state.month ? '，且启用了筛选条件' : ''}。可以换个英文说法，或从下面的主题开始。`),
      h('div', { class: 'chips' }, ...(state.topic || state.month ? [h('button', { class: 'chip', onclick: () => { state.topic = null; state.month = null; runSearch({ scroll: false }); } }, '清除筛选')] : []),
        ...EXAMPLES.slice(0, 3).map(x => h('button', { class: 'chip', onclick: () => goSearch(x) }, x)))));
    return;
  }
  state.revealResult=paginate(list,res.results,(rows,page)=>{
    list.start=page*10+1;
    list.replaceChildren(...rows.map(r => {
    const a = api.article(r.article_id);
    const best = a.passages.find(p => p.passage_id === r.best);
    const quote = best && (excerptRange(best, r.excerpt) ? r.excerpt.text : best.text);
    // If the excerpt already serves as the description, show it only once.
    const repeated = quote && a.brief && quote.slice(0, 64) === a.brief.slice(0, 64);
    return h('li', {}, h('button', { class: 'res', 'aria-pressed': String(r.article_id === state.sel), dataset: { id: r.article_id }, onclick: () => select(r.article_id, true) },
      h('span', { class: 'rk' }, String(r.rank).padStart(2, '0')),
      h('span', { class: 'm', style: `--c:${TOPIC_COLOR[a.topic]}` }, h('span', { class: 'tp' }, a.topic), ` · ${fmtDate(a.publication_date)}${r.similarity!=null&&!r.hit.length ? ' · 语义相近' : r.evidence.length ? ` · 命中 ${r.evidence.length} 段` : ' · 仅标题命中'}`),
      h('span', { class: 'tt' }, highlight(a.title, r.hit)),
      r.matched_query && h('span', {class:'br'},'匹配 · '+r.matched_query),
      r.rank>1 && r.evidence_notice && h('span', {class:'br evidence-warning'},r.evidence_message||'相关报道，未找到能核实所问信息的原句。'),
      a.brief && !r.evidence_notice && !repeated && h('span', { class: 'br', lang:'en' }, a.brief),
      quote && h('span', { class: 'sn', lang:'en' }, highlight(quote, r.hit))),
      a.source_url
        ? h('a', {class:'result-source', href:a.source_url, target:'_blank', rel:'noopener',
          'aria-description':`打开《${a.title}》`},
          h('span', {}, '官网原文 ↗'), h('span', {class:'result-url'}, a.source_url))
        : h('span', {class:'result-source'}, api.DEMO ? '演示数据 · 无官网链接' : '未记录官网链接'));
  }));
    select(rows[0].article_id, false);
  });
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
  const c = { terms: r.hit, evidence: r.evidence, focus: r.best, excerpt:r.excerpt };
  if (innerWidth <= 900) { if (user) openArticle(id, c); return; }
  paneReader.show(id, c);
}

/**
 * 归纳回答：无 Key 时保留支持原句列表；cited_answer 中每个引用编号均可点击打开对应文章并定位支持段落。
 * @param {HTMLButtonElement} btn 触发按钮
 * @param {{stub_cited?:boolean}} [opts] stub_cited=true 用于在无外部生成服务时用固定响应验收引用跳转
 */
async function runAsk(btn, opts = {}) {
  const request = ++askSequence;
  if (btn) btn.disabled = true;
  try {
    const reqPayload = { q: state.q, topic: state.topic, month: state.month };
    if (opts.stub_cited !== undefined) reqPayload.stub_cited = Boolean(opts.stub_cited);
    const r = await api.ask(reqPayload);
    if (request !== askSequence) return;
    const msgMap = {
      cited_answer: r.stub
        ? '以下为固定接口验收响应（未调用外部大模型 API），点击每个编号可打开对应报道并定位支持原句。'
        : '以下结论均来自已收录新闻，点击每个编号可打开对应报道并定位支持原句。',
      insufficient_evidence: '已收录新闻中没有足够证据回答这个问题。',
      missing_api_key: '以下摘录来自报道原文，点击核对上下文。',
    };
    const msg = msgMap[r.status] || '已返回证据核对结果。';
    const terms = state.res?.parsed?.terms || [];

    // 建立 passage_id -> article_id 映射（优先使用接口返回的 evidence / citations，兜底查语料）
    const excerpts = new Map();
    const pidToArt = new Map();
    for (const ev of r.evidence || []) {
      if (ev.excerpt) excerpts.set(ev.passage_id, ev.excerpt);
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
          openArticle(target.aid, { terms, evidence: [target.pid], focus: target.pid, excerpt: r.stub ? excerpts.get(target.pid) : null });
        },
      }, `[${num}]`);
    };

    const makeEvidenceRow = (aid, pid, i) => {
      const art = api.article(aid);
      const pas = art?.passages.find(p => p.passage_id === pid);
      return h('button', {
        type: 'button',
        onclick: () => openArticle(aid, { terms, evidence: [pid], focus: pid, excerpt:excerpts.get(pid) }),
      }, h('span', { class: 'cite' }, `[${i + 1}]`), pas && excerptRange(pas, excerpts.get(pid)) ? excerpts.get(pid).text : pas?.text || pid);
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

    const extraBar = (api.MOCK_ASK && !api.DEMO && r.status === 'missing_api_key' && (r.evidence || []).length > 0)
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
    if (request !== askSequence) return;
    if (btn) btn.disabled = false;
    $('askBox').replaceChildren(h('div', { class: 'box', role:'alert' },
      '原句汇总未完成。 ',h('button',{type:'button',class:'secondary',onclick:e=>runAsk(e.currentTarget)},'重试')));
  }
}

/** 检索失败时的显式状态（后端不可达等），不把异常显示成空结果。 @param {Error} err 错误 */
function renderError(err) {
  $('results').hidden = false;
  $('resTitle').textContent = '检索服务暂时不可用';
  $('resExplain').textContent = String(err.message || err);
  state.res = null;
  $('askBox').replaceChildren();
  $('filters').replaceChildren();
  paneReader.renderEmpty();
  $('list').nextElementSibling?.remove();
  $('list').replaceChildren(h('li', { class: 'empty' }, h('h3', {}, '请求没有完成'), h('p', {}, '检查后端是否启动，或稍后重试。已收录数据不受影响。')));
}

$('qform').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('pressDial').disabled) deskDial.activate();
});

// ── 视图切换（地址栏 #overview 等可直达）──

/** @param {'search'|'atlas'|'overview'|'lab'|'data'} v 视图名 */
function show(v) {
  const changed = state.view !== v;
  if (changed) {
    if (state.view === 'data' && dataCenter.flow) dataCenter.paintFlow(dataCenter.flowTarget,true);
    atlas.reset();
    drawerReturn = null;
  }
  state.view = v;
  for (const s of ['search', 'atlas', 'overview', 'lab', 'data']) $('v-' + s).hidden = s !== v;
  document.querySelectorAll('.tabs button').forEach(b => (b.dataset.view === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (v === 'atlas' && atlas.articles && (changed || !atlas.W)) atlas.build(api.articles(), true);
  if (changed && v === 'atlas') lightAtlas(atlas);
  if (changed) window.scrollTo(0, 0);
  if (v === 'overview') overview.enter();
  if (v === 'lab' && !$('pressDial').disabled) lab.render();
  if (v === 'data' && !dataCenter.flow && !$('pressDial').disabled) { dataCenter.render(); showCatalog(api.articles()); }
  if (changed && v==='data' && $('catalog').querySelector('.card-stack')) intaglio($('catalog').querySelector('.card-stack'));
  if (location.hash.slice(1) !== v) history.replaceState(null, '', v === 'search' ? location.pathname + location.search : '#' + v);
}
/** 按地址栏 hash 打开视图。 */
const route = () => show(['atlas', 'overview', 'lab', 'data'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'search');
const tabs = document.querySelector('.tabs');
tabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
import('./glass-nav.js').then(glass => {
  if (window.gsap) glass.mountGlassNav(tabs,window.gsap);
}).catch(() => {}); // Native navigation stays usable if the material enhancement cannot load.
addEventListener('hashchange', route);

// ── 键盘 ──
addEventListener('keydown', e => {
  if ($('room').open || document.querySelector('.folio[open]')) return;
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
  if (state.view === 'search' && !drawer.isOpen() && state.res?.results.length && (e.key === 'j' || e.key === 'k')) {
    const ids = state.res.results.map(r => r.article_id);
    const i = Math.max(0, Math.min(ids.length - 1, ids.indexOf(state.sel) + (e.key === 'j' ? 1 : -1)));
    state.revealResult?.(i);
    select(ids[i], false);
    document.querySelector(`#list .res[data-id="${ids[i]}"]`)?.focus();
  }
});

if (location.hash === '#atlas') show('atlas');
boot().catch(err => {
  document.body.classList.remove('booting','reading-index');
  document.querySelector('.load-count')?.remove();
  deskDial.loadError();
  $('bootline').replaceChildren('新闻库加载失败，请检查连接。 ',
    h('button',{type:'button',class:'chip',onclick:()=>location.reload()},'重新加载'));
  if (state.view === 'atlas') $('atlasHint').textContent = $('bootline').textContent;
  console.error(err);
});
