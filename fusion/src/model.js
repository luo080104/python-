const root=document.body,main=$('main'),work=$('#work'),screenEl=$('#screen'),modal=$('#modal');
const articles=new Map(corpus.articles.map(a=>[a.article_id,a]));
const parts=new Map(corpus.articles.flatMap(a=>a.passages.map(p=>[p.passage_id,{a,p}])));
const byId=id=>articles.get(id),byPid=id=>parts.get(id);
const engine=createFusionSearch(corpus,indexCorpus);
const topics=['科研进展','国际合作','人才培养','校园活动'];
const dates=corpus.articles.map(a=>a.publication_date).sort();
const months=[...new Set(dates.map(v=>v.slice(0,7)))].reverse();
const years=[...new Set(months.map(v=>v.slice(0,4)))];
const latest=dates.at(-1).replaceAll('-','.');
const sample='华工合唱团多少人参演？';
const gzicTitle='Guangzhou International Campus';
const campusLabel='广州国际校区';
function isCampus(value){
 const key=String(value).toLowerCase().replace(/[？?，。,！!\s]/g,'').replace(/^(?:华南理工大学|华工)(?:的)?/,'');
 return /^(?:(?:查找|关于|有哪些))?(?:(?:广州)?国际校区|gzic|(?:guangzhou)?internationalcampus)(?:(?:的|有|有哪些|有什么|相关|最近|最新|近期)*(?:新闻|报道|活动|消息|相关报道|信息|资讯|有哪些|最近新闻)?)?$/i.test(key);
}
// UI aliases enter the original phrase parser. No pre-ranked campus results.
const asQuery=value=>isCampus(value)?'"'+gzicTitle+'"':value;
const campusArticles=corpus.articles.filter(a=>[a.title,...a.passages.map(p=>p.text)].some(t=>/\bGuangzhou International Campus\b/i.test(t)));
const campusSet=new Set(campusArticles.map(a=>a.article_id));
const sampleId='c640a61176',startPid=byId(sampleId).passages[0].passage_id;
const examples=['人工智能','国际合作','国际校区'];
const choiceTitles={
 c640a61176:'华工合唱团登上国家大剧院舞台',
 c640a61054:'华工加入联合国大学全球人工智能网络',
 c640a61053:'华工团队参与全球海洋氮循环研究',
 c640a60430:'校长杨中民率团赴香港交流',
 c640a60606:'中新科技教育合作理事会会议',
 c640a59460:'唐洪武率团推进亚太地区合作',
 c640a60609:'唐洪武率团赴香港深化跨境合作',
 c640a60177:'华工代表团赴欧洲加强国际合作',
 c640a60790:'华工走访三所欧洲孔子学院',
 c640a60310:'巴里孔子学院筹建计划',
 c640a61027:'巴里理工大学校长到访华工',
 c640a60396:'新工科暑期学校开幕',
 c640a60431:'新工科暑期学校结业',
 c640a61175:'广州国际校区举办第四届国际文化节'
};
const chosenThemes=[sampleId,'c640a61054','c640a61053'];
const navItems=[['home','搜新闻'],['room','书院阅览室'],['atlas','按主题找'],['rank','比较排名'],['verify','原文核对']];
const viewNames={home:'新闻检索台',room:'书院阅览室',atlas:'按主题找',rank:'比较排名',verify:'原文核对',saved:'我的收藏',read:'阅读报道',results:'检索结果',pair:'双篇对读',audit:'馆藏检查'};
const preferences=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=matchMedia('(max-width:760px)');
const layerKey='scut-insight-fusion/1/';
let transient=false;
function readStore(key,otherwise){
 try{return JSON.parse(localStorage.getItem(layerKey+key)??'null')??otherwise;}
 catch{transient=true;return otherwise;}
}
function writeStore(key,value){
 if(transient)return;
 try{localStorage.setItem(layerKey+key,JSON.stringify(value));}catch{transient=true;}
}
let lowMotion=readStore('motion',false)===true;
// Read the initial preference once. A frame polling .matches can observe a
// new value before the change event, leaving the button and canvas out of sync.
// Use the same notification for rendering, pause and the preference control.
let systemMotion=preferences.matches;
const reduced=()=>systemMotion||lowMotion;
function applyMotion(){
 root.classList.toggle('quiet-motion',reduced());
 for(const key of $$('[data-action=motion]')){
  key.setAttribute('aria-pressed',String(reduced()));
  key.textContent=reduced()?'已减少动效':'减少动效';
 }
 root.dispatchEvent(new Event('motionchange'));
}
preferences.addEventListener('change',event=>{
 systemMotion=event.matches;
 applyMotion();
});
applyMotion();
const fresh=()=>({view:'home',q:'',method:'bm25',weight:30,topic:'',month:'',limit:6,
  roomYear:'',roomMonth:'',roomTopic:'',roomLimit:12,roomText:'',lakeView:'lake',pid:startPid,start:0,
  openRows:[],quoteChoices:{},activeResult:'',rankQuery:'国际合作',rankId:'',starKey:'',starPage:0,starFilter:'',pair:[null,null],
  readingSize:Math.min(3,Math.max(1,Number(readStore('type',2))||2)),queryDraft:'',lastSearch:null,filtersOpen:false});
let state=fresh(),previous=[],epoch=0,waiting=false,touring=false,virtual=null,tourFrame=null;
let lastResults=null,windowCleanups=[],noticeTime=0;
const clickVal=(action,label,cls='',extra='')=>`<button type="button" class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
function commandPage(view,label,cls='',extra=''){
 return clickVal('go',label,cls,`data-page="${view}" ${extra}`);
}
const articleButton=(id,label,cls='',pid='',start=0)=>clickVal('read',label,cls,`data-id="${id}" data-pid="${pid}" data-start="${start}"`);
const niceDate=day=>day.replaceAll('-','.');
const labelTopic=t=>`<span class="topic-label">${esc(t)}</span>`;
const dateline=a=>`<div class="meta">${labelTopic(a.topic)}<time datetime="${a.publication_date}">${niceDate(a.publication_date)}</time></div>`;
const safeSource=a=>officialSource(a)?`<a href="${esc(a.source_url)}" target="_blank" rel="noopener noreferrer" title="新窗口打开华工英文新闻">${ico('book',16)} 官网原文</a>`:'';
function dismissSignal(){
 const el=$('#toast');
 clearTimeout(noticeTime);el.classList.remove('show');el.inert=true;
 el.querySelector('button')?.remove();el.removeAttribute('data-kind');
}
function signal(msg,kind='',undo=null){
 const el=$('#toast');
 clearTimeout(noticeTime);
 el.dataset.kind=kind;
 const anchor=sourcePoint&&performance.now()-sourcePoint.when<650?sourcePoint:null;
 // Do not cover the control the reader just tapped at the foot of a page.
 el.classList.toggle('high',!!anchor&&anchor.y>innerHeight-145);
 el.inert=false;
 el.innerHTML=(kind==='pin'?ico('pin',17):kind==='copy'?ico('check',17):'')+'<span>'+esc(msg)+'</span>';
 if(undo){
  const btn=document.createElement('button');btn.type='button';btn.textContent='撤销';
  btn.addEventListener('click',()=>{dismissSignal();undo();},{once:true});
  el.append(btn);
 }
 el.classList.add('show');
 const hide=()=>{
  if(el.matches(':focus-within,:hover')){noticeTime=setTimeout(hide,1200);return;}
  dismissSignal();
 };
 noticeTime=setTimeout(hide,undo?6000:2300);
}
function paperSpans(p){
 const points=Array.from(p.text);
 return (corpus.index.spans[p.passage_id]||[]).map(([start,end])=>({passage_id:p.passage_id,start,end,text:points.slice(start,end).join('')}));
}
function quoteOf(p,start=0){const spans=paperSpans(p);return spans.find(q=>q.start===Number(start))||spans[0]||{passage_id:p.passage_id,start:0,end:Array.from(p.text).length,text:p.text};}
function selectedQuote(pid,pos=0){const p=byPid(pid)?.p;return p&&quoteOf(p,pos);}
function usable(q){
 const entry=byPid(q?.passage_id);
 return !!entry&&!!excerptRange(entry.p,q);
}
function asNote(q){
 if(!usable(q))return null;
 const {a}=byPid(q.passage_id);
 return {article_id:a.article_id,title:a.title,source_url:a.source_url,content_hash:a.content_hash,
  publication_date:a.publication_date,passage_id:q.passage_id,start:q.start,end:q.end,text:q.text};
}
const noteKey=q=>q.passage_id+'@'+q.start;
function resolveStored(item){
 if(!usable(item))return null;
 const row=asNote(item);
 if(item.article_id!==row.article_id||item.content_hash!==row.content_hash||item.source_url!==row.source_url)return null;
 return row;
}
function dedupNotes(array){
 const safe=new Map();
 for(const entry of Array.isArray(array)?array:[]){
  const q=resolveStored(entry);if(q)safe.set(noteKey(q),q);
 }
 return [...safe.values()];
}
let bookmarks=dedupNotes(readStore('notes',[]));
const savedNotes=()=>virtual?[virtual,...bookmarks.filter(b=>noteKey(b)!==noteKey(virtual))]:bookmarks;
const marked=q=>q&&savedNotes().some(b=>noteKey(b)===noteKey(q));
function pushNotes(){writeStore('notes',bookmarks);}
function saveBtn(q,label=true){
 if(!usable(q))return '';
 const yes=marked(q);
 return clickVal('bookmark',ico('bookmark',17)+(label?`<span>${yes?'已收藏':'收藏原句'}</span>`:''),'save'+(yes?' filled':''),`data-pid="${q.passage_id}" data-start="${q.start}" data-end="${q.end}" aria-pressed="${yes}" aria-label="${yes?'取消收藏这句原文':'收藏这句原文'}"`);
}
function clipQuote(pid,start,end){
 const p=byPid(pid)?.p;if(!p)return null;
 const q={passage_id:pid,start:+start,end:+end,text:Array.from(p.text).slice(+start,+end).join('')};
 return usable(q)?q:null;
}
function makeDownload(name,txt,type){
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([txt],{type}));a.href=url;a.download=name;
 root.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function after(ms,fn){const cur=epoch;return setTimeout(()=>{if(cur===epoch)fn()},ms);}
function onExit(fn){windowCleanups.push(fn);}
function laterMotion(ms,fn){if(reduced())fn();else after(ms,fn);}
function titleCase(title){return esc(title).replace(/\s+/g,' ');}
function selectField(label,what,choices,current,cls=''){
 return `<label class="select-wrap ${cls}"><span class="sr">${esc(label)}</span><select aria-label="${esc(label)}" data-field="${what}">${choices.map(([id,txt])=>`<option value="${esc(id)}" ${String(id)===String(current)?'selected':''}>${esc(txt)}</option>`).join('')}</select>${ico('down',15)}</label>`;
}
function backBtn(defaultText='返回首页'){
 const target=previous.at(-1);
 return clickVal('back',target?'返回'+({home:'检索台',read:'报道',results:'检索结果',room:'阅览室',atlas:'主题',verify:'核对页',rank:'排名',saved:'收藏',pair:'对读',audit:'馆藏检查'})[target.data.view]:defaultText,'back');
}
function upTitle(txt,description='',tools=''){
 return `<div class="page-intro"><div><h1>${txt}</h1>${description?`<p>${description}</p>`:''}</div><div class="page-tools">${tools}${backBtn()}</div></div>`;
}
function objectFromPid(pid){const hit=parts.get(pid)||parts.get(startPid);return {a:hit.a,p:hit.p};}
function isSuitable(s){return typeof s==='string'&&s.trim().length>0;}
function limitQuery(s){return String(s||'').trim().slice(0,140);}

