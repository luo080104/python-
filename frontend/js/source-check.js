import { h, motionOK } from './util.js';
import * as api from './api.js';

function reveal(el) {
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'start',behavior:motionOK() ? 'smooth' : 'instant'});
}

// Prefer the captured HTML for comparison. Never insert markup from a news page into the DOM.
export function sourceCheck(articles, openArticle) {
  let revision = 0;
  const field = h('input', {type:'search', placeholder:'输入标题、正文、分类或日期', 'aria-label':'筛选要核对的报道'});
  const count = h('span', {role:'status'});
  const select = h('select', {class:'raw-select', 'aria-label':'选择报道'});
  const out = h('div', {class:'raw-diff-out', 'aria-live':'polite'});
  const load = h('button', {type:'button', class:'secondary', onclick:()=>read()}, '加载对照');
  const box = h('details', {class:'raw-details panel'},
    h('summary', {}, '逐篇核对原文与清洗结果'),
    h('div', {class:'source-filter'}, field, count),
    h('div', {class:'raw-controls'}, select, load), out);

  function filter() {
    ++revision;
    const words = field.value.toLowerCase().trim().split(/\s+/);
    const hits = articles.filter(a => {
      const text = [a.title,a.publication_date,a.topic,a.article_id,...a.passages.map(p=>p.text)].join(' ').toLowerCase();
      return words.every(word => text.includes(word));
    });
    select.replaceChildren(...hits.map(a => h('option',{value:a.article_id},
      (a.publication_date || '无日期') + ' · ' + a.title)));
    count.textContent = hits.length + ' / ' + articles.length + ' 篇';
    select.disabled = load.disabled = !hits.length;
    out.replaceChildren(hits.length ? '' : h('p',{}, '没有找到这篇报道。 ',
      h('button',{type:'button',onclick:()=>{ field.value=''; filter(); field.focus(); }},'清除筛选')));
  }

  async function read(pid) {
    const request = ++revision;
    const id = select.value;
    const a = api.article(id);
    if (!a) return;
    load.disabled = true;
    out.textContent = '正在读取原文快照…';
    try {
      const d = await api.fetchRawArticle(id);
      if (revision !== request || !box.isConnected) return;
      const comparison = d.cleaner_comparison;
      const paragraphs = d.passages.map((p,i) =>
        h('li', {class:p.passage_id === pid ? 'source-focus' : ''},
          h('button', {type:'button', class:'raw-pid', title:p.passage_id,
            onclick:() => openArticle(id,{note:'browse',focus:p.passage_id})}, '第 ' + (i+1) + ' 段 · 阅读上下文 ↗'),
          h('p',{lang:'en'},p.text)));
      out.replaceChildren(
        h('h4', {lang:'en'}, d.title),
        h('p', {class:'source-meta'}, (d.date_source === 'list_meta' ? '列表发布日期 ' : '发布日期 ') +
          (d.publication_date || '缺失') + '　·　' + paragraphs.length + ' 段',
          a.source_url && h('a',{href:a.source_url,target:'_blank',rel:'noopener'},'打开官网原文 ↗')),
        h('div', { class:'raw-cols' },
          h('div', {}, h('strong', {}, '原网页源码 · 节选'),
            h('pre', {class:'raw-pre',tabindex:0},d.raw_html_excerpt || '这篇报道没有保存网页源码。')),
          h('div', {}, h('strong', {}, '清洗后的正文'),
            h('ol', {class:'raw-paras'}, paragraphs))),
        h('details', {class:'source-method'},
          h('summary',{}, '查看提取方式与来源编号'),
          h('p',{},id + ' · ' + d.parser_version,
            d.raw_html_length && ' · 网页共 ' + d.raw_html_length + ' 字符，节选起点 ' + (d.raw_html_start || 0)),
          comparison && h('p',{class:'cleaning-result'},
            'BeautifulSoup 提取 ' + comparison.bs4.paragraphs + ' 段，' + comparison.bs4.footer_leak_lines + ' 段命中页脚规则。 ',
            'Trafilatura 提取 ' + comparison.trafilatura.lines + ' 行，' + comparison.trafilatura.footer_leak_lines + ' 行命中页脚规则。')));
      const active = out.querySelector('.source-focus button');
      if (active && box.open && box.offsetWidth) {
        active.focus({preventScroll:true});
        active.scrollIntoView({block:'center',behavior:motionOK()?'smooth':'instant'});
      }
    } catch {
      if (revision !== request) return;
      out.replaceChildren(h('p',{role:'alert'},'原网页快照未能载入，仍可阅读已保存的正文。 ',
        h('button',{type:'button',onclick:()=>read(pid)},'重试'), '　',
        h('button',{type:'button',onclick:()=>openArticle(id,{note:'browse',focus:pid})},'阅读正文')));
    } finally {
      if (revision === request) load.disabled = false;
    }
  }
  field.addEventListener('input', filter);
  field.addEventListener('keydown',e=>{if(e.key==='Enter' && !e.isComposing && select.value) read();});
  select.addEventListener('change',()=>read());
  filter();
  return {box, open(id, pid) {
    box.open = true;
    if (!id) { reveal(field); return; }
    field.value = '';
    filter();
    select.value = id;
    box.querySelector('summary').focus({preventScroll:true});
    box.scrollIntoView({block:'start',behavior:'instant'});
    read(pid);
  }};
}
