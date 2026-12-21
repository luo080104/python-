function showSaved(){
 const notes=savedNotes();
 const actions=`<div class="shelf-actions">
 ${clickVal('load',ico('upload',16)+'导入收藏','secondary')}
 ${notes.length?clickVal('json',ico('download',16)+'导出 JSON','secondary')+clickVal('md',ico('line',16)+'导出摘录','secondary'):''}
 </div>`;
 return `<section class="wrap notes">${upTitle('我的收藏',notes.length+' 条原句 · '+(transient?'浏览器限制存储，当前收藏仅保留至关闭页面。':'仅保存在当前浏览器。'))}
 ${actions}${!notes.length?blank('从一句英文开始','在检索结果或报道中点“收藏原句”，就能在这里回到那句话。','bookmark',commandPage('home','去检索','primary')):
 `<div class="pinned">${notes.map((q,i)=>{
 const {a,p}=byPid(q.passage_id);
 return `<article class="paper note" data-note="${noteKey(q)}" style="--j:${Math.min(i,4)}">
 <div class="note-head">${dateline(a)}${saveBtn(q,false)}</div><h2 lang="en">${esc(a.title)}</h2>
 <p class="note-quote" lang="en">${esc(q.text)}</p>
 <div class="note-index">第 ${p.ordinal} 段 <i></i> ${safeSource(a)}</div>
 <div class="note-actions">${readBtn(q,'回到原句')}${verifyBtn(q)}${tinyNav(q,'pair-saved','对读','plain')}${tinyNav(q,'copy',ico('copy',17)+'<span class="sr">复制原句</span>','plain')}</div>
 </article>`;
 }).join('')}</div>`}
 </section>`;
}
function readerTab(q){
 const yes=marked(q),name=yes?'取消收藏所选原句':'收藏所选原句';
 return clickVal('bookmark',ico('bookmark',17),'ribbon-tab',`title="${name}" aria-label="${name}" aria-pressed="${yes}" data-pid="${q.passage_id}" data-start="${q.start}" data-end="${q.end}"`);
}
function refreshPins(){
 const n=savedNotes().length,link=$('.shelf-link'),badge=$('.badge',link);
 if(link&&badge){
  link.setAttribute('aria-label',`我的收藏，${n} 条`);
  badge.textContent=n;badge.hidden=!n;
 }
 $$('[data-action=bookmark]').forEach(btn=>{
  const q=fromElement(btn);if(!q)return;
  const yes=!!marked(q);
  const ribbon=btn.classList.contains('ribbon-tab');
  if(!ribbon)btn.classList.toggle('filled',yes);
  const label=$('span',btn);
  if(label)label.textContent=yes?'已收藏':'收藏原句';
  btn.setAttribute('aria-pressed',String(yes));
  const action=yes?'取消收藏':'收藏';
  const name=action+(ribbon?'所选原句':'这句原文');
  if(ribbon)btn.title=name;
  btn.setAttribute('aria-label',name);
 });
}
function updateShelf(spot){
 const map=positions($$('.note'),el=>el.dataset.note);
 const top=scrollY;
 render({partial:true,top});
 const shelf=$('.pinned');if(shelf)shelf.classList.add('settled');
 reflowItems($$('.note'),map,el=>el.dataset.note);
 const pins=$$('.note .save');
 const next=pins[Math.min(spot,pins.length-1)]||$('.notes .empty button');
 if(next)next.focus({preventScroll:true});
}
function saveQuote(el){
 const q=fromElement(el);if(!usable(q)){signal('原句未能对应到当前报道');return;}
 const already=marked(q)&&!touring;
 const at=bookmarks.findIndex(x=>noteKey(x)===noteKey(q));
 const origin=($('svg',el)||el).getBoundingClientRect();
 const original=asNote(q);
 if(touring)virtual=original;
 else {
  bookmarks=already?bookmarks.filter(x=>noteKey(x)!==noteKey(q)):[original,...bookmarks];
  pushNotes();
 }
 if(state.view==='saved'&&already)updateShelf(at);
 else refreshPins();
 if(already){
  signal('已移出收藏','undo',()=>{
   if(!marked(q)){bookmarks.splice(Math.min(at,bookmarks.length),0,original);pushNotes();}
   if(state.view==='saved')updateShelf(at);else refreshPins();
   signal('已恢复原句','pin');
  });
  const pin=$('.badge');
  if(onStage(pin))glide(pin,[{scale:.79},{scale:1}],240,{easing:easeKey});
 }else{
  if(!touring)signal(transient?'已暂存，关闭页面后会清空':'已收藏，可回到这句原文','pin');
  const end=[$('.shelf-link svg'),$('.ribbon-tab svg'),$('#toast svg')].find(e=>onStage(e)&&e.getBoundingClientRect().top>=0&&!el.contains(e));
  if(end)bookmarkMotion(origin,end);
 }
}
function bookmarkMotion(origin,target){
 if(reduced())return;
 const rect=target.getBoundingClientRect();
 const badge=target.closest('.shelf-link')?$('.badge'):target;
 const icon=document.createElement('span');
 icon.className='bookmark-flight';icon.setAttribute('aria-hidden','true');root.append(icon);
 const x=origin.x+origin.width*.5-8,y=origin.y+origin.height*.5-11;
 const tx=rect.x+rect.width*.5-8,ty=rect.y+rect.height*.5-11;
 const height=Math.min(86,Math.max(17,Math.min(y,innerHeight*.15)),24+.23*Math.abs(tx-x));
 const sign=tx>x?1:-1;
 const keys=Array.from({length:26},(_,i)=>{
  const t=i/25,u=pulseStep(0,1,t),arch=4*t*(1-t);
  const a=x+(tx-x)*u-sign*14*arch,b=y+(ty-y)*u-arch*height;
  const tilt=sign*(-19*Math.sin(2*Math.PI*t)+8*u);
  return {transform:`translate3d(${a}px,${b}px,0) rotate(${tilt}deg) scale(${.78+.54*arch})`,opacity:pulseStep(0,.12,t)*(1-pulseStep(.88,1,t))};
 });
 const done=glide(icon,keys,within(240+.54*Math.hypot(tx-x,ty-y),320,570),{easing:'linear',cleanup:()=>icon.remove()});
 done?.addEventListener('finish',()=>{
  if(onStage(badge))glide(badge,[{scale:.84},{scale:1.24,offset:.38},{scale:1}],265);
 });
}
function downloadNotes(type){
 if(!bookmarks.length)return;
 if(type==='json')makeDownload('SCUT-Evidence.json',JSON.stringify({format:'scut-evidence-v1',corpus_version:corpus.corpus_version,corpus_sha256:corpus.corpus_sha256,quotes:bookmarks},null,2),'application/json');
 else{
 const md=bookmarks.map(q=>`## ${q.title}\n\n> ${q.text.replace(/\n/g,'\n> ')}\n\n${q.publication_date} · 第 ${byPid(q.passage_id).p.ordinal} 段 · [官网原文](${q.source_url})\n\n${q.passage_id} [${q.start}, ${q.end})`).join('\n\n');
 makeDownload('SCUT-Notes.md','# SCUT Insight · 新闻摘录\n\n'+md+'\n','text/markdown;charset=utf-8');
 }
}
async function restoreNotes(input){
 const file=input.files[0];if(!file)return;
 const now=epoch;input.value='';
 if(file.size>3000000){signal('文件超过 3 MB，请选择原句收藏 JSON');return;}
 try{
 const obj=JSON.parse(await file.text());
 if(epoch!==now)return;
 if(obj?.format!=='scut-evidence-v1'||!Array.isArray(obj.quotes))throw new Error();
 const candidates=dedupNotes(obj.quotes);
 const old=bookmarks.length;
 bookmarks=dedupNotes([...bookmarks,...candidates]);
 if(bookmarks.length!==old)pushNotes();
 render({partial:true,top:0});
 const added=bookmarks.length-old;
 signal(`导入 ${added} 条，跳过 ${obj.quotes.length-added} 条重复或无法核实的原句${transient?'，仅本次有效':''}`);
 }catch{signal('无法读取，请选用 SCUT 导出的原句收藏 JSON。');}
}
async function copyQuote(q){
 if(!usable(q))return;
 try{await navigator.clipboard.writeText(q.text);signal('英文原句已复制','copy');}
 catch{
 showModal('复制英文原句',`<textarea lang="en" aria-label="英文原句" readonly>${esc(q.text)}</textarea><p>已选中原句，请使用设备的复制功能。</p>`);
 const box=$('textarea',modal);box.select();
 }
}
window.addEventListener('storage',event=>{
 if(event.key!==layerKey+'notes'||transient||touring)return;
 bookmarks=dedupNotes(readStore('notes',[]));
 if(state.view==='saved'){render({partial:true,top:scrollY});return;}
 refreshPins();
});

