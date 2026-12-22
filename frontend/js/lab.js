import { duet } from './scene-studies.js';
// 实验台（参考 ②）：一枚滚花旋钮调节标题权重 w，紧邻的排名表实时重排；
// 旋钮待机时沉入，悬停／聚焦时升起，拖动时略压下并亮起红色弧线作短反馈；松手后说明哪篇从第几升到第几。
// 若后端定版只支持离散算法（如 BM25 / 语义 / 混合），把旋钮换成分段选择器，排名表与说明保持不变。

import { h, svg, motionOK } from './util.js';
import { signal } from '../studio/art.js';
import { RankCompare } from './rank-compare.js';
import * as api from './api.js';

const SAMPLES = ['international cooperation', 'research achievements', 'artificial intelligence', 'engineering education', 'marine nitrogen'];
const A0 = -135, A1 = 135; // 旋钮角度范围（度），对应 0–100

export class Lab {
  /**
   * @param {HTMLElement} root 实验台容器
   * @param {{state:object}} ctx 共享上下文；state.w 为全局标题权重
   */
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.q = null;
    this.method = 'bm25';
    this.built = false;
  }

  /** 首次进入时搭建界面；之后只刷新排名。 */
  render() {
    if (!this.built) this.build();
    if (this.previousQuery !== this.ctx.state.q) {
      this.previousQuery = this.ctx.state.q;
      this.q = this.previousQuery || this.q;
    }
    const qs = [...new Set([this.q, this.previousQuery, ...SAMPLES].filter(Boolean))];
    this.q = this.q && qs.includes(this.q) ? this.q : qs[0];
    this.sel.replaceChildren(...qs.map(q => h('option', { value: q, selected: q === this.q }, q)));
    this.input.value = this.q;
    this.setValue(Math.round(this.ctx.state.w * 100), false);
    this.base = null;
    clearTimeout(this.kt);
    this.finishPending = false;
    this.summary.textContent = '';
    this.update();
    duet(document.querySelector('.lab-signal'));
  }

  /** 搭建旋钮、刻度、排名表与实验结果区。 */
  build() {
    this.built = true;
    signal(document.querySelector('.lab-signal canvas'));
    const shortcut = document.getElementById('traceRanks');
    shortcut.hidden = api.DEMO;
    shortcut.onclick = () => {
      this.compare.lines = true;
      this.compare.jump = true;
      if (!this.compare.el.open) this.compare.el.open = true;
      else this.compare.refresh();
      const summary = this.compare.el.querySelector('summary');
      summary.focus({preventScroll:true});
    };
    const apply = query => {
      const q = query.trim();
      if (!q) { this.input.focus(); return; }
      this.q = q;
      this.render();
    };
    this.sel = h('select',{id:'labQ','aria-label':'切换常用问题',onchange:e=>apply(e.target.value)});
    this.input = h('input',{id:'rankInput',type:'search',required:true,maxlength:300,placeholder:'输入中文问题或英文关键词'});
    const form = h('form',{class:'rank-form',onsubmit:e=>{e.preventDefault(); apply(this.input.value);}},
      this.input,h('button',{type:'submit',class:'secondary'},'比较'));
    this.reset = h('button',{type:'button',class:'reset-weight',onclick:()=>{
      this.begin();
      this.setValue(30,true);
      this.finish();
    }},'恢复默认权重 30%');
    const methods = h('div', {class:'rank-method', role:'group', 'aria-label':'实验台检索方法'});
    for (const [value,label] of [['bm25','BM25'],['tfidf','TF-IDF']]) {
      const button = h('button', {type:'button', 'aria-pressed':String(value === this.method),
        onclick: () => {
          if (value === this.method && this.rows?.length) return;
          clearTimeout(this.kt);
          this.base = null;
          this.begin();
          this.method = value;
          duet(document.querySelector('.lab-signal'));
          for (const choice of methods.children) choice.setAttribute('aria-pressed', String(choice === button));
          this.finishPending = true;
          this.update();
        }}, label);
      methods.append(button);
    }
    this.formula = h('p', {class:'formula'});
    this.methodLabel = h('span', {class:'rank-active'});
    const scale = svg('svg', { class: 'scale', viewBox: '0 0 230 230' });
    this.ticks = [];
    for (let i = 0; i <= 40; i++) {
      const a = (A0 + (A1 - A0) * i / 40 - 90) * Math.PI / 180;
      const major = i % 10 === 0;
      const r1 = 102, r2 = major ? 112 : 108;
      const t = svg('line', { class: 'tick' + (major ? ' major' : ''), x1: 115 + r1 * Math.cos(a), y1: 115 + r1 * Math.sin(a), x2: 115 + r2 * Math.cos(a), y2: 115 + r2 * Math.sin(a) });
      scale.append(t);
      this.ticks.push(t);
      if (major) {
        const lt = svg('text', { class: 'lab-t', x: 115 + 124 * Math.cos(a), y: 115 + 124 * Math.sin(a) + 3 });
        lt.textContent = i * 2.5;
        scale.append(lt);
      }
    }
    this.ring = svg('path', { class: 'redring' });
    scale.append(this.ring);
    this.read = h('span', {}, '30');
    this.knob = h('div', { class: 'knob', tabindex: 0, role: 'slider', 'aria-label': '标题权重', 'aria-valuemin': 0, 'aria-valuemax': 100 },
      h('div', { class: 'well' }), h('div', { class: 'side' }), h('div', { class: 'cap' }, h('div', { class: 'rot' }, h('div', { class: 'ind' }))),
      h('div', { class: 'read' }, h('small', {}, '标题权重'), this.read));
    this.dial = h('div', { class: 'dial' }, scale, this.knob);
    this.bindKnob();

    if (!api.DEMO) this.compare = new RankCompare(this.ctx);
    this.report = h('details', {class:'lab-report',hidden:true});
    this.caution = h('p',{class:'method-note',role:'status',hidden:true});
    this.tbody = h('tbody');
    this.summary = h('p', { class: 'summary', 'aria-live': 'polite' });
    this.root.replaceChildren(
      h('div', { class: 'panel knob-panel' },
        h('label', {for:'rankInput'},'要比较的问题'), form,
        h('label', {for:'labQ'},'切换问题'),this.sel, !api.DEMO && methods, this.dial, this.reset,
        this.formula,
        h('p', { class: 'knob-help' }, '拖动旋钮或按方向键调整标题权重。下次搜新闻时沿用此设置。')),
      h('div', {},
        h('div', { class: 'panel' },
          h('h3', {}, '排名（前 8 篇）', this.methodLabel),
          this.caution, h('table', { class: 'rank' }, h('thead', {}, h('tr', {}, h('th', {}, '排名'), h('th', {}, '变化'), h('th', {}, '文章'), h('th', {}, '归一化分'))), this.tbody),
          h('div', { class: 'legend' }, h('span', {}, h('i', { style: 'background:#5f9f88' }), '最佳正文段落'), h('span', {}, h('i', { style: 'background:var(--gold)' }), '标题')),
          this.summary, this.compare?.el),
        h('div', { class: 'panel', style: 'margin-top:20px' },
          !api.DEMO && h('p', {class:'method-note'}, '点击标题阅读原句。BM25 考虑词频和篇幅，TF-IDF 比较词向量的余弦相似度。切换算法只影响本页。'),
          this.report)));
    if (!api.DEMO && !api.readOnly()) api.labReport().then(report => {
      if (report.available === false) return;
      this.report.append(h('summary',{},'独立评测报告'),h('pre',{},JSON.stringify(report,null,2)));
      this.report.hidden = false;
    }).catch(() => { /* Optional report is independent of the live comparison. */ });
  }

  /** 绑定旋钮的指针与键盘操作。 */
  bindKnob() {
    const k = this.knob;
    /** 指针位置换算为 0–100。 @param {PointerEvent} e 事件 */
    const fromPointer = e => {
      const r = this.dial.getBoundingClientRect();
      // Ignore tiny motions in the spindle centre, where the angle is undefined.
      if (Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)<11) return this.v;
      let a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI;
      a = Math.max(A0, Math.min(A1, a));
      return Math.round((a - A0) / (A1 - A0) * 100);
    };
    k.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      clearTimeout(this.kt);
      k.setPointerCapture(e.pointerId);
      k.classList.add('drag');
      this.begin();
      this.setValue(fromPointer(e), true);
    });
    k.addEventListener('pointermove', e => { if (e.isPrimary && k.classList.contains('drag')) this.setValue(fromPointer(e), true); });
    const end = () => { if (!k.classList.contains('drag')) return; k.classList.remove('drag'); this.finish(); };
    k.addEventListener('pointerup', end);
    k.addEventListener('pointercancel', end);
    k.addEventListener('lostpointercapture', end);
    k.addEventListener('keydown', e => {
      const step = e.shiftKey ? 10 : 1;
      const map = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: 10, PageDown: -10, Home: -100, End: 100 };
      if (!(e.key in map)) return;
      e.preventDefault();
      this.begin();
      this.setValue(this.v + map[e.key], true);
      clearTimeout(this.kt);
      this.kt = setTimeout(() => this.finish(), 600); // 键盘停止 0.6 秒视为一次调节完成
    });
  }

  /** 一次调节开始：记下当前排名作为比较基准。 */
  begin() {
    this.finishPending = false;
    if (!this.base) this.base = new Map((this.rows || []).map(r => [r.article_id, r.rank]));
    this.summary.textContent = '';
  }

  /**
   * 设置旋钮值并更新刻度、读数、红色弧线。
   * @param {number} v 0–100
   * @param {boolean} live 是否由用户调节触发（触发重排与红环反馈）
   */
  setValue(v, live) {
    v = Math.max(0, Math.min(100, Math.round(v)));
    const changed = v !== this.v;
    this.v = v;
    this.reset.disabled = v === 30;
    const ang = A0 + (A1 - A0) * v / 100;
    this.knob.style.setProperty('--ang', `${ang}deg`);
    this.knob.setAttribute('aria-valuenow', v);
    this.knob.setAttribute('aria-valuetext', `标题权重 ${(v / 100).toFixed(2)}`);
    this.read.textContent = v + '%';
    this.ticks.forEach((t, i) => t.classList.toggle('on', i * 2.5 <= v));
    // 红色弧线：0 到当前值，仅在调节中出现
    const p = a => [115 + 96 * Math.cos((a - 90) * Math.PI / 180), 115 + 96 * Math.sin((a - 90) * Math.PI / 180)];
    const [x0, y0] = p(A0), [x1, y1] = p(ang);
    this.ring.setAttribute('d', `M${x0},${y0} A96,96 0 ${ang - A0 > 180 ? 1 : 0} 1 ${x1},${y1}`);
    if (!live || !changed) return;
    this.dial.classList.add('adjusting');
    clearTimeout(this.rt);
    this.rt = setTimeout(() => this.dial.classList.remove('adjusting'), 450);
    this.ctx.state.w = v / 100;
    cancelAnimationFrame(this.raf);
    this.revision = (this.revision || 0) + 1;
    this.pending = true;
    this.raf = requestAnimationFrame(() => this.update());
  }

  /** 按当前权重重新检索并用 FLIP 方式重排表格行。 */
  async update() {
    const revision = this.revision = (this.revision || 0) + 1;
    this.pending = true;
    this.caution.hidden = true;
    this.compare?.set(null);
    let res;
    try { res = await api.search({ q: this.q, method: this.method, title_weight: this.v / 100 }); }
    catch {
      if (this.revision === revision) {
        this.pending = this.finishPending = false;
        this.base = null;
        this.rows = [];
        if (this.compare) this.compare.output.textContent = '请重新选择查询。';
        this.methodLabel.textContent = this.formula.textContent = '';
        this.tbody.replaceChildren();
        this.summary.replaceChildren('排名请求未完成。 ',h('button',{type:'button',onclick:()=>this.render()},'重试'));
      }
      return;
    }
    if (this.revision !== revision) return;
    this.pending = false;
    this.methodLabel.textContent = this.method === 'tfidf' ? 'TF-IDF' : 'BM25';
    this.formula.textContent = '基础分按正文 ' + (100-this.v) + '% 和标题 ' + this.v + '% 加权。' +
      (res.intent ? '另计问句与原句的匹配程度。' : '') +
      (res.parsed.research_overview ? '另计发表线索、日期和类别。' : res.parsed.recency ? '另计发布日期。' : '');
    this.caution.hidden = !res.evidence_notice;
    this.caution.textContent = res.evidence_notice ? '证据不足。排名仅表示相关程度，请打开报道核实。' : '';
    this.rows = res.results.slice(0, 8);
    this.compare?.set({ q:this.q, method:this.method, title_weight:this.v/100, rows:this.rows });
    const before = new Map([...this.tbody.children].map(tr => [tr.dataset.id, tr.getBoundingClientRect().top]));
    const old = new Map([...this.tbody.children].map(tr => [tr.dataset.id, tr]));
    const trs = this.rows.map(r => {
      const a = api.article(r.article_id);
      const tr = old.get(r.article_id) || h('tr', { dataset: { id: r.article_id } }, h('td', { class: 'r' }), h('td', { class: 'dl' }), h('td', { class: 'tt' }, h('button',{type:'button',lang:'en'},a.title)),
        h('td', { class: 'bars' }, h('i', { class: 'b1' }), h('i', { class: 'b2' })));
      tr.children[2].firstChild.onclick = () => this.ctx.openArticle(r.article_id,{
        focus:r.best,excerpt:r.excerpt,evidence:r.evidence,terms:res.parsed.terms
      });
      tr.children[0].textContent = r.rank;
      const b = this.base?.get(r.article_id);
      const d = b ? b - r.rank : 0;
      tr.children[1].replaceChildren(h('span', { class: d > 0 ? 'up' : d < 0 ? 'down' : 'same' }, !this.base ? '·' : !b ? '新进' : d > 0 ? `↑${d}` : d < 0 ? `↓${-d}` : '—'));
      tr.classList.toggle('moved', d !== 0);
      tr.children[3].setAttribute('aria-label', '正文 ' + r.body_score.toFixed(3) + '，标题 ' + r.title_score.toFixed(3));
      tr.children[3].children[0].style.width = `${r.body_score * 100}%`;
      tr.children[3].children[1].style.width = `${r.title_score * 100}%`;
      return tr;
    });
    this.tbody.replaceChildren(...(trs.length ? trs : [h('tr', {}, h('td', { colspan: 4, class: 'tt' }, '这个查询没有命中文章。'))]));
    // Capture the current visual position before cancelling the previous
    // reorder. A fast drag may change rank several times in one transition.
    for (const tr of trs) tr.getAnimations().forEach(a => a.cancel());
    if (motionOK()) {
      const next = trs.map(tr => tr.getBoundingClientRect().top);
      trs.forEach((tr,i) => {
        const y = before.get(tr.dataset.id);
        if (y === next[i]) return;
        tr.animate(y === undefined
          ? [{opacity:.28}, {opacity:1}]
          : [{transform:`translateY(${y-next[i]}px)`}, {transform:'translateY(0)'}],
          {duration:310, easing:'cubic-bezier(.22,.76,.21,1)'});
      });
    }
    if (this.finishPending) this.finish();
  }

  /** 一次调节结束：说明变化最大的那篇从第几到第几。 */
  finish() {
    this.finishPending = false;
    if (!this.base) return;
    if (this.pending) { this.finishPending = true; return; }
    const moves = this.rows.map(r => ({ r, from: this.base.get(r.article_id) })).filter(x => x.from && x.from !== x.r.rank)
      .sort((a, b) => (b.from - b.r.rank) - (a.from - a.r.rank));
    const w = (this.v / 100).toFixed(2);
    const incoming = this.rows.filter(r => !this.base.has(r.article_id)).length;
    if (!moves.length) this.summary.textContent = incoming
      ? `w = ${w}，前 8 名有 ${incoming} 篇新进报道。`
      : `w = ${w}，前 8 名顺序没有变化。`;
    else {
      const m = moves[0];
      const t = api.article(m.r.article_id).title;
      this.summary.textContent = `w = ${w}：“${t.length > 48 ? t.slice(0, 46) + '…' : t}” 从第 ${m.from} ${m.from > m.r.rank ? '升' : '降'}到第 ${m.r.rank}${moves.length > 1 ? `，另有 ${moves.length - 1} 篇位置变化` : ''}。`;
    }
    this.summary.textContent = this.methodLabel.textContent + ' · ' + this.summary.textContent;
    this.base = null;
  }
}
