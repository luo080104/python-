
// Navigation stays in this document, including when opened from a USB drive.
const routes={home,room,results,read:readArticle,pair:pairPage,verify:verifyPage,saved:showSaved,
 audit,rank:rankPage,atlas:atlasPage};
const revision=Math.random().toString(36).slice(2);
let navigationEnabled=true,movePending=false;
const timeline=new Map();
let entry=0;
function routeFromUrl(){
 const [name,identity,start,end]=location.hash.slice(1).split('/');
 const view=Object.hasOwn(routes,name)?name:'home';
 const init={...fresh(),view};
 if(['verify','read'].includes(view)&&byPid(identity)){
  const q=clipQuote(identity,start,end)||selectedQuote(identity,start);
  Object.assign(init,{pid:identity,start:q.start,end:q.end,aim:true});
 }
 if(name==='gzic'){init.view='results';init.q=campusLabel;}
 if(name==='bridge'){init.view='room';init.lakeView='bridge';}
 if(view==='results')init.q=sample;
 return init;
}
function pageHash(){
 if(state.view==='room'&&state.lakeView==='bridge')return '#bridge';
 if(state.view==='results'&&isCampus(state.q))return '#gzic';
 return '#'+state.view+(['read','verify'].includes(state.view)?'/'+state.pid+'/'+activeQuote().start+'/'+activeQuote().end:'');
}
function refreshLink(add=false){
 if(touring||!navigationEnabled)return;
 try{
  const id=add?++entry:entry;
  history[add?'pushState':'replaceState']({revision,id},'',pageHash());
 }catch{navigationEnabled=false;}
}
function snapshot(){
 const data=structuredClone(state);
 if(state.view==='home')data.queryDraft=$('#query-form input')?.value||'';
 if(state.view==='room')data.visited=true;
 if(state.view==='read')data.aim=false;
 const buttons=$$('[data-action]',work);
 return {data,top:scrollY,focusAt:buttons.indexOf(document.activeElement),id:entry,
 draft:$('#query-form input')?.value,rankDraft:$('#rank-form input')?.value};
}
function restore(snap){
 if(!snap)return;
 dismissSignal();
 state={...snap.data,readingSize:state.readingSize};
 render({top:snap.top,revisit:true});
 if(snap.draft!=null&&$('#query-form input'))$('#query-form input').value=snap.draft;
 if(snap.rankDraft!=null&&$('#rank-form input'))$('#rank-form input').value=snap.rankDraft;
 const target=$$('[data-action]',work)[snap.focusAt];
 if(target&&target.getBoundingClientRect().top>0&&target.getBoundingClientRect().top<innerHeight)target.focus({preventScroll:true});
 backCue(target);refreshLink();
}
function remember(){
 const snap=snapshot();
 timeline.set(entry,{snap,parents:previous.slice(-28)});
 if(timeline.size>72)timeline.delete(timeline.keys().next().value);
 return snap;
}
function back(){
 if(touring||movePending)return;
 if(previous.length&&navigationEnabled&&history.state?.revision===revision&&entry>0){
  movePending=true;history.back();
  setTimeout(()=>movePending=false,480);return;
 }
 if(previous.length)restore(previous.pop());else navigate('home',{}, {replace:true});
}
window.addEventListener('popstate',event=>{
 dismissSignal();
 if(modal.open)modal.close();
 if(touring)stopTour();
 movePending=false;
 const pos=event.state;
 if(pos?.revision===revision&&timeline.has(pos.id)){
  remember();entry=pos.id;
  const target=timeline.get(entry);previous=target.parents.slice();
  restore(target.snap);
 }else{
  previous=[];entry=0;timeline.clear();
  state=routeFromUrl();render();refreshLink();
 }
});
function navigate(view,patch={},opts={}){
 if(!Object.hasOwn(routes,view))return;
 if(modal.open)modal.close();
 const shot=incoming(view);
 if(!touring&&!opts.replace){
  previous.push(remember());
  if(previous.length>28)previous.shift();
 }
 dismissSignal();
 state={...state,view,aim:false,visited:false,...patch};
 if(view==='home')Object.assign(state,{topic:'',month:'',weight:30});
 render(opts);
 refreshLink(!opts.replace);
 if(!opts.revisit)enterRoute(shot,view);
}
function render(opts={}){
 if(delivery){clearTimeout(delivery.timer);delivery=null;}
 clearPress();stopClips();epoch++;waiting=false;
 windowCleanups.splice(0).forEach(fn=>fn());
 const view=state.view;
 root.dataset.view=view;
 document.title='SCUT Insight · '+viewNames[view];
 header();footer();
 main.innerHTML=routes[view]();
 if(!touring&&!opts.partial)main.focus({preventScroll:true});
 initDesk();
 if(view==='room'){roomTotal();initCalendar();placeIndex($('.archive-tabs'));}
 if(view==='rank')initRanks();
 if(view==='audit'){
  currentReport=null;observeAudit();
  const video=$('.slime video');video.onerror=()=>{if(video.isConnected)auditStyle(false);};
  if(video.error)auditStyle(false);
 }
 if(view==='verify')alignScan();
 if(view==='atlas')initAtlas();
 if(opts.revisit){
  for(const anim of main.getAnimations({subtree:true})){
   if(Number.isFinite(anim.effect?.getComputedTiming()?.endTime))anim.finish();
  }
 }
 scrollTo(0,opts.top||0);
 if(view==='read'&&state.aim&&!opts.revisit){
  const tag=$('.sentence.targeted');
  if(tag){
   const rect=tag.getBoundingClientRect();
   if(rect.bottom+64>innerHeight||rect.top<50)scrollTo(0,Math.max(0,rect.top-innerHeight*.28));
  }
 }
}
function fromElement(el){
 const {pid,start=0,end}=el.dataset;
 if(!byPid(pid))return null;
 return end!=null?clipQuote(pid,start,end):selectedQuote(pid,start);
}
function openTab(page){
 if(page===state.view){
  if(page==='home')$('#query-form input').focus({preventScroll:true});
  scrollTo({top:0,behavior:reduced()?'instant':'smooth'});return;
 }
 if(page==='rank'){
  const query=state.view==='results'?state.q:state.view==='home'?limitQuery($('#query-form input').value):'';
  navigate(page,{rankQuery:query||state.rankQuery||'国际合作',rankId:''});return;
 }
 if(page==='verify'&&state.view==='results'){
  const rows=lastResults.results.slice(0,state.limit);
  const row=rows.find(r=>r.article_id===state.activeResult&&usable(r.excerpt))||rows.find(r=>usable(r.excerpt));
  if(row)return openQuote(resultChoice(row).q,'verify');
 }
 if(page==='atlas')return navigate(page,{starKey:'',starPage:0});
 navigate(page);
}
function runAction(el,keyboard=false){
 const d=el.dataset,action=d.action;
 if(action==='tour-pause'){pauseTour();return;}
 if(action==='tour-exit'){stopTour();return;}
 if(touring||el.disabled||movePending)return;
 captureTrigger(el);
 const card=el.closest('.result[data-article]');
 if(card)state.activeResult=card.dataset.article;
 if(action==='close'){closeSheet();return;}
 if(el.closest('dialog'))modal.close();
 switch(action){
  case 'go':openTab(d.page);break;
  case 'back':back();break;
  case 'why':why();break;
  case 'menu':menu();break;
  case 'about':about();break;
  case 'tour':startTour();break;
  case 'motion':
   if(!systemMotion){lowMotion=!lowMotion;writeStore('motion',lowMotion);applyMotion();}
   signal(systemMotion?'正在遵循系统的减少动态效果设置':reduced()?'已减少动效':'已恢复动效');break;
  case 'search-dial':submitQuestion($('#query-form input').value,'dial');break;
  case 'example':submitQuestion(d.q,'example');break;
  case 'method':
   if(state.method===d.method||waiting)return;
   state.method=d.method;
   if(state.view==='results')refreshResults();
   else $$('.method').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.method===state.method)));
   break;
  case 'filters':toggleFilters(el,keyboard);break;
  case 'clear-facet':
   if(d.facet==='topic'||d.facet==='month'){state[d.facet]='';refreshResults();}
   break;
  case 'reset-filters':
   state.topic='';state.month='';
   if(d.scope!=='facets'){state.weight=30;state.method='bm25';}
   refreshResults();break;
  case 'expand':expandOriginal(el);break;
  case 'step-quote':stepQuote(el,+d.step);break;
  case 'more':showMore();break;
  case 'bookmark':saveQuote(el);break;
  case 'copy':copyQuote(fromElement(el));break;
  case 'read':{
   if(d.pid)return openQuote(fromElement(el));
   const a=byId(d.id);
   if(a)navigate('read',{pid:a.passages[0].passage_id,start:0,end:null});
   break;
  }
  case 'verify':openQuote(fromElement(el),'verify');break;
  case 'pair-default':compareTexts();break;
  case 'pair-add':compareTexts(d.id);break;
  case 'pair-saved':compareTexts(byPid(d.pid).a.article_id,fromElement(el));break;
  case 'step-leaf':changeLeaf(+el.closest('[data-leaf]').dataset.leaf,'',+d.step);break;
  case 'view-spot':
   if(state.lakeView!==d.place){state.lakeView=d.place;
    $$('.view-switch button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.place===d.place)));
    switchCampusView();refreshLink();
   }
   break;
  case 'campus-stories':campusStories();break;
  case 'room-topic':state.roomTopic=d.topic;refreshRoom();break;
  case 'pick-month':state.roomMonth=state.roomMonth===d.value?'':d.value;refreshRoom();break;
  case 'clear-room':
   Object.assign(state,{roomTopic:'',roomYear:'',roomMonth:'',roomText:''});$('#room-search').value='';refreshRoom();break;
  case 'more-room':state.roomLimit+=12;refreshRoom(false,true);break;
  case 'smaller':readingSize(-1);break;
  case 'larger':readingSize(1);break;
  case 'select-quote':chooseQuote(el);break;
  case 'source-choice':sourceChoice();break;
  case 'change-source':selectSource(byId(d.id).passages[0].passage_id);break;
  case 'recheck':recheck();break;
  case 'inspect':runInspection();break;
  case 'slime':auditStyle(true);break;
  case 'optic-meter':auditStyle(false);break;
  case 'report':if(currentReport)makeDownload('SCUT-audit.json',JSON.stringify(currentReport,null,2),'application/json');break;
  case 'load':$('#load-quotes').click();break;
  case 'md':case 'json':downloadNotes(action);break;
  case 'rank-pick':rankDetail(d.id,true,el);break;
  case 'rerank':redrawRank(true);break;
  case 'rank-reset':setWeight(30);break;
  case 'rank-unfilter':state.topic='';state.month='';el.remove();redrawRank(true);break;
  case 'star':selectStar(d.key);break;
  case 'star-reset':resetStars();break;
  case 'star-page':switchStars(Number(d.step));break;
  case 'star-replay':selectStar(state.starKey,true);break;
 }
}
document.addEventListener('click',event=>{
 const target=event.target.closest('[data-action]');
 if(target){runAction(target,event.detail===0);return;}
 if(event.target===modal){
  const r=modal.getBoundingClientRect();
  if(event.clientY<r.top||event.clientY>r.bottom||event.clientX<r.left||event.clientX>r.right)modal.close();
 }
 if(event.target.closest('.skip')){event.preventDefault();main.focus();}
});
document.addEventListener('submit',event=>{
 event.preventDefault();if(touring)return;
 const form=event.target,input=$('input',form);
 if(form.id==='query-form')submitQuestion(input.value,document.activeElement===input?'enter':'button');
 if(form.id==='rank-form'){
  state.rankId='';state.rankQuery=limitQuery(input.value)||'国际合作';input.value=state.rankQuery;input.blur();redrawRank(true);
 }
});
document.addEventListener('input',e=>{
 const el=e.target;
 if(waiting&&el.matches('#query-form input'))cancelQuestion();
 if(el.id==='room-search'){state.roomText=el.value;refreshRoom(false);}
 if(el.id==='source-filter')showSourceList(el.value);
 if(el.id==='weight-knob')setWeight(el.value);
});
document.addEventListener('change',e=>{
 const el=e.target,v=el.value;
 if(el.id==='load-quotes'){restoreNotes(el);return;}
 switch(el.dataset.field){
  case 'month':case 'topic':state[el.dataset.field]=v;refreshResults();break;
  case 'roomYear':setYear(v);break;
  case 'roomMonth':state.roomMonth=v;refreshRoom();break;
  case 'pair0':case 'pair1':changeLeaf(Number(el.dataset.field.slice(4)),v);break;
  case 'verifyPart':selectSource(v);break;
  case 'starPick':if(v)selectStar(v);else resetStars();break;
 }
});
document.addEventListener('keydown',event=>{
 if(event.isComposing||event.altKey||event.metaKey||event.ctrlKey||modal.open)return;
 if(touring&&event.code==='Space'&&!event.target.closest('button')&&!event.isComposing){
  event.preventDefault();if(!event.repeat)pauseTour();return;
 }
 if(event.key==='Escape'&&touring){event.preventDefault();stopTour();return;}
 if(event.key==='Escape'&&waiting&&!touring){
  event.preventDefault();cancelQuestion();$('#query-form input')?.focus({preventScroll:true});return;
 }
 if(event.key==='Escape'&&!touring&&state.view==='results'&&state.filtersOpen&&$('.filter-toggle').offsetWidth&&event.target.closest('.search-pane,.filter-toggle')){
  event.preventDefault();toggleFilters($('.filter-toggle'),true);return;
 }
 if(touring||event.target.matches('textarea,input,select'))return;
 if(event.target.matches('.quote-step')&&['ArrowLeft','ArrowRight'].includes(event.key)){
  event.preventDefault();stepQuote(event.target,event.key==='ArrowLeft'?-1:1);return;
 }
 if(event.key==='Escape'){
  if(state.view==='atlas'&&state.starKey)resetStars();
  else if(state.view!=='home')back();
 }
 if(event.key==='/'){
  event.preventDefault();
  if(!$('#query-form'))openTab('home');
  $('#query-form input')?.focus();
 }
});
let mouseFrame;
document.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||reduced()||touring)return;
 const box=e.target.closest('.bronze,.access,.academy-hall,.source-identity');
 if(!box)return;
 cancelAnimationFrame(mouseFrame);
 mouseFrame=requestAnimationFrame(()=>{
  if(!box.isConnected)return;
  const rect=box.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
  box.style.setProperty('--mx',x+'px');box.style.setProperty('--my',y+'px');
  box.style.setProperty('--rx',(x/rect.width-.5).toFixed(3));box.style.setProperty('--ry',(y/rect.height-.5).toFixed(3));
 });
},{passive:true});
if('scrollRestoration' in history)history.scrollRestoration='manual';
state=routeFromUrl();render();refreshLink();

