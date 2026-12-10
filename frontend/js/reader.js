// 证据阅读器：检索结果、星图、总览、归纳回答共用。
// 设计（参考 ⑤）：标题、日期、来源入口固定不动；全文段落排成一条带子，当前原句被移入固定焦点框，
// 上下相邻段落半透明露出。切换原句只移动带子，阅读区高度不变，页面不跳动。

import { h, highlight, fmtDate } from './util.js';
import { article } from './api.js';

export const TOPIC_COLOR = { '科研进展': 'var(--t-research)', '国际合作': 'var(--t-partner)', '人才培养': 'var(--t-edu)', '校园活动': 'var(--t-campus)' };
// 纸面上用的深色版本，保证对比度
const TOPIC_INK = { '科研进展': '#1f7f7a', '国际合作': '#6a4fc9', '人才培养': '#4f7f2a', '校园活动': '#b0602a' };

export class Reader {
  /**
   * @param {HTMLElement} host 容器
   * @param {{onClose?:()=>void}} [opts] onClose 存在时显示“关闭”按钮
   */
  constructor(host, opts = {}) {
    this.host = host;
    this.onClose = opts.onClose;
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
  show(id, { terms = [], evidence = [], focus = null, note = null } = {}) {
    const a = article(id);
    this.a = a;
    this.terms = terms;
    this.ev = evidence;
    // 首个焦点：指定段落 → 第一个命中段 → 第一段
    const first = focus || evidence[0] || a.passages[0]?.passage_id;
    this.idx = Math.max(0, a.passages.findIndex(p => p.passage_id === first));

    const source = a.source_url
      ? [h('a', { class: 'go', href: a.source_url, target: '_blank', rel: 'noopener' }, '打开官网原文 ↗'), h('span', { class: 'url' }, a.source_url)]
      : [h('span', { class: 'nolink', title: '演示数据没有官网地址；接入真实语料后这里是官网链接' }, '演示数据 · 无官网链接'), h('span', { class: 'url' }, `article_id: ${a.article_id}`)];

    this.strip = h('div', { class: 'strip' }, a.passages.map(p => h('p', { dataset: { pid: p.passage_id } }, highlight(p.text, terms))));
    this.focusBox = h('div', { class: 'focus', 'aria-live': 'polite' }, this.strip);
    this.count = h('span', { class: 'count' });
    this.prevB = h('button', { onclick: () => this.step(-1), 'aria-label': '上一处原句' }, '← 上一处');
    this.nextB = h('button', { onclick: () => this.step(1), 'aria-label': '下一处原句' }, '下一处 →');
    this.ticks = h('div', { class: 'ticks', role: 'group', 'aria-label': '段落位置' }, a.passages.map((p, i) =>
      h('button', { class: evidence.includes(p.passage_id) ? 'hit' : '', title: `第 ${i + 1} 段${evidence.includes(p.passage_id) ? ' · 命中' : ''}`, 'aria-label': `跳到第 ${i + 1} 段`, onclick: () => this.go(i) })));
    this.full = h('details', {}, h('summary', {}, `展开全文段落（${a.passages.length} 段）`),
      a.passages.map((p, i) => h('p', { onclick: () => this.go(i), dataset: { pid: p.passage_id } }, highlight(p.text, terms))));

    this.host.replaceChildren(h('article', { class: 'reader', style: `--c2:${TOPIC_INK[a.topic] || '#555'}` },
      h('div', { class: 'eb' }, h('span', {}, 'Evidence · 原句核对'), this.onClose && h('button', { class: 'close', onclick: this.onClose, 'aria-label': '关闭阅读器' }, '← 返回', h('kbd', {}, 'Esc'))),
      h('p', { class: 'meta' }, h('span', { class: 'tp' }, a.topic), ' · ', fmtDate(a.publication_date)),
      h('h3', {}, a.title),
      // 无命中段：从类别或时间进入属于正常浏览，其余情况提示“正文无支持原句”
      !evidence.length && (note === 'browse'
        ? h('p', { class: 'meta' }, '按原文顺序阅读全部段落。')
        : h('p', { class: 'noev' }, '正文没有找到包含检索词的段落（仅标题或筛选条件命中）；以下按原文顺序展示。')),
      this.focusBox,
      h('div', { class: 'nav-ev' }, this.count, this.prevB, this.nextB),
      this.ticks,
      h('div', { class: 'src' }, source),
      this.full));
    this.relayout();
  }

  /**
   * 重新测量并定位：焦点框高度按本篇最长段落确定（同一篇内切换原句时高度不变，长段落也不会被裁掉），
   * 再把当前段放回焦点。容器隐藏时无法测量，视图重新显示后由调用方再调一次。
   */
  relayout() {
    if (!this.a || !this.host.getClientRects().length) return; // 容器 display:none 时没有布局框
    const tallest = Math.max(...[...this.strip.children].map(p => p.offsetHeight));
    this.focusBox.style.height = `${Math.max(172, tallest + 76)}px`;
    // 定位不做过渡，避免打开时带子从顶部滑下
    this.strip.style.transition = 'none';
    this.go(this.idx);
    requestAnimationFrame(() => requestAnimationFrame(() => { this.strip.style.transition = ''; }));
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
    if (pos < 0) pos = dir > 0 ? order.findIndex(i => i > this.idx) - 1 : order.findLastIndex(i => i < this.idx) + 1;
    const next = order[pos + dir];
    if (next == null || this.a.passages[next].passage_id === cur) return;
    this.go(next);
  }

  /**
   * 把第 i 段移入焦点框，同步计数、刻度与全文高亮。
   * @param {number} i 段落下标
   */
  go(i) {
    const a = this.a;
    this.idx = i;
    const ps = [...this.strip.children];
    ps.forEach((p, k) => p.classList.toggle('cur', k === i));
    const p = ps[i];
    // 让当前段中心对齐焦点框中线
    const y = p.offsetTop + p.offsetHeight / 2 - this.focusBox.clientHeight / 2;
    this.strip.style.transform = `translateY(${-y}px)`;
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
