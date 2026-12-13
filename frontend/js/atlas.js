import { yearsOf, yearChoice } from './archive-tools.js';
// 主题星图（参考 ①）。
// 全景：中心核 = 语料，第一圈 = 主类别，第二圈 = 关键词；每条连线背后都是一组可回查的文章 id。
// 选中节点后：镜头从全景沿选中连线推进到节点 → 节点滑到左侧成为锚点 → 相关报道沿曲线扇出 →
// 选中报道后证据抽屉从右滑入，一条金线从报道连到抽屉里的当前原句。起点、路径、终点同时可见。

import { h, svg, motionOK, tween } from './util.js';
import { tokenize } from './engine.js';
import { TOPIC_COLOR } from './reader.js';
import { FLIGHT_MS, LOCK_MS, launchTime, dockScale, projectStar, lightPlan, pulse } from './atlas-motion.js';

const TOPIC_EN = { '科研进展': 'Research', '国际合作': 'Partnerships', '人才培养': 'Education', '校园活动': 'Campus' };

export class Atlas {
  /**
   * @param {{stage:HTMLElement, svg:SVGSVGElement, fan:HTMLElement, crumbs:HTMLElement, canvas:HTMLCanvasElement,
   *   drawer:{open:(id:string, ctx:object)=>void, close:()=>void, focusRect:()=>DOMRect|null, passageId:()=>string|undefined, isOpen:()=>boolean},
   *   link:SVGSVGElement}} els 页面元素与共享抽屉
   */
  constructor(els) {
    Object.assign(this, els);
    this.level = 'overview'; // overview | focus | article
    this.busy = false;
    this.reading = new Map();
    this.epoch = 0;
    this.fanGeneration = 0;
    this.stars = new Stars(els.canvas, els.stage);
    new ResizeObserver(() => {
      if (this.articles && this.svg.clientWidth && (this.W !== this.svg.clientWidth || this.H !== this.svg.clientHeight))
        this.reflow();
    }).observe(this.svg);
    window.addEventListener('scroll', () => this.drawLink(), { passive: true });
  }

  // Preserve an article ID across orientation changes. Page numbers alone are
  // ambiguous because a phone and a desktop show different numbers of cards.
  reflow() {
    const nodeId = !this.busy && this.level !== 'overview' && this.sel.id;
    const article = this.level === 'article' ? this.curArticle : null;
    const card = article || this.chips?.find(c => c === document.activeElement)?.dataset.id
      || this.chips?.[0]?.dataset.id;
    this.build(this.source, true);
    if (nodeId) {
      this.focus(nodeId, card);
      if (article) this.openArticle(article);
    }
  }

  /**
   * 根据文章生成节点与连线并绘制。boot 阶段节点全部“未点亮”。
   * @param {object[]} articles 全部文章（含 topic、keywords）
   * @param {boolean} [keepLit] 重绘时保持已点亮状态（窗口缩放、导入新文章后）
   */
  build(articles, keepLit = false) {
    if (this.level !== 'overview') this.reset();
    this.source=articles;
    const years=yearsOf(articles);
    if(!years.includes(this.year)) this.year='';
    const picker=document.getElementById('topicYears');
    picker.replaceChildren();
    if(years.length>1){
      picker.append(yearChoice(years,this.year,value=>{
        this.year=value;
        this.build(this.source,true);
        picker.firstChild.focus({preventScroll:true});
      }));
    }
    articles=articles.filter(a=>!this.year||a.publication_date?.startsWith(this.year));
    this.articles = articles;
    this.byId = new Map(articles.map(a=>[a.article_id,a]));
    const W = this.W = this.svg.clientWidth, H = this.H = this.svg.clientHeight;
    const cx = W / 2, cy = H / 2;
    const R2 = Math.min(W * .36, H * .40);
    const R1 = R2 * (W < 500 ? .56 : .5);
    this.core = { x: cx, y: cy };

    // 主类别：按固定顺序放在四条对角方向
    const topics = Object.keys(TOPIC_EN).filter(t => articles.some(a => a.topic === t));
    const tAng = {};
    topics.forEach((t, i) => { tAng[t] = -Math.PI * .75 + i * Math.PI / 2; });
    this.nodes = new Map();
    for (const t of topics) {
      const ids = articles.filter(a => a.topic === t).map(a => a.article_id);
      this.nodes.set('t:' + t, { id: 't:' + t, kind: 'topic', label: t, sub: TOPIC_EN[t], topic: t, ids,
        x: cx + R1 * Math.cos(tAng[t]), y: cy + R1 * Math.sin(tAng[t]) });
    }

    // 关键词：先确定归属类别（该关键词文章最多的类别）
    const kw = new Map();
    for (const a of articles) for (const k of a.keywords || []) {
      if (!kw.has(k)) kw.set(k, []);
      kw.get(k).push(a);
    }
    // The outer ring is a frequency overview. Every report remains available
    // under its primary topic, even if a rare word is outside this ring.
    if(kw.size>28){
      const entries=[...kw].sort((a,b)=>b[1].length-a[1].length || a[0].localeCompare(b[0]));
      for(const [word] of entries.slice(28)) kw.delete(word);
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
      const r = R2 * (W < 760 || arts.length > 1 ? 1 : .84);
      this.nodes.set('k:' + k, { id: 'k:' + k, kind: 'kw', label: k, topic: t, ids: arts.map(a => a.article_id),
        x: cx + r * Math.cos(ang), y: cy + (W < 760 ? H * .418 : r) * Math.sin(ang) });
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
    // Both SVG layers use native CSS pixels. A rounded viewBox on one layer
    // introduced a subpixel offset at fractional viewport heights.
    this.svg.removeAttribute('viewBox');
    const defs = svg('defs');
    defs.innerHTML = `<radialGradient id="coreGrad" cx="38%" cy="34%" r="70%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#e2be6e"/><stop offset=".8" stop-color="#8a6a2c"/><stop offset="1" stop-color="#4a3714"/></radialGradient>
      <radialGradient id="coreGlow"><stop offset="0" stop-color="#f4dc9c" stop-opacity=".45"/><stop offset="1" stop-color="#f4dc9c" stop-opacity="0"/></radialGradient>`;
    const colors = Object.keys(TOPIC_COLOR);
    for (const [i, topic] of colors.entries()) {
      const light = svg('radialGradient', {id:'atlas-light-' + i,cx:'34%',cy:'26%',r:'78%'});
      for (const [offset,color] of [['0%','#fff9e5'],['28%',TOPIC_COLOR[topic]],['80%','#283237'],['100%',TOPIC_COLOR[topic]]]) {
        light.append(svg('stop', {offset, 'stop-color':color}));
      }
      const glow = svg('radialGradient', {id:'atlas-halo-' + i});
      for (const [offset,alpha] of [['0%',.9],['38%',.44],['72%',.12],['100%',0]]) {
        glow.append(svg('stop',{offset,'stop-color':TOPIC_COLOR[topic],'stop-opacity':alpha}));
      }
      defs.append(light, glow);
    }
    this.world = svg('g', { id: 'world' });
    this.overlay = svg('g', { id: 'overlay' });
    const P = id => (id === 'core' ? this.core : this.nodes.get(id));

    for (const e of this.edges) {
      const a = P(e.from), b = P(e.to);
      // 类别—关键词用轻微弯曲的二次曲线，核—类别用直线
      const mx = (a.x + b.x) / 2 + (b.y - a.y) * .12, my = (a.y + b.y) / 2 - (b.x - a.x) * .12;
      const d = e.core ? `M${a.x},${a.y}L${b.x},${b.y}` : `M${a.x},${a.y}Q${mx},${my} ${b.x},${b.y}`;
      e.el = svg('path', { d, class: 'edge' + (e.core ? ' core' : ''), 'data-id': e.id });
      e.el.style.strokeWidth = e.core ? .8 + Math.min(2, Math.sqrt(e.ids.length) * .23) : .8;
      this.world.append(e.el);
    }
    const coreG = svg('g', { class: 'core-g' });
    coreG.append(svg('circle', { cx: this.core.x, cy: this.core.y, r: 70, fill: 'url(#coreGlow)' }),
      svg('circle', { class: 'orb', cx: this.core.x, cy: this.core.y, r: 24 }),
      svg('image', {href:'assets/atlas-core.webp', x:this.core.x-24,y:this.core.y-24,width:48,height:48, 'aria-hidden':'true'}));
    const ct = svg('text', { x: this.core.x, y: this.core.y + 44 });
    ct.textContent = '华工新闻';
    coreG.append(ct);
    this.world.append(coreG);

    // 先放类别与多篇关键词（常显），再放单篇关键词（悬停才显示）
    const order = [...this.nodes.values()].sort((a, b) => (b.kind === 'topic') - (a.kind === 'topic') || b.ids.length - a.ids.length);
    for (const n of order) {
      const r = n.kind === 'topic' ? 9 : 3 + Math.min(5, n.ids.length * 1.3);
      const g = svg('g', { class: `node ${n.kind}${n.ids.length < 2 && n.kind === 'kw' ? ' single' : ''}`, tabindex: 0, role: 'button' });
      g.style.setProperty('--c', TOPIC_COLOR[n.topic]);
      g.style.setProperty('--halo', 'url(#atlas-halo-' + colors.indexOf(n.topic) + ')');
      g.style.setProperty('--bead', 'url(#atlas-light-' + colors.indexOf(n.topic) + ')');
      g.append(svg('circle', { class: 'halo', cx: n.x, cy: n.y, r: r * 3 }), svg('circle', { class: 'ring', cx: n.x, cy: n.y, r: r + 5 }),
        svg('circle', { class: 'dot', cx: n.x, cy: n.y, r }));
      if (n.kind === 'topic') g.prepend(svg('circle', {class:'hit-area', cx:n.x, cy:n.y, r:22, fill:'transparent'}));
      const t = svg('text', { class: 'lbl' });
      t.textContent = n.label;
      g.append(t);
      const s = svg('text', { class: 'sub', y: n.kind === 'topic' ? 15 : 13 });
      s.textContent = n.kind === 'topic' && this.W >= 760 ? `${n.sub} · ${n.ids.length}` : `${n.ids.length} 篇`;
      g.append(' ', s);
      g.setAttribute('aria-label', n.label + ' ' + s.textContent + (s.textContent.endsWith('篇') ? '报道' : ' 篇报道'));
      g.addEventListener('click', () => this.focus(n.id));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.focus(n.id); } });
      n.radius = r;
      n.el = g;
      this.world.append(g);
    }
    // Give the four primary topic controls the front hit plane on compact displays.
    this.world.append(...this.world.querySelectorAll(".node.topic"));
    this.svg.replaceChildren(defs, this.world, this.overlay);
    this.layoutLabels(order);
    this.litIds = new Set();
    this.light(lit);
    this.match(this.matchIds || null);
  }

  // Measure the two text lines together. A clickable label must never cover
  // a different star, including at laptop heights and tablet breakpoints.
  layoutLabels(order) {
    const compact = this.compact = matchMedia('(max-width:760px)').matches;
    this.zoom = dockScale(compact);
    const taken = [{x:this.core.x - 35, y:this.core.y - 30, w:70, h:80}];
    const metrics = order.map(n => {
      const texts = [...n.el.querySelectorAll('text')];
      const [main, sub] = texts.map(t => t.getBBox());
      return {n, texts, w:Math.max(main.width, sub.width), h:sub.y + sub.height - main.y, top:main.y};
    });
    for (const {n, texts, w, h, top} of metrics) {
      const topic = n.kind === 'topic', dx = n.x - this.core.x, dy = n.y - this.core.y;
      if (compact && topic) {
        // A shared baseline keeps each pair readable on narrow screens.
        texts.forEach((t, i) => {
          t.setAttribute('text-anchor', 'middle');
          t.setAttribute('x', n.x);
          t.setAttribute('y', n.y + (dy < 0 ? -30 : 26) + i * 15);
        });
        continue;
      }
      const gap = n.radius + 8;
      const side = Math.sign(dx) || 1, up = Math.sign(dy) || 1;
      const box = (sx, sy, shift = 0) => ({
        x:n.x + sx * (gap + w / 2) - w / 2 + (sx ? 0 : shift * w),
        y:n.y + sy * (gap + h / 2) - h / 2 + (sy ? 0 : shift * h), w, h,
        anchor:sx === 0 ? 'middle' : sx > 0 ? 'start' : 'end',
      });
      const candidates = [box(side, 0), box(0, up)];
      if (compact || Math.abs(dy) > Math.abs(dx) * 2) candidates.reverse();
      for (const d of [.42, -.42]) candidates.push(box(side, 0, d), box(0, up, d));
      candidates.push(box(0, -up), box(-side, 0), box(side, up), box(side, -up));
      const free = b => b.x >= 4 && b.x + w <= this.W - 4 && b.y >= 4 && b.y + h <= this.H - 4
        && !order.some(o => o !== n && Math.hypot(Math.max(b.x-o.x, o.x-b.x-w, 0),
            Math.max(b.y-o.y, o.y-b.y-h, 0)) < o.radius + 6)
        && !taken.some(p => b.x < p.x + p.w + 5 && b.x + w + 5 > p.x && b.y < p.y + p.h + 4 && b.y + h + 4 > p.y);
      const fit = candidates.find(free);
      const b = fit || candidates.find(c => c.x >= 4 && c.x + w <= this.W - 4 && c.y >= 4 && c.y + h <= this.H - 4) || candidates[0];
      if (!fit && !topic) n.el.classList.add('on-demand');
      if (topic || (fit && !compact && n.ids.length > 1)) taken.push(b);
      const x = b.x + (b.anchor === 'middle' ? w / 2 : b.anchor === 'end' ? w : 0);
      texts.forEach((t, i) => {
        t.setAttribute('text-anchor', b.anchor);
        t.setAttribute('x', x);
        t.setAttribute('y', b.y - top + i * (topic ? 15 : 13));
      });
    }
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

  // Both directions project the original node. Its bead, halo and surface
  // shading stay on the same element while the camera reframes the sky.
  fly(progress) {
    this.flight = progress;
    const n = this.sel;
    const point = projectStar(progress * FLIGHT_MS, n, {x:this.W * .49, y:this.H * .45}, this.anchorPt, this.compact);
    this.projection = point;
    const {x, y, scale} = point;
    this.camera(n.x + (this.W / 2 - x) / scale, n.y + (this.H / 2 - y) / scale, scale);
    this.anchor.setAttribute('transform', `translate(${x},${y})`);
    this.anchor.style.opacity = point.label;
    const ringScale = scale / this.zoom * (n.kind === 'kw' ? .82 : 1);
    // Pull the caption away from the magnified lens. Fit long keywords
    // to the remaining space on compact screens throughout the approach.
    const dr = (scale - this.zoom) * n.radius;
    if (this.compact) {
      const dx = 44 + dr;
      const fit = Math.min(1, Math.max(0, (this.W - x - dx - 8) / this.captionWidth));
      this.caption.setAttribute('transform', `translate(${dx},0) scale(${fit})`);
    } else {
      this.caption.firstChild.setAttribute('y', -58 - dr * 1.8);
      this.caption.lastChild.setAttribute('y', 64 + dr * 1.8);
    }
    this.orbit.setAttribute('transform', `rotate(${-104+progress*156}) scale(${ringScale})`);
    this.svg.classList.toggle('locked', !this.busy && progress * FLIGHT_MS <= LOCK_MS);
  }

  async focus(nodeId, resumeId = null) {
    if (this.level !== 'overview') {
      // A second tap during ignition still lands on the untransformed map.
      if (!this.svg.classList.contains('locked') || nodeId === this.sel.id) return;
      this.reset();
    }
    ++this.epoch;
    const n = this.sel = this.nodes.get(nodeId);
    this.level = 'focus';
    const compact = this.compact;
    this.anchorPt = compact ? {x:this.W * .18, y:Math.max(96,this.H * .25)} : {x:this.W * .22, y:this.H * .5};
    this.stage.style.setProperty('--topic-light', TOPIC_COLOR[n.topic]);
    this.stage.style.setProperty('--list-top', (this.anchorPt.y + 64) + 'px');
    this.stage.classList.add('focused');
    const path = n.kind === 'topic' ? ['core', n.id] : ['core', 't:' + n.topic, n.id];
    for (let i = 1; i < path.length; i++) {
      this.edges.find(e => e.from === path[i - 1] && e.to === path[i])?.el.classList.add('on');
    }
    n.el.classList.add('sel');
    // Keep the short diffraction cross in world space, centred on the actual
    // selected bead. It must leave with that bead on escape or re-selection.
    const burst=svg('g', {class:'star-burst',transform:`translate(${n.x},${n.y})`,
      'aria-hidden':'true','pointer-events':'none'});
    burst.append(svg('circle',{r:n.radius+1,class:'star-wave'}),
      svg('path',{class:'star-flare',d:'M-31 0 -2 -1 0 -18 2 -1 31 0 2 1 0 18 -2 1 Z'}));
    n.el.append(burst);
    this.nodes.forEach(node => node.el.setAttribute('tabindex', '-1'));
    this.svg.classList.add('dim');
    this.anchor = svg('g', {class:'anchor', 'aria-hidden':'true'});
    const title = svg('text', {x:0, y:0});
    const meta = svg('text', {class:'meta', x:0, y:22});
    title.textContent = n.label;
    meta.textContent = n.ids.length + ' 篇报道';
    const dial = compact ? 34 : 46;
    const corona = svg('circle', {class:'stellar-corona',r:dial - 6});
    // Three arcs stay concentric with the bead, including during the reverse
    // flight. Only the angular accents move relative to its projected centre.
    const orbit = svg('g', {class:'focus-orbit'});
    orbit.append(corona,
      svg('circle', {class:'orbit-track', r:dial, pathLength:360, 'stroke-dasharray':'42 9 2 44 61 25 6 52 88 31'}),
      svg('circle', {class:'orbit-ticks', r:dial - 1, pathLength:360, 'stroke-dasharray':'.75 4.25'}),
      svg('circle', {class:'orbit-pin', cx:dial, cy:0, r:1.8}));
    this.orbit = orbit;
    this.caption = svg('g', {class:'caption'});
    this.caption.append(title, meta);
    this.anchor.append(orbit, this.caption);
    this.overlay.append(this.anchor);
    const maxLabel = compact ? this.W - this.anchorPt.x - 56 : this.anchorPt.x * 1.85;
    if (title.getComputedTextLength() > maxLabel) {
      title.setAttribute('textLength',maxLabel);
      title.setAttribute('lengthAdjust','spacingAndGlyphs');
    }
    this.captionWidth = Math.max(title.getComputedTextLength(),meta.getComputedTextLength());
    this.crumb();
    this.fly(resumeId ? 1 : 0);
    await this.fanOut(n, 0, !resumeId, resumeId);
  }

  // Paths end at the actual card edges. On a phone they curve down beside
  // the text column; on a wide screen they fan out horizontally.
  async fanOut(n, page = 0, entering = false, resumeId = null) {
    if (this.level === 'article') this.closeArticle();
    const generation = ++this.fanGeneration;
    const allArts = n.ids.map(id => this.byId.get(id)).filter(Boolean)
      .sort((a, b) => String(b.publication_date || '').localeCompare(String(a.publication_date || '')));
    const compact = this.compact;
    const pageSize = compact ? 4 : Math.max(3, Math.min(7, Math.floor((this.H - 130) / 82)));
    if (resumeId) page = Math.max(0,Math.floor(allArts.findIndex(a => a.article_id === resumeId) / pageSize));
    const offset = page * pageSize;
    const arts = allArts.slice(offset, offset + pageSize);
    const gap = Math.min(86, (this.H - 130) / pageSize);
    const x0 = Math.round(this.W * .47);
    const readerX = Math.round(this.W * .31);
    const pivot = this.anchorPt.x + n.radius * this.zoom;
    this.fan.style.setProperty('--reader-slide', (readerX - x0) + 'px');
    this.fan.style.setProperty('--reader-x', readerX + 'px');
    this.fan.style.setProperty('--pivot', pivot + 'px');
    this.fan.style.setProperty('--branch-scale', (readerX - pivot - 2) / (x0 - pivot - 2));
    this.fan.replaceChildren();
    const branches = svg('svg', {class:'branches', 'aria-hidden':'true'});
    this.fan.append(branches);
    this.chips = arts.map((a, i) => {
      const y = this.anchorPt.y + (i - (arts.length - 1) / 2) * gap;
      const chip = h('button', {class:'chip-a', inert:true, 'aria-pressed':'false',
        style:`left:${x0}px;top:${y}px`, onclick:() => this.openArticle(a.article_id)},
        h('span', {class:'m'}, a.publication_date || '日期缺失'), h('span', {class:'t', lang:'en'}, a.title));
      chip.dataset.id = a.article_id;
      this.fan.append(chip);
      return chip;
    });
    if (allArts.length > pageSize) {
      const y = this.anchorPt.y + (arts.length - 1) * gap / 2 + gap / 2;
      this.fan.append(h('div', {class:'fan-more fan-pager', style:compact ? '' : `left:${x0}px;top:${y}px`},
        h('button', {type:'button',disabled:page === 0,onclick:() => this.fanOut(n,page - 1)}, '上一页'),
        h('span', {'aria-live':'polite'}, `${offset + 1}–${offset + arts.length} / ${allArts.length} 篇`),
        h('button', {type:'button',disabled:offset + arts.length >= allArts.length,onclick:() => this.fanOut(n,page + 1)}, '下一页')));
    }
    // The terminal never moves. Only the origin follows the camera.
    const rays = [];
    const rest = {...this.anchorPt, radius:n.radius * this.zoom};
    const wire = (path, chip, junction = 0) => {
      const d = path(rest);
      const line = svg('path',{d,class:'fanpath',pathLength:1,'stroke-dasharray':'1 1','stroke-dashoffset':1});
      const tail = svg('path',{d,class:'ray-tail',pathLength:1,opacity:0});
      const tip = svg('path',{d,class:'ray-tip',pathLength:1,opacity:0});
      // A thin afterglow between the travelling head and its tail.
      const core=svg('path',{d,class:'ray-core',pathLength:1,opacity:0});
      branches.append(line, tail, core, tip);
      const ray = {line, tail, tip, core, chip, junction, path, length:line.getTotalLength()};
      rays.push(ray);
      return ray;
    };
    const {y} = this.anchorPt;
    const rail = 16, bend = 14;
    const bounds = branches.getBoundingClientRect();
    const contacts = this.chips.map(chip => {
      const rect = chip.getBoundingClientRect();
      return {endX:rect.left - bounds.left - 2, endY:rect.top - bounds.top + rect.height / 2};
    });
    const bottom = contacts.at(-1).endY - bend;
    const trunk = compact && wire(p => `M${p.x},${p.y + p.radius} C${p.x},${p.y + 49} ${rail},${y + 38} ${rail},${y + 64} V${bottom}`);
    this.fanPaths = this.chips.map((chip, i) => {
      const {endX, endY} = contacts[i];
      if (compact) {
        const j = endY - bend;
        return wire(() => `M${rail},${j} Q${rail},${endY} ${endX},${endY}`,chip,trunk.length - (bottom - j)).line;
      }
      return wire(({x,y,radius}) => `M${x + radius},${y} C${x + (endX-x)*.53},${y} ${endX - (endX-x)*.38},${endY} ${endX},${endY}`,chip).line;
    });
    // Indicate the precise route for pointer or keyboard exploration.
    this.chips.forEach((chip, i) => {
      const preview = () => {
        this.fanPaths.forEach((path, j) => path.classList.toggle('traced', i === j));
      };
      const clear = () => this.fanPaths[i]?.classList.remove('traced');
      chip.addEventListener('pointerenter', preview);
      chip.addEventListener('pointerleave', clear);
      chip.addEventListener('focus', () => { if (chip.matches(':focus-visible')) preview(); });
      chip.addEventListener('blur', clear);
    });
    const plan = lightPlan(rays,compact);
    const launch = entering ? launchTime(compact) : 0;
    let moving = entering;
    const duration = launch + Math.max(...plan.map(p => p.start + p.travel)) + 125;
    const pager = this.fan.querySelector('.fan-pager');
    if (pager) pager.hidden = true;
    branches.style.visibility = 'hidden';
    const render = fraction => {
      if (generation !== this.fanGeneration) return;
      const ms = fraction * duration;
      if (entering && this.flight < 1) this.fly(Math.min(1, ms / FLIGHT_MS));
      if (ms < launch) return;
      if (moving) {
        for (const ray of compact ? [trunk] : rays) {
          const d = ray.path(this.projection);
          for (const path of [ray.line,ray.tail,ray.tip,ray.core]) path.setAttribute('d',d);
        }
        moving = this.flight < 1;
      }
      branches.style.visibility = '';
      rays.forEach(({line,tail,tip,core,chip,length}, i) => {
        const {start, travel} = plan[i];
        const elapsed = ms - launch - start;
        if (elapsed < 0) return;
        const state = pulse(elapsed, travel, length);
        line.setAttribute('stroke-dashoffset', 1 - state.distance);
        for (const [path,visible] of [[tail,state.tail],[core,Math.min(state.distance,12/length)],[tip,state.tip]]) {
          path.setAttribute('stroke-dasharray', visible + ' 2');
          path.setAttribute('stroke-dashoffset', visible - state.distance);
          path.setAttribute('opacity', state.opacity);
        }
        if (state.arrived && chip?.inert) {
          chip.classList.add('in');
          chip.inert = false;
        }
      });
      if (fraction === 1 && pager) pager.hidden = false;
    };
    await tween(resumeId ? 0 : duration, render, t => t);
    if (generation === this.fanGeneration && this.level === 'focus' &&
        !this.chips.includes(document.activeElement) &&
        (this.stage.contains(document.activeElement) || document.activeElement === document.body))
      (this.chips.find(c => c.dataset.id === resumeId) || this.chips[0])?.focus({preventScroll:true});
  }

  /**
   * 选中一篇报道：抽屉滑入，路径延伸到抽屉中的当前原句。
   * @param {string} id article_id
   */
  openArticle(id) {
    this.rememberPassage();
    this.level = 'article';
    this.curArticle = id;
    this.fan.classList.add('picked');
    this.link.replaceChildren();
    this.linkStart = performance.now();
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
    this.drawer.open(id, { terms, evidence, focus:this.reading.get(id), note: this.sel.kind === 'kw' ? null : 'browse' });
    this.crumb();
    // 抽屉滑入后再画连接线，并在滑入过程中跟随
    const follow = () => {
      this.drawLink();
      if (motionOK() && performance.now() - this.linkStart < 810 && this.level === 'article')
        this.linkFrame = requestAnimationFrame(follow);
    };
    cancelAnimationFrame(this.linkFrame);
    this.linkFrame = requestAnimationFrame(follow);
  }

  /** 画“报道卡片 → 抽屉焦点原句”的连接线（视口坐标）。 */
  drawLink() {
    if (this.level !== 'article' || innerWidth <= 900) { this.link.replaceChildren(); return; }
    const chip = this.chips.find(c => c.dataset.id === this.curArticle);
    const r = this.drawer.focusRect();
    if (!chip || !r) return;
    const c = chip.getBoundingClientRect();
    const x1 = c.right, y1 = c.top + c.height / 2, x2 = r.left - 4, y2 = r.top + r.height / 2;
    if (x2-x1<20 || Math.min(y1,y2)<0 || Math.max(y1,y2)>innerHeight) { this.link.replaceChildren(); return; }
    // Re-use the path as both columns move. Replacing it on each frame
    // restarted the dash and let the reader open before the pulse arrived.
    if (!this.link.childElementCount) {
      this.link.append(svg('path', {pathLength:1,'stroke-dasharray':'1 1'}),
        svg('circle', {r:3.2}));
    }
    const [wire,spark] = this.link.children;
    const mx = (x1 + x2) / 2;
    wire.setAttribute('d', `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`);
    const elapsed = performance.now() - this.linkStart;
    const phase = motionOK() ? Math.min(1, Math.max(0, (elapsed-185)/380)) : 1;
    wire.setAttribute('stroke-dashoffset',1-phase);
    const tip = phase===1 ? {x:x2,y:y2} : wire.getPointAtLength(wire.getTotalLength()*phase);
    spark.setAttribute('cx',tip.x);
    spark.setAttribute('cy',tip.y);
    spark.setAttribute('opacity',phase ? 1 : 0);
  }

  rememberPassage() {
    const pid = this.drawer.passageId();
    if (this.level === 'article' && pid) this.reading.set(this.curArticle, pid);
  }

  /** 关闭报道（回到扇出层）。 */
  closeArticle() {
    if (this.level !== 'article') return;
    this.rememberPassage();
    this.level = 'focus';
    const origin = this.chips.find(chip => chip.dataset.id === this.curArticle);
    this.curArticle = null;
    this.drawer.close();
    this.link.replaceChildren();
    this.fan.classList.remove('picked');
    this.chips.forEach((c, i) => { c.setAttribute('aria-pressed', 'false'); this.fanPaths[i]?.classList.remove('on', 'off'); });
    this.crumb();
    origin?.focus({ preventScroll: true });
  }

  /** 从焦点返回全景：卡片收起，锚点回到中心，镜头沿原路退回。 */
  async back() {
    if (this.busy || this.level === 'overview') return;
    this.closeArticle();
    const epoch = ++this.epoch;
    this.fanGeneration++;
    this.svg.classList.remove('locked');
    this.busy = true;
    const start = this.flight;
    this.fan.classList.add('receding');
    this.fan.inert = true;
    await tween(600 * start, p => { if (epoch === this.epoch) this.fly(start * (1 - p)); });
    if (epoch !== this.epoch) return;
    const nodeEl = this.sel.el;
    this.reset();
    this.busy = false;
    nodeEl.focus({ preventScroll: true });
  }

  /** 立即复位到全景（无动画），供重绘与切换节点使用。 */
  reset() {
    this.rememberPassage();
    this.curArticle = null;
    this.epoch++;
    this.fanGeneration++;
    this.busy = false;
    this.drawer.close();
    this.link.replaceChildren();
    this.fan.replaceChildren();
    this.fan.classList.remove('picked', 'receding');
    this.fan.inert = false;
    this.sel?.el?.querySelector('.star-burst')?.remove();
    this.anchor?.remove();
    this.overlay?.replaceChildren();
    this.svg.classList.remove('dim', 'locked');
    this.edges?.forEach(e => e.el.classList.remove('on'));
    this.nodes?.forEach(n => { n.el.classList.remove('sel'); n.el.setAttribute('tabindex','0'); });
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
      items.push(h('span', {}, '›'), h('button', { onclick: () => { this.reset(); this.focus('t:' + n.topic); } }, n.topic));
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
    let inView = false;
    let frame = 0;
    const draw = t => {
      frame = 0;
      if (!inView || document.hidden) return;
      this.frame(t);
      if (motionOK()) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      cancelAnimationFrame(frame);
      frame = inView && !document.hidden ? requestAnimationFrame(draw) : 0;
    };
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; wake(); });
    observer.observe(stage);
    document.addEventListener('visibilitychange', wake);
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', wake);
    document.querySelector('#motionToggle').addEventListener('change', wake);
    new ResizeObserver(wake).observe(stage);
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
