// The index supplies exact code-point offsets. Never fabricate a quote if the source is absent.
function byTerms(text,hits=[],inkAnswer=false){
 const wanted=hits.filter(t=>/^[a-z0-9-]{2,40}$/i.test(t));
 const question=state.view==='rank'?state.rankQuery:state.q;
 if(inkAnswer&&/(?:多少|几名|how (?:many|much)|number of)/i.test(question)){
  const groups=text.match(/\b\d{1,3}(?:,\d{3})* (?:[a-z]{2,14} )?(?:people|singers?|participants?|countries|regions|students?|scholars?|universities|experts?|members?|athletes?)\b/gi);
  if(groups)wanted.push(...groups);
 }
 if(isCampus(question))wanted.push(gzicTitle);
 if(!wanted.length)return esc(text);
 wanted.sort((a,b)=>b.length-a.length);
 const re=new RegExp('(^|[^A-Za-z0-9])('+wanted.join('|')+')(s?)(?=[^A-Za-z0-9]|$)','gi');
 let html='',cursor=0;
 for(const match of text.matchAll(re)){
  const start=match.index+match[1].length,end=match.index+match[0].length;
  html+=esc(text.slice(cursor,start))+'<mark>'+esc(text.slice(start,end))+'</mark>';cursor=end;
 }
 return html+esc(text.slice(cursor));
}
function highlight(text,q){
 const points=Array.from(text);
 if(!q||points.slice(q.start,q.end).join('')!==q.text)return esc(text);
 return esc(points.slice(0,q.start).join(''))+'<mark class="selected-quote">'+esc(q.text)+'</mark>'+esc(points.slice(q.end).join(''));
}
function tinyNav(q,action,label,cls='plain'){
 return clickVal(action,label,cls,`data-pid="${q.passage_id}" data-start="${q.start}" data-end="${q.end}"`);
}
function verifyBtn(q,txt='核对原文',cls='plain check-quote'){
 return tinyNav(q,'verify',ico('scan',17)+txt,cls);
}
function readBtn(q,txt='阅读全文',cls='plain'){
 return tinyNav(q,'read',ico('book',16)+txt,cls);
}
function originalSlip(p,q,hits,open=false,allowToggle=true){
 const x=excerptRange(p,q);
 if(!x)return '';
 const before=p.text.slice(0,x.start).trim(),after=p.text.slice(x.end).trim();
 const part=(label,text)=>text?`<div class="context ${label}" aria-hidden="${!open}"><div><p lang="en">${esc(text)}</p></div></div>`:'';
 return `<div class="slip paper ${open?'opened':''}" id="slip-${p.passage_id}">
 <div class="slip-info"><span>${ico('line',15)} 英文原句 <i></i> 第 ${p.ordinal} 段</span>
 ${(before||after)&&allowToggle?clickVal('expand',`<span>${open?'收起原段':'展开原段'}</span>${ico('down',14)}`,'expand',`aria-expanded="${open}" aria-controls="slip-${p.passage_id}" data-pid="${p.passage_id}"`):''}
 </div>${part('pre',before)}<p class="quote" lang="en">${byTerms(q.text,hits,true)}</p>${part('post',after)}</div>`;
}
function resultCard(row,i){
 const a=byId(row.article_id),p=byPid(row.best)?.p;
 const q=usable(row.excerpt)&&p?.passage_id===row.excerpt.passage_id?row.excerpt:null;
 const full=state.openRows.includes(row.best);
 const meta=`<div class="meta"><b class="rank-no">${String(row.rank).padStart(2,'0')}</b>${labelTopic(a.topic)}<time>${niceDate(a.publication_date)}</time></div>`;
 const title=`<span lang="en">${titleCase(a.title)}</span>`;
 return `<article class="result panel" data-article="${a.article_id}" style="--j:${Math.min(i,4)}"><div class="result-head">${meta}${q?saveBtn(q):''}</div>
 <h2>${q?tinyNav(q,'read',title,'headline'):articleButton(a.article_id,title,'headline')}</h2>
 ${q?originalSlip(p,q,row.hit,full):'<p class="caution">标题相关，未定位到对应的英文原句。</p>'}
 <div class="result-foot">${q?verifyBtn(q):''}<div class="tail">${q?tinyNav(q,'copy','复制原句','copy'):''}${q?readBtn(q):articleButton(a.article_id,'阅读全文','plain')}</div></div>
 </article>`;
}
function blank(title,hint,icon='search',actions=''){
 return `<div class="empty panel">${icon==='bookmark'?catalogueMark():ico(icon,35)}<h2>${title}</h2><p>${hint}</p>${actions}</div>`;
}
function searchOptions(){
 const m=selectField('按发布日期筛选','month',[['','全部月份'],...months.map(v=>[v,v.replace('-',' 年 ')+' 月'])],state.month);
 const t=selectField('按新闻主题筛选','topic',[['','全部主题'],...topics.map(v=>[v,v])],state.topic);
 return `<aside id="facet-panel" class="search-pane panel ${state.filtersOpen?'exposed':''}"><h2>检索条件</h2><span class="caption">主题和月份</span>
 <div class="filter-pair">${t}${m}</div>
 <div class="order-options"><span class="caption">检索方式 ${clickVal('why',ico('info',16),'why','aria-label="检索方式说明"')}</span>${methodSwitch()}</div>
 <button class="score-link" data-action="go" data-page="rank">${ico('chart',18)} 比较排名</button>
 ${clickVal('reset-filters','重置检索条件','plain',state.topic||state.month||state.weight!==30?'':'hidden')}
 <details class="parse-info"><summary>如何匹配</summary><div class="parse-body">${parserInfo()}</div></details>
 </aside>`;
}
function parserInfo(){
 const parsed=lastResults.parsed;
 const description=isCampus(state.q)?'按英文全称 Guangzhou International Campus 匹配标题和正文。':parsed.phrase?'引号内的英文短语按原词匹配。':parsed.research_overview?'综合科研主题、成果和新近度排序。':parsed.recency?'按匹配程度与新近度共同排序。':`标题权重 ${state.weight}%，正文权重 ${100-state.weight}%。${lastResults.intent?'另考虑问句意图。':''}`;
 return `<p>${description}</p>${parsed.added?.length?`<p>中文扩展词</p><span lang="en">${esc(parsed.added.join(' · '))}</span>`:''}`;
}
let precomputed=null;
function resolveSearch(s=state){
 const options={q:asQuery(s.q),method:s.method,topic:s.topic||undefined,month:s.month||undefined,title_weight:s.weight/100};
 const key=JSON.stringify(options);
 if(precomputed?.key!==key)precomputed={key,response:engine(options)};
 return precomputed.response;
}
function resultList(){
 const {results:rows,status,evidence_notice}=lastResults;
 if(!rows.length){
 const filtered=state.topic||state.month;
 return blank(status==='blank'?'试试更具体的检索词':'没有找到相关报道',filtered?'可以取消当前主题或月份限制。':'可以试试英文原词，或从这些主题开始。','search',filtered?clickVal('reset-filters','清除筛选条件','primary'):suggestions());
 }
 const uncertain=!!evidence_notice||status==='no_reliable_evidence';
 return `${uncertain?`<div class="caution" role="status">${ico('info',18)}<span>现有原句不足以回答这个问题。下方是相关报道，引用前请核对原文。</span></div>`:''}
 <div class="result-list">${rows.slice(0,state.limit).map(resultCard).join('')}</div>
 ${state.limit<rows.length?clickVal('more','查看更多报道','secondary more'):''}`;
}
function results(){
 lastResults=resolveSearch();
 return `<section class="wrap search-page">
 <div class="query-top">${searchField(state.q,true)}</div>
 <div class="search-layout">${searchOptions()}<div class="found"><div class="result-count"><h1><strong class="result-label">相关报道</strong> <span class="match-reading" aria-live="polite" aria-atomic="true"><b>${lastResults.results.length}</b> <i class="match-unit">篇</i></span></h1>
 ${clickVal('filters',ico('options',16)+(state.topic||state.month?'已筛选':'筛选'),'secondary filter-toggle',`aria-controls="facet-panel" aria-expanded="${state.filtersOpen}"`)}
 ${commandPage('rank',ico('chart',17)+'比较排名','plain rank-mobile')}</div>
 <p class="alias-hint" ${isCampus(state.q)?'':'hidden'}>按英文全称 <span lang="en">Guangzhou International Campus</span> 匹配</p>
 <div class="result-feed">${resultList()}</div></div></div>
 </section>`;
}
let delivery=null;
function cancelQuestion(){
 if(!delivery)return;
 clearTimeout(delivery.timer);delivery=null;
 releaseQuestion();
}
function releaseQuestion(){
 waiting=false;
 $('.machine')?.classList.remove('executing');
 const form=$('#query-form');
 form?.classList.remove('working');
 form?.removeAttribute('aria-busy');
 if(form)delete form.dataset.trigger;
 activeDesk?.reset();
}
function searchMotion(source,quantity,ms){
 const form=$('#query-form');
 form.style.setProperty('--run',ms+'ms');
 form.setAttribute('aria-busy','true');
 form.dataset.trigger=source;
 form.classList.add('working');
 $('.machine')?.classList.add('executing');
 activeDesk?.drive(source,quantity,ms);
}
function submitQuestion(raw,source='button'){
 if(waiting)return;
 const query=limitQuery(raw)||sample;
 const input=$('#query-form input');
 if(input){input.value=query;input.blur();input.scrollLeft=0;}
 const wasHome=state.view==='home';
 const fields=wasHome?{month:'',topic:'',weight:30}:{};
 const patch={q:query,limit:6,openRows:[],lastSearch:query,...fields};
 const count=resolveSearch({...state,...patch}).results.length;
 if(wasHome)state.queryDraft=query;
 const advance=()=>{
  delivery=null;
  if(wasHome){navigate('results',{...patch,filtersOpen:false});return;}
  releaseQuestion();Object.assign(state,patch);refreshResults(true);refreshLink();
 };
 if(reduced()){advance();return;}
 waiting=true;
 const ms=wasHome?({dial:PRESS_MS,button:730,enter:365,example:520}[source]||730):135;
 searchMotion(source,count,ms);
 delivery={timer:after(ms,advance),advance};

}
function refreshResults(newQuery=false){
 if(state.view!=='results')return;
 if(delivery)cancelQuestion();
 const old=positions($$('.result-list .result'),el=>el.dataset.article);
 const num=$('.match-reading b'),feed=$('.result-feed');
 const anchor=$('.result-count'),y=anchor.getBoundingClientRect().top;
 const before=+num.textContent;
 state.limit=6;
 if(!newQuery&&state.openRows.length){
  // Keep only quotes for the current query. Reappear in place if a filter is removed.
  state.openRows=state.openRows.filter(pid=>byPid(pid));
 }
 lastResults=resolveSearch();
 const n=lastResults.results.length;
 num.textContent=n;
 if(n!==before){
  glide(num,[{opacity:.31,translate:'0 '+(n<before?-6:6)+'px'},{opacity:1,translate:'0 0'}],235,{channel:'count'});
 }
 const filter=$('.filter-toggle');
 filter.innerHTML=ico('options',16)+(state.topic||state.month?'已筛选':'筛选');
 const panel=$('.search-pane');
 $('[data-field=topic]',panel).value=state.topic;
 $('[data-field=month]',panel).value=state.month;
 $$('.method',panel).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.method===state.method)));
 const reset=$('[data-action=reset-filters]',panel);
 reset.hidden=!(state.topic||state.month||state.weight!==30);
 $('.parse-body').innerHTML=parserInfo();
 $('.alias-hint').hidden=!isCampus(state.q);
 feed.classList.add('reordered');
 feed.innerHTML=resultList();
 if(newQuery)scrollTo(0,0);
 else if(y<-130&&innerWidth>960){
  // A sticky rail can be operated deep in the results. Bring the start
  // of the changed list back next to the controls, retaining the query.
  scrollTo(0,Math.max(0,scrollY+anchor.getBoundingClientRect().top-25));
 }
 reflowItems($$('.result',feed),old,el=>el.dataset.article);
 if($('.empty',feed)){
  glide($('.empty',feed),[{opacity:.35,translate:'0 6px'},{opacity:1,translate:'0 0'}],210);
 }
 if(document.activeElement===root||document.activeElement===reset&&reset.hidden){
  const target=newQuery?anchor:$('[data-field=topic]',panel);
  if(target===anchor)target.tabIndex=-1;
  if(target.offsetWidth)target.focus({preventScroll:true});
 }
}
function toggleFilters(control){
 const side=$('.search-pane'),list=$('.found');
 const before=list.getBoundingClientRect().top;
 state.filtersOpen=!side.classList.contains('exposed');
 side.classList.toggle('exposed',state.filtersOpen);
 control.setAttribute('aria-expanded',String(state.filtersOpen));
 const diff=before-list.getBoundingClientRect().top;
 if(state.filtersOpen){
  glide(side,[{opacity:.1,clipPath:'inset(0% 0% 86% 0% round 16px)'},{opacity:1,clipPath:'inset(-4% -4% -5% -4% round 16px)'}],248);
  if(side.getBoundingClientRect().top<0)side.scrollIntoView({block:'nearest',behavior:reduced()?'instant':'smooth'});
 }
 glide(list,[{translate:'0 '+diff+'px'},{translate:'0 0'}],265,{channel:'facet'});
}
function expandOriginal(button){
 const parent=button.closest('.slip'),opened=parent.classList.toggle('opened');
 const pid=button.dataset.pid;
 if(opened)state.openRows.push(pid);
 else state.openRows=state.openRows.filter(v=>v!==pid);
 button.setAttribute('aria-expanded',String(opened));
 $('.expand span',parent).textContent=opened?'收起原段':'展开原段';
 $$('.context',parent).forEach(t=>t.setAttribute('aria-hidden',String(!opened)));
 if(opened&&!touring)laterMotion(310,()=>{
  if(!parent.isConnected||!parent.classList.contains('opened'))return;
  const r=parent.getBoundingClientRect();
  if(r.bottom>innerHeight-35)parent.scrollIntoView({behavior:reduced()?'instant':'smooth',block:r.height<innerHeight*.7?'center':'start'});
 });
}
function showMore(){
 const rows=lastResults.results,from=state.limit;state.limit+=8;
 $('.result-list').insertAdjacentHTML('beforeend',rows.slice(from,state.limit).map((r,i)=>resultCard(r,from+i)).join(''));
 const added=$$('.result-list .result').slice(from);
 if($('.result-feed.reordered'))reflowItems(added,new Map(),el=>el.dataset.article);
 if(state.limit>=rows.length){$('.result-feed .more')?.remove();$('.headline',added[0])?.focus({preventScroll:true});}
}

