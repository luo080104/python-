// Editorial links between specific revisions. A changed article loses its label.
import {article,articles,DEMO} from './api.js';
import {h,motionOK} from './util.js';
import {firstSentence,excerptRange} from './excerpt.js';
import {saved,toggleSaved,exportMarkdown} from './bookmarks.js';

const series=[
  {name:'巴里孔子学院',entries:[
    ['c640a60310','12c9f28d841fd33f',1,'宣布计划','6 月 17 日发布会宣布计划于 10 月揭牌。','scheduled to be inaugurated in October'],
    ['c640a60790','332c9e482c931395',5,'后续确认','后续报道确认已揭牌。这句话未给出具体日期。','Unveiled in 2026'],
    ['c640a61027','59c569d4ece3b061',1,'院校互访','11 月 18 日，巴里理工大学校长率团到访华工。','visited SCUT']
  ]},
  {name:'新工科暑期学校',entries:[
    ['c640a60396','0a15a14940a9b62e',1,'开幕','7 月 13 日，第三届新工科暑期学校正式启动。','officially launched'],
    ['c640a60431','33ed8af717ebfb31',1,'结业','7 月 25 日，暑期学校在广州国际校区结业。','concluded']
  ]}
];

function item(a,i=0,quote=null,info=null){
  const p=a.passages[i],text=firstSentence(p.text);
  return {a,i,info,quote:excerptRange(p,quote)?quote:
    {passage_id:p.passage_id,text,start:0,end:Array.from(text).length}};
}
function stories(){
  return series.map(({name,entries})=>({name,entries:entries.flatMap(([id,hash,n,label,note,mark])=>{
    const a=article(id);
    if(a?.content_hash!==hash||!a.passages[n-1])return [];
    const entry=item(a,n-1,null,{label,note,mark});
    return entry.quote.text.includes(mark)?[entry]:[];
  })})).filter(s=>s.entries.length>=2);
}

export function storyFor(id){
  if(DEMO)return null;
  return stories().find(s=>s.entries.some(x=>x.a.article_id===id));
}

const action=(label,fn,attrs={})=>h('button',{type:'button',onclick:fn,...attrs},label);
function marked(text,mark){
  if(!mark)return text;
  const i=text.indexOf(mark);
  return [text.slice(0,i),h('mark',{},mark),text.slice(i+mark.length)];
}

export function openFolio(id,preferred=null,results=[]){
  const all=articles().filter(a=>a.passages.length);
  if(DEMO||all.length<2)return;
  const groups=stories();
  let group=id?storyFor(id):groups[0];
  let pair=[];
  const dialog=h('dialog',{class:'folio','aria-labelledby':'folioHeading'});
  const tabs=h('div',{class:'folio-tabs'});
  const ribbon=h('div',{class:'folio-rail'});
  const spread=h('div',{class:'folio-spread'});
  const message=h('span',{role:'status'});
  const indices=new Map(results.map(r=>[r.article_id,r.excerpt]));
  const sorted=[...all].sort((a,b)=>Number(indices.has(b.article_id))-Number(indices.has(a.article_id)));
  function pick(a,quote=indices.get(a.article_id)){
    return item(a,Math.max(0,a.passages.findIndex(p=>p.passage_id===quote?.passage_id)),quote);
  }
  // Keep the chosen event distinct from the two pages currently in view.
  // Read live positions after layout so rapid switches start at the moving dot.
  const cursor=h('span',{class:'rail-cursor','aria-hidden':'true'});
  let active=0;
  function point(k,scroll=false){
    active=k;
    const selected=pair[k].a.article_id;
    const card=spread.children[k];
    for(const node of spread.children)node.classList.toggle('target-page',node===card);
    for(const button of ribbon.querySelectorAll('button')){
      const on=button.dataset.source===selected;
      button.setAttribute('aria-pressed',String(on));
      if(on)cursor.style.left=(button.offsetLeft+button.offsetWidth/2)+'px';
    }
    if(scroll){
      const compact=matchMedia('(max-width:780px)').matches;
      if(compact){
        const offset=card.getBoundingClientRect().top-dialog.getBoundingClientRect().top;
        dialog.scrollTo({top:dialog.scrollTop+offset-bar.offsetHeight-11,
          behavior:motionOK()?'smooth':'instant'});
      }
      if(motionOK()){
        const text=card.querySelector('blockquote');
        text.getAnimations().forEach(a=>a.cancel());
        text.animate([{backgroundColor:'#ca953300'},{backgroundColor:'#e7ba5840',offset:.38},
          {backgroundColor:'#ca953300'}],{duration:680,easing:'ease-out'});
      }
    }
  }
  function chooseEvent(i,scroll=true){
    const x=group.entries[i];
    let k=pair.findIndex(y=>y.a===x.a);
    if(k<0){
      const start=Math.min(Math.max(0,i-1),group.entries.length-2);
      pair=group.entries.slice(start,start+2);
      k=i-start;
      spread.replaceChildren(...pair.map(page));
    }else if(pair[k]!==x){
      pair[k]=x;
      spread.children[k].replaceWith(page(x,k));
    }
    point(k,scroll);
    message.textContent=x.info.label+' · 第 '+(x.i+1)+' 段';
  }
  function start(s,at=0){
    group=s;
    pair=[];
    ribbon.hidden=!s;
    tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===(s?.name||'自选两篇'))));
    if(s){
      ribbon.replaceChildren(...s.entries.map((x,i)=>action(
        [h('time',{},x.a.publication_date),h('b',{},x.info.label)],()=>chooseEvent(i),
        {dataset:{source:x.a.article_id}})),cursor);
      chooseEvent(at,false);
    }else{
      const a=sorted.find(b=>b.article_id===id)||sorted[0];
      pair=[pick(a,preferred||indices.get(a.article_id)),pick(sorted.find(b=>b!==a))];
      drawCustom(0);
    }
    dialog.scrollTop=0;
  }
  function drawCustom(k){
    group=null;
    ribbon.hidden=true;
    ribbon.replaceChildren();
    message.textContent='选择两篇报道，按段核对原句。';
    tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===tabs.lastElementChild)));
    spread.replaceChildren(...pair.map(page));
    point(k);
  }
  tabs.append(...[...groups,null].map(s=>action(s?.name||'自选两篇',()=>start(s))));
  function page(entry,k){
    const {a,i,quote,info}=entry;
    const other=pair[1-k].a;
    const choice=h('select',{'aria-label':'更换第 '+(k+1)+' 篇报道',onchange:e=>{
      pair[k]=pick(article(e.target.value));drawCustom(k);
      spread.children[k].querySelector('select').focus({preventScroll:true});
    }},sorted.filter(b=>b!==other).map(b=>h('option',{value:b.article_id,selected:a===b},a===b?'换一篇 ↕':b.publication_date+' · '+b.title)));
    const pid=quote.passage_id;
    const toggle=action('',()=>{
      try{
        toggleSaved(pid,quote);sync();
        message.textContent=saved(pid,quote)?'原句已加入首页收藏。':'已从收藏移除。';
      }catch{message.textContent='浏览器未能保存，可直接下载摘录。';}
    },{class:'folio-pin'});
    function sync(){
      const checked=saved(pid,quote);
      toggle.closest('.folio-page')?.classList.toggle('kept',checked);
      toggle.textContent=checked?'✓ 已收藏':'＋ 收藏原句';
      toggle.setAttribute('aria-pressed',String(checked));
    }
    sync();
    const step=dir=>{
      const next=i+dir;
      const original=group?.entries.find(x=>x.a===a&&x.i===next);
      pair[k]=original||item(a,next);
      const node=page(pair[k],k);
      spread.children[k].replaceWith(node);
      point(k);
      message.textContent='第 '+(next+1)+' 段';
      const controls=node.querySelectorAll('.folio-turn button');
      const control=controls[dir>0?1:0];
      (control.disabled?controls[dir>0?0:1]:control).focus({preventScroll:true});
      if(motionOK())node.querySelector('blockquote').animate(
        [{opacity:.45,transform:'translateY('+(dir*13)+'px)'},{opacity:1,transform:'none'}],
        {duration:285,easing:'cubic-bezier(.2,.75,.25,1)'});
    };
    return h('section',{class:'folio-page'+(saved(pid,quote)?' kept':''),tabindex:-1},
      h('div',{class:'folio-ref'},h('b',{},'0'+(k+1)),h('span',{},'发布于 '+a.publication_date),choice),
      h('h3',{lang:'en'},a.title),
      info&&h('p',{class:'folio-note'},info.note),
      h('blockquote',{lang:'en'},marked(quote.text,info?.mark)),
      h('div',{class:'folio-turn'},action('←',()=>step(-1),{disabled:i===0,'aria-label':'上一段'}),
        h('span',{},'第 '+(i+1)+' / '+a.passages.length+' 段'),
        action('→',()=>step(1),{disabled:i===a.passages.length-1,'aria-label':'下一段'})),
      h('div',{class:'folio-tools'},toggle,a.source_url&&h('a',{href:a.source_url,target:'_blank',rel:'noopener'},'官网原文 ↗')));
  }
  const bar=h('div',{class:'folio-head'},h('header',{},h('h2',{id:'folioHeading'},'对照阅读'),tabs,
    action('关闭 ×',()=>dialog.close(),{class:'folio-close',autofocus:true})),
    ribbon);
  dialog.append(bar,spread,h('footer',{},message,
      action('下载两条摘录 ↓',()=>exportMarkdown(pair.map(x=>x.quote),message),{class:'folio-export'})));
  document.body.append(dialog);
  const resize=new ResizeObserver(()=>point(active));
  dialog.onclose=()=>{resize.disconnect();dialog.remove();window.dispatchEvent(new Event('scut-bookmarks'));};
  start(group,Math.max(0,group?.entries.findIndex(x=>x.a.article_id===id)??0));
  dialog.showModal();
  point(active,active===1);
  resize.observe(ribbon);
}
