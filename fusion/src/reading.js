function room(){
 return `<div class="wrap room">
 <section class="paper academy-hall ${state.visited?'visited':''}">${campus(true)}
 <div class="room-head">
 <div class="eyebrow">华南理工大学<i></i>广州国际校区</div>
 <h1>书院阅览室</h1><p>从 ${dates[0].slice(0,4)} 到 ${dates.at(-1).slice(0,4)}，共收录 ${articles.size} 篇报道。</p>
 <div>${clickVal('pair-default',ico('tab',17)+'双篇对读','secondary room-pair')}${clickVal('campus-stories','校区报道','plain gzic-only',`aria-pressed="${isCampus(state.roomText)}" title="查阅提到广州国际校区的 ${campusArticles.length} 篇报道"`)}</div>
 </div>
 <div class="view-switch" role="group" aria-label="切换广州国际校区取景">${[['lake','潋滟湖光'],['bridge','长桥卧波']].map(([v,t])=>clickVal('view-spot',t,'',`data-place="${v}" aria-pressed="${(state.lakeView||'lake')===v}"`)).join('')}</div>
 </section>
 <section class="collection panel"><div class="archive-filters">
 <div class="archive-tabs" role="group" aria-label="按主题阅读">${pointerIndex}${['',...topics].map(t=>clickVal('room-topic',t||'全部','archive-filter',`data-topic="${t}" aria-pressed="${t===state.roomTopic}"`)).join('')}</div>
 <div class="room-find"><label class="field">${ico('search',17)}<input type="search" aria-label="在阅览室查找标题和正文" placeholder="查找标题和正文" id="room-search" autocomplete="off" value="${esc(state.roomText)}" maxlength="80"></label></div>
 </div>
 <div class="chronology" id="chronology" data-year="${state.roomYear}">${calendar()}</div>
 <div class="archive-items">${archiveItems()}</div></section></div>`;
}
function calendar(){
 const year=state.roomYear;
 const items=year?months.filter(m=>m.startsWith(year)):months;
 const buckets=monthBuckets();
 return `${selectField('年份','roomYear',[['','全部年份'],...years.map(y=>[y,y+' 年'])],year)}
 ${selectField('月份','roomMonth',[['','全部月份'],...items.map(m=>[m,year?m.slice(5)+' 月':m.replace('-',' 年 ')+' 月'])],state.roomMonth)}
 <div class="month-track" aria-label="按月份筛选">${[...items].reverse().map((m,i)=>{
 const n=buckets.get(m)||0;
 const label=m.replace('-',' 年 ')+' 月 · '+n+' 篇';
 return clickVal('pick-month',`<i style="--i:${i};--h:${n?Math.round(6+n*1.85):2}px"></i>`,'month-bar',`aria-label="${label}" data-n="${n}" data-value="${m}" aria-pressed="${m===state.roomMonth}"`);
 }).join('')}</div><output class="month-hint" aria-hidden="true" hidden></output><span id="room-total" role="status"></span>${clickVal('clear-room','重置','plain')}`;
}
function allInRoom(ignoreCalendar=false){
 const atCampus=isCampus(state.roomText);
 const words=state.roomText.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return corpus.articles.filter(a=>
 (!state.roomTopic||state.roomTopic===a.topic)&&
 (ignoreCalendar||a.publication_date.startsWith(state.roomMonth||state.roomYear))&&
 (atCampus?campusSet.has(a.article_id):!words.length||words.every(w=>[choiceTitles[a.article_id],a.title,a.topic,a.publication_date,...a.keywords,...a.passages.map(p=>p.text)].join(' ').toLowerCase().includes(w))));
}
function archiveItems(){
 const list=allInRoom();
 if(!list.length)return blank('没有符合条件的报道','换个主题、月份或关键词再试。','book',clickVal('clear-room','清除筛选','secondary'));
 return `<div class="entry-list">${list.slice(0,state.roomLimit).map((a,i)=>`<article class="entry" data-article="${a.article_id}" style="--j:${Math.min(i,5)}">
 <time>${niceDate(a.publication_date)}</time>${labelTopic(a.topic)}
 <div>${articleButton(a.article_id,`<span lang="en">${esc(a.title)}</span>`,'entry-title')}</div>
 ${clickVal('pair-add',ico('tab',15)+'对读','entry-pair',`data-id="${a.article_id}" aria-label="对读 ${esc(a.title)}"`)}
 </article>`).join('')}</div>${list.length>state.roomLimit?clickVal('more-room','继续翻阅','more secondary'):''}`;
}
function monthBuckets(){
 const counts=new Map();
 for(const a of allInRoom(true)){
  const key=a.publication_date.slice(0,7);
  counts.set(key,(counts.get(key)||0)+1);
 }
 return counts;
}
function monthTip(btn){
 const hint=$('.month-hint');
 if(!hint)return;
 if(!btn||!btn.offsetWidth){hint.hidden=true;return;}
 const cell=$('#chronology'),r=btn.getBoundingClientRect(),c=cell.getBoundingClientRect();
 hint.textContent=btn.getAttribute('aria-label');
 hint.hidden=false;
 const k=within(r.x-c.x+r.width/2-hint.offsetWidth/2,0,c.width-hint.offsetWidth);
 hint.style.left=k+'px';hint.style.top=r.top-c.top-hint.offsetHeight-5+'px';
}
function initCalendar(){
 const row=$('#chronology');
 for(const kind of ['pointerover','focusin'])row.addEventListener(kind,e=>{
  if(e.pointerType!=='touch')monthTip(e.target.closest('.month-bar'));
 });
 for(const kind of ['pointerleave','focusout'])row.addEventListener(kind,()=>monthTip());
 row.addEventListener('keydown',e=>{
  const b=e.target.closest('.month-bar');
  if(!b)return;
  if(e.key==='Escape'){monthTip();e.stopPropagation();return;}
  const next=e.key==='ArrowLeft'?b.previousElementSibling:e.key==='ArrowRight'?b.nextElementSibling:null;
  if(next){e.preventDefault();next.focus({preventScroll:true});}
 });
}
function refreshRoom(update=true,keep=false){
 const y=scrollY,active=document.activeElement;
 const old=positions($$('.entry'),e=>e.dataset.article);
 const tabs=$('.archive-tabs'),from=indexBox(tabs);
 const ctl=$('.gzic-only');ctl.setAttribute('aria-pressed',String(isCampus(state.roomText)));
 if(!keep)state.roomLimit=12;
 if(update){
  $$('.archive-tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.topic===state.roomTopic)));
  placeIndex(tabs,from);
 }
 const chronology=$('#chronology');
 if(chronology.dataset.year!==state.roomYear){
  chronology.dataset.year=state.roomYear;chronology.innerHTML=calendar();
  if(active?.matches('[data-field=roomYear]'))$('[data-field=roomYear]').focus({preventScroll:true});
 }else{
  $('[data-field=roomMonth]').value=state.roomMonth;
  const counts=monthBuckets();
  $$('.month-bar').forEach(b=>{
   const m=b.dataset.value,n=counts.get(m)||0;
   b.dataset.n=n;
   b.setAttribute('aria-pressed',String(m===state.roomMonth));
   b.setAttribute('aria-label',m.replace('-',' 年 ')+' 月 · '+n+' 篇');
   $('i',b).style.setProperty('--h',(n?Math.round(6+n*1.85):2)+'px');
  });
  if(active?.matches('.month-bar'))monthTip(active);
 }
 const list=$('.archive-items');list.classList.add('refreshed');
 list.innerHTML=archiveItems();roomTotal();scrollTo(0,y);
 reflowItems($$('.entry',list),old,e=>e.dataset.article);
 if(keep)$$('.entry-title',list)[state.roomLimit-12]?.focus({preventScroll:true});
}
function campusStories(){
 const q=isCampus(state.roomText)?'':campusLabel;
 Object.assign(state,{roomYear:'',roomMonth:'',roomTopic:'',roomText:q});$('#room-search').value=q;
 refreshRoom();
 $('.collection').scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});
 signal(q?'共 '+allInRoom().length+' 篇报道提到广州国际校区':'已恢复全部报道');
}
function roomTotal(){
 const out=$('#room-total');if(!out)return;
 const text='共 '+allInRoom().length+' 篇';
 if(out.textContent&&out.textContent!==text)glide(out,[{opacity:.18,translate:'0 4px'},{opacity:1,translate:'0 0'}],197);
 out.textContent=text;
}
function setYear(year){
 state.roomYear=year;state.roomMonth='';refreshRoom();
}
function switchCampusView(){
 const hall=$('.academy-hall');
 const old=$('.campus',hall);
 const oldSun=$('.disc',old).getBoundingClientRect();
 const dawn=$('.disc',old).getAnimations().find(x=>x.animationName==='daybreak');
 const age=hall.classList.contains('visited')?4300:dawn?.currentTime??4200;
 hall.classList.remove('visited');
 old.outerHTML=campus(true);
 const next=$('.campus',hall);
 // Both viewpoints share one sunrise. Carry the light to the new scene.
 for(const a of next.getAnimations({subtree:true})){
  if(['daybreak','warm','gild','mistIn','wind-cloud','gently','wings','rightWing','flight','edge-light','morning-breeze'].includes(a.animationName))a.currentTime=age;
 }
 if(!reduced()){
  const img=$('.academy',old),water=$('.reflections',old),newImg=$('.academy',next);
  const sun=$('.disc',next),pos=sun.getBoundingClientRect();
  const delta=oldSun.left-pos.left;
  const shell=document.createElement('div');shell.className='scene-leaving';
  img.className='leaving-school';water.className='leaving-lake';
  shell.append(img,water);next.append(shell);
  const reveal=()=>{
   if(!next.isConnected)return;
   const direction=state.lakeView==='bridge'?1:-1;
   glide(shell,[{opacity:1,translate:'0 0'},{opacity:0,translate:`${-direction*13}px 0`}],420,{easing:easeBoth,cleanup:()=>shell.remove()});
   for(const layer of [newImg,$('.reflections',next)]){
    glide(layer,[{opacity:0,translate:`${direction*15}px 0`},{opacity:1,translate:'0 0'}],460,{easing:easeBoth});
   }
   glide(sun,[{translate:`${delta}px ${oldSun.top-pos.top}px`},{translate:'0 0'}],436,{easing:easeBoth});
  };
  if(newImg.complete)reveal();else newImg.decode().then(reveal,reveal);
 }
 activeDesk?.attachShore();
}
function activeQuote(){
 const p=objectFromPid(state.pid).p;
 return clipQuote(p.passage_id,state.start,state.end)||quoteOf(p,state.start);
}
function openQuote(q,page='read'){
 if(!usable(q))return;
 navigate(page,{pid:q.passage_id,start:q.start,end:q.end,aim:true});
}
function readArticle(){
 const {a,p}=objectFromPid(state.pid);
 const q=activeQuote();
 return `<section class="wrap reading">
 <div class="return-line">${backBtn()}<div>
 ${clickVal('smaller','A−','icon-btn size-btn',`aria-label="缩小字号" ${state.readingSize===1?'disabled':''}`)}
 ${clickVal('larger','A+','icon-btn size-btn',`aria-label="放大字号" ${state.readingSize===3?'disabled':''}`)}
 ${clickVal('pair-add',ico('tab',16)+'对读','secondary',`data-id="${a.article_id}"`)}
 ${safeSource(a)}</div></div>
 <article class="paper book-page" style="--text-size:${16+state.readingSize*2}px">
 ${readerTab(q)}
 ${dateline(a)}
 <h1 lang="en">${esc(a.title)}</h1>
 <div class="book-instruction"><span>共 ${a.passages.length} 段</span>轻点英文句子，可收藏或核对原文。</div>
 ${a.passages.map((para,i)=>readerParagraph(para,i,para===p?q:null)).join('')}
 <div class="book-end">${ico('book',19)}</div>
 </article>
 <div class="return-line last">${backBtn()}${commandPage('room','浏览全部馆藏','plain')}</div>
 </section>`;
}
function readerParagraph(p,i,q){
 const spans=paperSpans(p);
 const xy=q&&excerptRange(p,q);
 const active=!!xy;
 const ranges=[];
 let skip=-1;
 for(let n=0;n<spans.length;n++){
  const s=spans[n],match=active&&s.start<q.end&&s.end>q.start;
  if(skip>s.start)continue;
  if(!match){ranges.push({s});continue;}
  let final=s;
  while(n+1<spans.length&&final.end<q.end)final=spans[++n];
  const full={...s,end:final.end,text:Array.from(p.text).slice(s.start,final.end).join('')};
  ranges.push({s:full,active:true});
  skip=final.end;
 }
 const txt=Array.from(p.text);let cursor=0;
 let sentences=ranges.map(({s,active:hit})=>{
 const gap=esc(txt.slice(cursor,s.start).join(''));cursor=s.end;
 const inner=hit?highlight(s.text,{...q,start:q.start-s.start,end:q.end-s.start}):esc(s.text);
 return gap+clickVal('select-quote',inner,'sentence'+(hit?' targeted':''),`data-pid="${p.passage_id}" data-start="${s.start}" data-end="${s.end}" aria-pressed="${!!hit}"`);
 }).join('')+esc(txt.slice(cursor).join(''));
 const tools=active?`<div class="phrase-tools">${saveBtn(q)}${verifyBtn(q)}${tinyNav(q,'copy',ico('copy',15)+'复制原句','plain')}</div>`:'';
 return `<section class="paragraph ${active?'current':''}" id="para-${p.passage_id}" data-pid="${p.passage_id}"><span class="para-number">${String(i+1).padStart(2,'0')}</span>
 <p lang="en">${sentences}</p>${tools}</section>`;
}
function chooseQuote(btn){
 const {pid,start,end}=btn.dataset;
 const q=clipQuote(pid,start,end);if(!q)return;
 const prior=$('.paragraph.current'),target=btn.closest('.paragraph');
 const prevTop=btn.getBoundingClientRect().top;
 const keyboard=btn.matches(':focus-visible');
 const priorTools=$('.phrase-tools');
 const past=priorTools?.getBoundingClientRect();
 const ribbon=$('.ribbon-tab');
 Object.assign(ribbon.dataset,{pid,start,end});
 state.pid=pid;state.start=q.start;state.end=q.end;
 if(prior!==target&&prior){
  const prev=byPid(prior.dataset.pid).p;prior.outerHTML=readerParagraph(prev,prev.ordinal-1,null);
 }
 const p=byPid(pid).p;target.outerHTML=readerParagraph(p,p.ordinal-1,q);
 const next=$('.sentence.targeted');if(next){
  const dy=next.getBoundingClientRect().top-prevTop;
  if(Math.abs(dy)>1)window.scrollBy(0,dy);
  if(keyboard)next.focus({preventScroll:true});
 }
 refreshPins();
 const tools=$('.phrase-tools');
 if(tools&&past){
  tools.classList.add('following');
  const dy=past.top-tools.getBoundingClientRect().top;
  glide(tools,[{translate:'0 '+within(dy,-13,13)+'px',opacity:.28},{translate:'0 0',opacity:1}],200);
 }
 if(tools&&tools.getBoundingClientRect().bottom>innerHeight-25&&tools.getBoundingClientRect().bottom-next.getBoundingClientRect().top<innerHeight*.81){
  tools.scrollIntoView({block:'nearest',behavior:reduced()?'instant':'smooth'});
 }
 refreshLink();
}
function readingSize(delta){
 state.readingSize=Math.max(1,Math.min(3,state.readingSize+delta));
 writeStore('type',state.readingSize);
 $('.book-page').style.setProperty('--text-size',(16+state.readingSize*2)+'px');
 $('[data-action=smaller]').disabled=state.readingSize===1;
 $('[data-action=larger]').disabled=state.readingSize===3;
}
function pairDefault(){
 const items=[quoteOf(byId('c640a60310').passages[0]),quoteOf(byId('c640a60790').passages[4])];
 const s1=paperSpans(byId('c640a60310').passages[0]).find(s=>s.text.includes('October'));
 const s2=paperSpans(byId('c640a60790').passages[4]).find(s=>s.text.includes('Unveiled'));
 return [s1||items[0],s2||items[1]];
}
function compareTexts(id='',quote=null){
 let pair=pairDefault();
 if(id&&byId(id)){
  const q=quote||(state.view==='read'&&byPid(state.pid)?.a.article_id===id?activeQuote():quoteOf(byId(id).passages[0]));
  const next=pair.find(s=>byPid(s.passage_id).a.article_id!==id);
  const companion=savedNotes().find(s=>s.article_id!==id);
  const other=byId(id).topic;
  const similar=corpus.articles.find(a=>a.article_id!==id&&a.topic===other);
  pair=[q,companion||(id==='c640a60310'?next:similar?quoteOf(similar.passages[0]):next)];
 }
 navigate('pair',{pair});
}
function pairPage(){
 if(state.pair.some(q=>!usable(q)))state.pair=pairDefault();
 return `<section class="wrap pair"><div class="pair-top">${upTitle('双篇对读','选择任意两篇报道，逐句对照出处。')}</div>
 <div class="spread">${state.pair.map((s,i)=>pairLeaf(s,i)).join('')}</div></section>`;
}
function pairLeaf(q,k){
 const {a,p}=byPid(q.passage_id);const seq=a.passages.flatMap(paperSpans);
 const i=Math.max(seq.findIndex(s=>s.passage_id===q.passage_id&&s.end>q.start),0);
 return `<article class="paper leaf" data-leaf="${k}">
 ${selectField(k?'右页报道':'左页报道','pair'+k,corpus.articles.map(b=>[b.article_id,niceDate(b.publication_date)+' · '+(choiceTitles[b.article_id]||b.title)]),a.article_id,'pick-leaf')}
 ${dateline(a)}<h2 lang="en">${esc(a.title)}</h2>
 <div class="leaf-pager">${clickVal('step-leaf',ico('ago',16),'icon-btn',`data-step="-1" aria-label="上一句" ${!i?'disabled':''}`)}
 <span>第 ${p.ordinal} 段 · 全文第 ${i+1} / ${seq.length} 句</span>
 ${clickVal('step-leaf',ico('forward',16),'icon-btn',`data-step="1" aria-label="下一句" ${i===seq.length-1?'disabled':''}`)}</div>
 <p lang="en" class="leaf-text">${highlight(p.text,q)}</p>
 <div class="leaf-tools">${saveBtn(q)}${verifyBtn(q)}${readBtn(q,'阅读')}</div>
 </article>`;
}
function changeLeaf(k,id='',delta=0){
 const q=state.pair[k],{a}=byPid(q.passage_id),all=a.passages.flatMap(paperSpans);
 const i=Math.max(0,all.findIndex(s=>s.passage_id===q.passage_id&&s.end>q.start));
 const updated=id?quoteOf(byId(id).passages[0]):all[i+delta];
 if(!usable(updated))return;
 state.pair[k]=updated;
 const leaf=$('[data-leaf="'+k+'"]');
 leaf.outerHTML=pairLeaf(updated,k);
 const newLeaf=$('[data-leaf="'+k+'"]');
 const part=q.passage_id!==updated.passage_id;
 const turn=delta||(k?1:-1);
 const body=$('.leaf-text',newLeaf);
 if(!reduced()&&part){
  // A page edge rolls past when the paragraph actually changes. The
  // facing page and its controls stay in place even on a narrow phone.
  const flip=document.createElement('i');flip.className='paper-curl';
  flip.setAttribute('aria-hidden','true');
  newLeaf.append(flip);
  const start=turn>0?'108%':'-108%',stop=turn>0?'-108%':'108%';
  if(turn<0)flip.style.scale='-1 1';
  glide(flip,[{translate:start,opacity:0},{opacity:.95,offset:.26},{opacity:.67,offset:.62},{translate:stop,opacity:0}],410,{easing:easeBoth,cleanup:()=>flip.remove()});
  glide(body,[{opacity:.13,translate:`${turn*8}px 0`},{opacity:1,translate:'0 0'}],258);
 }
 if(!part)body.classList.add('single-step');
 let control=id?$('select',newLeaf):$('[data-step="'+delta+'"]',newLeaf);
 if(control?.disabled)control=$('.leaf-pager button:enabled',newLeaf)||$('select',newLeaf);
 control?.focus({preventScroll:true});
 const mark=$('mark',body);
 if(mark&&!touring){
  const b=mark.getBoundingClientRect(),a=$('.leaf-pager',newLeaf).getBoundingClientRect();
  if((b.bottom>innerHeight-22||b.top<0)&&b.bottom-a.top<innerHeight*.81)
   mark.scrollIntoView({block:'nearest',behavior:reduced()?'instant':'smooth'});
 }
}

