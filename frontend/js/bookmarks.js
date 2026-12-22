// A saved passage points back to the current source; stale IDs stay out of the shelf.
import { firstSentence, excerptRange } from './excerpt.js';
import { articles, corpusVersion, corpusHash, DEMO, findPassage } from './api.js';
import { bindKnot } from './knot.js';
import { h, motionOK } from './util.js';

// Keep old, version-specific shelves intact. Carry only quotations whose
// article identity, passage revision and original character range still match.
const prefix = 'scut-saved-passages/';
const storageKey = () => prefix + corpusVersion();
const recent = 'scut-last-shelf/' + (DEMO ? 'demo' : 'news');
const keyOf = (id, excerpt) => JSON.stringify([id, excerpt?.start ?? 0]);

// Keep a tab-local copy if the browser blocks storage or reaches its quota.
// Do not overwrite a persistent shelf with a partially recovered one.
const memory = new Map();
let transient = false;
export const temporaryShelf = () => transient;
function readSetting(key) {
  if (!transient) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null) memory.set(key, value);
      else memory.delete(key);
      return value;
    }
    catch { transient = true; }
  }
  return memory.get(key) ?? null;
}
function writeSetting(key, value) {
  if (!transient) {
    try { localStorage.setItem(key, value); return; }
    catch { transient = true; }
  }
  memory.set(key, value);
}

function resolve(item, allowLegacy) {
  const id = typeof item === 'string' ? item : item?.passage_id;
  const found = id && findPassage(id);
  if (!found) return null;
  const {article:a,passage:p} = found;
  if (typeof item === 'string' && allowLegacy) {
    const text = firstSentence(p.text);
    item = {passage_id:id,start:0,end:Array.from(text).length,text};
  }
  if (!excerptRange(p,item)) return null;
  if (item.article_id != null && (item.article_id !== a.article_id ||
      item.source_url !== a.source_url || item.content_hash !== a.content_hash)) return null;
  return {article_id:a.article_id,title:a.title,publication_date:a.publication_date,
    source_url:a.source_url,content_hash:a.content_hash, passage_id:id,
    start:item.start,end:item.end,text:item.text};
}

function readBookmarks() {
  const entries = new Map();
  try {
    const current = storageKey();
    const own = readSetting(current);
    const previous = readSetting(recent);
    const fallback = previous?.startsWith(prefix) ? previous : prefix+'scut-2026-12-10-v2';
    const carry = own === null && !DEMO && /^(local|live)-/.test(corpusVersion());
    const raw = own ?? (carry ? readSetting(fallback) : null);
    const data = JSON.parse(raw || '[]');
    for (const item of Array.isArray(data) ? data : []) {
      const quote = resolve(item, !carry);
      if (quote) entries.set(keyOf(quote.passage_id, quote), quote);
    }
    if ((carry && entries.size) || (own && data.some?.(item=>typeof item==='string'))) {
      writeSetting(current, JSON.stringify([...entries.values()]));
    }
    if (previous !== current) writeSetting(recent,current);
  } catch { /* The reader remains usable without device storage. */ }
  return entries;
}

export function saved(id, excerpt) {
  return readBookmarks().has(keyOf(id, excerpt));
}

export function toggleSaved(id, excerpt = null) {
  const ids = readBookmarks();
  const key = keyOf(id, excerpt);
  const next = !ids.has(key);
  if (next) {
    const quote = resolve(excerpt || id, true);
    if (!quote) throw new Error('原句已变化，请重新选择');
    ids.set(key,quote);
  } else ids.delete(key);
  writeSetting(storageKey(), JSON.stringify([...ids.values()]));
  window.dispatchEvent(new Event('scut-bookmarks'));
  return next;
}

function downloadEvidence(status) {
  const quotes = [...readBookmarks().values()];
  if (!quotes.length) { status.textContent='收藏已变化，请刷新后重试。'; return; }
  const data = {format:'scut-evidence-v1',corpus_version:corpusVersion(),corpus_sha256:corpusHash(),quotes};
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link = h('a',{href:url,download:'SCUT-Evidence.json'});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  status.textContent='已生成 '+quotes.length+' 条原句，含来源链接和段落位置。';
}

export function bindShelf(root) {
  if (!DEMO) {
    const status = h('span',{role:'status'});
    root.append(h('div',{class:'shelf-export'},
      h('button',{type:'button',id:'saveEvidence',onclick:()=>downloadEvidence(status)},'导出证据 · JSON ↓'),
      h('button',{type:'button',id:'saveNotes',onclick:()=>exportMarkdown([...readBookmarks().values()],status)},'导出摘录 · Markdown ↓'),
      status));
  }
  const button = root.querySelector('#shelfTie');
  const list = root.querySelector('ol');
  const seam = h('span', {class:'binding-thread', 'aria-hidden':'true'});
  button.parentElement.append(seam);
  const tie = bindKnot(button.querySelector('video'), motionOK, tension => {
    seam.style.setProperty('--tension', tension);
  });
  // Only the paper slips collapse. The knot and its hit target stay still.
  const wrap = h('div', {class:'slip-stack'});
  list.before(wrap);
  wrap.append(list);
  button.addEventListener('click', () => {
    const closing = !list.inert;
    list.inert = closing;
    wrap.classList.toggle('bound', closing);
    button.setAttribute('aria-expanded', String(!closing));
    button.querySelector('span').textContent = closing ? '解开收藏' : '束起收藏';
    tie(closing, true);
  });
}

export function renderShelf(root, open) {
  const status = root.querySelector('.shelf-export [role=status]');
  if (status) status.textContent='';
  const byPassage = new Map();
  for (const value of readBookmarks().values()) {
    const id = typeof value === 'string' ? value : value.passage_id;
    if (!byPassage.has(id)) byPassage.set(id, []);
    byPassage.get(id).push(typeof value === 'string' ? null : value);
  }
  const items = [];
  for (const a of articles()) {
    a.passages.forEach((p, i) => {
      for (const excerpt of byPassage.get(p.passage_id) || []) {
        const button = h('button', { type:'button', onclick: () => open(a.article_id, {
          note:'browse', focus:p.passage_id, excerpt,
        }) }, h('span', {class:'dispatch-date'}, '第 ' + (i+1) + ' 段'),
        h('span', {class:'dispatch-name',lang:'en'}, a.title,
          excerpt?.text && h('small', {class:'saved-line'}, excerpt.text)),
        h('span', {'aria-hidden':'true'}, '↗'));
        items.push(h('li', {}, button));
      }
    });
  }
  if (status && transient) status.textContent = '浏览器无法长期保存，关闭或刷新前请导出收藏。';
  root.hidden = !items.length;
  root.querySelector('#savedCount').textContent = items.length + ' 条';
  root.querySelector('ol').replaceChildren(...items);
}

// A new host has a different localStorage. Import only quotations verifiable
// against this host's current article, URL, revision and Unicode interval.
export function bindTransfer(root) {
  const status=h('span',{role:'status'});
  const file=h('input',{type:'file',accept:'.json,application/json',hidden:true});
  const apply=h('button',{type:'button',hidden:true,id:'mergeQuotes'},'确认合并');
  const reset=()=>{apply.hidden=true;apply.onclick=null;};
  let seq=0;
  file.onchange=async()=>{
    const version=++seq;
    reset();
    const f=file.files[0];file.value='';
    if(!f)return;
    try{
      if(f.size>4*1024*1024)throw Error();
      const data=JSON.parse(await f.text());
      if(version!==seq)return;
      if(data?.format!=='scut-evidence-v1'||!Array.isArray(data.quotes)||data.quotes.length>3000)throw Error();
      const fresh=new Map(), existing=readBookmarks();
      let invalid=0,duplicate=0;
      for(const item of data.quotes){
        const q=item?.article_id && typeof item.text==='string' && resolve(item,false);
        if(!q){invalid++;continue;}
        const key=keyOf(q.passage_id,q);
        if(existing.has(key)||fresh.has(key)){duplicate++;continue;}
        fresh.set(key,q);
      }
      status.textContent='可合并 '+fresh.size+' 条 · 重复 '+duplicate+' 条 · 无法核实 '+invalid+' 条';
      if(!fresh.size)return;
      apply.hidden=false;
      apply.onclick=()=>{
        const all=readBookmarks();
        let count=0;
        for(const [key,item] of fresh){
          if(!all.has(key)&&resolve(item,false)){all.set(key,item);count++;}
        }
        try{
          writeSetting(storageKey(),JSON.stringify([...all.values()]));
          window.dispatchEvent(new Event('scut-bookmarks'));
          status.textContent='已加入 '+count+' 条。'+(transient?'仅本页有效，关闭或刷新前请导出收藏。':'原有收藏已保留。');
        }catch{status.textContent='浏览器未能保存，请检查可用空间。';}
        reset();
      };
    }catch{status.textContent='请选择原先导出的 SCUT-Evidence.json 文件，最大 4 MB。';}
  };
  root.append(h('div',{class:'quote-import'},file,
    h('button',{type:'button',onclick:()=>file.click()},'从文件恢复收藏'),status,apply));
}

export function exportMarkdown(items,status) {
  const quotes=items.map(item=>resolve(item,false));
  if(!quotes.length||quotes.some(x=>!x)){
    status.textContent='原句版本已变化，请重新核对。';return;
  }
  const escape=text=>text.replace(/[\\`*_{}\[\]<>#|~]/g,'\\$&').replace(/[\r\n]+/g,' ');
  const body=quotes.map((q,i)=>[
    '## '+(i+1)+'. '+escape(q.title),
    q.publication_date+' · [华工英文新闻网](<'+encodeURI(q.source_url)+'>)',
    '> '+escape(q.text),
    '`'+q.passage_id+'` · 字符区间 ['+q.start+', '+q.end+')'
  ].join('\n\n')).join('\n\n');
  const blob=new Blob(['# SCUT Insight · 新闻摘录\n\n'+corpusVersion()+'\n\n'+body+'\n'],{type:'text/markdown;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const link=h('a',{href:url,download:'SCUT-Notes.md'});
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  status.textContent='已导出 '+quotes.length+' 条带出处的原句。';
}
