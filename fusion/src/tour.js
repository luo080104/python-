
// The walkthrough exercises the actual UI. It writes neither notes nor a trail in browser history.
const tourDuration=26900;
let tourState=null;
const chapters=['home','results','verify','rank','atlas','room'];
function syncFilm(){
 const tour=tourState;
 if(!tour)return;
 const hold=tour.held||document.hidden;
 if(hold===tour.frozen)return;
 tour.frozen=hold;
 holdFilm(hold);
 tour.lastTime=null;
 if(hold)cancelAnimationFrame(tourFrame);
 else tourFrame=requestAnimationFrame(tour.run);
 const key=$('[data-action="tour-pause"]');
 const name=tour.held?'继续演示':'暂停演示';
 key.setAttribute('aria-label',name);key.title=name;
 key.setAttribute('aria-pressed',String(tour.held));
 $('#tour').classList.toggle('film-held',tour.held);
}
function pauseTour(){
 if(!tourState)return;
 tourState.held=!tourState.held;syncFilm();
}
document.addEventListener('visibilitychange',syncFilm);

function tell(text){
 $('#narrator').innerHTML='<span>'+esc(text)+'</span>';
}
function showInFrame(selector,offset=90){
 const el=$(selector);if(!el)return;
 const b=el.getBoundingClientRect();
 const max=innerHeight-offset;
 if(b.bottom>max){
  const delta=Math.min(b.top-17,b.bottom-max);
  if(delta>0)scrollBy(0,delta);
 }
}
function tourScene(view,patch={}){
 navigate(view,patch,{replace:true});
}
function startTour(){
 if(touring)return;
 if(modal.open)modal.close();
 dismissSignal();
 const prev=snapshot();
 reel.lag=0;
 tourState={prev,trail:previous.slice(),lastTime:null,elapsed:0,index:0,held:false,frozen:false};
 const rail=$('.timebar');
 rail.innerHTML='<i></i>'+[4170,7940,11850,16150,20950].map(at=>`<b style="left:${100*at/tourDuration}%"></b>`).join('');
 touring=true;previous=[];virtual=null;
 $('#tour').hidden=false;root.classList.add('touring');
 work.inert=true;
 $('#tour [data-action=tour-pause]').focus({preventScroll:true});
 state=fresh();
 render();
 const prompt=$('#query-form input');
 prompt.placeholder='';
 const frames=[
 [0,()=>tell('从一个中文问题开始')],
 [500,()=>{$('.search-field').classList.add('typing');if(reduced())prompt.value=sample;}],
 [2200,()=>{
  prompt.value=sample;prompt.scrollLeft=0;
  searchMotion('tour',resolveSearch({...state,q:sample}).results.length,PRESS_MS);
  tell('在标题和正文中检索');
 }],
 [3170,()=>{
  tourScene('results',{q:sample,lastSearch:sample});
  showInFrame('.result');
  tell('英文报道里写着 43 名青年歌手');
 }],
 [4560,()=>{const exp=$('.expand');if(exp)expandOriginal(exp);tell('展开原段，读前后文');}],
 [5230,()=>showInFrame('.slip')],
 [5670,()=>{saveQuote($('.result .save'));tell('收藏原句，记住它的出处');}],
 [6940,()=>{
  const q=lastResults.results[0].excerpt;
  tourScene('verify',{pid:q.passage_id,start:q.start,end:q.end});
  showInFrame('.comparison');tell('从网页源码还原原段');
 }],
 [9410,()=>tell('逐字核对，定位到同一句话')],
 [10850,()=>{
  tourScene('rank',{rankQuery:'国际合作',rankId:''});
  showInFrame('.ranking');
  tell('用两种方法查“国际合作”');
 }],
 [12500,()=>tell('金线连接同一篇报道的两个排名')],
 [13350,()=>{const other=$$('.rank-row')[1];if(other)rankDetail(other.dataset.id);}],
 [14150,()=>setWeight(56)],
 [15150,()=>{
  tourScene('atlas',{starKey:'',starPage:0});
  showInFrame('#sky-map');
  tell('在主题中点亮“国际合作”');
 }],
 [16300,()=>selectStar('国际合作')],
 [18000,()=>tell('跟随光线，找到关联报道')],
 [19950,()=>{
  tourScene('room',{lakeView:'lake'});
  showInFrame('.academy-hall');
  tell('书院阅览室 · 广州国际校区');
 }],
 [23640,()=>tell('翻阅馆藏，按时间追踪报道')],
 [tourDuration,()=>stopTour()]
 ];
 for(const cue of frames)if(cue[0]>=3170&&cue[0]<tourDuration)cue[0]+=1000;
 const tour=tourState;
 function run(now){
  if(!touring||tourState!==tour||tour.frozen)return;
  if(!document.hidden){
   if(tour.lastTime!=null)tour.elapsed+=Math.max(0,Math.min(350,now-tour.lastTime));
   while(tour.index<frames.length&&tour.elapsed>=frames[tour.index][0]){
    const callback=frames[tour.index++][1];callback();
    if(!touring)return;
   }
   if(tour.elapsed>500&&tour.elapsed<2200&&!reduced()){
    const portion=Math.min(1,(tour.elapsed-500)/1360);
    const word=sample.slice(0,Math.ceil(portion*sample.length));
    if(word!==prompt.value){prompt.value=word;prompt.scrollLeft=prompt.scrollWidth;}
   }
   if(tour.chapter!==state.view){
    tour.chapter=state.view;
    $('.film-chapter').textContent=`0${chapters.indexOf(state.view)+1} / 06`;
   }
   $('.timebar i').style.transform='scaleX('+tour.elapsed/tourDuration+')';
  }
  tour.lastTime=now;
  tourFrame=requestAnimationFrame(run);
 }
 tour.run=run;
 if(document.hidden)syncFilm();else run(performance.now());
}
function stopTour(){
 if(!touring)return;
 cancelAnimationFrame(tourFrame);
 holdFilm(false);reel.lag=0;
 $('#tour').classList.remove('film-held');
 const pause=$('[data-action=tour-pause]');
 pause.setAttribute('aria-pressed','false');
 pause.setAttribute('aria-label','暂停演示');pause.title='暂停演示';
 const {prev,trail}=tourState;
 previous=trail;
 tourState=null;virtual=null;touring=false;root.classList.remove('touring');
 work.inert=false;$('#tour').hidden=true;
 if(!transient)bookmarks=dedupNotes(readStore('notes',bookmarks));
 state.readingSize=prev.data.readingSize;
 restore(prev);
}

