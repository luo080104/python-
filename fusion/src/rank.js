// Both ranks are calculated from the very same query, corpus, filters and weights.
let ranked=null;
function calculateRanks(){
 const base={q:asQuery(state.rankQuery),title_weight:state.weight/100,topic:state.topic||undefined,month:state.month||undefined};
 ranked=['bm25','tfidf'].map(method=>engine({...base,method}));
 return ranked.map(r=>r.results);
}
function rankPage(){
 const context=[state.topic,state.month].filter(Boolean).join(' · ');
 return `<section class="wrap rank-page">
 ${upTitle('比较排名','同一批新闻，两种检索方式。点一篇报道，看看它在另一侧排第几。')}
 <div class="rank-console bronze">${screws()}
 <div class="rank-toolbar">
 <div class="rank-input"><form role="search" class="search-field mini" id="rank-form"><label>${ico('search',18)}<input type="search" aria-label="对比检索词" value="${esc(state.rankQuery)}" autocomplete="off" maxlength="140" placeholder="国际合作"></label>${pressCap('对比')}</form>
 ${context?clickVal('rank-unfilter',esc(context)+ico('close',13),'plain chip-clear','aria-label="取消排名范围筛选"'):''}</div>
 <div class="mix-controls"><div><label for="weight-knob">标题权重 <output id="percentage">${state.weight}%</output></label>
 <span>正文 <output id="body-weight">${100-state.weight}%</output></span>
 ${clickVal('rank-reset',ico('reset',15)+'恢复 30%','plain')}</div>
 <div class="console-rail"><input type="range" name="weight" id="weight-knob" min="0" max="100" step="1" value="${state.weight}" style="--value:${state.weight}%" aria-valuetext="标题占 ${state.weight}%"></div></div></div>
 <div id="rank-board">${rankBoard()}</div>
 </div>
 <div class="rank-bottom"><p>仅列各自前五名。连线表示同一篇报道，缺少连线表示另一侧未进前五。排名不代表答案正确率。</p>${clickVal('rerank',ico('replay',16)+'重播连线','plain')}</div>
 <section id="rank-detail"></section>
 </section>`;
}
function rankBoard(){
 const [a,b]=calculateRanks(),left=a.slice(0,5),right=b.slice(0,5);
 const n=Math.max(left.length,right.length);
 if(!n)return blank('没有可比较的结果','换一个检索词，或取消当前的主题和月份筛选。','chart');
 if(![...left,...right].some(r=>r.article_id===state.rankId))state.rankId=(left[0]||right[0]).article_id;
 function rows(list,method){
  return `<div class="rank-col"><h2>${method}</h2>${list.map(r=>{
   const art=byId(r.article_id);
   return clickVal('rank-pick',`<b>${r.rank}</b><span>${esc(choiceTitles[r.article_id]||art.title)}</span>`,'rank-row',`data-id="${r.article_id}" data-lane="${method}" title="${esc(art.title)}" aria-label="${method} 第 ${r.rank} 名 · ${esc(art.title)}" aria-pressed="${r.article_id===state.rankId}"`);
  }).join('')}</div>`;
 }
 return `<div class="ranking" style="--n:${n}">${rows(left,'BM25')}
 <div class="threads"><svg viewBox="0 0 240 ${n*60}" preserveAspectRatio="none" aria-hidden="true">${left.map((r,i)=>{
  const j=right.findIndex(other=>other.article_id===r.article_id);
  const y=i*60+30,z=j*60+30;
  return j<0?'':`<g data-link="${r.article_id}" class="${state.rankId===r.article_id?'picked-line':''}" style="--i:${i}">
  <path class="rank-line" pathLength="1" d="M0 ${y} C114 ${y} 126 ${z} 240 ${z}"/><path class="wire-head" pathLength="1" d="M0 ${y} C114 ${y} 126 ${z} 240 ${z}"/><circle cx="0" cy="${y}" r="3.6"/><circle cx="240" cy="${z}" r="3.6"/></g>`;
 }).join('')}</svg></div>
 ${rows(right,'TF-IDF')}</div><div id="rank-caption" aria-live="polite"></div>`;
}
function rankDetail(id=state.rankId,animate=true,fromRow=null){
 const board=$('#rank-caption');
 const detail=$('#rank-detail');if(!board||!byId(id)){
  if(detail){detail.innerHTML='';delete detail.dataset.ref;}
  return;
 }
 state.rankId=id;
 const both=ranked.map(r=>r.results.find(x=>x.article_id===id));
 const [from,to]=both.map(x=>x?.rank??'—'),art=byId(id);
 $$('.rank-row').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===id)));
 $$('g[data-link]').forEach(g=>g.classList.toggle('picked-line',g.dataset.link===id));
 const key=[id,from,to].join('/');
 if(animate)traceRanking(id,fromRow?.dataset.lane==='TF-IDF');
 if(board.dataset.caption!==key){
  board.dataset.caption=key;
  board.innerHTML=`<div class="rank-caption"><span>BM25 <b>${from}</b> ${ico('right',16)} TF-IDF <b>${to}</b></span>
 <button data-action="read" data-id="${id}" lang="en">${esc(art.title)} ${ico('book',17)}</button></div>`;
  if(!animate)board.getAnimations({subtree:true}).forEach(a=>a.finish());
 }
 const row=both.find(r=>usable(r?.excerpt));
 // Evidence belongs to the selected report, even below rank one.
 const primary=ranked.find(result=>row&&result.results[0]===row);
 const caution=row?.evidence_notice?evidenceAlert(row):primary?evidenceAlert(primary):'';
 const ref=JSON.stringify([state.rankQuery,id,row?.best,row?.excerpt?.start,row?.hit,row?.excerpt?.end,caution]);
 if(detail.dataset.ref===ref)return;
 detail.dataset.ref=ref;
 detail.innerHTML=row?`${caution}<article class="result panel"><div class="result-head">${dateline(art)} ${saveBtn(row.excerpt)}</div>
 ${originalSlip(byPid(row.best).p,row.excerpt,row,false)}
 <div class="result-foot">${verifyBtn(row.excerpt)}${readBtn(row.excerpt)}</div></article>`:'';
 if(!animate)detail.getAnimations({subtree:true}).forEach(a=>a.finish());
}
let boardFrame=0,rankShift=0;
function initRanks(){
 rankDetail(state.rankId,false);
 onExit(()=>{dropFrame(boardFrame);dropFrame(rankShift);boardFrame=rankShift=0;});
}
function traceRanking(id,reversed){
 for(const pen of $$('.wire-head'))runningByElement.get(pen)?.get('pulse')?.cancel();
 for(const row of $$('.rank-row'))runningByElement.get(row)?.get('arrival')?.cancel();
 const link=$$('.threads g').find(el=>el.dataset.link===id);
 const glow=$$('.rank-row[aria-pressed=true]').find(el=>(el.dataset.lane==='BM25')===reversed);
 if(!link||!glow||reduced())return;
 const pen=$('.wire-head',link);
 link.getAnimations({subtree:true}).filter(a=>a.animationName).forEach(a=>a.finish());
 const frames=[{strokeDashoffset:'.084',opacity:0},{opacity:1,offset:.13},
               {opacity:1,offset:.81},{strokeDashoffset:'-1.01',opacity:0}];
 if(reversed)frames.reverse().forEach(frame=>{if('offset' in frame)frame.offset=1-frame.offset;});
 glide(pen,frames,440,{easing:easeBoth,channel:'pulse'});
 glide(glow,[{filter:'brightness(1)'},{filter:'brightness(1.19)',offset:.33},{filter:'brightness(1)'}],255,{delay:326,channel:'arrival'});
}
function rowKey(el){return el.dataset.lane+'|'+el.dataset.id;}
function redrawRank(replay=false){
 dropFrame(boardFrame);boardFrame=0;
 const board=$('#rank-board');if(!board)return;
 const previous=$$('.rank-row',board),old=positions(previous,rowKey);
 const markup=rankBoard();
 const order=ranked.flatMap((col,i)=>col.results.slice(0,5).map(r=>(i?'TF-IDF':'BM25')+'|'+r.article_id));
 const stable=!!previous.length&&order.length===previous.length&&previous.every((el,i)=>rowKey(el)===order[i]);
 if(!replay&&stable){
  rankDetail(state.rankId,false);
  return;
 }
 dropFrame(rankShift);rankShift=0;
 board.classList.toggle('updating',!replay);
 board.innerHTML=markup;
 rankDetail(state.rankId,replay);
 const svg=$('.threads svg',board);
 if(!replay&&!reduced()&&svg&&old.size){
  // Rows and both endpoints use the same displacement in the very same
  // animation frame. Rapid weight changes sample the current, in-flight row.
  const sr=svg.getBoundingClientRect(),sy=svg.viewBox.baseVal.height/sr.height;
  const next=new Map();
  for(const b of $$('.rank-row',board)){
   const k=rowKey(b),r=b.getBoundingClientRect(),last=old.get(k);
   const y=r.top+r.height/2;
   const dy=last?(last.top+last.height/2-y):0;
   // Always keep the panel opaque. If two rows trade places the
   // selected one crosses on top and the rear lettering recedes.
   if(!last)glide($('span',b),[{opacity:.22},{opacity:1}],165,{delay:42});
   const z=b.getAttribute('aria-pressed')==='true'?90:!last?0:dy>0?30:10;
   next.set(k,{b,dy,y:(y-sr.top)*sy,depth:z+6-next.size%5});
  }
  for(const row of next.values()){
   row.front=[...next.values()].filter(other=>other.depth>row.depth&&other.b.dataset.lane===row.b.dataset.lane);
   row.b.style.zIndex=String(row.depth);
  }
  const wires=$$('g[data-link]',svg).map(g=>{
   const a=next.get('BM25|'+g.dataset.link),b=next.get('TF-IDF|'+g.dataset.link);
   return {a,b,strokes:$$('path',g),ends:$$('circle',g)};
  });
  const begin=sceneTime();
  function shift(now){
   if(!svg.isConnected)return;
   const t=reduced()?1:within((now-begin)/285,0,1);
   const rest=Math.pow(1-t,3)*(1+2.4*t);
   for(const {b,dy,y,front} of next.values()){
    b.style.transform=t===1||!dy?'':`translateY(${dy*rest}px)`;
    let gap=60;
    for(const peer of front)gap=Math.min(gap,Math.abs(y-peer.y+(dy-peer.dy)*sy*rest));
    if(t===1)b.style.removeProperty('z-index');
    if(t===1||gap>=54)b.style.removeProperty('--row-ink');
    else b.style.setProperty('--row-ink',String(.1+.9*smoothProgress((gap-14)/40)));
   }
   for(const link of wires){
    const {a,b,strokes,ends}=link;
    const y=a.y+a.dy*sy*rest,z=b.y+b.dy*sy*rest;
    for(const path of strokes)path.setAttribute('d',`M0 ${y} C114 ${y} 126 ${z} 240 ${z}`);
    ends[0].setAttribute('cy',y);ends[1].setAttribute('cy',z);
   }
   if(t<1)rankShift=sceneFrame(shift);else rankShift=0;
  }
  shift(begin);
 }
}
function setWeight(value){
 state.weight=Math.max(0,Math.min(100,Math.floor(+value)));
 const slider=$('#weight-knob');
 slider.value=String(state.weight);
 slider.style.setProperty('--value',state.weight+'%');slider.setAttribute('aria-valuetext','标题占 '+state.weight+'%');
 $('#percentage').textContent=state.weight+'%';$('#body-weight').textContent=(100-state.weight)+'%';
 // Coalesce continuous input, but never defer the final keyboard/reset state.
 if(!reduced()&&slider.matches(':active')&&!touring){
  if(!boardFrame)boardFrame=sceneFrame(()=>redrawRank());
 }else redrawRank();
}
