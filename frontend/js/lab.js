// 实验台（参考 ②）：一枚滚花旋钮调节标题权重 w，紧邻的排名表实时重排；
// 旋钮待机时沉入，悬停／聚焦时升起，拖动时略压下并亮起红色弧线作短反馈；松手后说明哪篇从第几升到第几。
// 若后端定版只支持离散算法（如 BM25 / 语义 / 混合），把旋钮换成分段选择器，排名表与说明保持不变。

import { h, svg } from './util.js';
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
    this.built = false;
  }

  /** 首次进入时搭建界面；之后只刷新排名。 */
  render() {
    if (!this.built) this.build();
    const qs = [...new Set([this.ctx.state.q, ...SAMPLES].filter(Boolean))];
    this.q = this.q && qs.includes(this.q) ? this.q : qs[0];
    this.sel.replaceChildren(...qs.map(q => h('option', { value: q, selected: q === this.q }, q)));
    this.setValue(Math.round(this.ctx.state.w * 100), false);
    this.base = null;
    this.update();
  }

  /** 搭建旋钮、刻度、排名表与实验结果区。 */
  build() {
    this.built = true;
    this.sel = h('select', { id: 'labQ', onchange: e => { this.q = e.target.value; this.base = null; this.summary.textContent = ''; this.update(); } });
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
      h('div', { class: 'read' }, h('small', {}, 'TITLE W'), this.read));
    this.dial = h('div', { class: 'dial' }, scale, this.knob);
    this.bindKnob();

    this.tbody = h('tbody');
    this.summary = h('p', { class: 'summary', 'aria-live': 'polite' });
    this.root.replaceChildren(
      h('div', { class: 'panel knob-panel' },
        h('label', { for: 'labQ' }, '同一个查询'), this.sel, this.dial,
        h('p', { class: 'formula' }, 'score = (1−w)·正文 + w·标题'),
        h('p', { class: 'knob-help' }, '拖动旋钮，或聚焦后用 ←/→（Shift 步长 10）、Home/End 调节。检索页同步使用这个权重。')),
      h('div', {},
        h('div', { class: 'panel' },
          h('h3', {}, '排名（前 8 篇）'),
          h('table', { class: 'rank' }, h('thead', {}, h('tr', {}, h('th', {}, '排名'), h('th', {}, '变化'), h('th', {}, '文章'), h('th', {}, '归一化分'))), this.tbody),
          h('div', { class: 'legend' }, h('span', {}, h('i', { style: 'background:#5f9f88' }), '正文最佳原句 BM25'), h('span', {}, h('i', { style: 'background:var(--gold)' }), '标题 BM25')),
          this.summary),
        h('div', { class: 'panel', style: 'margin-top:20px' },
          h('h3', {}, '独立实验结果'),
          h('p', { class: 'note', style: 'font-size:13px;color:var(--on-dark-2)' },
            api.DEMO
              ? '演示模式不显示任何指标数字。接入后，这里并排展示冻结留出集上各方法的 Hit@3（命中数／总数）、nDCG@5、“文章找对、引文找错”计数、无答案查询表现与 P50/P95 延迟，以及逐查询排名差异。'
              : '读取后端 /lab/report 的实验输出。'))));
  }

  /** 绑定旋钮的指针与键盘操作。 */
  bindKnob() {
    const k = this.knob;
    /** 指针位置换算为 0–100。 @param {PointerEvent} e 事件 */
    const fromPointer = e => {
      const r = this.dial.getBoundingClientRect();
      let a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI;
      a = Math.max(A0, Math.min(A1, a));
      return Math.round((a - A0) / (A1 - A0) * 100);
    };
    k.addEventListener('pointerdown', e => {
      k.setPointerCapture(e.pointerId);
      k.classList.add('drag');
      this.begin();
      this.setValue(fromPointer(e), true);
    });
    k.addEventListener('pointermove', e => { if (k.classList.contains('drag')) this.setValue(fromPointer(e), true); });
    const end = () => { if (!k.classList.contains('drag')) return; k.classList.remove('drag'); this.finish(); };
    k.addEventListener('pointerup', end);
    k.addEventListener('pointercancel', end);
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
    if (!this.base) this.base = new Map(this.rows.map(r => [r.article_id, r.rank]));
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
    const ang = A0 + (A1 - A0) * v / 100;
    this.knob.style.setProperty('--ang', `${ang}deg`);
    this.knob.setAttribute('aria-valuenow', v);
    this.knob.setAttribute('aria-valuetext', `标题权重 ${(v / 100).toFixed(2)}`);
    this.read.textContent = v;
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
    this.raf = requestAnimationFrame(() => this.update());
  }

  /** 按当前权重重新检索并用 FLIP 方式重排表格行。 */
  async update() {
    const res = await api.search({ q: this.q, title_weight: this.v / 100 });
    this.rows = res.results.slice(0, 8);
    const before = new Map([...this.tbody.children].map(tr => [tr.dataset.id, tr.getBoundingClientRect().top]));
    const old = new Map([...this.tbody.children].map(tr => [tr.dataset.id, tr]));
    const trs = this.rows.map(r => {
      const a = api.article(r.article_id);
      const tr = old.get(r.article_id) || h('tr', { dataset: { id: r.article_id } }, h('td', { class: 'r' }), h('td', { class: 'dl' }), h('td', { class: 'tt' }, a.title),
        h('td', { class: 'bars' }, h('i', { class: 'b1' }), h('i', { class: 'b2' })));
      tr.children[0].textContent = r.rank;
      const b = this.base?.get(r.article_id);
      const d = b ? b - r.rank : 0;
      tr.children[1].replaceChildren(h('span', { class: d > 0 ? 'up' : d < 0 ? 'down' : 'same' }, !this.base ? '·' : !b ? '新进' : d > 0 ? `↑${d}` : d < 0 ? `↓${-d}` : '—'));
      tr.classList.toggle('moved', d !== 0);
      tr.children[3].children[0].style.width = `${r.body_score * 100}%`;
      tr.children[3].children[1].style.width = `${r.title_score * 100}%`;
      return tr;
    });
    this.tbody.replaceChildren(...(trs.length ? trs : [h('tr', {}, h('td', { colspan: 4, class: 'tt' }, '这个查询没有命中文章。'))]));
    // FLIP：从旧位置平移到新位置
    for (const tr of trs) {
      const t0 = before.get(tr.dataset.id);
      if (t0 == null) continue;
      const dy = t0 - tr.getBoundingClientRect().top;
      if (!dy) continue;
      tr.style.transition = 'none';
      tr.style.transform = `translateY(${dy}px)`;
      requestAnimationFrame(() => { tr.style.transition = ''; tr.style.transform = ''; });
    }
  }

  /** 一次调节结束：说明变化最大的那篇从第几到第几。 */
  finish() {
    if (!this.base) return;
    const moves = this.rows.map(r => ({ r, from: this.base.get(r.article_id) })).filter(x => x.from && x.from !== x.r.rank)
      .sort((a, b) => (b.from - b.r.rank) - (a.from - a.r.rank));
    const w = (this.v / 100).toFixed(2);
    if (!moves.length) this.summary.textContent = `w = ${w}：前 8 名顺序没有变化。`;
    else {
      const m = moves[0];
      const t = api.article(m.r.article_id).title;
      this.summary.textContent = `w = ${w}：“${t.length > 48 ? t.slice(0, 46) + '…' : t}” 从第 ${m.from} ${m.from > m.r.rank ? '升' : '降'}到第 ${m.r.rank}${moves.length > 1 ? `，另有 ${moves.length - 1} 篇位置变化` : ''}。`;
    }
    this.base = null;
  }
}
