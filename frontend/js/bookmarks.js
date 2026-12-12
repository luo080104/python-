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
    const own = localStorage.getItem(current);
    const previous = localStorage.getItem(recent);
    const fallback = previous?.startsWith(prefix) ? previous : prefix+'scut-2026-12-10-v2';
    const carry = own === null && !DEMO && /^(local|live)-/.test(corpusVersion());
    const raw = own ?? (carry ? localStorage.getItem(fallback) : null);
    const data = JSON.parse(raw || '[]');
    for (const item of Array.isArray(data) ? data : []) {
      const quote = resolve(item, !carry);
      if (quote) entries.set(keyOf(quote.passage_id, quote), quote);
    }
    if ((carry && entries.size) || (own && data.some?.(item=>typeof item==='string'))) {
      localStorage.setItem(current, JSON.stringify([...entries.values()]));
    }
    if (previous !== current) localStorage.setItem(recent,current);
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
  localStorage.setItem(storageKey(), JSON.stringify([...ids.values()]));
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
  root.hidden = !items.length;
  root.querySelector('#savedCount').textContent = items.length + ' 条';
  root.querySelector('ol').replaceChildren(...items);
}
