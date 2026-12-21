// Captured news is untrusted. This viewer never inserts raw source markup.
function simpleClean(code){
 const entities={'&#39;':"'",'&quot;':'"','&nbsp;':' ','&amp;':'&','&lt;':'<','&gt;':'>'};
 return code.replace(/<br\b[^>]*>/gi,' ').replace(/<[^>]*>/g,'')
 .replace(/&#39;|&(?:quot|nbsp|amp|lt|gt);/gi,s=>entities[s.toLowerCase()])
 .replace(/\u200b/g,'').replace(/\s+/gu,' ').trim();
}
function checkPassage(p){
 const hit=byPid(p.passage_id);
 const record=sources[hit.a.article_id];
 const [raw,offset]=record.markup[p.passage_id]||['',null];
 const clean=simpleClean(raw);
 return {ok:!!raw&&clean===p.text,record,raw,clean,offset};
}
function formatSource(raw){
 return raw.split(/(<[^>]*>|&#39;|&\w+;)/g).map(chunk=>!chunk?'':chunk[0]==='<'?`<b>${esc(chunk)}</b>`:chunk[0]==='&'?`<em>${esc(chunk)}</em>`:esc(chunk)).join('');
}
function verifyPage(){
 const {a,p}=objectFromPid(state.pid);
 const q=activeQuote(),{ok,record,raw,clean,offset}=checkPassage(p);
 const pairs=a.passages.map(x=>[x.passage_id,'第 '+x.ordinal+' 段']);
 const partPick=selectField('选择核对段落','verifyPart',pairs,state.pid);
 const proven=record.origin==='official'?'官网补核快照':record.origin==='full'?'原网页快照':'原网页节选';
 const count=Array.from(clean).length;
 return `<section class="wrap checking">
 ${upTitle('原文核对','把网页中的文字还原成段落，再与收录正文逐字比较。',commandPage('audit',ico('check',16)+'馆藏检查','secondary'))}
 <section class="source-identity ice">
 <div class="verify-lens">${proofLens('proof')}</div>
 <div class="verify-title">${dateline(a)}<h2 lang="en">${esc(a.title)}</h2></div>
 <div class="choose-source">${clickVal('source-choice',ico('search',16)+'更换报道','secondary') }${partPick}</div>
 </section>
 <section class="comparison">
 <article class="ice before-clean">
 <h2>${ico('line',18)} 网页源码 <span>HTML</span></h2>
 <div class="scan-window"><code class="source-code" lang="en" aria-label="保存的段落源码" tabindex="0">${formatSource(raw)}</code><i class="beam"></i></div>
 <div class="verify-meta"><span>${proven}</span>${clickVal('recheck',ico('replay',16)+'重新扫描','plain')}</div></article>
 <div class="comparison-link" aria-hidden="true">
 <i class="relay"></i><svg viewBox="-16 -16 32 32" fill="none" class="aperture" stroke="currentColor" stroke-width="1.45">
 <circle r="13.6" opacity=".59"/><g stroke-linecap="round">
 ${Array.from({length:6},(_,i)=>`<path transform="rotate(${i*60})" d="M-1.8-5.5h13.2"/>`).join('')}</g>
 <circle r="2.4" stroke="none" fill="currentColor"/></svg></div>
 <article class="ice cleaned">
 <h2>${ico('book',18)} 英文原段 <span>第 ${p.ordinal} 段</span></h2>
 <div class="scan-window"><p lang="en" class="restored" tabindex="0" aria-label="还原的英文段落">${ok?highlight(clean,q):esc(clean||'没有对应的网页节选。')}</p><i class="beam"></i></div>
 <div class="verify-meta"><span class="verified ${ok?'':'issue'}">${ico(ok?'check':'info',18)} ${ok?'与收录正文逐字一致':'需要人工核对'}</span><span>${count} 字符</span></div>
 </article></section>
 <div class="proof-actions"><div>${saveBtn(q)}${readBtn(q,'阅读上下文')}</div><div>${safeSource(a)}</div></div>
 <details class="technical panel"><summary>查看提取过程与来源编号</summary>
 <p>先定位正文中的段落，保留行内文字。把换行标签转换为空格，去掉标签，解码网页字符，合并连续空白后比较。绿色提示只表示本段文字与快照一致。</p>
 <dl><div><dt>来源段落</dt><dd>${esc(p.passage_id)}</dd></div><div><dt>解析版本</dt><dd>${esc(record.parser)}</dd></div>
 <div><dt>源码起点</dt><dd>${offset} 字符</dd></div><div><dt>网页长度</dt><dd>${record.length} 字符</dd></div></dl>
 ${record.methods?`<p>原项目采集时，BeautifulSoup 提取 ${record.methods.bs4.paragraphs} 段，命中页脚规则 ${record.methods.bs4.footer_leak_lines} 段。Trafilatura 提取 ${record.methods.trafilatura.lines} 行，命中页脚规则 ${record.methods.trafilatura.footer_leak_lines} 行。</p>`:''}</details>
 </section>`;
}
function sourceChoice(){
 showModal('选择报道',`<label class="field">${ico('search',18)}<input type="search" id="source-filter" aria-label="筛选要核对的报道" autocomplete="off" maxlength="110" placeholder="中文主题、英文原词、日期或编号"></label><div id="source-choices"></div>`,'pick-source');
 showSourceList('');$('#source-filter').focus();
}
function showSourceList(value){
 const keys=value.trim().toLowerCase().split(/\s+/);
 const match=corpus.articles.filter(a=>{
  if(isCampus(value))return campusSet.has(a.article_id);
  const txt=[a.article_id,a.title,a.topic,choiceTitles[a.article_id],a.publication_date,...a.passages.map(p=>p.text)].join(' ').toLowerCase();
  return keys.every(x=>txt.includes(x));
 });
 $('#source-choices').innerHTML=`<p role="status">${match.length} / ${articles.size} 篇报道</p>${match.map(a=>clickVal('change-source',dateline(a)+`<span lang="en">${esc(a.title)}</span>`,'source-option',`data-id="${a.article_id}"`)).join('')}`;
}
function selectSource(pid){
 if(!parts.has(pid))return;
 const same=byPid(pid).a===byPid(state.pid).a;
 const open=$('.technical').open;
 state.pid=pid;state.start=0;state.end=null;
 render({partial:true,top:scrollY});refreshLink();
 $('.technical').open=open;
 const pick=$(same?'[data-field=verifyPart]':'[data-action=source-choice]');
 pick.focus({preventScroll:true});
 if(!onStage(pick))pick.scrollIntoView({block:'center'});
 glide($('.verify-title'),[{opacity:.52,translate:'0 4px'},{opacity:1,translate:'0 0'}],210);
 for(const el of $$('.scan-window :is(.source-code,.restored)')){
  glide(el,[{opacity:.75,translate:'0 5px'},{opacity:1,translate:'0 0'}],185);
 }
}
function recheck(){
 // The article, selection, keyboard focus and two independent scroll
 // positions survive replay. Only the light, aperture and stamp restart.
 const scan=$('.comparison');
 for(const a of scan.getAnimations({subtree:true})){
  if(!['line-scan','relay-pass','relay-drop','lens-glint','six-blades','ink-stamp','stamp-check'].includes(a.animationName))continue;
  if(reduced())a.finish();
  else{a.currentTime=0;a.play();}
 }
 activeDesk?.replay();
}
function alignScan(){
 const box=$('.checking .restored'),mark=$('.restored mark');
 if(mark&&box&&box.scrollHeight>box.clientHeight+10)box.scrollTop=mark.offsetTop-box.clientHeight*.32;
}
function inspectAll(){
 const info=inspectCorpus(corpus.articles,id=>{
  const s=byPid(id);return s?{article:s.a,passage:s.p}:null;
 },corpus.corpus_version);
 const failed=[],unmatched=[];let verified=0;
 for(const a of articles.values()){
  for(const p of a.passages){
   if(checkPassage(p).ok)verified++;
   else{unmatched.push(p.passage_id);failed.push(a.article_id);}
  }
 }
 info.items.push({name:'网页与正文',passed:articles.size-new Set(failed).size,failed:[...new Set(failed)]});
 info.source_checked=verified;info.source_mismatches=unmatched;
 info.flagged=[...new Set([...info.flagged,...failed])];info.corpus_sha256=corpus.corpus_sha256;
 return info;
}
let currentReport=null;
function audit(){
 const checks=['官网地址','发布日期','标题与正文','原句定位','网页与正文'];
 return `<section class="wrap audit">
 ${upTitle('馆藏检查','在本机检查保存的资料，不测试官网当前是否可以访问。')}
 <div class="audit-deck bronze">${screws()}
 <div class="audit-indicator">
 <div class="slime"><video src="art/import-flow.mp4" muted playsinline preload="auto" aria-label="史莱姆进度演示"></video>
 <svg class="check-label" viewBox="0 0 360 288" aria-hidden="true"><g transform="translate(218 186) rotate(-31)"><rect x="-22" y="-6" width="44" height="12" rx="5" fill="#eff1e6"/><text text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="8" y="2.5" fill="#52615e">CHECK</text></g></svg></div>
 <div class="audit-plate" hidden>${proofLens('audit')}</div>
 <div class="audit-controls">${clickVal('slime','史莱姆','plain','aria-pressed="true"')}${clickVal('optic-meter','校对镜','plain','aria-pressed="false"')}</div>
 </div>
 <div class="audit-info">
 <span class="eyebrow"><i class="pilot"></i> 本地快照</span>
 <h2>${articles.size} 篇新闻 · ${parts.size} 段原文</h2>
 <ul>${checks.map((n,i)=>`<li style="--n:${i}"><i class="readout-lamp" aria-hidden="true"></i>${n}<span>待检查</span></li>`).join('')}</ul>
 <div class="check-commands">${clickVal('inspect','开始检查','primary')}${clickVal('report',ico('download',16)+'导出结果','plain','hidden')}</div>
 <p class="audit-status" role="status"></p></div></div></section>`;
}
function auditStyle(useSlime){
 const video=$('.slime video');
 if(!video)return;
 const selected=useSlime&&!video.error;
 if(selected!==$('.slime').hidden){if(selected&&currentReport)wave(currentReport);else if(!selected)activeDesk?.replay();return;}
 $('.slime').hidden=!selected;$('.audit-plate').hidden=selected;
 $('[data-action=slime]').setAttribute('aria-pressed',String(selected));
 $('[data-action=optic-meter]').setAttribute('aria-pressed',String(!selected));
 if(!selected){video.pause();activeDesk?.replay();}
 else if(currentReport)wave(currentReport);
 glide($(selected?'.slime':'.audit-plate'),[{scale:.983,opacity:.6},{scale:1,opacity:1}],285);
}
function wave(report){
 const video=$('.slime video');
 if(!video||video.closest('[hidden]'))return;
 video.pause();
 const ratio=report.items.reduce((n,x)=>n+x.passed,0)/(report.articles*report.items.length);
 const stop=ratio===1?14.55:ratio*12.05;
 video.currentTime=reduced()?stop:0;
 video.playbackRate=3.8;video.muted=true;
 function sync(){
  if(!video.isConnected)return;
  $('.check-label').hidden=video.currentTime>=12.12;
  if(video.currentTime>=stop&&!video.paused){
   video.pause();
   if(video.currentTime-stop>.006)video.currentTime=stop;
  }
 }
 video.ontimeupdate=sync;sync();
 if(!reduced())video.play().catch(e=>{
  if(video.isConnected&&video.ontimeupdate===sync&&e.name!=='AbortError'){
   video.currentTime=stop;sync();
  }
 });
}
function observeAudit(){
 const video=$('.slime video');
 const quietAudit=()=>{
  if(!currentReport||!reduced())return;
  video.pause();wave(currentReport);
 };
 root.addEventListener('motionchange',quietAudit);
 onExit(()=>{
  root.removeEventListener('motionchange',quietAudit);
  video.ontimeupdate=null;video.pause();
 });
}
function runInspection(){
 const info=currentReport=inspectAll();
 const deck=$('.audit-deck');deck.classList.remove('audited');void deck.offsetWidth;deck.classList.add('audited');
 $$('.audit-info li span').forEach((el,i)=>{
  const result=info.items[i];
  el.textContent=result.passed+' / '+info.articles;
  el.classList.toggle('warn',result.failed.length>0);
  const line=el.closest('li');
  line.style.setProperty('--passed',result.passed/info.articles);
  line.classList.toggle('warn',result.failed.length>0);
 });
 wave(info);activeDesk?.replay();
 $('[data-action=inspect]').textContent='重新检查';$('[data-action=report]').hidden=false;
 $('.audit-status').textContent=info.flagged.length?`${info.flagged.length} 篇报道需要进一步核对。`:`五项检查通过。${info.source_checked} 段文字与保存的网页一致。`;
}

