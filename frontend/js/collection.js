import { intaglio } from './scene-studies.js';
import { readIn, cascade, cardPositions, deal } from './collection-motion.js';
import { sunrise } from './sunrise.js';
import { bindPaper } from './paper-turn.js';
// Reading, monthly issue and catalogue share the loaded corpus and the native reader.
import { $, h, motionOK } from './util.js';
import { showDispatch } from './edition.js';
import { articles, readOnly } from './api.js';
import { Reader } from './reader.js';
import { saved } from './bookmarks.js';
import { campus, engraving } from '../studio/art.js';

const topics = ['科研进展','国际合作','人才培养','校园活动'];
const newest = (a,b) => (b.publication_date || '').localeCompare(a.publication_date || '');
const pad = n => String(n).padStart(2,'0');
const button = (label, onclick, attrs={}) => h('button',{type:'button',onclick,...attrs},label);

function titleRow(article, open) {
  const date = article.publication_date?.slice(5).replace('-','.') || '—';
  return h('button',{class:'folio-row', type:'button',onclick:()=>open(article.article_id)},
    h('small',{},date),h('span',{lang:'en'},article.title),h('i',{'aria-hidden':'true'},'↗'));
}

const room = $('room');
const exit = room.querySelector('.room-bar button');
const reader = new Reader($('roomReader'));
let previous;
exit.onclick = () => room.close();
room.onclose = () => {
  if (previous) previous.showPin(saved(previous.focusBox.dataset.pid, previous.currentExcerpt));
  previous = null;
};
room.addEventListener('keydown', e => {
  if (e.key==='ArrowRight' || e.key==='ArrowLeft') {
    e.preventDefault();
    reader.step(e.key==='ArrowRight'?1:-1);
    reader.focusBox.scrollIntoView({block:'nearest'});
  }
});

export function openRoom(id, context={note:'browse'}, origin) {
  const first=!room.open;
  if (first) {
    previous = origin;
    if (!room.dataset.drawn) {
      campus(room.querySelector('.roofline'), {sky:false});
      room.dataset.drawn = 'true';
    }
    room.showModal();
    sunrise(room);
  }
  reader.show(id,context);
  const others = articles().filter(a=>a.topic===reader.a.topic && a.article_id!==id).sort(newest);
  const related = $('related');
  const list = h('div');
  const more = button('更多报道 ↓', () => {
    list.append(...others.slice(4).map(a=>titleRow(a, openRoom)));
    more.remove();
    list.children[4].focus();
  },{class:'text-action'});
  list.append(...others.slice(0,4).map(a=>titleRow(a, openRoom)));
  related.replaceChildren(h('h3',{},'同主题报道',h('small',{},others.length+' 篇')),list,others.length>4 && more);
  room.scrollTop = 0;
  readIn(room,first);
  exit.focus({preventScroll:true});
}

// The cover follows the most recent dated issue, including newly imported reports.
export function showIssue(arts) {
  const root = $('issue');
  const sorted = arts.filter(a=>a.publication_date).sort(newest);
  root.hidden = !sorted.length;
  if (root.hidden) { showDispatch($('dispatchList'),arts,openRoom); return; }
  const period = sorted[0].publication_date.slice(0,7);
  const list = sorted.filter(a=>a.publication_date.startsWith(period));
  const [year, month] = period.split('-');
  let index = 0;
  const title = h('h3',{lang:'en'});
  const label = h('div',{class:'imprint'});
  const page = h('span',{class:'page-number'});
  const disc = h('canvas',{'aria-hidden':'true'});
  const open = button('进入阅览室　↗',()=>openRoom(list[index].article_id),{class:'issue-open'});
  const commit = (i,d) => {
    index = i;
    const a = list[index];
    page.textContent = pad(index+1)+' / '+pad(list.length);
    label.textContent = a.topic+'　 /　 '+a.publication_date.replaceAll('-','.');
    title.textContent = a.title;
    title.getAnimations().forEach(a=>a.cancel());
    showDispatch($('dispatchList'),arts.filter(x=>x!==a),openRoom);
    if (d && motionOK()) title.animate([
      {opacity:0,transform:'translateX('+d*16+'px)'},{opacity:1,transform:'none'}
    ],{duration:420,easing:'cubic-bezier(.2,.7,.2,1)'});
  };
  const prev = button('←',()=>move(-1),{'aria-label':'月刊上一篇'});
  const next = button('→',()=>move(1),{'aria-label':'月刊下一篇'});
  root.replaceChildren(
    h('div',{class:'issue-head'},h('h2',{},'华工月刊'), h('span',{class:'imprint'},'MONTHLY　 /　 '+year),h('b',{},month)),
    h('div',{class:'issue-cover'},
      h('div',{class:'issue-story'},h('div',{'aria-live':'polite'},label,title),
        h('div',{class:'issue-buttons'},open,list.length>1 && [prev,page,next])),
      h('div',{class:'vinyl'},disc,h('small',{},'SCUT　 /　 '+period))));
  const move=bindPaper(root.querySelector('.vinyl'),disc,list.length,commit);
}

export function showCatalog(arts) {
  const root = $('catalog');
  const groups = topics.map(t=>arts.filter(a=>a.topic===t).sort(newest));
  let active = Math.max(0,topics.indexOf(root.dataset.topic)), expanded=false;
  const tabs = h('div',{class:'catalog-tabs'});
  const stack = h('div',{class:'card-stack'});
  const entries = h('div',{class:'catalog-rows'});
  const heading = h('h3',{'aria-live':'polite'});
  const edition = h('p',{class:'imprint'});
  const more = button('',()=>{expanded=!expanded; fill();},{class:'text-action'});
  function fill() {
    const group = groups[active];
    heading.textContent = topics[active]+'　 /　 '+group.length+' 篇';
    entries.replaceChildren(...group.slice(0,expanded?group.length:3).map(a=>titleRow(a,openRoom)));
    more.hidden = group.length <= 3;
    more.textContent = expanded ? '收起目录 ↑' : '查看全部 '+group.length+' 篇 ↓';
    more.setAttribute('aria-expanded',String(expanded));
  }
  function select(i) {
    const before=i===active?null:cardPositions(stack);
    active=i;
    expanded=false;
    root.dataset.topic=topics[i];
    edition.textContent='新闻资料室　 /　 COLLECTION '+pad(i+1);
    for (const container of [stack,tabs]) [...container.children].forEach((b,j)=>{
      b.setAttribute('aria-pressed',String(i===j));
      b.style.setProperty('--depth',(j-i+4)%4);
    });
    fill();
    if (before) { deal(stack,before,i); intaglio(stack); cascade(entries.children); }
  }
  topics.forEach((t,i)=>{
    tabs.append(button(t,()=>select(i)));
    const art = h('canvas',{'aria-hidden':'true'});
    const card = h('button',{type:'button',onclick:()=>select(i),'aria-description':'切换分类目录'},
      h('span',{class:'file-tag'},pad(i+1)+'　'+t),h('small',{},'SCUT ENGLISH NEWS'),
      h('strong',{},t),art,h('span',{class:'file-base'},['RESEARCH','INTERNATIONAL','EDUCATION','CAMPUS'][i],h('b',{},groups[i].length+' 篇')));
    stack.append(card);
    engraving(art,i);
  });
  const go = selector => {
    const target = document.querySelector(selector);
    if (!target) return;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center',behavior:motionOK()?'smooth':'instant'});
  };
  root.replaceChildren(h('div',{class:'collection-inside'},
    h('div',{class:'cabinet'},h('div',{class:'cabinet-copy'},edition,
      h('h2',{},'分门别类，', h('br'), '翻阅华工。'),
      h('p',{},(readOnly()?'华工英文新闻网　·　':'')+arts.length+' 篇报道　·　'+arts.reduce((n,a)=>n+a.passages.length,0)+' 个正文段落'),tabs,
      h('div',{class:'catalog-links'},readOnly() && button('检查新闻库 ↓',()=>go('.audit-run')),
        !readOnly() && button('批量导入 ↓',()=>go('.tray-act .ghost')),
        document.querySelector('.raw-details') && button('逐篇核对 ↓',()=>window.dispatchEvent(new CustomEvent('scut-source'))))), stack),
    heading,entries,more));
  select(active);
}
