// A single scheduler drives the visible parts of a desk. It is detached on
// every route change. All final state is determined by elapsed time.
let activeDesk=null;
function initDesk(){
 const surface=$('.lathe'),key=$('.key'),button=$('.plunger'),plate=$('.machine');
 const reading=$('.dial-reading');
 const dial=surface?newLathe(surface):null;
 const disposals=[];
 function listen(el,name,fn,opts){
  if(!el)return;
  el.addEventListener(name,fn,opts);disposals.push(()=>el.removeEventListener(name,fn,opts));
 }
 let stopped=false,scheduled=0,nap=0,record=null;
 let bearing={at:0,origin:0,target:0},hover={...bearing},down=null;
 const load=(b,t)=>bearingLoad(t-b.at,b.origin,b.target);
 const change=(b,target,t=sceneTime())=>({at:t,origin:load(b,t),target});
 let touch=[0,0],px=.47,py=.44,lastLight=.0,aimX=px,aimY=py;
 let screenWidth=innerWidth,screenHeight=innerHeight;
 let lock=false,lastDraw=-Infinity,lastTime=-Infinity,onscreen=true;
 const quiet=()=>reduced()||document.hidden;
 function schedule(wait=0){
  if(scheduled||stopped||document.hidden)return;
  if(nap){clearTimeout(nap);nap=0;}
  if(!touring&&wait>0){
   nap=setTimeout(()=>{nap=0;schedule();},wait);
   return;
  }
  scheduled=sceneFrame(draw);
 }
 function sleep(){
  dropFrame(scheduled);scheduled=0;
  clearTimeout(nap);nap=0;
 }
 const lake=makeLake(plate,listen,schedule);
 const shore=makeShore(listen,schedule);
 const lens=makeLoupe(listen,schedule);
 function size(){
  screenWidth=innerWidth;screenHeight=innerHeight;
  dial?.box(surface.clientWidth,surface.clientHeight,devicePixelRatio);
  lake?.resize();lens?.resize();shore?.resize();
  lastDraw=-Infinity;schedule();
 }
 function flip(){
  if(reduced()&&delivery){clearTimeout(delivery.timer);delivery.advance();return;}
  if(document.hidden){sleep();cancelLoad();return;}
  if(reduced())cancelLoad();
  lastDraw=-Infinity;schedule();
 }
 function cancelLoad(){
  bearing=change(bearing,0);down=null;button?.classList.remove('touching');schedule();
 }
 function place(e){
  if(!dial)return;
  const b=surface.getBoundingClientRect();
  const cam=rotaryCamera(.78,load(hover,sceneTime()));
  touch=lidContact((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height,b.width/b.height,cam);
 }
 function drive(source,count,ms){
  const now=sceneTime();
  if(source!=='dial')touch=source==='tour'?[.235,.12]:[-.255,.122];
  if(!down&&now-bearing.at>250)bearing={at:now,target:0,origin:.675};
  else bearing=change(bearing,0,now);
  hover=change(hover,0,now);
  record={now,ms,source,count,quick:(source!=='dial'&&source!=='tour')?source:'',announced:false};lock=true;
  lake?.start(source,count,now,ms,touch);
  schedule();
 }
 function reset(){
  if(record&&dial&&!quiet()&&lastDraw>=record.now)dial.settle(sceneTime(),record.quick);
  record=null;touch=[0,0];lock=false;
  if(reading)reading.textContent='';
  lake?.reset();cancelLoad();lastDraw=-Infinity;schedule();
 }
 function draw(now){
  scheduled=0;
  if(stopped||document.hidden)return;
  const still=reduced(),delta=Math.min(55,Math.max(1,now-lastTime));lastTime=now;
  const lerp=1-Math.exp(-delta/158);
  px+=(aimX-px)*lerp;py+=(aimY-py)*lerp;
  const frame=record?Math.max(0,Math.min(1,(now-record.now)/record.ms))*PRESS_MS:0;
  const active=frame>0||Math.min(now-bearing.at,now-hover.at)<285||down;
  const tick=still?0:now/1000;
  const light=still?0:.31*Math.sin(.93*tick)+.14*Math.cos(.61*tick)+(px-.5)*1.13;
  if(dial&&onscreen&&(active||still||now-lastDraw>148||Math.abs(light-lastLight)>.048)){
   lastDraw=now;lastLight=light;
   dial.paint({now,still,frame,quick:record?.quick,load:still?0:load(bearing,now),hover:still?0:load(hover,now),light,touch,count:record?.count??null});
   if(record&&!record.announced&&frame>PRESS_MS*(record.quick?.56:.769)){
    reading.textContent=record.count+' 篇相关报道';record.announced=true;
   }
  }
  if(!frame||still)lens?.paint(now,still);
  shore?.paint(now,still);
  lake?.paint(now,still,px,py,frame,onscreen);
  if(still)return;
  // Let static text screens sleep between draws. The ambient water behind
  // them changes more slowly than foreground motion. Wake on fresh input.
  if(dial&&onscreen||shore?.active()||lens?.moving(now))schedule();
  else schedule(Math.min(lens?.active()?62:82,lake?.delay?.()??82));
 }
 listen(root,'motionchange',flip);
 listen(document,'visibilitychange',flip);
 listen(window,'resize',size);
 listen(window,'blur',cancelLoad);
 listen(window,'pointermove',e=>{
  if(quiet()||touring||e.pointerType==='touch'||e.isPrimary===false)return;
  aimX=e.clientX/screenWidth;aimY=e.clientY/screenHeight;
 },{passive:true});
 listen(key,'pointerenter',e=>{if(!lock&&!touring&&e.pointerType==='mouse'){hover=change(hover,1);schedule();}});
 listen(key,'pointerleave',()=>{hover=change(hover,0);schedule();});
 listen(key,'pointerdown',e=>{
  if(lock||e.button!==0||!e.isPrimary||touring||reduced())return;
  place(e);down=e.pointerId;bearing=change(bearing,1);schedule();
 });
 listen(key,'pointermove',e=>{if(e.pointerId===down&&!lock)place(e);},{passive:true});
 listen(key,'keydown',e=>{
  if(lock||touring||reduced()||e.repeat||!['Enter',' '].includes(e.key))return;
  touch=[0,0];down='keyboard';bearing=change(bearing,1);schedule();
 });
 listen(key,'keyup',()=>{if(down==='keyboard')cancelLoad();});
 listen(key,'blur',()=>{if(down==='keyboard')cancelLoad();});
 for(const ev of ['pointerup','pointercancel'])listen(window,ev,e=>{
  if(e.pointerId===down)cancelLoad();
  button?.classList.remove('touching');
 },{passive:true});
 function glare(e){
  if(quiet()||touring)return;
  const r=button.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  const sty=button.style;
  sty.setProperty('--ang-x',(y-.5)*-9+'deg');sty.setProperty('--ang-y',(x-.5)*6+'deg');
  sty.setProperty('--hot-x',x*100+'%');sty.setProperty('--hot-y',y*100+'%');
 }
 listen(button,'pointerdown',e=>{glare(e);button.classList.add('touching');});
 listen(button,'pointermove',glare,{passive:true});
 if(plate&&'IntersectionObserver' in window){
  const ob=new IntersectionObserver(entries=>{onscreen=entries[0].isIntersecting;if(onscreen){lastDraw=-Infinity;schedule();}});
  ob.observe(plate);disposals.push(()=>ob.disconnect());
 }
 if('ResizeObserver' in window){
  const ob=new ResizeObserver(size);
  for(const el of [surface,plate,$('.proof-lens')])if(el)ob.observe(el);
  disposals.push(()=>ob.disconnect());
 }
 function readingPosition(){
  if(!record||!surface)return;
  const r=surface.getBoundingClientRect(),{p}=lathePose(PRESS_MS,0,record.quick);
  const k=r.width/(2*p.half);
  return {x:r.x+r.width*.5-k*.064*Math.sin(p.rotation),
   y:r.y+r.height*.5+k*((p.aim-p.headY-.006)*Math.cos(p.altitude)-.064*Math.cos(p.rotation)*Math.sin(p.altitude)),width:r.width};
 }
 const desk=activeDesk={drive,reset,readingPosition,replay:()=>lens?.replay(),attachShore:()=>shore?.attach()};
 onExit(()=>{
  stopped=true;sleep();
  disposals.forEach(fn=>fn());if(activeDesk===desk)activeDesk=null;
 });
 if(surface)for(const im of Object.values(brassStock))if(!im.complete)listen(im,'load',size);
 document.fonts.ready.then(()=>{if(!stopped)size();});
 size();
}
