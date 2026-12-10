// 主题星图（参考 ①）。
// 全景：中心核 = 语料，第一圈 = 主类别，第二圈 = 关键词；每条连线背后都是一组可回查的文章 id。
// 选中节点后：镜头从全景沿选中连线推进到节点 → 节点滑到左侧成为锚点 → 相关报道沿曲线扇出 →
// 选中报道后证据抽屉从右滑入，一条金线从报道连到抽屉里的当前原句。起点、路径、终点同时可见。

import { h, svg, motionOK, tween, wait, easeInOut, easeOut } from './util.js';
import { tokenize } from './engine.js';
import { TOPIC_COLOR } from './reader.js';

const TOPIC_EN = { '科研进展': 'Research', '国际合作': 'Partnerships', '人才培养': 'Education', '校园活动': 'Campus' };

export class Atlas {
  /**
   * @param {{stage:HTMLElement, svg:SVGSVGElement, fan:HTMLElement, crumbs:HTMLElement, canvas:HTMLCanvasElement,
   *   drawer:{open:(id:string, ctx:object)=>void, close:()=>void, focusRect:()=>DOMRect|null, isOpen:()=>boolean},
   *   link:SVGSVGElement}} els 页面元素与共享抽屉
   */
  constructor(els) {
    Object.assign(this, els);
    this.level = 'overview'; // overview | focus | article
    this.busy = false;
    this.stars = new Stars(els.canvas, els.stage);
    window.addEventListener('resize', () => { if (this.articles) this.build(this.articles, true); });
    window.addEventListener('scroll', () => this.drawLink(), { passive: true });
  }

  /**
   * 根据文章生成节点与连线并绘制。boot 阶段节点全部“未点亮”。
   * @param {object[]} articles 全部文章（含 topic、keywords）
   * @param {boolean} [keepLit] 重绘时保持已点亮状态（窗口缩放、导入新文章后）
   */
  build(articles, keepLit = false) {
    if (this.level !== 'overview') this.reset();
    this.articles = articles;
    const W = this.W = this.svg.clientWidth, H = this.H = this.svg.clientHeight;
    // 宽屏时搜索介绍区叠在星图左侧，核心右移；较窄时介绍区在上方，星图居中
    const overlaid = getComputedStyle(this.stage.querySelector('.intro')).position === 'absolute';
    const cx = overlaid ? W * .69 : W / 2, cy = H / 2;
    const R2 = overlaid ? Math.min(W * .25, H * .42) : Math.min(W * .36, H * .4);
    const R1 = R2 * .5;
    this.core = { x: cx, y: cy };

    // 主类别：按固定顺序放在四条对角方向
    const topics = Object.keys(TOPIC_EN).filter(t => articles.some(a => a.topic === t));
    const tAng = {};
    topics.forEach((t, i) => { tAng[t] = -Math.PI * .75 + i * Math.PI / 2; });
    this.nodes = new Map();
    for (const t of topics) {
      const ids = articles.filter(a => a.topic === t).map(a => a.article_id);
      this.nodes.set('t:' + t, { id: 't:' + t, kind: 'topic', label: TOPIC_EN[t], sub: t, topic: t, ids,
        x: cx + R1 * Math.cos(tAng[t]), y: cy + R1 * Math.sin(tAng[t]) });
    }

    // 关键词：先确定归属类别（该关键词文章最多的类别）
    const kw = new Map();
    for (const a of articles) for (const k of a.keywords || []) {
      if (!kw.has(k)) kw.set(k, []);
      kw.get(k).push(a);
    }
    const byTopic = {};
    for (const [k, arts] of kw) {
      const cnt = {};
      arts.forEach(a => { cnt[a.topic] = (cnt[a.topic] || 0) + 1; });
      const home = Object.entries(cnt).sort((x, y) => y[1] - x[1] || topics.indexOf(x[0]) - topics.indexOf(y[0]))[0][0];
      (byTopic[home] ||= []).push({ k, arts });
    }
    // 全部关键词按所属类别顺时针连续排在外圈，每个占相同角度；整体旋转使第一组居中于其类别方向。
    // 组内多篇关键词与单篇关键词交替排列，单篇的放内圈且默认不显示标签，减少标签互相遮挡。
    const ring = [];
    for (const t of topics) {
      const list = (byTopic[t] || []).sort((x, y) => y.arts.length - x.arts.length || x.k.localeCompare(y.k));
      const multi = list.filter(x => x.arts.length > 1), single = list.filter(x => x.arts.length < 2);
      const mixed = [];
      while (multi.length || single.length) { if (multi.length) mixed.push(multi.shift()); if (single.length) mixed.push(single.shift()); }
      mixed.forEach(x => ring.push({ ...x, t }));
    }
    const slot = 2 * Math.PI / Math.max(1, ring.length);
    const firstN = ring.filter(x => x.t === topics[0]).length;
    const start = tAng[topics[0]] - (firstN - 1) / 2 * slot;
    ring.forEach(({ k, arts, t }, i) => {
      const ang = start + i * slot;
      const r = R2 * (arts.length > 1 ? 1 : .84);
      this.nodes.set('k:' + k, { id: 'k:' + k, kind: 'kw', label: k, topic: t, ids: arts.map(a => a.article_id),
        x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) });
    });

    // 连线：核—类别；类别—关键词（每个出现过该关键词的类别都连，线上记录对应文章）
    this.edges = topics.map(t => ({ id: 'e:core:' + t, from: 'core', to: 't:' + t, ids: this.nodes.get('t:' + t).ids, core: true }));
    for (const [k, arts] of kw) for (const t of new Set(arts.map(a => a.topic))) {
      this.edges.push({ id: `e:${t}:${k}`, from: 't:' + t, to: 'k:' + k, ids: arts.filter(a => a.topic === t).map(a => a.article_id) });
    }
    this.draw(keepLit);
  }

  /** 绘制 SVG。 @param {boolean} keepLit 是否保留点亮状态 */
  draw(keepLit) {
    const lit = keepLit ? this.litIds : new Set();
    this.svg.setAttribute('viewBox', `0 0 ${this.W} ${this.H}`);
    const defs = svg('defs');
    defs.innerHTML = `<radialGradient id="coreGrad" cx="38%" cy="34%" r="70%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#e2be6e"/><stop offset=".8" stop-color="#8a6a2c"/><stop offset="1" stop-color="#4a3714"/></radialGradient>
      <radialGradient id="coreGlow"><stop offset="0" stop-color="#f4dc9c" stop-opacity=".45"/><stop offset="1" stop-color="#f4dc9c" stop-opacity="0"/></radialGradient>`;
    this.world = svg('g', { id: 'world' });
    this.overlay = svg('g', { id: 'overlay' });
    const P = id => (id === 'core' ? this.core : this.nodes.get(id));

    for (const e of this.edges) {
      const a = P(e.from), b = P(e.to);
      // 类别—关键词用轻微弯曲的二次曲线，核—类别用直线
      const mx = (a.x + b.x) / 2 + (b.y - a.y) * .12, my = (a.y + b.y) / 2 - (b.x - a.x) * .12;
      const d = e.core ? `M${a.x},${a.y}L${b.x},${b.y}` : `M${a.x},${a.y}Q${mx},${my} ${b.x},${b.y}`;
      e.el = svg('path', { d, class: 'edge' + (e.core ? ' core' : ''), 'data-id': e.id });
      e.el.style.strokeWidth = e.core ? 1 + e.ids.length * .25 : 1;
      this.world.append(e.el);
    }
    const coreG = svg('g', { class: 'core-g' });
    coreG.append(svg('circle', { cx: this.core.x, cy: this.core.y, r: 70, fill: 'url(#coreGlow)' }),
      svg('circle', { class: 'orb', cx: this.core.x, cy: this.core.y, r: 24 }));
    const ct = svg('text', { x: this.core.x, y: this.core.y + 44 });
    ct.textContent = 'SCUT NEWS';
    coreG.append(ct);
    this.world.append(coreG);

    // 常显标签的位置：依次尝试外侧、右、左、上、下，取第一个不与已放标签重叠的位置（宽度按字符数估算）
    const placed = [];
    /**
     * 为节点选标签位置。
     * @param {object} n 节点
     * @param {number} r 节点半径
     * @returns {{lx:number, ly:number, anchor:string}} 标签锚点与对齐方式
     */
    const placeLabel = (n, r) => {
      const dx = n.x - this.core.x, dy = n.y - this.core.y, len = Math.hypot(dx, dy) || 1;
      const w = n.label.length * (n.kind === 'topic' ? 8.5 : 6.8), off = r + 7;
      const cands = [
        Math.abs(dx / len) > .45 ? (dx >= 0 ? 'R' : 'L') : (dy < 0 ? 'U' : 'D'), 'R', 'L', 'U', 'D'];
      const box = c => ({
        R: { lx: n.x + off, ly: n.y + 4, anchor: 'start', x0: n.x + off, x1: n.x + off + w, y0: n.y - 10, y1: n.y + 18 },
        L: { lx: n.x - off, ly: n.y + 4, anchor: 'end', x0: n.x - off - w, x1: n.x - off, y0: n.y - 10, y1: n.y + 18 },
        U: { lx: n.x, ly: n.y - r - 18, anchor: 'middle', x0: n.x - w / 2, x1: n.x + w / 2, y0: n.y - r - 30, y1: n.y - r },
        D: { lx: n.x, ly: n.y + r + 14, anchor: 'middle', x0: n.x - w / 2, x1: n.x + w / 2, y0: n.y + r + 2, y1: n.y + r + 30 },
      }[c]);
      const free = b => b.x0 >= 4 && b.x1 <= this.W - 4 && b.y0 >= 4 && b.y1 <= this.H - 4
        && !placed.some(p => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0);
      const pick = cands.map(box).find(free) || box(cands[0]);
      if (n.kind === 'topic' || n.ids.length > 1) placed.push(pick);
      return pick;
    };
    // 先放类别与多篇关键词（常显），再放单篇关键词（悬停才显示）
    const order = [...this.nodes.values()].sort((a, b) => (b.kind === 'topic') - (a.kind === 'topic') || b.ids.length - a.ids.length);
    for (const n of order) {
      const r = n.kind === 'topic' ? 9 : 3 + Math.min(5, n.ids.length * 1.3);
      const g = svg('g', { class: `node ${n.kind}${n.ids.length < 2 && n.kind === 'kw' ? ' single' : ''}`, tabindex: 0, role: 'button',
        'aria-label': `${n.kind === 'topic' ? n.sub : n.label}，${n.ids.length} 篇报道` });
      g.style.setProperty('--c', TOPIC_COLOR[n.topic]);
      g.append(svg('circle', { class: 'halo', cx: n.x, cy: n.y, r: r * 3 }), svg('circle', { class: 'ring', cx: n.x, cy: n.y, r: r + 5 }),
        svg('circle', { class: 'dot', cx: n.x, cy: n.y, r }));
      const { lx, ly, anchor } = placeLabel(n, r);
      const t = svg('text', { class: 'lbl', x: lx, y: ly, 'text-anchor': anchor });
      t.textContent = n.label;
      g.append(t);
      const s = svg('text', { class: 'sub', x: lx, y: ly + (n.kind === 'topic' ? 15 : 13), 'text-anchor': anchor });
      s.textContent = n.kind === 'topic' ? `${n.sub} · ${n.ids.length}` : `${n.ids.length} 篇`;
      g.append(s);
      g.addEventListener('click', () => this.focus(n.id));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.focus(n.id); } });
      n.el = g;
      this.world.append(g);
    }
    this.svg.replaceChildren(defs, this.world, this.overlay);
    this.litIds = new Set();
    this.light(lit);
    this.match(this.matchIds || null);
  }

  /**
   * 点亮已入索引的文章所在节点（参考 ⑦ 亮窗：资源就绪后节点在原位亮起）。
   * @param {Iterable<string>} ids 已入索引的文章 id
   */
  light(ids) {
    for (const id of ids) this.litIds.add(id);
    for (const n of this.nodes.values()) n.el.classList.toggle('lit', n.ids.some(id => this.litIds.has(id)));
    for (const e of this.edges) e.el.style.opacity = e.ids.some(id => this.litIds.has(id)) ? '' : 0;
  }

  /**
   * 标记与当前检索结果有关的节点（检索与星图共享查询上下文）。
   * @param {Set<string>|null} ids 结果文章 id；null 清除标记
   */
  match(ids) {
    this.matchIds = ids;
    for (const n of this.nodes?.values() || []) n.el.classList.toggle('match', !!ids && n.ids.some(id => ids.has(id)));
  }

  /**
   * 设置“镜头”：把世界坐标 (x,y) 放到屏幕中心并缩放 s。
   * @param {number} x 世界坐标
   * @param {number} y 世界坐标
   * @param {number} s 缩放
   */
  camera(x, y, s) {
    this.cam = { x, y, s };
    this.world.setAttribute('transform', `translate(${this.W / 2 - s * x},${this.H / 2 - s * y}) scale(${s})`);
  }

  /**
   * 进入焦点：镜头沿“核→类别→节点”的连线推进，节点滑到左侧成为锚点，相关报道扇出。
   * @param {string} nodeId 节点 id（t:类别 或 k:关键词）
   */
  async focus(nodeId) {
    if (this.busy) return;
    if (this.level !== 'overview') { this.reset(); }
    const n = this.nodes.get(nodeId);
    this.busy = true;
    this.sel = n;
    this.level = 'focus';
    this.stage.classList.add('focused');
    // 视线从页面任意位置回到星图
    if (motionOK()) window.scrollTo({ top: this.stage.offsetTop - 56, behavior: 'smooth' });
    else window.scrollTo(0, this.stage.offsetTop - 56);

    // 第 1 步：高亮选中路径，其余变暗
    const path = n.kind === 'topic' ? ['core', n.id] : ['core', 't:' + n.topic, n.id];
    this.onPath = new Set();
    for (let i = 1; i < path.length; i++) {
      const e = this.edges.find(x => x.from === path[i - 1] && x.to === path[i]);
      e.el.classList.add('on');
      this.onPath.add(e);
    }
    n.el.classList.add('sel');
    this.svg.classList.add('dim');

    // 第 2 步：镜头沿折线推进（屏幕中心 → 核 → … → 节点），同时拉近
    const pts = [{ x: this.W / 2, y: this.H / 2 }, ...path.map(id => (id === 'core' ? this.core : this.nodes.get(id)))];
    const segs = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    const total = segs.reduce((a, b) => a + b, 0) || 1;
    await tween(motionOK() ? 900 : 0, p => {
      let d = p * total, i = 0;
      while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; }
      const f = segs[i] ? d / segs[i] : 1;
      this.camera(pts[i].x + (pts[i + 1].x - pts[i].x) * f, pts[i].y + (pts[i + 1].y - pts[i].y) * f, 1 + .8 * p);
    }, easeInOut);

    // 第 3 步：锚点从节点当前屏幕位置滑到左侧，全景退为背景
    const narrow = this.W < 760;
    this.anchorPt = narrow ? { x: this.W / 2, y: this.H * .42 } : { x: this.W * .12, y: this.H * .5 };
    this.anchor = svg('g', { class: 'anchor' });
    const col = getComputedStyle(n.el).getPropertyValue('--c');
    this.anchor.innerHTML = `<circle r="40" fill="${col}" opacity=".12"/><circle r="22" fill="none" stroke="${col}" stroke-opacity=".5"/>
      <circle r="13" fill="${col}"/><text y="-34">${escapeXml(n.label)}</text><text class="meta" y="44">${n.kind === 'topic' ? n.sub : TOPIC_EN[n.topic]} · ${n.ids.length} 篇</text>`;
    this.overlay.append(this.anchor);
    this.svg.classList.add('away');
    const from = { x: this.W / 2, y: this.H / 2 };
    await tween(motionOK() ? 520 : 0, p => {
      this.anchor.setAttribute('transform', `translate(${from.x + (this.anchorPt.x - from.x) * p},${from.y + (this.anchorPt.y - from.y) * p})`);
    }, easeOut);

    // 第 4 步：报道沿曲线扇出
    this.crumb();
    await this.fanOut(n);
    this.busy = false;
  }

  /**
   * 从锚点扇出相关报道：曲线逐条描出，卡片随后出现。
   * @param {object} n 选中节点
   */
  async fanOut(n) {
    const allArts = n.ids.map(id => this.articles.find(a => a.article_id === id)).filter(Boolean)
      .sort((a, b) => String(b.publication_date || '').localeCompare(String(a.publication_date || '')));
    const MAX_FAN = 7;
    const arts = allArts.slice(0, MAX_FAN);
    const narrow = this.W < 760;
    const gap = Math.min(92, (this.H - 130) / Math.max(1, arts.length));
    const x0 = this.W * .25;
    this.fan.replaceChildren();
    this.fanPaths = [];
    this.chips = arts.map((a, i) => {
      const y = this.anchorPt.y + (i - (arts.length - 1) / 2) * gap;
      const chip = h('button', { class: 'chip-a', 'aria-pressed': 'false', style: `left:${x0}px;top:${y}px`, onclick: () => this.openArticle(a.article_id) },
        h('span', { class: 'm' }, `${a.publication_date || '日期缺失'} · ${a.topic}`), h('span', { class: 't' }, a.title));
      chip.dataset.id = a.article_id;
      this.fan.append(chip);
      if (!narrow) {
        const { x: ax, y: ay } = this.anchorPt;
        const p = svg('path', { class: 'fanpath', d: `M${ax + 24},${ay} C${ax + 120},${ay} ${x0 - 110},${y} ${x0 - 2},${y}` });
        this.overlay.insertBefore(p, this.anchor);
        this.fanPaths.push(p);
      }
      return chip;
    });
    if (allArts.length > MAX_FAN) {
      const yNote = narrow ? 0 : this.anchorPt.y + ((arts.length - 1) / 2) * gap + 52;
      const more = h('div', { class: 'fan-more', style: narrow ? '' : `left:${x0}px;top:${Math.min(this.H - 28, yNote)}px` },
        `已显示最新 ${MAX_FAN} 篇 / 共 ${allArts.length} 篇（更多可在“总览”或搜索框筛选查看）`);
      this.fan.append(more);
    }
    for (const [i, p] of this.fanPaths.entries()) {
      const L = p.getTotalLength();
      p.style.strokeDasharray = L;
      p.style.strokeDashoffset = L;
      tween(motionOK() ? 420 : 0, t => { p.style.strokeDashoffset = L * (1 - t); }, easeOut);
      if (motionOK()) await new Promise(r => setTimeout(r, 55));
      this.chips[i].classList.add('in');
    }
    if (narrow || !this.fanPaths.length) this.chips.forEach(c => c.classList.add('in'));
    await wait(300);
    this.chips[0]?.focus({ preventScroll: true });
  }

  /**
   * 选中一篇报道：抽屉滑入，路径延伸到抽屉中的当前原句。
   * @param {string} id article_id
   */
  openArticle(id) {
    this.level = 'article';
    this.curArticle = id;
    this.fan.classList.add('picked');
    this.chips.forEach((c, i) => {
      const on = c.dataset.id === id;
      c.setAttribute('aria-pressed', String(on));
      this.fanPaths[i]?.classList.toggle('on', on);
      this.fanPaths[i]?.classList.toggle('off', !on);
    });
    const a = this.articles.find(x => x.article_id === id);
    // 关键词节点：用关键词本身作为高亮与原句定位依据；类别节点：展示全文顺序
    const terms = this.sel.kind === 'kw' ? tokenize(this.sel.label) : [];
    const evidence = terms.length ? a.passages.filter(p => tokenize(p.text).some(t => terms.includes(t))).map(p => p.passage_id) : [];
    this.drawer.open(id, { terms, evidence, note: this.sel.kind === 'kw' ? null : 'browse' });
    this.crumb();
    // 抽屉滑入后再画连接线，并在滑入过程中跟随
    const t0 = performance.now();
    const follow = () => { this.drawLink(); if (performance.now() - t0 < 700 && this.level === 'article') requestAnimationFrame(follow); };
    requestAnimationFrame(follow);
  }

  /** 画“报道卡片 → 抽屉焦点原句”的连接线（视口坐标）。 */
  drawLink() {
    this.link.replaceChildren();
    if (this.level !== 'article' || innerWidth < 900) return;
    const chip = this.chips.find(c => c.dataset.id === this.curArticle);
    const r = this.drawer.focusRect();
    if (!chip || !r) return;
    const c = chip.getBoundingClientRect();
    const x1 = c.right, y1 = c.top + c.height / 2, x2 = r.left - 4, y2 = r.top + r.height / 2;
    if (x2 - x1 < 20) return;
    const mx = (x1 + x2) / 2;
    this.link.append(svg('path', { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` }), svg('circle', { cx: x2, cy: y2, r: 3.5 }));
  }

  /** 关闭报道（回到扇出层）。 */
  closeArticle() {
    if (this.level !== 'article') return;
    this.level = 'focus';
    this.curArticle = null;
    this.drawer.close();
    this.link.replaceChildren();
    this.fan.classList.remove('picked');
    this.chips.forEach((c, i) => { c.setAttribute('aria-pressed', 'false'); this.fanPaths[i]?.classList.remove('on', 'off'); });
    this.crumb();
    this.chips[0]?.focus({ preventScroll: true });
  }

  /** 从焦点返回全景：卡片收起，锚点回到中心，镜头沿原路退回。 */
  async back() {
    if (this.busy || this.level === 'overview') return;
    this.closeArticle();
    this.busy = true;
    this.chips.forEach(c => c.classList.remove('in'));
    this.fanPaths.forEach(p => p.remove());
    await tween(motionOK() ? 380 : 0, p => {
      const { x, y } = this.anchorPt;
      this.anchor.setAttribute('transform', `translate(${x + (this.W / 2 - x) * p},${y + (this.H / 2 - y) * p})`);
      this.anchor.style.opacity = 1 - p;
    });
    this.svg.classList.remove('away');
    const { x, y, s } = this.cam;
    await tween(motionOK() ? 650 : 0, p => this.camera(x + (this.W / 2 - x) * p, y + (this.H / 2 - y) * p, s + (1 - s) * p));
    const nodeEl = this.sel.el;
    this.reset();
    this.busy = false;
    nodeEl.focus({ preventScroll: true });
  }

  /** 立即复位到全景（无动画），供重绘与切换节点使用。 */
  reset() {
    this.drawer.close();
    this.link.replaceChildren();
    this.fan.replaceChildren();
    this.fan.classList.remove('picked');
    this.anchor?.remove();
    this.overlay?.replaceChildren();
    this.svg.classList.remove('dim', 'away');
    this.edges?.forEach(e => e.el.classList.remove('on'));
    this.nodes?.forEach(n => n.el.classList.remove('sel'));
    this.world?.removeAttribute('transform');
    this.stage.classList.remove('focused');
    this.level = 'overview';
    this.chips = [];
    this.fanPaths = [];
    this.crumbs.hidden = true;
  }

  /**
   * 处理 Esc：逐级返回。
   * @returns {boolean} 是否已处理
   */
  escape() {
    if (this.level === 'article') { this.closeArticle(); return true; }
    if (this.level === 'focus') { this.back(); return true; }
    return false;
  }

  /** 更新面包屑：全景 › 类别 › 关键词 › 报道。 */
  crumb() {
    const n = this.sel;
    const items = [h('button', { onclick: () => this.back() }, '← 全景')];
    if (n.kind === 'kw') {
      items.push(h('span', {}, '›'), h('button', { onclick: () => { this.reset(); this.focus('t:' + n.topic); } }, TOPIC_EN[n.topic]));
    }
    items.push(h('span', {}, '›'), this.level === 'article' ? h('button', { onclick: () => this.closeArticle() }, n.label) : h('span', { class: 'cur' }, n.label));
    if (this.level === 'article') {
      const t = this.articles.find(a => a.article_id === this.curArticle).title;
      items.push(h('span', {}, '›'), h('span', { class: 'cur' }, t.length > 42 ? t.slice(0, 40) + '…' : t));
    }
    this.crumbs.replaceChildren(...items);
    this.crumbs.hidden = false;
  }
}

/**
 * 转义 SVG 文本中的特殊字符。
 * @param {string} s 原文
 * @returns {string} 转义后文本
 */
const escapeXml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 背景粒子：三层景深，指针移动时近处层位移更大（借 Kittenjam #228 景深视差）
class Stars {
  /**
   * @param {HTMLCanvasElement} canvas 画布
   * @param {HTMLElement} stage 场景容器，用于监听指针
   */
  constructor(canvas, stage) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.mx = 0; this.my = 0; this.tx = 0; this.ty = 0;
    this.pts = Array.from({ length: 170 }, () => ({ x: Math.random(), y: Math.random(), d: [.15, .45, 1][Math.floor(Math.random() * 3)], a: .2 + Math.random() * .6, p: Math.random() * 6 }));
    stage.addEventListener('pointermove', e => {
      const r = stage.getBoundingClientRect();
      this.tx = (e.clientX - r.left) / r.width - .5;
      this.ty = (e.clientY - r.top) / r.height - .5;
    });
    const loop = t => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /** 绘制一帧；页面不可见或星图不在视口时跳过。 @param {number} t 时间戳 */
  frame(t) {
    const c = this.c;
    if (document.hidden || !c.offsetParent) return;
    const W = c.clientWidth, H = c.clientHeight, dpr = devicePixelRatio || 1;
    if (c.width !== W * dpr || c.height !== H * dpr) { c.width = W * dpr; c.height = H * dpr; }
    const ok = motionOK();
    this.mx += ((ok ? this.tx : 0) - this.mx) * .05;
    this.my += ((ok ? this.ty : 0) - this.my) * .05;
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (const s of this.pts) {
      const x = s.x * W - this.mx * 40 * s.d, y = s.y * H - this.my * 30 * s.d;
      const tw = ok ? .65 + .35 * Math.sin(t / 1400 + s.p) : 1;
      ctx.globalAlpha = s.a * tw * (.4 + s.d * .6);
      ctx.fillStyle = s.d > .9 ? '#f4e4b0' : '#bfe3d2';
      ctx.beginPath();
      ctx.arc(x, y, s.d * 1.3, 0, 7);
      ctx.fill();
    }
  }
}
