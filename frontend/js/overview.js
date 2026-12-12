import { yearsOf, yearChoice, paginate } from './archive-tools.js';
import { lakeLight } from './scene-studies.js';
import { dockBoat } from './collection-motion.js';
// 总览（参考 ③）：网格大字给出语料篇数、覆盖期、类别与缺失；月度柱图共享基线并写清分母；
// 选中月份时红点移到该月标签下，柱高从旧值过渡到新值，下方报道列表同步更新。

import { h, svg, tween, easeOut, fmtDate } from './util.js';
import { lake } from '../studio/art.js';
import { spectrum } from './spectrum.js';
import * as api from './api.js';
import { TOPIC_COLOR } from './reader.js';

const TOPICS = ['科研进展', '国际合作', '人才培养', '校园活动'];

export class Overview {
  /**
   * @param {HTMLElement} root 总览视图根元素
   * @param {{openArticle:Function}} ctx 共享上下文；openArticle 打开证据抽屉
   */
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.topic = null;
    this.month = null;
    this.heights = null; // 上一次的柱高，用于过渡
  }

  /** 全量重绘（启动、导入新文章后）。 */
  articles(){
    return api.articles().filter(a=>!this.year || a.publication_date?.startsWith(this.year));
  }

  render() {
    const years=yearsOf(api.articles());
    this.year=years.length>1 ? (years.includes(this.year)?this.year:years[0]) : '';
    const caption=this.root.querySelector('.lake-caption');
    caption.querySelector('.year-filter')?.remove();
    if(this.year){
      const picker=yearChoice(years,this.year,value=>{
        this.year=value;
        this.month=null;
        this.heights=null;
        this.dotX=null;
        this.render();
        caption.querySelector('.year-filter').focus({preventScroll:true});
      },false);
      caption.querySelector('h2').after(picker);
    }
    const arts = this.articles();
    const dated = arts.filter(a => a.publication_date).map(a => a.publication_date).sort();
    // 月份范围：从最早到最晚发布月，中间无报道的月份也保留，保证横轴连续
    const months = [];
    if (dated.length) {
      const [y0, m0] = dated[0].split('-').map(Number), [y1, m1] = dated.at(-1).split('-').map(Number);
      for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, m = 1) : m++) months.push(`${y}-${String(m).padStart(2, '0')}`);
    }
    this.months = months;
    this.colorBands=spectrum(this.root.querySelector('#spectrum'),arts,months,TOPICS,m=>this.pick(m, 'spectrum'));
    this.numbers(arts, dated);
    this.chart();
    this.topicsPanel();
    this.list();
  }

  /** 进入视图时数字从 0 走到真实值（结束后为准确读数；减少动效时直接显示）。 */
  enter() {
    if (!this.drawn) {
      lake(this.root.querySelector('.lake canvas'),true);
      this.drawn=true;
    }
    lakeLight(this.root.querySelector('.lake'));
    this.colorBands?.(this.month,this.topic);
    const entry = this.entry = (this.entry || 0) + 1;
    this.root.querySelectorAll('.num .v [data-n]').forEach(el => {
      const n = Number(el.dataset.n);
      tween(540, p => {
        if (this.entry === entry) el.textContent = String(Math.round(n * p));
      }, easeOut);
    });
  }

  /**
   * 顶部大字网格。
   * @param {object[]} arts 全部文章
   * @param {string[]} dated 已排序的发布日期
   */
  numbers(arts, dated) {
    const missing = arts.length - dated.length;
    const fmt = d => d.slice(0, 7).replace('-', '.');
    const rangeLabel = dated.length ? `${fmt(dated[0])}–${fmt(dated.at(-1))}` : '暂无日期';
    const cell = (v, unit, k, d) => h('div', { class: 'num' }, h('div', { class: 'v' }, v, unit && h('small', {}, unit)), h('p', { class: 'k' }, k), h('p', { class: 'd' }, d));
    const n = x => h('span', { dataset: { n: x } }, String(x));
    this.root.querySelector('#ovNumbers').replaceChildren(
      cell(n(arts.length), '篇', '已收录文章', api.DEMO ? '演示数据，非真实官网新闻' : this.year?this.year+' 年':'当前语料版本'),
      cell(h('span', { style: 'font-size:.62em' }, rangeLabel), '', '覆盖期', '最早至最新发布日期'),
      cell(n(new Set(arts.map(a => a.topic)).size), '类', '主类别', '每篇只归入一个主类别'),
      cell(n(missing), '篇', '缺发布日期', '不计入月度分布'));
  }

  /** 月度柱图：固定纵轴刻度（全部类别时的最大值），筛选类别后柱高平滑过渡。 */
  chart() {
    const fig = this.root.querySelector('#ovMonths');
    if (!this.months.length) {
      fig.replaceChildren(h('h3', {}, '每月发文数'), h('p', { class: 'note' }, '当前语料缺少有效发布日期，无法绘制月度分布。'));
      return;
    }
    const arts = this.articles().filter(a => a.publication_date);
    const all = this.months.map(m => arts.filter(a => a.publication_date.startsWith(m)).length);
    const cur = this.months.map(m => arts.filter(a => a.publication_date.startsWith(m) && (!this.topic || a.topic === this.topic)).length);
    const max = Math.max(...all, 1);
    const step = max > 10 ? Math.ceil(max / 5) : 1;
    const yMax = Math.ceil(max / step) * step;
    const W = 640, H = 250, L = 28, B = 34, T = 22;
    const bw = (W - L) / this.months.length;
    const yOf = v => H - B - (H - B - T) * v / yMax;

    const s = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': '每月发文数' });
    for (let v = 0; v <= yMax; v += step) {
      s.append(svg('line', { class: v ? 'grid-l' : 'base', x1: L, x2: W, y1: yOf(v), y2: yOf(v) }));
      const t = svg('text', { x: L - 8, y: yOf(v) + 4, 'text-anchor': 'end' });
      t.textContent = v;
      s.append(t);
    }
    // 月份范围变化（如导入了新月份的文章）时旧高度不可对应，从 0 开始过渡
    const prev = this.heights?.length === cur.length ? this.heights : cur.map(() => 0);
    const bars = [], vals = [];
    this.months.forEach((m, i) => {
      const x = L + i * bw;
      const g = svg('g', { class: 'm', tabindex: 0, role: 'button', 'aria-pressed': String(this.month === m), 'aria-label': `${Number(m.slice(5))}月 ${cur[i]} 篇，${m.slice(0,4)} 年` });
      const bar = svg('rect', { class: 'bar' + (this.month === m ? ' sel' : ''), x: x + bw * .2, width: bw * .6, rx: 2 });
      const val = svg('text', { class: 'val', x: x + bw / 2 });
      const lab = svg('text', { class: 'mlab' + (this.month === m ? ' sel' : ''), x: x + bw / 2, y: H - B + 16 });
      lab.textContent = `${Number(m.slice(5))}月`;
      g.append(svg('rect', { class: 'hit', x, y: T, width: bw, height: H - B - T }), bar, lab, val);
      g.addEventListener('click', () => this.pick(m, 'chart'));
      g.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.pick(m, 'chart'); }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); (e.key === 'ArrowRight' ? g.nextElementSibling : g.previousElementSibling)?.focus?.(); }
      });
      s.append(g);
      bars.push(bar); vals.push(val);
    });
    // 红点：位于选中月份标签下方；从上一次位置移过去
    const dotX = m => L + this.months.indexOf(m) * bw + bw / 2;
    const dot = svg('circle', { class: 'reddot', r: 4, cy: H - 6, cx: this.month ? dotX(this.month) : -20 });
    s.append(dot);
    const fromX = this.dotX ?? (this.month ? dotX(this.month) : -20);
    const toX = this.month ? dotX(this.month) : -20;
    const revision = this.revision = (this.revision || 0) + 1;
    const live = this.heights = prev.slice();
    tween(this.root.hidden ? 0 : 440, p => {
      if (revision !== this.revision) return;
      cur.forEach((v, i) => {
        const hv = live[i] = prev[i] + (v - prev[i]) * p;
        bars[i].setAttribute('y', yOf(hv));
        bars[i].setAttribute('height', Math.max(0, yOf(0) - yOf(hv)));
        vals[i].setAttribute('y', yOf(hv) - 6);
        vals[i].textContent = v ? (p < 1 ? Math.round(hv) : v) : '';
      });
      this.dotX = fromX < 0 || toX < 0 ? toX : fromX + (toX - fromX) * p;
      dot.setAttribute('cx', this.dotX);
    });


    const dated = cur.reduce((a, b) => a + b, 0);
    const missing = this.articles().filter(a => !a.publication_date && (!this.topic || a.topic === this.topic)).length;
    fig.replaceChildren(h('h3', {}, `每月发文数${this.topic ? ` · ${this.topic}` : ''}`), s,
      h('p', { class: 'note' }, `分母：${dated} 篇有发布日期${this.topic ? `（${this.topic}）` : ''}；${missing} 篇缺日期未计入。纵轴刻度固定为全部类别时的最大值，便于筛选前后比较。点击柱子选择月份。`));
  }

  /** 类别分布：互斥主类别，横向条形，标注 n / N。 */
  topicsPanel() {
    const arts = this.articles();
    const N = arts.length;
    const fig = this.root.querySelector('#ovTopics');
    fig.replaceChildren(h('h3', {}, '主类别分布'),
      ...[null, ...TOPICS].map(t => {
        const n = t ? arts.filter(a => a.topic === t).length : N;
        return h('button', { class: 'hbar', style: `--c:${t ? TOPIC_COLOR[t] : 'var(--on-dark-3)'}`, 'aria-pressed': String(this.topic === t), onclick: () => this.pickTopic(t) },
          h('span', {}, t || '全部'), h('span', { class: 'track' }, h('i', { style: `width:${100 * n / N}%` })), h('span', { class: 'n' }, `${n}/${N}`));
      }),
      h('p', { class: 'note' }, `分母：${this.year?this.year+' 年':'全部'} ${N} 篇。每篇一个主类别，四类之和等于总数。点选类别可同时筛选月份统计与报道列表。`));
  }

  /**
   * 选择或取消月份。
   * @param {string} m 形如 2026-04
   */
  pick(m, origin) {
    // On phones the timeline sits above the graph. Keep the touched month
    // in place even when the new result set adds or removes many rows.
    const graph = origin === 'spectrum' && this.root.querySelector('#spectrum');
    const top = graph && graph.getBoundingClientRect().top;
    const dir = this.month && m < this.month ? -1 : 1;
    this.monthResults.style.setProperty('--from', (dir*10)+'px');
    this.month = this.month === m ? null : m;
    this.chart();
    this.list();
    if (graph) {
      const delta = graph.getBoundingClientRect().top - top;
      if (Math.abs(delta) > 1) window.scrollBy({top:delta, behavior:'instant'});
    }
    if (origin === 'chart') this.root.querySelectorAll('#ovMonths g.m')[this.months.indexOf(m)]?.focus({ preventScroll: true });
  }

  /**
   * 选择或取消类别。
   * @param {string|null} t 类别
   */
  pickTopic(t) {
    this.topic = this.topic === t ? null : t;
    this.chart();
    this.topicsPanel();
    this.list();
  }

  /** 与当前月份、类别同步的报道时间线；标题行吸顶，滚动时始终知道在看哪一组。 */
  list() {
    this.colorBands?.(this.month,this.topic);
    const arts = this.articles()
      .filter(a => (!this.topic || a.topic === this.topic) && (!this.month || (a.publication_date || '').startsWith(this.month)))
      .sort((a, b) => String(b.publication_date).localeCompare(String(a.publication_date)));
    const label = [this.month, this.topic].filter(Boolean).join(' · ') || (this.year?this.year+' 年报道':'全部报道');
    const box = this.root.querySelector('#ovList');
    // Keep the shelf mounted while results change. Its scroll position, focus
    // and partially folded leaves survive a second press on a small screen.
    if (!this.shelf) {
      this.shelf = h('nav', {class:'month-shelf', 'aria-label':'按发布日期翻阅月份'});
      this.monthResults = h('div', {class:'month-results'});
      this.root.querySelector('.lake-caption').append(this.shelf);
      box.replaceChildren(this.monthResults);
    }
    if (this.shelfMonths !== this.months) {
      this.shelfMonths = this.months;
      const leaves = this.months.map(m => {
        const [year, month] = m.split('-');
        return h('button', {class:'month-leaf', type:'button', dataset:{month:m},
          'aria-label':`${year} ${month} 月，按发布日期浏览`,
          onclick:() => this.pick(m) },
          h('small', {}, year), ' ', h('strong', {}, month));
      });
      this.shelf.replaceChildren(...leaves);
    }
    for (const leaf of this.shelf.children) {
      leaf.setAttribute('aria-pressed', String(leaf.dataset.month === this.month));
    }
    const index = this.months.indexOf(this.month);
    const dock = index < 0 ? 67 : 21 + 58 * (index + .5) / this.months.length;
    dockBoat(this.root.querySelector('.sail'),dock);
    if (!this.root.hidden) lakeLight(this.root.querySelector('.lake'),false);
    const selected = this.shelf.querySelector('[aria-pressed=true]');
    if (selected && this.shelf.scrollWidth > this.shelf.clientWidth) {
      const b = selected.getBoundingClientRect(), rail = this.shelf.getBoundingClientRect();
      if (b.left < rail.left || b.right > rail.right) this.shelf.scrollBy({
        left:b.left - rail.left - (rail.width - b.width)/2, behavior:'auto'
      });
    }
    this.monthResults.replaceChildren(
      h('div', { class: 'ovhead' }, h('h3', {}, `${label} · ${arts.length} 篇`),
        (this.month || this.topic) && h('button', { class: 'secondary', onclick: () => { this.month = null; this.topic = null; this.chart(); this.topicsPanel(); this.list(); } }, '清除选择')),
      arts.length
        ? h('ol', {class:'timeline'})
        : h('p', { class: 'note' }, '这个组合下没有报道。'));
    if(arts.length){
      const timeline=this.monthResults.querySelector('.timeline');
      paginate(timeline,arts,(rows,page)=>{
        timeline.start=page*12+1;
        timeline.replaceChildren(...rows.map(a => h('li', {style:'--c:'+TOPIC_COLOR[a.topic]},
          h('button', { onclick: () => this.ctx.openArticle(a.article_id, { note: 'browse' }) },
            h('span', { class: 'dt' }, fmtDate(a.publication_date)),
            h('span', {}, h('span', { class: 'tt' }, a.title), h('span', { class: 'q' }, `“${a.passages[0]?.text || ''}”`))))));
      },12);
    }
  }
}
