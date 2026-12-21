// A held tour must suspend canvas, SVG, CSS, JS tweens and the cue sheet
// at the same instant. The browser clock itself is never patched.
const reel={pauseAt:null,lag:0,frames:new Map(),effects:new Set(),serial:0};
function sceneTime(t=performance.now()){return (reel.pauseAt??t)-reel.lag;}
function scheduleFrame(slot){
 slot.ticket=requestAnimationFrame(t=>{
  if(reel.pauseAt!==null||!reel.frames.delete(slot.id))return;
  slot.cb(sceneTime(t));
 });
}
function sceneFrame(cb){
 const slot={id:++reel.serial,cb,ticket:0};
 reel.frames.set(slot.id,slot);
 if(reel.pauseAt===null)scheduleFrame(slot);
 return slot.id;
}
function dropFrame(id){
 const slot=reel.frames.get(id);
 if(slot){cancelAnimationFrame(slot.ticket);reel.frames.delete(id);}
}
function holdFilm(hold){
 if(hold===(reel.pauseAt!==null))return;
 if(hold){
  reel.pauseAt=performance.now();
  for(const slot of reel.frames.values())cancelAnimationFrame(slot.ticket);
  for(const a of document.getAnimations()){
   const target=a.effect?.target;
   if(a.playState!=='running'||target?.closest?.('#tour'))continue;
   a.pause();reel.effects.add(a);
  }
 }else{
  reel.lag+=performance.now()-reel.pauseAt;
  reel.pauseAt=null;
  for(const a of reel.effects)if(a.playState==='paused')a.play();
  reel.effects.clear();
  for(const slot of reel.frames.values())scheduleFrame(slot);
 }
}
// All short, interruptible motion shares one set of timings. The film-based
// camera, water and lathe still use their own physical time coordinates.
const easeOut='cubic-bezier(.2,.78,.19,1)';
const easeBoth='cubic-bezier(.4,0,.18,1)';
const easeKey='cubic-bezier(.21,.82,.25,1.07)';
const clips=new Set(),runningByElement=new WeakMap();
function glide(el,frames,ms=230,{channel='main',easing=easeOut,delay=0,cleanup=null,...options}={}){
 if(!el||!el.isConnected||reduced()||!el.animate){cleanup?.();return null;}
 let channels=runningByElement.get(el);
 if(!channels)runningByElement.set(el,channels=new Map());
 channels.get(channel)?.cancel();
 const a=el.animate(frames,{duration:ms,easing,delay,fill:'backwards',...options});
 channels.set(channel,a);clips.add(a);
 if(reel.pauseAt!==null){a.pause();reel.effects.add(a);}
 const release=()=>{
  reel.effects.delete(a);
  if(!clips.delete(a))return;
  if(channels.get(channel)===a)channels.delete(channel);
  cleanup?.();
 };
 a.finished.then(release,release);
 return a;
}
function stopClips(){
 for(const a of [...clips])a.cancel();
}
function useMotion(){
 if(reduced()){
  stopClips();
  document.querySelectorAll('[data-depressed]').forEach(k=>k.removeAttribute('data-depressed'));
 }
}
root.addEventListener('motionchange',useMotion);
function onStage(el){
 if(!el?.isConnected)return false;
 const r=el.getBoundingClientRect();
 return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&r.width>0;
}
function within(n,min,max){return Math.max(min,Math.min(max,n));}
function keyShape(el){return el?.closest?.('button:not(:disabled),a[href],summary');}
let pressing=null,contact=null,hoverEvent=null,paintRequest=0;
const contactable='.primary:not(.plunger),.try-tour,.back,.secondary,.save,.icon-btn,.score-link,.menu-links button,.method,.access,.rank-row,.star-card,.source-option,.archive-filter,.audit-controls .plain,.view-switch button,.menu-open,.shelf-link,.film-tools button,.example,.plain,.expand,.entry-pair,.story,.copy,.nav-tab,.brand';
function pressKey(key,id,e){
 if(!key||touring||reduced()||!key.matches(contactable))return;
 clearPress();
 if(e)mapSurface(key,e);
 pressing=key;contact=id;key.dataset.depressed='';
}
function clearPress(id){
 if(id!=null&&contact!==id)return;
 pressing?.removeAttribute('data-depressed');
 pressing=null;contact=null;
}
function mapSurface(el,e){
 if(!el?.isConnected)return;
 const r=el.getBoundingClientRect();if(r.width<1||r.height<1)return;
 const x=within((e.clientX-r.left)/r.width,0,1),y=within((e.clientY-r.top)/r.height,0,1);
 const style=el.style;
 style.setProperty('--cx',(x*100).toFixed(1)+'%');
 style.setProperty('--cy',(y*100).toFixed(1)+'%');
 style.setProperty('--lean',((x-.5)*.76).toFixed(2)+'deg');
 style.setProperty('--lean-y',((y-.5)*-3.4).toFixed(2)+'deg');
 if(el.matches('.access,.story,.brand')){
  style.setProperty('--drift-x',((x-.5)*9).toFixed(1)+'px');
  style.setProperty('--drift-y',((y-.5)*6).toFixed(1)+'px');
 }
}
document.addEventListener('pointerdown',e=>{
 if(e.isPrimary&&e.button===0)pressKey(keyShape(e.target),e.pointerId,e);
},{capture:true,passive:true});
for(const type of ['pointerup','pointercancel','lostpointercapture'])
 window.addEventListener(type,e=>clearPress(e.pointerId),{capture:true,passive:true});
window.addEventListener('blur',()=>clearPress());
window.addEventListener('scroll',()=>{if(pressing&&contact!=='keyboard')clearPress();},{passive:true});
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.repeat||!['Enter',' '].includes(e.key))return;
 pressKey(keyShape(e.target),'keyboard');
},true);
document.addEventListener('keyup',()=>clearPress('keyboard'),true);
document.addEventListener('focusout',()=>clearPress('keyboard'),true);
document.addEventListener('pointermove',e=>{
 if(reduced()||touring||!e.isPrimary||e.pointerType==='touch')return;
 const key=keyShape(e.target);
 if(pressing&&e.pointerId===contact){
  if(pressing===key)pressing.dataset.depressed='';
  else pressing.removeAttribute('data-depressed');
 }
 if(!key?.matches(contactable))return;
 hoverEvent={key,e};
 if(!paintRequest)paintRequest=requestAnimationFrame(()=>{
  paintRequest=0;
  if(!reduced()&&hoverEvent)mapSurface(hoverEvent.key,hoverEvent.e);
  hoverEvent=null;
 });
},{passive:true});

// Use the real edge of each item, including partially completed moves.
// This keeps the same brass index on the rail across new page renders.
function indexBox(box){return box?.querySelector('.index-pin')?.getBoundingClientRect();}
function placeIndex(box,before,instant=false){
 if(!box)return;
 const chosen=$('[aria-current=page],[aria-pressed=true]',box);
 const pin=$('.index-pin',box);
 if(!pin)return;
 pin.hidden=!chosen||!chosen.offsetWidth;
 if(pin.hidden)return;
 const pad=Math.min(4,chosen.offsetWidth*.06);
 pin.style.left=(chosen.offsetLeft+pad)+'px';
 pin.style.width=chosen.offsetWidth-2*pad+'px';
 if(instant||!before?.width||reduced())return;
 const x=chosen.getBoundingClientRect(),width=x.width-2*pad;
 const jump=before.x-(x.x+pad),ratio=before.width/width;
 if(width<1||Math.abs(jump)<.25&&Math.abs(1-ratio)<.012)return;
 const from=`translateX(${jump}px) scaleX(${ratio})`;
 const k=(.5+.5*ratio)+Math.min(.75,Math.abs(jump)/width*.13);
 const middle=`translateX(${jump*.42-(k-1)*width*.5}px) scaleX(${k})`;
 glide(pin,[{transform:from},{transform:middle,offset:.46},{transform:'none'}],365,{easing:easeBoth});
}
const pointerIndex='<i class="index-pin" aria-hidden="true"></i>';
function resizeIndexes(){
 for(const b of $$('.navigation,.archive-tabs'))placeIndex(b,null,true);
}
window.addEventListener('resize',resizeIndexes,{passive:true});
document.fonts.ready.then(resizeIndexes);

// A newly opened sheet has its origin at the actual invoking control.
// Native <dialog> retains focus trapping, escape, overlay and focus return.
let sourcePoint=null;
function captureTrigger(el){
 if(!el?.isConnected)return;
 const r=el.getBoundingClientRect();
 sourcePoint=r.width?{x:r.x+r.width/2,y:r.y+r.height/2,when:performance.now()}:null;
}
function enterSheet(){
 modal.classList.remove('sealing');
 const r=modal.getBoundingClientRect(),p=sourcePoint;
 const valid=p&&performance.now()-p.when<900;
 const x=valid?within(p.x-r.x,0,r.width):r.width*.5;
 const y=valid?within(p.y-r.y,0,r.height):r.height;
 modal.style.transformOrigin=`${x}px ${y}px`;
 glide(modal,[{opacity:.14,transform:'translateY(5px) scale(.945)'},{opacity:1,transform:'none'}],238,{channel:'sheet',easing:easeKey});
}
function closeSheet(){
 if(!modal.open||modal.classList.contains('sealing'))return;
 if(reduced()){modal.close();return;}
 modal.classList.add('sealing');
 glide(modal,[{opacity:getComputedStyle(modal).opacity,transform:getComputedStyle(modal).transform},
  {opacity:0,transform:'scale(.968) translateY(4px)'}],132,{channel:'sheet',easing:'ease-in',
   cleanup:()=>{if(modal.classList.contains('sealing')){modal.classList.remove('sealing');modal.close();}}});
}
modal.addEventListener('cancel',e=>{e.preventDefault();closeSheet();});

// FLIP moves only what was already visible. Text is not stretched.
function positions(items,getKey){
 const old=new Map();
 if(!reduced())items.forEach(el=>{const r=el.getBoundingClientRect();
  if(r.bottom>=-20&&r.top<=innerHeight+20)old.set(getKey(el),r);
 });
 return old;
}
function reflowItems(items,old,getKey,glideNew=true){
 if(reduced())return;
 const measures=items.map(el=>[el,el.getBoundingClientRect(),old.get(getKey(el))]);
 let n=0;
 for(const [el,r,origin] of measures){
  if(!r.width||r.bottom<0||r.top>innerHeight+40)continue;
  if(origin&&Math.abs(origin.top-r.top)<380){
   const x=origin.left-r.left,y=origin.top-r.top;
   if(Math.abs(x)+Math.abs(y)>1)glide(el,[{translate:`${x}px ${y}px`},{translate:'0 0'}],290,{channel:'row'});
  }else if(glideNew){
   glide(el,[{opacity:.19,translate:'0 7px'},{opacity:1,translate:'0 0'}],216,{delay:Math.min(n++,4)*22,channel:'row'});
  }
 }
}
// A real title and summary remain readable with scripting disabled at this level.
document.addEventListener('click',e=>{
 const summary=e.target.closest('summary');
 if(!summary||reduced())return;
 const d=summary.parentElement;
 if(!d.matches('details'))return;
 const old=d.getBoundingClientRect().height;
 requestAnimationFrame(()=>{
  if(!d.isConnected||reduced())return;
  const next=d.offsetHeight;
  if(Math.abs(old-next)<1)return;
  d.classList.add('measuring');
  glide(d,[{height:old+'px'},{height:next+'px'}],210,{channel:'fold',cleanup:()=>{
   if(!runningByElement.get(d)?.has('fold'))d.classList.remove('measuring');
  }});
 });
});
