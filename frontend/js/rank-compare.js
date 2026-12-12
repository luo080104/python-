import { lightRoute } from './collection-motion.js';
// 按文章 ID 合并两份榜单。名次相同共用一格，单边入榜的文章保留未入榜标记。
import { h, svg, motionOK } from './util.js';
import * as api from './api.js';

export function compareRanks(bm25, tfidf) {
  const rows = new Map();
  for (const [method, list] of Object.entries({bm25, tfidf})) {
    for (const result of list.slice(0, 8)) {
      const id = result.article_id;
      if (!rows.has(id)) rows.set(id, {result});
      rows.get(id)[method] = result.rank;
    }
  }
  return [...rows.values()];
}

export class RankCompare {
  constructor(ctx) {
    this.ctx = ctx;
    this.output = h('div', {class:'compare-list'});
    this.el = h('details', {class:'rank-compare', ontoggle:() => this.refresh()},
      h('summary', {}, '对照 BM25 与 TF-IDF 的前八名'), this.output);
  }

  set(current) {
    this.current = current;
    this.refresh();
  }

  refresh() {
    clearTimeout(this.timer);
    if (!this.el.open) return;
    this.output.textContent = '正在核对两份榜单…';
    if (this.current) this.timer = setTimeout(() => this.load(this.current), 150);
  }

  async load(current) {
    const {q, method, title_weight, rows} = current;
    const other = method === 'bm25' ? 'tfidf' : 'bm25';
    try {
      const res = await api.search({q, method:other, title_weight, top_k:8});
      if (this.current !== current || !this.el.open) return;
      const merged = method === 'bm25' ? compareRanks(rows, res.results) : compareRanks(res.results, rows);
      const common = merged.filter(r => r.bm25 && r.tfidf);
      const moved = common.filter(r => r.bm25 !== r.tfidf);
      const body = h('div');
      const switcher = h('button',{class:'rank-switch',type:'button',onclick:()=>{
        this.lines = !this.lines;
        draw();
      }});
      const draw = () => {
        switcher.textContent = this.lines?'逐篇查看':'查看连线';
        if (this.lines) body.replaceChildren(this.diagram(merged));
        else body.replaceChildren(
          h('p', {class:'compare-key'}, h('b', {}, '● BM25'), '　', h('b', {}, '◆ TF-IDF'), '　双色为同名次，单点为仅一侧入榜。点击标题核对原句。'),
          ...merged.map(row => this.row(row)));
      };
      if (merged.length) draw();
      this.output.replaceChildren(
        merged.length ? switcher : '', h('strong',{class:'rank-question'},q),
        h('p', {role:'status'}, '标题权重 ' + Math.round(title_weight*100) +
          '% · 共同入榜 ' + common.length + ' 篇，名次不同 ' + moved.length + ' 篇'),
        merged.length?body:'当前问题没有命中的报道。');
    } catch {
      if (this.current === current) this.output.textContent = '暂时无法对照，收起后可重试。';
    } finally {
      if (this.current === current && this.jump) {
        this.jump = false;
        const summary = this.el.querySelector('summary');
        if (document.activeElement === summary) summary.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});
      }
    }
  }

  diagram(merged) {
    const chart = h('div',{class:'dual-ranks'});
    const n = Math.max(...merged.flatMap(r=>[r.bm25||0,r.tfidf||0]));
    const wire = svg('svg',{viewBox:'0 0 200 '+n*60,preserveAspectRatio:'none','aria-hidden':'true'});
    const colors=['#8edfc3','#e1bb8d','#c2bbf0','#f3e6ab','#e79184','#89c5e4','#ddd2c7','#a2d38d'];
    let stop;
    const reset = () => {
      stop?.();
      report.textContent='同一篇报道';
      chart.querySelectorAll('.dimmed').forEach(el=>el.classList.remove('dimmed'));
    };
    const select = (id,source) => {
      stop?.();
      const group=[...wire.children].find(g=>g.dataset.key===id);
      const pair=[...chart.querySelectorAll('button')].filter(b=>b.dataset.key===id);
      report.textContent=pair.map(b=>b.querySelector('b').textContent).join(' → ');
      if (!group) report.textContent='仅单侧入榜';
      stop=lightRoute(group,source===pair[1],pair.find(b=>b!==source));
      for (const el of chart.querySelectorAll('[data-key]')) el.classList.toggle('dimmed',el.dataset.key!==id);
    };
    chart.append(h('div',{class:'wire'},wire));
    for (const {result:r,bm25:a,tfidf:b} of merged) {
      const id=r.article_id;
      const color=colors[(a||b)-1];
      const title=api.article(id).title;
      if (a && b) {
        const y1=a*60-30,y2=b*60-30;
        const g=svg('g',{'data-key':id,fill:color});
        g.append(svg('path',{d:'M5 '+y1+' C90 '+y1+' 110 '+y2+' 195 '+y2,stroke:color,fill:'none','stroke-width':2,pathLength:1}),
          svg('circle',{cx:5,cy:y1,r:4}),svg('circle',{cx:195,cy:y2,r:4}));
        wire.append(g);
      }
      for (const [number,column,method] of [[a,1,'BM25'],[b,3,'TF-IDF']]) {
        if (!number) continue;
        const other=column===1?b:a;
        const item=h('button',{type:'button',dataset:{key:id},title,
          style:'grid-column:'+column+';grid-row:'+number+';--spot:'+color,
          'aria-description':method+' 第 '+number+' 名，另一种方法'+(other?'第 '+other+' 名':'未进前八'),
          onpointerenter:()=>select(id,item),onpointerleave:reset,onfocus:()=>select(id,item),onblur:reset,
          onclick:()=>this.ctx.openArticle(id,{terms:r.hit,evidence:r.evidence,focus:r.best,excerpt:r.excerpt})
        },h('b',{},String(number).padStart(2,'0')),h('span',{lang:'en'},title));
        chart.append(item);
      }
    }
    chart.style.setProperty('--count',n);
    const matches=merged.filter(row=>row.bm25 && row.tfidf)
      .sort((a,b)=>Math.abs(b.tfidf-b.bm25)-Math.abs(a.tfidf-a.bm25));
    let turn=0;
    const report=h('span',{'aria-live':'polite'},'同一篇报道');
    const trace=h('button',{type:'button',class:'trace-pair',onclick:()=>{
      const row=matches[turn++ % matches.length];
      const id=row.result.article_id;
      const source=[...chart.querySelectorAll('button')].find(el=>el.dataset.key===id);
      select(id,source);
      report.textContent=row.bm25+' → '+row.tfidf;
      trace.textContent='追踪下一篇';
    },onblur:reset},'追踪名次');
    return h('div',{},h('div',{class:'dual-legend'},h('b',{},'BM25'),
      h('div',{class:'route-controls'},report,matches.length>0 && trace),h('b',{},'TF-IDF')),chart);
  }

  row({result:r, bm25:a, tfidf:b}) {
    const lo = Math.min(a || b, b || a);
    const hi = Math.max(a || b, b || a);
    const title = api.article(r.article_id).title;
    const describe = n => n ? '第 ' + n + ' 名' : '未入前八';
    return h('button', {
      type:'button', class:'compare-row', dataset:{id:r.article_id},
      'aria-description':'BM25 ' + describe(a) + '，TF-IDF ' + describe(b),
      onclick:() => this.ctx.openArticle(r.article_id, { terms:r.hit, evidence:r.evidence, focus:r.best, excerpt:r.excerpt }),
    }, h('span', {}, title),
    h('span', {class:'rank-track', 'aria-hidden':'true'},
      h('i', {style:'grid-column:' + lo + '/' + (hi+1)}),
      a && h('b', {class:a===b?'both':'bm', style:'grid-column:'+a}, String(a)),
      b && a!==b && h('b', {class:'tf', style:'grid-column:'+b}, String(b))));
  }
}
