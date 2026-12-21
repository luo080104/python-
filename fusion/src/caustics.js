// Shallow water on dark enamel. The second derivatives of five crossing
// ripples describe the local area of a patch of refracted light. A small
// projected area concentrates the light. Only this diffuse pass is sampled
// at low resolution. Keep the engraved lines and their highlights separate.
function waterProjection(width,height,face){
 const {sin,cos,max,min,round}=Math;
 const unit=max(width/293,height/181,face?3.2:3.9);
 const w=max(24,round(width/unit)),h=max(24,round(height/unit));
 const surface=document.createElement('canvas');
 surface.width=w;surface.height=h;
 const c=surface.getContext('2d');
 if(!c)return null;
 const pixels=c.createImageData(w,h),out=new Uint32Array(pixels.data.buffer);
 const little=new Uint8Array(new Uint32Array([1]).buffer)[0]===1;
 const pack=(r,g,b,a)=>little?r|(g<<8)|(b<<16)|(a<<24):(r<<24)|(g<<16)|(b<<8)|a;
 const cols=new Float32Array(10*w),rows=new Float32Array(10*h);
 const base=Math.max(335,Math.min(1010,width));
 const waves=[
  [3.65,2.6,.53,.71,.0],[-2.3,4.1,.51,-.52,.26],
  [6.27,1.17,.34,-.66,2.1],[1.6,7.34,.23,.91,.39],[10.2,-4.1,.115,-.86,.57]
 ].map(([x,y,a,s,b])=>{
  const k=x*x+y*y;
  return {x:x*6.28318*width/base/w,y:y*6.28318*height/base/h,a,s,b,
   xx:x*x/k,xy:x*y/k,yy:y*y/k};
 });
 for(let x=0;x<w;x++)for(let j=0;j<5;j++){
  const q=waves[j],theta=q.x*x;
  cols[10*x+2*j]=cos(theta)*q.a;
  cols[10*x+2*j+1]=sin(theta)*q.a;
 }
 // The enamel around the heading stays matte. The same light is strongest
 // at the two outside edges of the page and at the rim of the gauge.
 const masks=new Float32Array(w*h),tone=new Uint8Array(w*h);
 const bell=(x,y)=>Math.exp(-x*x-y*y);
 const narrow=width<=760;
 for(let i=0,k=0;i<h;i++){
  const v=(i+.5)/h;
  for(let j=0;j<w;j++,k++){
   const u=(j+.5)/w;
   let amount,brass;
   if(face){
    const X=narrow?.5:.766,Y=narrow?.481:.493;
    const arc=bell((u-X)/(narrow?.62:.31),(v-Y)/(narrow?.207:.53));
    const rim=narrow?pulseStep(.115,.45,Math.abs(u-X)):pulseStep(.093,.245,Math.abs(u-X));
    const top=bell((u-.68)/.18,(v-.16)/.25);
    amount=(arc*(.3+.62*rim)+(narrow?0:.42*top));
    if(narrow)amount*=pulseStep(.21,.345,v)*(1-pulseStep(.55,.69,v));
    else amount*=pulseStep(.35,.53,u);
    brass=.25+.45*bell((u-.92)/.31,(v-.33)/.49);
   }else{
    const edge=narrow?.111:.155;
    const a=bell(u/edge,(v-.205)/.384),b=bell((1-u)/edge,(v-.62)/.493);
    const d=bell(u/(edge*1.3),(v-.92)/.32),e=bell((u-.92)/.217,v/.135);
    amount=a+.93*b+.58*d+.46*e;
    brass=.14+.76*min(1,d+e+.44*b);
   }
   masks[k]=amount;
   tone[k]=min(31,round(31*brass));
  }
 }
 const lut=new Uint32Array(32*128);
 for(let i=0;i<32;i++)for(let j=0;j<128;j++){
  const a=i/31;
  lut[128*i+j]=pack(round(108+147*a),round(225-35*a),round(192-91*a),j);
 }
 const A=waves[0],B=waves[1],C=waves[2],D=waves[3],E=waves[4];
 let last=-Infinity;
 function paint(p,t,opacity,offsetX,offsetY){
  if(t<last||t-last>=.066){
   last=t;
   for(let i=0;i<h;i++)for(let j=0;j<5;j++){
    const q=waves[j],theta=q.y*i+q.s*t+q.b;
    rows[10*i+2*j]=cos(theta);
    rows[10*i+2*j+1]=-sin(theta);
   }
   let k=0;
   for(let i=0;i<h;i++){
    const r=i*10;
    const ra=rows[r],rb=rows[r+1],rc=rows[r+2],rd=rows[r+3],re=rows[r+4],
     rf=rows[r+5],rg=rows[r+6],rh=rows[r+7],ri=rows[r+8],rj=rows[r+9];
    for(let j=0;j<w;j++,k++){
     if(masks[k]<.018)continue;
     const l=j*10;
     const a=ra*cols[l]+rb*cols[l+1],b=rc*cols[l+2]+rd*cols[l+3],
      d=re*cols[l+4]+rf*cols[l+5],e=rg*cols[l+6]+rh*cols[l+7],f=ri*cols[l+8]+rj*cols[l+9];
     const xx=1+a*A.xx+b*B.xx+d*C.xx+e*D.xx+f*E.xx;
     const xy=a*A.xy+b*B.xy+d*C.xy+e*D.xy+f*E.xy;
     const yy=1+a*A.yy+b*B.yy+d*C.yy+e*D.yy+f*E.yy;
     const jac=xx*yy-xy*xy;
     const depth=jac*jac;
     const light=7.5/(.49+depth)+35/(1+17*depth)+16/(1+92*depth);
     out[k]=lut[tone[k]*128+min(127,(masks[k]*light+.5)|0)];
    }
   }
   c.putImageData(pixels,0,0);
  }
  p.save();p.globalAlpha=opacity;
  p.drawImage(surface,offsetX-10,offsetY-10,width+20,height+20);p.restore();
 }
 return {paint};
}

// A tap must end near its start. Keep the entire gesture passive so
// scrolling, pinch gestures, selection and controls own their input.
function onWaterContact(el,listen,hit){
 if(!el)return;
 let contact=null;
 function clear(){contact=null;}
 listen(el,'pointerdown',e=>{
  clear();
  if(!e.isPrimary||e.button!==0||touring||reduced())return;
  if(e.pointerType!=='touch'){hit(e);return;}
  contact={event:e,scroll:scrollY};
 },{passive:true});
 const moved=e=>Math.hypot(contact.event.clientX-e.clientX,contact.event.clientY-e.clientY)>9||
    Math.abs(scrollY-contact.scroll)>2;
 listen(window,'pointermove',e=>{
  if(contact&&contact.event.pointerId===e.pointerId&&moved(e))clear();
 },{passive:true});
 listen(window,'pointerup',e=>{
  if(!contact||contact.event.pointerId!==e.pointerId)return;
  if(!moved(e)&&e.timeStamp-contact.event.timeStamp<550&&!touring&&!reduced())hit(contact.event);
  clear();
 },{passive:true});
 listen(window,'pointercancel',clear,{passive:true});
 listen(window,'blur',clear);
 listen(document,'visibilitychange',clear);
 listen(root,'motionchange',clear);
}

// The outside glass stays mounted while the content changes. Resizing or
// turning a page must not clear the canvas before the next frame is ready.
const surroundingLight=new WeakMap();
function makeSurrounding(canvas,listen,wake){
 const {sin,cos,min,max,PI}=Math;
 const state=surroundingLight.get(canvas)||{width:0,height:0,previous:null,drift:scrollY,
  impulses:[],x:.48,y:.39,drawAt:-Infinity,depth:1,t:0};
 surroundingLight.set(canvas,state);
 const view=document.body.dataset.view;
 const bank=makeCampusReflection();
 const resting=view==='read'||view==='pair'||view==='verify';
 const depth=view==='home'?1:view==='results'? .90:view==='room'? .79:resting? .53:.69;
 const ctx=canvas.getContext('2d');
 if(!ctx)return null;
 // Cache the light profiles once, including across route changes.
 const sea='111,225,194',sun='241,191,112';
 const color=(c,a)=>'rgba('+c+','+min(1,max(0,a))+')';
 function dab(tone){
  const dot=document.createElement('canvas');dot.width=dot.height=192;
  const tip=dot.getContext('2d');
  const ink=tip.createRadialGradient(96,96,0,96,96,96);
  if(tone==='spark'){
   ink.addColorStop(0,'#ffffea');ink.addColorStop(.16,'#ffe39ed9');
   ink.addColorStop(.34,'#ffd18c77');ink.addColorStop(.64,'#f6c37e24');
   ink.addColorStop(1,'#fdbc6700');
  }else{
   ink.addColorStop(0,color(tone,1));ink.addColorStop(.51,color(tone,.44));ink.addColorStop(1,color(tone,0));
  }
  tip.fillStyle=ink;tip.fillRect(0,0,192,192);return dot;
 }
 const brushes=state.brushes??=new Map([[sea,dab(sea)],[sun,dab(sun)],['spark',dab('spark')]]);
 function resize(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h||state.width===w&&state.height===h)return;
  const scale=min(1.26,Math.sqrt(642000/(w*h)));
  state.width=w;state.height=h;
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  state.water=waterProjection(w,h,false);state.drawAt=-Infinity;
  state.impulses.length=0;
 }
 function wash(x,y,rx,ry,angle,c,a){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=a;
  ctx.drawImage(brushes.get(c),-rx,-ry,rx*2,ry*2);ctx.restore();
 }
 function spark(x,y,w,h,a){
  ctx.globalAlpha=min(1,max(0,a));ctx.drawImage(brushes.get('spark'),x-w,y-h,w*2,h*2);ctx.globalAlpha=1;
 }
 // Each fan has a caustic edge and a wider, slower return. A moving
 // specular reflection follows the exact same Bézier as the brightest line.
 function fan(t,w,h,right,high,light,drift){
  const vertical=w<=760,edge=vertical?min(78,w*.18):min(w*.222,max(188,(w-1296)*.6+65));
  const branch=right?1:0,k=high?0:1,phase=branch*2.3+k*1.437;
  const sweep=sin(.421*t+phase),shift=cos(.28*t+.5+phase);
  const x0=-edge*.43;
  const level=right?(high?.153:.621):(high?.243:.849);
  const y0=h*level+min(h*.05,38)*shift+drift;
  const height=min(h*.285,vertical?135:234);
  const sign=right===high?-1:1;
  const boost=high!==right?1:.74;
  const n=vertical?8:13,end=edge*(vertical?1.97:1.74);
  const tint=(right===high)?sun:sea;
  const beam=ctx.createLinearGradient(x0,0,end,0);
  beam.addColorStop(0,color(tint,.19));beam.addColorStop(.26,color(tint,.61));
  beam.addColorStop(.44,color(tint,.43));beam.addColorStop(.61,color(tint,.16));
  beam.addColorStop(1,color(tint,0));
  for(let j=0;j<n;j++){
   const u=j/(n-1),d=u-.52,curve=sin(d*2.88+phase+t*.34);
   const a=y0+height*(d*.97+.04*curve);
   const x1=edge*(.26+.133*shift+.28*d);
   const y1=y0+sign*height*(.91+.18*sweep+.38*d)+d*height*.2;
   const x2=edge*(.33+.19*sweep-.32*d),y2=y0-sign*height*(.32+.14*shift-.16*curve)+d*height*.18;
   const y3=y0+height*(d*1.02+sign*(.26+.21*sweep));
   const f=(.22+.78*sin(u*PI))*(.75+.25*cos(6.4*u-.86*t+phase));
   const mote=j===3||j===n-3;
   ctx.beginPath();ctx.moveTo(x0,a);ctx.bezierCurveTo(x1,y1,x2,y2,end,y3);
   ctx.strokeStyle=beam;ctx.globalAlpha=f*light*boost*(mote?1:.59);
   if(mote){
    ctx.globalAlpha*=.11;ctx.lineWidth=9;ctx.stroke();ctx.globalAlpha/=.11;
   }
   ctx.lineWidth=mote?1.13:.8;ctx.stroke();
   if(mote){
    const q=.47+.423*sin(.604*t+u*4.1+phase),r=1-q;
    const coord=(a,b,c,d)=>a*r*r*r+3*b*q*r*r+3*c*q*q*r+d*q*q*q;
    const x=coord(x0,x1,x2,end),y=coord(a,y1,y2,y3);
    const power=light*boost*max(0,1-x/edge)*(.57+.27*shift);
    if(x>-4&&x<edge&&power>.025){spark(x,y,10,7,power*.52);spark(x,y,3.4,2.9,power);}
   }
  }
  ctx.globalAlpha=1;
 }
 onWaterContact(window,listen,e=>{
  if(e.target.closest?.('.machine,.academy-hall,.night,dialog,button,a,input,select,.panel,.paper,h1,h2,p,summary'))return;
  if(!state.width||!state.height)return;
  if(state.impulses.length>=3)state.impulses.shift();
  state.impulses.push({x:e.clientX,y:e.clientY,at:sceneTime()});wake();
 });
 // One tide clock for the entire page. Preserve phase on navigation,
 // and let it sleep when a user leaves the tab or pauses the tour.
 listen(document,'visibilitychange',()=>{
  state.previous=null;state.impulses.length=0;
 });
 function clock(now,still){
  if(still)state.t=0;
  else if(state.previous!==null)state.t+=min(.14,max(0,now-state.previous)*.001);
  state.previous=now;
  return state.t;
 }
 function paint(now,still,x,y,press,busy){
  const dt=now-state.drawAt;
  const moving=state.impulses.length>0||Math.abs(state.depth-depth)>.01;
  const target=press?158:moving?32:resting?76:48;
  // Prefer the gap between updates of the dial. Never starve the edges
  // on slower hardware where every frame also contains a dial update.
  if(!still&&(dt<target||(busy&&!moving&&dt<target+(press?65:23))))return;
  const w=state.width,h=state.height;
  if(!w||!h)return;
  state.drawAt=now;
  const elapsed=min(.125,max(0,dt)*.001);
  const blend=1-Math.exp(-elapsed/.315);
  state.depth=still?depth:state.depth+(depth-state.depth)*blend;
  state.drift=still?0:state.drift+(scrollY-state.drift)*blend;
  state.x=still?.5:state.x+(x-state.x)*blend;state.y=still?.5:state.y+(y-state.y)*blend;
  const t=still?0:state.t,level=state.depth,dx=state.x-.5,dy=state.y-.5;
  const drift=sin(state.drift/max(h,480)*1.53)*min(h*.035,24);
  bank?.paint(t,still);
  ctx.clearRect(0,0,w,h);
  state.water?.paint(ctx,t,.94*level,dx*13,dy*8+drift*.17);
  wash(w*(.018+.028*sin(.39*t)+dx*.04),h*(.214+.146*cos(.28*t))+drift,w*.368,h*.61,-.44,sea,.139*level);
  wash(w*(.983+.045*cos(.32*t)),h*(.61+.19*sin(.32*t))+drift,w*.254,h*.511,.52,sun,.108*level);
  wash(w*(.85+.05*sin(t*.18)),h*.012,w*.24,h*.25,.42,sun,.058*level);
  if(!still)wash(state.x*w,state.y*h,242,231,0,sea,.043*level);
  for(const right of [false,true]){
   ctx.save();
   if(right){ctx.translate(w,0);ctx.scale(-1,1);}
   fan(t,w,h,right,true,level,drift);fan(t,w,h,right,false,level,drift);
   ctx.restore();
  }
  if(still)state.impulses.length=0;
  else if(state.impulses.length){
   state.impulses=state.impulses.filter(p=>now-p.at<1390);
   for(const hit of state.impulses){
    if(now<hit.at)continue;
    const age=(now-hit.at)/1390;
    const r=5+(1-(1-age)**2.18)*min(w*.38,276);
    ctx.save();ctx.translate(hit.x,hit.y);ctx.scale(1,.63);
    const power=pulseStep(0,.076,age)*(1-age)**2*level;
    for(let i=0;i<2;i++){
     const radius=r*(1-i*.095)-5*i;if(radius<=0)continue;
     const ink=ctx.createLinearGradient(-radius,0,radius,0);
     ink.addColorStop(0,color(sun,power*.3));ink.addColorStop(.31,color(sea,.08*power));
     ink.addColorStop(.62,color(sea,.19*power));ink.addColorStop(1,color(sun,.27*power));
     ctx.lineWidth=i?.85:1.15;ctx.strokeStyle=ink;
     ctx.beginPath();ctx.arc(0,0,radius,0,2*PI);ctx.stroke();
    }
    ctx.restore();
   }
  }
 }
 return {clock,paint,resize,delay:()=>state.impulses.length?13:resting?64:34};
}

