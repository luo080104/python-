
// Stable subjects use the real article / keyword sets. A lens can also bring a rarer term onto the chart.
const namesOfStars={
 'university leadership':'校领导','materials science':'材料科学','clean energy':'清洁能源',
 'civil & architecture':'土木建筑','Greater Bay Area':'大湾区','student awards':'学生获奖',
 'computing & digital':'数字技术','environment & climate':'环境气候','chemistry & food':'化学食品',
 'biomedicine':'生物医学','academic forum':'学术论坛','top journal publication':'顶刊论文',
 'engineering education':'工程教育','global rankings':'世界排名','campus milestones':'校园大事',
 'artificial intelligence':'人工智能','global organizations':'国际组织','student exchange':'学生交流',
 'arts & culture':'艺术文化','robotics & manufacturing':'智能制造','international cooperation':'国际协作',
 performing:'表演',speaking:'演讲',games:'赛事',business:'商业',iron:'铁',doubles:'双打',international:'国际',
 design:'设计',arts:'艺术',world:'世界',fiber:'纤维',mathematics:'数学',four:'four',magnetic:'磁性',debt:'债务',major:'major'
};
const featuredKeys=['artificial intelligence','materials science','clean energy','arts & culture','Greater Bay Area','biomedicine'];
const keywordList=[...new Set(corpus.articles.flatMap(a=>a.keywords))];
const subjects=new Map([...topics,...keywordList].map(k=>{
 const major=topics.includes(k);
 return [k,{k,label:major?k:(namesOfStars[k]||k),major,stories:corpus.articles.filter(a=>major?a.topic===k:a.keywords.includes(k))}];
}));
const chartNodes=[[35,30,29,32],[65,30,71,32],[35,61,29,54],[65,61,71,54],
 [50,10,50,8],[17,22,18,14],[84,25,82,14],[50,82,50,83],[14,66,17,73],[86,64,83,73]];
function starMarkup(key,i){
 const {major,stories,label}=subjects.get(key);
 const [x,y,u,v]=chartNodes[i];
 return clickVal('star',`<span class="starlight"><i></i><i></i></span><span class="star-label">${esc(label)}<span>${stories.length} 篇</span></span>`,
 'node '+(major?'major':'satellite'),`style="--px:${x}%;--py:${y}%;--ux:${u}%;--uy:${v}%;--n:${i}" data-key="${esc(key)}" aria-label="${esc(label)}，${stories.length} 篇报道"`);
}
function mapKeys(){
 const keys=[...topics,...featuredKeys];
 if(state.starKey&&!keys.includes(state.starKey))keys[4]=state.starKey;
 return keys;
}
function atlasPage(){
 const picks=[['','全部主题与关键词'],...[...subjects.values()].map(o=>[o.k,o.label+' · '+o.stories.length+' 篇'+(!o.major?'　'+o.k:'')])];
 return `<section class="wrap atlas-page">
 ${upTitle('按主题找','点亮一颗星，沿着光线找到它收录的报道。')}
 <div id="sky-map" class="night bronze">${screws()}
 <div class="space-view">
 <div class="star-haze"></div>
 <div class="chart-engraving"><svg aria-hidden="true" class="engrave"></svg></div>
 <div class="node-set">${mapKeys().map(starMarkup).join('')}</div></div>
 <div class="star-sight" aria-hidden="true">
 <svg class="sight-ring" viewBox="-52 -52 104 104" fill="none" stroke="currentColor">
 <circle r="43" stroke-width=".8" stroke-opacity=".39"/>
 <circle r="47" stroke-width="4.5" stroke-dasharray=".85 5.3023"/>
 <path d="M0-34l-3-6h6z M34 0l6-3v6z M0 34l3 6h-6z M-34 0l-6 3v-6z" fill="currentColor" stroke="none"/>
 <circle r="41" stroke-width="1.4" stroke-dasharray="22 42.4027" stroke-dashoffset="11"/>
 </svg>
 <span class="tracking-name"></span></div>
 <svg class="trails" aria-hidden="true"></svg>
 <div class="flight-caption" aria-live="polite"></div><div class="related-shelf"></div>
 </div>
 <div class="map-control">
 <div class="legend"><span><i></i>新闻主题</span><span><i></i>报道关键词</span></div>
 <div class="atlas-tools">${selectField('选择全部主题或关键词','starPick',picks,state.starKey,'star-choice')}${clickVal('star-reset',ico('reset',16)+'全部星点','secondary','hidden')}</div>
 </div>
 </section>`;
}
function drawMap(){
 const sky=$('#sky-map'),w=sky.clientWidth,h=sky.clientHeight,cx=w/2,cy=h*.46;
 const small=w<690;
 const groups=chartNodes.map(coords=>({x:w*coords[small?2:0]/100,y:h*coords[small?3:1]/100}));
 const pts=idxs=>idxs.map(i=>[groups[i].x,groups[i].y].join(',')).join(' ');
 const radius=Math.min(w*.43,h*.428);
 const lines=Array.from({length:160},(_,i)=>`<path d="M0 ${-radius}v${i%10===0?13:i%5===0?8:3.5}" transform="rotate(${i*2.25})" opacity="${i%5===0?.8:.45}"/>`).join('');
 const rings=`<g transform="translate(${cx} ${cy})"><circle r="${radius+7}" stroke-opacity=".33"/><circle r="${radius+3.5}" stroke-opacity=".6"/><circle r="${radius-13}" stroke-opacity=".42"/><circle r="${radius*.64}" stroke-opacity=".36"/>
 <g class="rotor">${lines}</g>
 ${[26,-26,90].map(a=>`<ellipse rx="${radius*.9}" ry="${radius*.37}" transform="rotate(${a})" stroke-opacity=".41"/>`).join('')}
 <g fill="#edcf91" stroke="none" opacity=".75"><path d="M0-24 3-3 23 0 3 3 0 24-3 3-23 0-3-3Z"/><circle r="3" fill="#fff5bb"/></g></g>`;
 const chain=[[5,0,4,1,6,9,3,7,2,8,5],[0,1,3,2,0],[8,0],[3,6]];
 $('.engrave').setAttribute('viewBox',`0 0 ${w} ${h}`);
 $('.engrave').innerHTML=`<g fill="none" stroke="#dfb963" stroke-width=".85">${rings}</g>
 <g fill="none" stroke="#a5dcd6" stroke-opacity=".34" stroke-width="1.05">${chain.map(a=>`<polyline points="${pts(a)}"/>`).join('')}</g>`;
}
let flightRequest=0;
const pageSpan=5;
function initAtlas(){
 const sky=$('#sky-map');
 let width=sky.clientWidth,height=sky.clientHeight;
 drawMap();
 if(state.starKey)selectStar(state.starKey,true,true);
 const resize=new ResizeObserver(()=>{
  if(width===sky.clientWidth&&height===sky.clientHeight)return;
  width=sky.clientWidth;height=sky.clientHeight;drawMap();
  if(state.starKey)selectStar(state.starKey,true,true);
 });
 resize.observe(sky);
 onExit(()=>{resize.disconnect();dropFrame(flightRequest);});
}
function chooseStarCards(key){
 const {stories,label,major}=subjects.get(key),count=stories.length;
 const page=state.starPage=Math.max(0,Math.min(state.starPage,Math.ceil(count/pageSpan)-1));
 const start=page*pageSpan;
 const list=stories.slice(start,start+pageSpan);
 $('.flight-caption').innerHTML=`<h2>${esc(label)}</h2><span>${major?'主题':'关键词'} · ${count} 篇报道</span>
 ${clickVal('star-reset','返回全部','secondary') }`;
 const holder=$('.related-shelf');
 holder.style.setProperty('--n',list.length);
 holder.innerHTML=`<div class="star-cards">${list.map(a=>articleButton(a.article_id,`<time>${niceDate(a.publication_date)}</time><span>${esc(choiceTitles[a.article_id]||a.title)}</span>${ico('book',16)}`,'star-card')).join('')}</div>
 <div class="chart-turn">${clickVal('star-replay',ico('replay',16)+'重播光线','plain')}
 ${count>pageSpan?`<div>${clickVal('star-page','上一页','plain','data-step="-1" '+(!page?'disabled':''))}
 <span>${page+1} / ${Math.ceil(count/pageSpan)}</span>
 ${clickVal('star-page','下一页','plain','data-step="1" '+(count<=start+pageSpan?'disabled':''))}</div>`:''}</div>`;
 $$('.star-card').forEach((el,i)=>{
  el.disabled=true;el.title=list[i].title;el.setAttribute('aria-label',list[i].title+'，阅读报道');
 });
}
function setupPaths(sky,dock,small){
 const svg=$('.trails'),toLocal=svg.getScreenCTM().inverse();
 const elts=$$('.star-card');
 const end=elts.map(c=>{
  const b=c.getBoundingClientRect();
  return new DOMPoint(b.left,b.top+b.height/2).matrixTransform(toLocal);
 });
 const length=small?end.length+1:end.length;
 svg.innerHTML=Array.from({length},(_,i)=>`<g class="no-light">
 <path class="trail-progress" pathLength="1"/><path class="trail-tail" pathLength="1"/>
 <path class="trail-tip" pathLength="1"/><circle r="3.7" class="arrival-lamp"/></g>`).join('');
 const paths=$$('g',svg).map((g,i)=>{
  const target=small?end[i-1]:end[i];
  return {g,paths:$$('path',g),led:$('circle',g),target,card:small?elts[i-1]:elts[i]};
 });
 function trace(star){
  for(const [i,obj] of paths.entries()){
   const {x,y,radius}=star,t=obj.target;
   const dest=t||(small?{x:dock.x,y:end.at(-1).y}:null);
   let d='';
   if(small){
    if(i===0){
     // The camera has almost finished moving; update the trunk origin on every frame.
     const a={x,y:y+radius};
     d=`M${a.x} ${a.y} Q${dock.x} ${a.y} ${dock.x} ${Math.min(a.y+25,end[0].y-1)} V${dest.y}`;
    }else d=`M${dock.x} ${dest.y} H${dest.x}`;
   }else{
    const dx=t.x-x,dy=t.y-y,g=Math.max(1,Math.hypot(dx,dy*.5));
    const u=x+dx/g*radius,v=y+dy*.5/g*radius;
    d=`M${u} ${v} C${u+dx*.49} ${v+dy*.17} ${t.x-dx*.47} ${t.y} ${t.x} ${t.y}`;
   }
   obj.paths.forEach(p=>p.setAttribute('d',d));
   obj.led.setAttribute('cx',dest.x);obj.led.setAttribute('cy',dest.y);
  }
 }
 trace(dock);
 const distances=paths.map(p=>({length:p.paths[0].getTotalLength(),junction:p.target?p.target.y-dock.y-dock.radius:0}));
 // The exact junction is the trunk length minus the remaining vertical segment.
 if(small)distances.slice(1).forEach((d,i)=>d.junction=distances[0].length-(end.at(-1).y-end[i].y));
 const cues=lightPlan(distances,small);
 function light(ms,star){
  if(ms<0)return;
  if(star&&ms<FLIGHT_MS-launchTime(small)+38)trace(star);
  else if(star&&!light.final){trace(dock);light.final=true;}
  for(const [i,path] of paths.entries()){
   const {g,paths:[progress,tail,tip],card}=path,when=cues[i];
   const time=ms-when.start;
   if(time<0||g.classList.contains('lit'))continue;
   const step=pulse(time,when.travel,distances[i].length);
   g.classList.remove('no-light');
   progress.style.strokeDasharray=step.distance+' 1.01';
   for(const [el,len] of [[tail,step.tail],[tip,step.tip]]){
    el.style.strokeDasharray=len+' 1.01';
    el.style.strokeDashoffset=String(len-step.distance);el.style.opacity=step.opacity;
   }
   if(step.arrived&&!g.classList.contains('arrived')){
    g.classList.add('arrived');
    if(card){card.disabled=false;card.classList.add('arrived');}
   }
   if(time>when.travel+123)g.classList.add('lit');
  }
 }
 light.duration=Math.max(...cues.map(x=>x.start+x.travel))+150;
 return light;
}
// The sight sits on the viewport glass. Only the bead belongs to the zoom
// layer. Keep text at reading size all the way through the 4.18x approach.
function trackSubject(key,small){
 const sight=$('.star-sight'),tag=$('.tracking-name'),ring=$('.sight-ring');
 tag.textContent=subjects.get(key).label;
 const tagWidth=tag.offsetWidth/2,pad=tagWidth+10;
 const w=$('#sky-map').clientWidth;
 let visible=true;
 return (star,ms)=>{
  const lock=smoothProgress(ms/205),landing=smoothProgress((ms-900)/540);
  const size=(small?46:59)+star.label*(small?55:77)-landing*(small?42:28);
  sight.style.transform=`translate3d(${star.x}px,${star.y}px,0)`;
  ring.style.opacity=(.78-.29*landing)*lock;
  ring.style.transform=`scale(${size/104}) rotate(${-34*(1-lock)+star.label*74-landing*29}deg)`;
  if(!visible)return;
  const fade=1-smoothProgress((ms-985)/228);
  if(!fade)visible=false;
  tag.style.opacity=smoothProgress((ms-128)/136)*fade;
  const dx=within(star.x,pad,w-pad)-star.x;
  tag.style.transform=`translate(${dx}px,${size/2+7}px)`;
 };
}
function selectStar(key,replay=false,instant=false){
 if(!subjects.has(key))return;
 dropFrame(flightRequest);
 const sky=$('#sky-map'),space=$('.space-view'),caption=$('.flight-caption'),set=$('.node-set');
 // An interruption during pull-back starts on the bead at its *visible*
 // position, including any residual zoom, without bias from the route entrance.
 const recover=state.starKey?null:runningByElement.get(space)?.get('return');
 const move=recover?new DOMMatrix(getComputedStyle(space).transform):new DOMMatrix();
 recover?.cancel();
 const keyDriven=document.activeElement?.matches('.node:focus-visible,.chart-turn button:focus-visible');
 if(!replay||state.starKey!==key)state.starPage=0;
 state.starKey=key;
 $('[data-field=starPick]').value=key;
 $('.map-control [data-action=star-reset]').hidden=false;
 const select=()=>$$('.node').find(b=>b.dataset.key===key);
 sky.classList.remove('locked','done');
 if(!select()||replay||$('.node.chosen'))set.innerHTML=mapKeys().map(starMarkup).join('');
 space.style.transform='none';caption.style.opacity=0;
 const node=select(),bead=$('.starlight',node);
 const w=sky.clientWidth,h=sky.clientHeight,small=w<690;
 const b=bead.getBoundingClientRect(),inv=$('.trails').getScreenCTM().inverse();
 const at=new DOMPoint(b.left+b.width/2,b.top+b.height/2).matrixTransform(inv);
 const origin={x:at.x,y:at.y,radius:bead.offsetWidth*.5};
 const lifted=at.matrixTransform(move);lifted.radius=origin.radius;
 const dock={x:w*(small?.105:.203),y:small?62:h*.425,radius:origin.radius*dockScale(small)};
 const center={x:w*.5,y:h*.45};
 const quiet=reduced()||instant;
 sky.classList.toggle('immediate',quiet);
 node.classList.add('chosen');set.inert=true;
 sky.classList.add('locked');
 chooseStarCards(key);
 const follow=trackSubject(key,small);
 const light=setupPaths(sky,dock,small),launch=launchTime(small);
 caption.inert=true;
 const spin=epoch,begin=sceneTime(),total=launch+light.duration;
 const tick=now=>{
  if(epoch!==spin)return;
  const ms=quiet||reduced()?total+10:Math.max(0,now-begin);
  const star=projectStar(ms,lifted,center,dock,small);
  if(recover&&ms<890)star.scale+=(move.a-1)*(1-smoothProgress((ms-LOCK_MS)/710));
  star.radius=origin.radius*star.scale;
  follow(star,ms);
  space.style.transform=`translate3d(${star.x-star.scale*origin.x}px,${star.y-star.scale*origin.y}px,0) scale(${star.scale})`;
  caption.style.opacity=smoothProgress((ms-1120)/358);
  if(ms>=1300&&caption.inert){
   caption.inert=false;
   if(keyDriven&&document.activeElement===document.body)$('button',caption).focus({preventScroll:true});
  }
  light(ms-launch,star);
  if(ms<total)flightRequest=sceneFrame(tick);
  else{sky.classList.add('done');caption.style.opacity=1;}
 };
 tick(begin);
}
function resetStars(){
 dropFrame(flightRequest);
 const sky=$('#sky-map'),space=$('.space-view');
 const key=state.starKey;
 const restoreFocus=document.activeElement?.matches('#sky-map button:focus-visible,.atlas-tools button:focus-visible')||document.activeElement===document.body;
 state.starKey='';state.starPage=0;
 $('[data-field=starPick]').value='';$('.map-control [data-action=star-reset]').hidden=true;
 const prev=space.style.transform;
 sky.classList.remove('locked','done','immediate');
 $('.trails').replaceChildren();$('.flight-caption').replaceChildren();$('.related-shelf').replaceChildren();
 const list=$('.node-set');list.inert=false;list.innerHTML=mapKeys().map(starMarkup).join('');
 space.style.transform='none';
 const found=$$('.node').find(n=>n.dataset.key===key);
 if(restoreFocus)(found||$('[data-field=starPick]')).focus({preventScroll:true});
 if(!reduced()&&prev&&prev!=='none'){
  glide(space,[{transform:prev,opacity:.43},{transform:'none',opacity:1}],560,{channel:'return'});
  if(found)glide($('.starlight i',found),[{scale:.72,opacity:.2},{scale:1.45,opacity:1,offset:.47},{scale:1,opacity:1}],460,{delay:304});
 }
}
function switchStars(dir){
 const useKeys=document.activeElement?.matches('.chart-turn button:focus-visible');
 state.starPage+=dir;
 selectStar(state.starKey,true,true);
 const buttons=$$('.chart-turn [data-step]:enabled');
 if(useKeys)(buttons.find(b=>+b.dataset.step===dir)||buttons[0])?.focus({preventScroll:true});
 // The paper moves inside each contact. Never slide the connection itself.
 for(const [i,el] of $$('.star-card').entries()){
  for(const line of $$('time,span',el))glide(line,[{opacity:.18,translate:`0 ${dir*8}px`},{opacity:1,translate:'0 0'}],215,{delay:i*27});
 }
}

