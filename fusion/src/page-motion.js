// Route choreography. Images and numbers are shared only when both locations
// are on screen. The new route is real DOM and is interactive from the first frame.
function incoming(view){
 if(reduced()||document.hidden)return null;
 const before=state.view;
 const key=before==='home'&&view==='results';
 const clip=key&&$('.executing .lathe');
 const machine=clip&&onStage(clip)?{el:clip,r:clip.getBoundingClientRect(),dial:activeDesk?.readingPosition()}:null;
 const origin=before==='home'?$(key?'.search-field':'.access[data-page="'+view+'"] .gateway-pic'):null;
 const focus=sourcePoint&&performance.now()-sourcePoint.when<800?sourcePoint:null;
 const fast=key&&$('#query-form')?.dataset.trigger==='enter';
 return {before,key,fast,machine,portal:onStage(origin)?origin.getBoundingClientRect():null,focus};
}
function releaseLathe({el,r,dial},speed){
 if(!dial?.width||dial.y<0||dial.y>innerHeight||!onStage($('.match-reading')))return;
 // Retain the last rendered brass plate on a transparent layer; do not
 // copy the canvas pixels, leave a second control or retain an old form.
 el.className='spent-brass';
 Object.assign(el.style,{position:'fixed',pointerEvents:'none',zIndex:4,
  left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px',
  transformOrigin:'50% '+(dial.y-r.y)+'px'});
 root.append(el);
 glide(el,[{opacity:1,transform:'none'},{opacity:.38,transform:'scale(.89)',offset:.53},{opacity:0,transform:'scale(.74)'}],
  speed?121:215,{cleanup:()=>el.remove(),easing:easeBoth});
 carryReading(dial,speed);
}
function liftQuery(rect,fast){
 const tray=$('.query-top'),form=$('.query-top form'),key=$('.plunger',tray);
 if(!tray||!rect||!form)return;
 const r=form.getBoundingClientRect();
 const dx=rect.left-r.left,dy=rect.top-r.top;
 const delta=r.width-rect.width,duration=fast?225:355;
 // Mask the surplus width and slide the key along the slot in phase.
 // Text always remains at its own scale.
 tray.style.zIndex='3';
 const start=`translate3d(${dx}px,${dy}px,0)`;
 const slide=glide(tray,[{opacity:.94,transform:start},{opacity:1,transform:'none'}],duration,
  {cleanup:()=>tray.style.removeProperty('z-index')});
 const clip=glide(form,[{clipPath:`inset(-8px ${Math.max(-7,delta-6)}px -9px -7px round 17px)`},
  {clipPath:'inset(-8px -6px -9px -7px round 17px)'}],duration);
 const button=glide(key,[{translate:`${-delta}px 0`},{translate:'0 0'}],duration);
 const finish=()=>{for(const a of [slide,clip,button])if(a&&a.playState==='running')a.finish();};
 form.addEventListener('focusin',finish,{once:true});
}
function enterRoute(shot,view){
 if(!shot||reduced())return;
 const {before,key,portal,machine,focus,fast}=shot;
 if(key){
  if(machine)releaseLathe(machine,fast);
  if(portal){
   liftQuery(portal,fast);
   // Let the text rail clear the field before revealing its legend.
   // The flying numeric drum has its own independent trajectory.
   for(const item of $$('.result-label,.match-unit,.result-count>button,.alias-hint')){
    if(!onStage(item))continue;
    glide(item,[{opacity:0,translate:'0 4px'},{opacity:1,translate:'0 0'}],
     fast?144:208,{delay:(fast?68:122)+(item.matches('.match-unit')?67:0)});
   }
  }
  const panel=$('.search-pane');
  if(onStage(panel))glide(panel,[{opacity:.2,translate:'-8px 0'},{opacity:1,translate:'0 0'}],290,{delay:fast?35:100});
  return;
 }
 if(before===view)return;
 const intro=$('.page-intro,.return-line');
 if(onStage(intro))glide(intro,[{opacity:.38,translate:'0 5px'},{opacity:1,translate:'0 0'}],225);
 const to=$(({room:'.academy-hall',verify:'.source-identity',atlas:'#sky-map',rank:'.rank-console',read:'.book-page',audit:'.audit-deck',pair:'.spread',saved:'.notes .empty'})[view]||'#_');
 if(!to||!onStage(to))return;
 const r=to.getBoundingClientRect();
 const x=portal?portal.x+portal.width/2:focus?.x??innerWidth/2;
 const y=portal?portal.y+portal.height/2:focus?.y??r.top;
 const dx=within(x-r.left-r.width/2,-480,480),dy=within(y-r.top-Math.min(innerHeight,r.height)/2,-450,450);
 const photo=portal&&['room','atlas','verify'].includes(view);
 const sx=within(x-r.x,0,r.width),sy=within(y-r.y,0,r.height);
 to.style.transformOrigin=`${sx}px ${sy}px`;
 const movement=photo?.052:.021;
 const zoom=photo?.945:view==='read'?.985:.99;
 glide(to,[{opacity:.39,transform:`translate(${dx*movement}px,${dy*movement}px) scale(${zoom})`},{opacity:1,transform:'none'}],
  photo?470:290,{cleanup:()=>to.style.removeProperty('transform-origin')});
 if(photo&&view==='verify'){
  const lens=$('.verify-lens'),end=lens.getBoundingClientRect();
  const vx=x-end.left-end.width/2,vy=y-end.top-end.height/2;
  glide(lens,[{translate:`${vx}px ${vy}px`,scale:1.16,rotate:'5deg',opacity:.8},
   {translate:`${vx*.34}px ${vy*.33-17}px`,scale:1.05,rotate:'-4deg',opacity:1,offset:.44},
   {translate:'0 0',scale:1,rotate:'0deg',opacity:1}],460);
 }
 if(view==='atlas')glide($('.chart-engraving'),[{scale:.93,rotate:'-7deg'},{scale:1,rotate:'0deg'}],590);
}
function backCue(target){
 if(reduced()||!target||!onStage(target))return;
 const hit=target.closest('.star-card,.entry,.result,.note,.leaf,.paragraph,.story,.access,.rank-row,.cleaned');
 if(!hit)return;
 // A brief grazing light identifies the returning item without shifting it.
 glide(hit,[{filter:'brightness(1)'},{filter:'brightness(1.085)',offset:.22},{filter:'brightness(1)'}],520,{channel:'place'});
}
function carryReading(origin,fast=false){
 const number=$('.match-reading b');
 if(!number||origin.y<0||origin.y>innerHeight||!origin.width)return;
 const target=number.getBoundingClientRect();
 const dx=origin.x-target.x-target.width*.5,dy=origin.y-target.y-target.height*.5;
 const k=Math.min(3.5,Math.max(1.74,origin.width/135));
 const move=(f,arc,zoom)=>`translate(${dx*f}px,${dy*f-arc}px) scale(${zoom})`;
 // Parameterise the arc in time; individual cubic segments have no pause
 // at the apex. The number settles into the live counter with a small recoil.
 const keys=Array.from({length:19},(_,i)=>{
  const t=i/18,s=t*t*(3-2*t),high=4*s*(1-s)*Math.min(43,Math.abs(dx)*.12);
  return {transform:move(1-s,high,k+(1-k)*s-.11*Math.sin(Math.PI*t)),opacity:Math.min(1,t*8),offset:.88*t};
 });
 keys.push({transform:'scale(.947)',offset:.933},{transform:'none',offset:1});
 glide(number,keys,fast?304:460,{easing:'linear',delay:fast?15:27});
}
