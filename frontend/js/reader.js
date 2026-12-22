import { openFolio } from './folio.js';
import { foldQuote } from './collection-motion.js';
// 证据阅读器：检索结果、星图、总览、归纳回答共用。
// 所选原句固定在展开控件顶部；同段续文与邻段在其下方按需展开。

import { excerptRange, firstSentence } from './excerpt.js';
import { saved, toggleSaved, temporaryShelf } from './bookmarks.js';
import { h, highlight, fmtDate } from './util.js';
import { article, DEMO, articles } from './api.js';

export const TOPIC_COLOR = { '科研进展': 'var(--t-research)', '国际合作': 'var(--t-partner)', '人才培养': 'var(--t-edu)', '校园活动': 'var(--t-campus)' };
// 纸面上用的深色版本，保证对比度
const TOPIC_INK = { '科研进展': '#166963', '国际合作': '#6a4fc9', '人才培养': '#3a6820', '校园活动': '#91491d' };

export class Reader {
  /**
   * @param {HTMLElement} host 容器
   * @param {{onClose?:()=>void}} [opts] onClose 存在时显示“关闭”按钮
   */
  constructor(host, opts = {}) {
    this.host = host;
    this.onClose = opts.onClose;
    this.openRoom = opts.openRoom;
    this.a = null;
    this.renderEmpty();
  }

  /** 无选中文章时的占位。 */
  renderEmpty() {
    this.a = null;
    this.host.replaceChildren(h('div', { class: 'reader-empty' }, '选择一条结果，在这里阅读支持它的英文原句。'));
  }

  /**
   * 打开一篇文章。
   * @param {string} id article_id
   * @param {{terms?:string[], evidence?:string[], focus?:string|null, note?:'browse'|null}} [ctx]
   *   terms 用于高亮的检索词；evidence 命中段落 id（原文顺序）；focus 首先放入焦点的段落 id；
   *   note 为 browse 表示从类别／时间浏览进入，无命中段属于正常情况
   */
  show(id, { terms = [], evidence = [], focus = null, note = null, excerpt = null } = {}) {
    this.excerpt = excerpt;
    const a = article(id);
    this.a = a;
    this.terms = terms;
    this.ev = evidence;
    // 首个焦点：指定段落 → 第一个命中段 → 第一段
    const first = focus || evidence[0] || a.passages[0]?.passage_id;
    this.idx = Math.max(0, a.passages.findIndex(p => p.passage_id === first));

    const source = a.source_url
      ? [h('a', { class: 'go', href: a.source_url, target: '_blank', rel: 'noopener' }, '打开官网原文 ↗'), h('span', { class: 'url' }, a.source_url)]
      : [h('span', { class: 'nolink', title: '未记录官网地址' }, DEMO ? '演示数据 · 无官网链接' : '未记录官网链接'), h('span', { class: 'url' }, `article_id: ${a.article_id}`)];

    this.quote = h('span', { class: 'proof-quote', lang: 'en' });
    this.hint = h('span', { class: 'proof-hint' });
    this.context = h('div', { class: 'proof-context', inert: true, 'aria-hidden': 'true' });
    this.contextId = this.host.id + '-context';
    this.context.id = this.contextId;
    this.focusBox = h('button', { type: 'button', class: 'proof', 'aria-expanded': 'false',
      'aria-controls': this.contextId, onclick: () => this.toggleContext() }, this.quote, this.hint);
    this.pin = h('button', { class: 'save-quote', type: 'button', onclick: () => {
      try {
        const active = toggleSaved(this.focusBox.dataset.pid, this.currentExcerpt);
        this.showPin(active);
        if (active) foldQuote(this.pin,this.quote);
        else this.pin.querySelector(".paper-slip")?.remove();
      } catch {
        this.pin.textContent = '未能保存，点此重试';
      }
    } });
    this.count = h('span', { class: 'count' });
    this.prevB = h('button', { onclick: () => this.step(-1), 'aria-label': '上一处原句' }, '← 上一处');
    this.nextB = h('button', { onclick: () => this.step(1), 'aria-label': '下一处原句' }, '下一处 →');
    this.ticks = h('div', { class: 'ticks', role: 'group', 'aria-label': '段落位置' }, a.passages.map((p, i) =>
      h('button', { class: evidence.includes(p.passage_id) ? 'hit' : '', title: `第 ${i + 1} 段${evidence.includes(p.passage_id) ? ' · 命中' : ''}`, 'aria-label': `跳到第 ${i + 1} 段`, onclick: () => this.go(i) })));
    this.full = h('details', {}, h('summary', {}, `展开全文段落（${a.passages.length} 段）`),
      a.passages.map((p, i) => h('p', { onclick: () => this.go(i), dataset: { pid: p.passage_id } }, highlight(p.text, terms))));

    this.host.replaceChildren(h('article', { class: 'reader', style: `--c2:${TOPIC_INK[a.topic] || '#555'}` },
      h('div', { class: 'eb' }, h('span', {}, 'Evidence · 原句核对'), this.onClose && h('button', { class: 'close', onclick: this.onClose, 'aria-label': '返回 Esc，关闭阅读器' }, '← 返回', h('kbd', {}, 'Esc'))),
      h('p', { class: 'meta' }, h('span', { class: 'tp' }, a.topic), ' · ', fmtDate(a.publication_date)),
      h('h3', {}, a.title),
      a.topic_source === 'student-competition' && h('p',{class:'meta'},'标题与导语指向学生竞赛，阅读分类已从科研进展调整为人才培养。'),
      // 无命中段：从类别或时间进入属于正常浏览，其余情况提示“正文无支持原句”
      !evidence.length && (note === 'browse'
        ? h('p', { class: 'meta' }, '按原文顺序阅读全部段落。')
        : h('p', { class: 'noev' }, '正文没有找到包含检索词的段落（仅标题或筛选条件命中）；以下按原文顺序展示。')),
      this.focusBox, this.context,
      h('div', { class: 'nav-ev' }, this.count, this.prevB, this.nextB),
      this.ticks, this.pin,
      !DEMO && articles().length>=2 && h('button',{class:'folio-reader',type:'button',onclick:()=>openFolio(id,this.currentExcerpt)},'对照阅读 ↗'),
      this.summary(a),
      h('div', { class: 'src' }, !DEMO && h('button', {type:'button',class:'check-source',
        onclick:()=>window.dispatchEvent(new CustomEvent('scut-source',{detail:{id,pid:this.focusBox.dataset.pid}}))},
        '核对原网页'), source),
      this.openRoom && h('button', {class:'enter-room', type:'button', onclick:() => this.openRoom(id, {
        focus:this.focusBox.dataset.pid, excerpt:this.currentExcerpt, terms:this.terms, evidence:this.ev, note
      }, this)}, '进入书院阅览室　↗'),
      this.full));
    this.go(this.idx);
    this.host.querySelector('.folio-reader')?.addEventListener('click',()=>{
      document.querySelector('.folio[open]')?.addEventListener('close',()=>this.showPin(saved(this.focusBox.dataset.pid,this.currentExcerpt)),{once:true});
    });
  }


  // A digest is article-wide. Each sentence must pass the same exact range
  // verification as a query quotation before it can be displayed or saved.
  summary(article) {
    const items = [];
    for (const quote of article.summary || []) {
      const i = article.passages.findIndex(p => p.passage_id === quote.passage_id);
      if (i < 0 || !excerptRange(article.passages[i], quote)) continue;
      items.push(h('li', {},
        h('span', {lang:'en'}, quote.text),
        h('button', {type:'button', 'aria-label':'第 ' + (i+1) + ' 段 ↑ 核对摘要第 ' + (items.length+1) + ' 句', onclick: () => {
          this.go(i, quote);
          this.focusBox.focus({preventScroll:true});
          this.focusBox.scrollIntoView({block:'center',behavior:'instant'});
        }}, '第 ' + (i+1) + ' 段 ↑')));
    }
    if (!items.length) return null;
    return h('details', {class:'digest'},
      h('summary', {}, '新闻摘要', h('span', {}, '自动摘录 · ' + items.length + ' 句')),
      h('ol', {}, items));
  }

  showPin(active) {
    this.pin.setAttribute('aria-pressed', String(active));
    this.pin.textContent = active ? (temporaryShelf() ? '仅本页收藏 · 取消' : '已收藏 · 取消') : '收藏原句';
  }

  offerReturn(origin) {
    if (!origin) return;
    this.host.querySelector('.eb').append(h('button', { class: 'close', onclick: () => origin.focus() }, '返回引用 ↑'));
  }

  toggleContext() {
    const open = this.focusBox.getAttribute('aria-expanded') !== 'true';
    this.focusBox.setAttribute('aria-expanded', String(open));
    this.context.classList.toggle('open', open);
    this.context.inert = !open;
    this.context.setAttribute('aria-hidden', String(!open));
    this.hint.textContent = open ? '−  收回上下文' : '＋ 展开上下文';
  }

  /**
   * 在命中段之间前后切换；无命中段时在全部段落间切换。
   * @param {1|-1} dir 方向
   */
  step(dir) {
    if (!this.a) return;
    const order = this.ev.length ? this.ev.map(pid => this.a.passages.findIndex(p => p.passage_id === pid)) : this.a.passages.map((_, i) => i);
    const cur = this.a.passages[this.idx].passage_id;
    let pos = order.indexOf(this.idx);
    // 当前在非命中段时，找方向上最近的命中段
    if (pos < 0) {
      const nearest = dir > 0 ? order.find(i => i > this.idx) : order.findLast(i => i < this.idx);
      if (nearest !== undefined) this.go(nearest);
      return;
    }
    const next = order[pos + dir];
    if (next == null || this.a.passages[next].passage_id === cur) return;
    this.go(next);
  }

  /**
   * 把第 i 段移入焦点框，同步计数、刻度与全文高亮。
   * @param {number} i 段落下标
   */
  go(i, excerpt = this.excerpt) {
    const a = this.a;
    const direction = Math.sign(i - this.idx);
    this.idx = i;
    if (direction) {
      this.quote.style.setProperty('--from', (direction*9)+'px');
      this.quote.classList.remove('turn');
      void this.quote.offsetWidth;
      this.quote.classList.add('turn');
    }
    const passage = a.passages[i];
    const text = passage.text;
    let end = firstSentence(text).length;
    const selected = excerptRange(passage, excerpt);
    const start = selected?.start ?? 0;
    end = selected?.end ?? end;
    this.currentExcerpt = selected ? excerpt : {
      passage_id:passage.passage_id, start:0, end:Array.from(text.slice(0,end)).length, text:text.slice(0,end)
    };
    this.quote.replaceChildren(highlight(text.slice(start, end), this.terms));
    this.focusBox.dataset.pid = passage.passage_id;
    this.showPin(saved(passage.passage_id, this.currentExcerpt));
    this.focusBox.setAttribute('aria-expanded', 'false');
    this.hint.textContent = '＋ 展开上下文';
    const excerpts = [];
    const add = (label, content) => {
      if (content) excerpts.push(h('div', {}, h('small', {}, label), h('p', {lang:'en'}, highlight(content, this.terms))));
    };
    add('上段', a.passages[i - 1]?.text);
    add('本段前文', text.slice(0, start).trimEnd());
    add('本段续文', text.slice(end).trimStart());
    add('下段', a.passages[i + 1]?.text);
    this.focusBox.disabled = !excerpts.length;
    if (!excerpts.length) this.hint.textContent = '本段已完整展示';
    this.context.replaceChildren(h('div', {}, excerpts));
    this.context.classList.remove('open');
    this.context.inert = true;
    this.context.setAttribute('aria-hidden', 'true');
    [...this.ticks.children].forEach((t, k) => t.classList.toggle('cur', k === i));
    this.full.querySelectorAll('p').forEach((q, k) => q.classList.toggle('cur', k === i));

    const pid = a.passages[i].passage_id;
    const k = this.ev.indexOf(pid);
    this.count.textContent = this.ev.length
      ? (k >= 0 ? `第 ${k + 1} 处 / 共 ${this.ev.length} 处` : `第 ${i + 1} 段 · 非命中段`)
      : `第 ${i + 1} 段 / 共 ${a.passages.length} 段`;
    const order = this.ev.length ? this.ev : a.passages.map(x => x.passage_id);
    const first = a.passages.findIndex(x => x.passage_id === order[0]);
    const last = a.passages.findIndex(x => x.passage_id === order.at(-1));
    this.prevB.disabled = i <= first;
    this.nextB.disabled = i >= last;
  }

  /** @returns {DOMRect|null} 焦点框位置，供星图画连到阅读器的线 */
  focusRect() { return this.a ? this.focusBox.getBoundingClientRect() : null; }
}
