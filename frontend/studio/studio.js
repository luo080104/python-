import { campus, engraving, lake, printCover, signal } from './art.js';
// A small, isolated UI gallery. No writes to the classroom database.
const $=s=>document.querySelector(s);
const pages=['书院阅览','双轨实验','月刊封面','分类卡柜','湖上时序','发文光谱'];
const topics=['科研进展','国际合作','人才培养','校园活动'];
const colors=['var(--research)','var(--global)','var(--teaching)','var(--campus)'];
const letters='ABCDEF';
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=i=>String(i).padStart(2,'0');
const m=a=>Number(a.publication_date.slice(5,7));
const art=i=>items.find(a=>a.article_id===i);
const monthList=[5,6,7,8,9,10,11,12];
let items=[],ranks={},month=11,theme=0,feature=0,query='international cooperation';
const key=()=>letters.includes(location.hash[1])?location.hash[1]:'A';
const controls=(active)=>letters.split('').map((k,i)=>`<a aria-label="${k} ${pages[i]}" href="#${k}" ${k===active?'aria-current="page"':''}>${k}<span>　${pages[i]}</span></a>`).join('');
const logo=`<strong class="logo"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M1 3 14 8V30L1 25Z M31 3 18 8V30L31 25Z" fill="currentColor"/><circle cx="16" cy="4" r="3" fill="currentColor"/></svg> SCUT <i>Insight</i></strong>`;
const searchIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
const header=(label,english)=>`<header>${logo}<span class="where">${label} <small> /　${english}</small></span><button aria-label="检索报道" data-find>${searchIcon} 检索报道</button></header>`;
const entry=(a,num)=>`<button data-id="${a.article_id}" class="entry"><small>${num||a.publication_date.slice(5).replace('-','.')}</small><span lang="en">${escapeHTML(a.title)}</span><em>↗</em></button>`;
const see=(a,text='阅读原文')=>`<button class="cta" data-id="${a.article_id}">${text}　↗</button>`;
const topicCount=t=>items.filter(a=>a.topic===t).length;
const rows=(list)=>list.map(a=>entry(a)).join('');
function pageA(){
  const a=items.find(x=>x.article_id==='c640a60310')||items[0];
  const others=items.filter(x=>x.topic===a.topic&&x!==a);
  const q=a.summary[0];
  return `${header('原句阅读','READING ROOM')}
  <section class="folio"><div><div class="eyebrow">华南理工大学　 /　 英文新闻文库</div>
  <h1>书院阅览室<span class="seal">華<br>工</span></h1>
  <p>从一则合作报道，读懂两所大学的约定。</p></div><canvas id="gate" aria-hidden="true"></canvas></section>
  <section class="columns"><article><div class="eyebrow">国际合作　 ·　 ${a.publication_date}　 /　 BARI, ITALY</div>
  <h2>${escapeHTML(a.title)}</h2><blockquote>${escapeHTML(q.text).replace('is scheduled to be inaugurated in October','<mark>is scheduled to be inaugurated in October</mark>')}</blockquote>
  ${see(a,'展开全文与出处')}</article>
  <aside><div class="rule">同主题报道 <small>${others.length} 篇</small></div>${rows(others.slice(0,3))}</aside></section>`;
}
function pageB(){
  const [left,right]=['bm25','tfidf'].map(k=>ranks[query][k]);
  const shared=left.filter(id=>right.includes(id));
  const hue=i=>['#74f4dc','#b3a4ff','#75bfff','#ffc77d','#ed9cff','#72ebff','#c6ebaa','#fbadbc'][i];
  function side(ids){return ids.map((id,i)=>{
    const j=left.indexOf(id), t=art(id).title;
    return `<button class="rank" data-id="${id}" style="--hi:${j<0?'#8b94ae':hue(j)}"><b>${pad(i+1)}</b><span>${escapeHTML(t)}</span></button>`;
  }).join('')}
  const paths=shared.map(id=>{
    const i=left.indexOf(id),j=right.indexOf(id),a=30+i*60,b=30+j*60;
    return `<g stroke="${hue(i)}" fill="${hue(i)}" data-line="${id}"><path d="M6 ${a} C115 ${a} 165 ${b} 274 ${b}" fill="none" stroke-width="2"/><circle cx="6" cy="${a}" r="4"/><circle cx="274" cy="${b}" r="4"/></g>`;
  }).join('');
  return `${header('检索实验台','RANK LAB')}<div class="signal"><canvas id="waves" aria-hidden="true"></canvas>
  <div><div class="eyebrow">EXPERIMENT　 /　 01　＋　02</div><h1>同题，两种排序</h1>
  <p>标题权重 30%　 ·　 前八名重合 ${shared.length} 篇</p></div>
  <select aria-label="选择实验问题" id="experiment">${Object.keys(ranks).map(q=>`<option ${q===query?'selected':''}>${q}</option>`).join('')}</select></div>
  <div class="race"><h3>BM25 <small>词频与篇幅</small></h3><small>排名变化</small><h3>TF-IDF <small>余弦相似度</small></h3>
  <div>${side(left)}</div><div class="bridges"><svg viewBox="0 0 280 ${Math.max(left.length,right.length)*60}" preserveAspectRatio="none">${paths}</svg></div><div>${side(right)}</div></div>
  <p class="note">两列之间的连线表示同一篇报道。点标题可以核对原文。</p>`;
}
function pageC(){
  const list=items.filter(x=>m(x)===12);
  const a=list[feature%list.length];
  return `${header('十二月刊','ISSUE 12')}<div class="mast"><h1>华工月刊</h1><strong>THE<br>DECEMBER<br>EDITION</strong><div>2026 <b>12</b></div></div>
  <div class="poster"><section><div class="eyebrow">本月选读　 /　 ${a.topic}</div><h2>${escapeHTML(a.title)}</h2>
  ${see(a,'阅读全文')}<div class="step"><button data-move="-1" aria-label="上一篇">←</button>　${pad(feature+1)} / ${pad(list.length)}　<button data-move="1" aria-label="下一篇">→</button></div></section>
  <div class="cover"><canvas id="record" aria-hidden="true"></canvas><b>12. ${a.publication_date.slice(-2)}</b><small>SCUT　/　2026</small></div></div>
  <div class="more">${rows(list.filter(x=>x!==a))}</div>`;
}
function pageD(){
  const t=topics[theme];
  return `${header('资料室','COLLECTIONS')}<div class="catalog-head"><div><div class="eyebrow">馆藏索引　｜　COLLECTION NO. 0${theme+1}</div><h1>分门别类，<br>翻阅华工。</h1><p>${items.length} 篇报道 · ${items.reduce((n,a)=>n+a.passages.length,0)} 个正文段落</p><div class="files">${topics.map((name,i)=>`<button data-tab="${i}" aria-pressed="${theme===i}">${name}</button>`).join("")}</div></div>
  <div class="deck">${topics.map((topic,i)=>`<button data-tab="${i}" aria-pressed="${theme===i}" style="--k:${i};--paper:${['#e6d7b7','#b6cabe','#e5bca2','#d7d2b5'][i]}"><span class="tag">0${i+1}　${topic}</span><small>SCUT ENGLISH NEWS　/　2026</small><strong>${topic}</strong><canvas class="etch" aria-hidden="true"></canvas><span class="under">${['RESEARCH','INTERNATIONAL','EDUCATION','CAMPUS'][i]} <b>${topicCount(topic)} 篇</b></span></button>`).join('')}</div></div>
  <div class="rule">${t} <small>按发布日期排列　/　${topicCount(t)} 篇</small></div>
  <div class="register">${rows(items.filter(a=>a.topic===t))}</div>`;
}
function months(){
  return monthList.map(n=>`<button data-month="${n}" aria-pressed="${month===n}">${pad(n)}<span> 月</span></button>`).join('');
}
function pageE(){
  const list=items.filter(x=>m(x)===month);
  return `<div class="landscape"><canvas id="water" aria-hidden="true"></canvas>${header('时序档案','CHRONICLE')}
  <div class="quiet"><div class="eyebrow">二〇二六　 /　 华工英文新闻</div><h1>湖畔拾光</h1><p>沿时间翻阅，读一段校园往事。</p>
  <div class="months">${months()}</div></div></div>
  <div class="dated"><div class="calendar">${pad(month)}<i>月</i><small>本月收录　${list.length} 篇</small></div><div>${rows(list)}</div></div>`;
}
function pageF(){
  const list=items.filter(x=>m(x)===month);
  let paths='';
  const counts=monthList.map(n=>topics.map(t=>items.filter(a=>a.topic===t&&m(a)===n).length));
  function spline(pts){
    return pts.map(([x,y],i)=>i?'C'+(x-83)+' '+pts[i-1][1]+' '+(x-67)+' '+y+' '+x+' '+y:'M'+x+' '+y).join(' ');
  }
  for(let j=0;j<4;j++){
    const top=[],bottom=[];
    counts.forEach((a,k)=>{
      const y=180+(a.slice(0,j).reduce((v,c)=>v+c,0)-a.reduce((v,c)=>v+c,0)/2)*22;
      top.push([75+k*150,y]);bottom.push([75+k*150,y+a[j]*22]);
    });
    const back=spline(bottom.reverse().map(([x,y])=>[-x,y])).replace(/-([0-9]+)/g,'$1').replace(/^M/,'L');
    paths+=`<path d="${spline(top)} ${back} Z" fill="${colors[j]}"/>`;
  }
  return `${header('收录统计','DATA EXPLORER')}<section class="charts"><div class="charthead"><div><div class="eyebrow">01　 /　 TOPIC DISTRIBUTION</div><h1>发文光谱</h1></div><div class="legend">${topics.map((t,i)=>`<span style="--hi:${colors[i]}">${t}　<b>${topicCount(t)}</b></span>`).join('')}</div></div>
  <div class="plot"><svg viewBox="0 0 1200 360" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>
  <div class="bars">${counts.map((a,k)=>`<button data-month="${k+5}" aria-pressed="${month===k+5}"><b>${a.reduce((v,c)=>v+c,0)}</b><small>${pad(k+5)} 月</small></button>`).join('')}</div></div>
  <div class="detail"><aside><h2>${month} 月　${list.length} 篇</h2>${topics.map((t,i)=>`<div style="--hi:${colors[i]}">${t}<b>${counts[month-5][i]}</b></div>`).join('')}</aside><div>${rows(list)}</div></div></section>`;
}
function render(){
  const k=key();
  document.body.className=k;
  $('#switches').innerHTML=controls(k)+'<button id="palette" type="button"></button>';
  const button=$('#palette');
  const label=()=> {
    const unified=document.documentElement.hasAttribute('data-unified');
    button.textContent=unified?'分案配色':'统一配色';
    button.title=unified?'恢复各提案独立的颜色与字体':'查看全站统一的纸白与墨绿色';
  };
  label();
  button.onclick=()=>{
    document.documentElement.toggleAttribute('data-unified');
    label();
  };
  $('#paper').innerHTML=({A:pageA,B:pageB,C:pageC,D:pageD,E:pageE,F:pageF})[k]();
  if(k==='A')campus($('#gate'));
  if(k==='B'){
    signal($('#waves'));
    $('#experiment').onchange=e=>{query=e.target.value;render();$('#experiment').focus({preventScroll:true})};
    document.querySelectorAll('.rank').forEach(button=>{
      const hover=()=>$('.race').dataset.lit=button.dataset.id;
      const restore=()=>delete $('.race').dataset.lit;
      for(const type of ['pointerenter','focus'])button.addEventListener(type,()=>{
        hover();
        document.querySelectorAll('.race g').forEach(g=>g.style.opacity=g.dataset.line===button.dataset.id?1:.15);
      });
      for(const type of ['pointerleave','blur'])button.addEventListener(type,()=>{
        restore(); document.querySelectorAll('.race g').forEach(g=>g.style.opacity=1);
      });
    });
  }
  if(k==='C')printCover($('#record'));
  if(k==='D')document.querySelectorAll('.etch').forEach(engraving);
  if(k==='E')lake($('#water'));
}
const modal=$('#reader'),sheet=$('#reader section');
function show(a){
  sheet.innerHTML=`<small>${a.publication_date}　 /　 ${a.topic}</small><h2>${escapeHTML(a.title)}</h2>
  ${a.passages.map((p,i)=>`<p lang="en"><small>${pad(i+1)}　</small>${escapeHTML(p.text)}</p>`).join('')}
  <a href="${escapeHTML(a.source_url)}" rel="noopener" target="_blank">官网原文 ↗</a>`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function find(){
  sheet.innerHTML='<h2>检索全库</h2><input type="search" aria-label="检索新闻" placeholder="输入英文词、新闻类别或月份"><div class="matches"></div>';
  modal.showModal();const input=$('#reader input');input.focus();
  input.oninput=()=>{
    const terms=input.value.toLowerCase().trim().split(/\s+/);
    const list=items.filter(a=>terms.every(t=>a.haystack.includes(t)));
    $('.matches').innerHTML='<p>本地全文匹配 · '+list.length+' 篇</p>'+rows(list);
  };
  input.oninput();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if(d.id)show(art(d.id));
  if('find' in d)find();
  if(d.move){
    const total=items.filter(a=>m(a)===12).length;
    feature=(feature+Number(d.move)+total)%total;
    render();
    document.querySelector('[data-move="'+d.move+'"]').focus({preventScroll:true});
  }
  if(d.tab){theme=Number(d.tab);document.querySelectorAll('[data-tab]').forEach(t=>t.setAttribute('aria-pressed',String(t.dataset.tab===d.tab)));
    const div=document.createElement('div');div.innerHTML=pageD();
    for(let s of ['.catalog-head .eyebrow','.rule','.register'])$(s).replaceWith(div.querySelector(s));
  }
  if(d.month){
    month=Number(d.month);
    const wrap=document.createElement('div');wrap.innerHTML=key()==='E'?pageE():pageF();
    const s=key()==='E'?'.dated':'.detail';
    $(s).replaceWith(wrap.querySelector(s));
    document.querySelectorAll('[data-month]').forEach(t=>t.setAttribute('aria-pressed',String(t===b)));
  }
});
async function init(){
  const payload=JSON.parse($('#snapshot').textContent);
  const get=async path=>{const r=await fetch(path);if(!r.ok)throw Error(r.status);return r.json()};
  const source=payload||await get('/api/corpus');
  if(!payload && source.corpus_sha256!=='9c5ca3460d7c4b51fbe203d63d024189d9b7412d3741d857903ac1c855f6b6e9'){
    $('#paper').textContent='当前语料已变化。请使用独立版 SCUT-Design.html 查看十二月的设计样本。';
    return;
  }
  items=source.articles.sort((a,b)=>b.publication_date.localeCompare(a.publication_date));
  for(const a of items)a.haystack=[a.title,a.topic,a.publication_date,...a.keywords,...a.passages.map(p=>p.text)].join(' ').toLowerCase();
  if(payload)ranks=payload.rankings;
  else for(const q of ['international cooperation','marine nitrogen','research achievements','engineering education']){
    ranks[q]={};
    for(const method of ['bm25','tfidf'])ranks[q][method]=(await get('/api/search?'+new URLSearchParams({q,method,top_k:8}))).results.map(r=>r.article_id);
  }
  render();
  addEventListener('hashchange',()=>{modal.close();render();$('#paper').scrollTo(0,0)});
}
init().catch(e=>{$('#paper').textContent='无法载入研究样本，请打开独立 HTML 文件或从项目服务访问。';console.error(e)});
