// Light in the enamel follows a set of moving wave fronts. Evaluate the
// curves in CSS pixels, so a disturbance keeps its aspect as the desk resizes.
function makeLake(plate,listen,wake){
 const field=$('#backwater'),pool=$('.tidelines');
 const {sin,cos,exp,abs,min,max,PI}=Math,TAU=2*PI,step=pulseStep;
 const backdrop=makeSurrounding(field,listen,wake);
 let mainLayer,drive=null,small=false,jet=[],lastPlate=-Infinity;
 let mx=.62,my=.48,aimX=mx,aimY=my,touches=[],sparks=[];
 let baseX=0,baseY=0,dialR=0;
 function layer(canvas,maxScale,pixels){
  if(!canvas)return null;
  const pen=canvas.getContext('2d');
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h||!pen)return null;
  const dpr=min(maxScale,max(1.18,devicePixelRatio),Math.sqrt(pixels/(w*h)));
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  pen.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  const n=innerWidth<=760?56:93;
  return {pen,w,h,lines:raster(pen,w),hot:[],water:waterProjection(w,h,true),
   profile:new Float32Array(n),crests:[new Float32Array(n),new Float32Array(n)]};
 }
 function coords(el,x,y){
  const a=plate.getBoundingClientRect(),b=el.getBoundingClientRect();
  return [b.left-a.left-plate.clientLeft+x*b.width,b.top-a.top-plate.clientTop+y*b.height];
 }
 function bearings(){
  if(!plate)return;
  const button=$('.plunger'),machine=$('.lathe');
  const r=machine.getBoundingClientRect();
  [baseX,baseY]=coords(machine,.5,.563);
  dialR=r.width*.415;
  const [ax,ay]=coords(button,small? .5:.971,small? .02:.48);
  jet=small?[ax,ay,ax-.07*dialR,ay-37,baseX+.6*dialR,baseY+.84*dialR,baseX+.32*dialR,baseY+.39*dialR]
           :[ax,ay,ax+40,ay,baseX-1.22*dialR,baseY+.141*dialR,baseX-.8*dialR,baseY+.045*dialR];
 }
 function resize(){
  backdrop?.resize();
  if(pool&&(!mainLayer||mainLayer.w!==pool.clientWidth||mainLayer.h!==pool.clientHeight))
   mainLayer=layer(pool,1.44,545000);
  if(!mainLayer)return;
  small=innerWidth<=760;bearings();
  lastPlate=-Infinity;
  // Keep the same points through a resize, even on a phone with a collapsing address bar.
  let seed=742;
  const random=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
  sparks=Array.from({length:76},()=>[random(),random(),random(),random()]);
 }
 function rgb(c,a){return 'rgba('+c+','+max(0,min(1,a))+')';}
 const gold='246,208,135',mint='114,230,199',ice='200,252,225',warm='255,232,169';
 const spots=new Map();
 // Rasterize each soft light once, at a resolution independent of the
 // viewport. Move its footprint through the wave field at display time.
 function spot(color){
  if(spots.has(color))return spots.get(color);
  const glow=color==='spark',size=glow?48:192;
  const src=document.createElement('canvas');
  src.width=src.height=size;const g=src.getContext('2d');
  const r=size/2;
  const m=g.createRadialGradient(r,r,0,r,r,r);
  if(glow){
   m.addColorStop(0,'#fffed9');m.addColorStop(.17,'#fee194e0');m.addColorStop(.42,'#ffbd6847');m.addColorStop(1,'#ffaf6000');
  }else{
   m.addColorStop(0,rgb(color,1));m.addColorStop(.46,rgb(color,.53));m.addColorStop(1,rgb(color,0));
  }
  g.fillStyle=m;g.fillRect(0,0,size,size);spots.set(color,src);
  return src;
 }
 function fog(p,x,y,rx,ry,angle,color,level){
  p.save();p.translate(x,y);p.rotate(angle);p.globalAlpha=level;
  p.drawImage(spot(color),-rx,-ry,rx*2,ry*2);p.restore();
 }
 function glow(p,x,y,size,alpha,long=1){
  if(alpha<=.01)return;
  const old=p.globalAlpha;
  p.globalAlpha=min(1,alpha);
  p.drawImage(spot('spark'),x-long*size,y-size,2*long*size,2*size);
  p.globalAlpha=old;
 }
 const ripple=(x,y,now,gain,wide=1)=>{
  if(touches.length>=5)touches.shift();
  touches.push({x,y,time:now,gain,wide});
 };
 onWaterContact(plate,listen,e=>{
  if(e.target.closest('input,select,a,label,h1,p,summary,button:not(.key):not(.plunger)'))return;
  const r=plate.getBoundingClientRect();
  const x=e.clientX-r.left,y=e.clientY-r.top;
  const key=e.target.closest('.key');
  ripple(x,y,sceneTime(),key? .85:.52,key?1.6:1);
 });
 listen(plate,'pointermove',e=>{
  if(!e.isPrimary||reduced()||touring||e.pointerType!=='mouse')return;
  const a=plate.getBoundingClientRect();aimX=(e.clientX-a.left)/a.width;aimY=(e.clientY-a.top)/a.height;
 },{passive:true});
 listen(plate,'pointerleave',()=>{aimX=.63;aimY=.46;},{passive:true});
 function start(source,count,now,ms,touch){
  if(!mainLayer)return;
  bearings();
  drive={source,now,ms};
  const [x,y]=jet;
  if(source!=='dial')ripple(x,y,now,.74);
  // Propagate a second impulse from the contact's projected position when
  // the lid goes flush, and one from the bearing when the mechanism seats.
  ripple(baseX+touch[0]*dialR*.55,baseY+touch[1]*dialR*.38,now+ms*.60,1.05,1.34);
  ripple(baseX,baseY,now+ms*.759,.84,1.38);
 }
 function impulse(p,hit,t,breadth){
  const u=(t-hit.time)/1570;
  if(u<0||u>=1)return;
  const r=5+(1-Math.pow(1-u,2.32))*breadth;
  const visible=Math.min(1,u*15)*(1-u)**1.45*hit.gain;
  p.save();p.translate(hit.x,hit.y);p.scale(1,1/hit.wide);
  for(let j=0;j<3;j++){
   const arc=r*(1-j*.117)-j*8;
   if(arc<=0)continue;
   p.beginPath();p.arc(0,0,arc,0,TAU);p.lineWidth=1.26-j*.27;
   const fade=p.createLinearGradient(-arc,-arc*.51,arc,arc*.51);
   for(const [v,a] of [[0,.06],[.19,.68],[.47,.06],[.78,.51],[1,.15]])
    fade.addColorStop(v,rgb(j===1?mint:warm,visible*a/(j+1)));
   p.strokeStyle=fade;p.stroke();
   if(!j){
    p.lineWidth=11;p.globalAlpha=.11;p.stroke();p.globalAlpha=1;
   }
  }
  p.restore();
 }
 // Endpoints come from the actual key and bearing. Sparks travel along the
 // same cubic as the etched wire, including in the upright composition.
 function energize(p,u){
  if(!jet.length||u<0||u>.64)return;
  const [x0,y0,x1,y1,x2,y2,x3,y3]=jet;
  const point=(v,k)=>jet[k]*(1-v)**3+3*jet[2+k]*(1-v)**2*v+3*jet[4+k]*(1-v)*v*v+jet[6+k]*v**3;
  p.save();p.beginPath();p.moveTo(x0,y0);p.bezierCurveTo(x1,y1,x2,y2,x3,y3);
  const duration=.29,alpha=step(0,.064,u)*(1-step(.19,.58,u));
  for(const [w,a] of [[13,.055],[7,.122],[2,.67],[.82,.95]]){
   p.strokeStyle=rgb(w>=7?'240,151,74':warm,a*alpha);p.lineWidth=w;p.stroke();
  }
  const v=step(.01,duration,u);
  glow(p,point(v,0),point(v,1),14.5,alpha,1.35);
  p.restore();
 }
 function veil(p,w,h,t,px,py,level){
  // Soft reflected light. The four crests travel at different speeds.
  const light=(px-.5)*.12,raise=(py-.5)*.13;
  fog(p,w*(.72+light+.14*sin(t*.45)),h*(.45+raise+.15*cos(.64*t)),w*.59,h*.55,-.12,mint,.17*level);
  fog(p,w*(.64+light+.125*cos(t*.52)),h*(.13+raise+.08*sin(.37*t)),w*.38,h*.21,-.45,gold,.105*level);
  fog(p,w*(.39+.21*sin(t*.367)),h*.98,w*.49,h*.145,-.29,mint,.1*level);
  fog(p,w*(.84+.125*sin(.27*t)),h*.87,w*.22,h*.47,.7,'1,20,18',.493*level);
 }
 // A single transparent coverage buffer for all contour lines. The curves
 // have no overhangs, so we can rasterise each one by column. Split the
 // coverage over neighbouring rows and compensate for the projected slope.
 function raster(pen,cssWidth){
  const w=pen.canvas.width,h=pen.canvas.height;
  const pix=pen.createImageData(w,h),dst=new Uint32Array(pix.data.buffer);
  const ratio=w/cssWidth;
  const little=new Uint8Array(new Uint32Array([0x01020304]).buffer)[0]===4;
  const pal=[gold,mint,warm,ice].map(color=>{
   const [r,g,b]=color.split(',').map(Number);
   const row=new Uint32Array(256);
   for(let i=0;i<256;i++)row[i]=little?r|(g<<8)|(b<<16)|(i<<24):(r<<24)|(g<<16)|(b<<8)|i;
   return row;
  });
  const sheen=new Float32Array(w),base=new Float32Array(w);
  function band(arr,stops,start,end,amp){
   let j=1;
   for(let x=0;x<w;x++){
    const f=max(0,min(1,(x/w-start)/(end-start)));
    while(f>stops[j][0]&&j<stops.length-1)j++;
    const l=stops[j-1],r=stops[j];
    arr[x]=(l[1]+(r[1]-l[1])*((f-l[0])/(r[0]-l[0])))*amp*255;
   }
  }
  function stroke(ys,start,side,width,opacity,gloss){
   const lut=pal[side],lit=pal[side+2],n=ys.length-1;
   const scale=(1.03-start)*w/n,shift=start*w;
   for(let i=0;i<n;i++){
    const k=shift+i*scale,x0=max(0,Math.ceil(k)),x1=min(w,Math.ceil(k+scale));
    const slope=(ys[i+1]-ys[i])*ratio/scale;
    const norm=Math.sqrt(slope*slope+1);
    const radius=.5*max(1.04,width*norm*ratio);
    const amp=min(1,width*norm*ratio+0.14)*opacity;
    let y=ys[i]*ratio+(x0-k)*slope;
    for(let x=x0;x<x1;x++,y+=slope){
     const shine=gloss?sheen[x]:0;
     const intensity=(base[x]+shine)*amp;
     if(intensity<1||y< -radius||y>h+radius)continue;
     const table=shine>base[x]*.27?lit:lut;
     const a=max(0,Math.ceil(y-radius-.5)),b=min(h-1,Math.floor(y+radius+.5));
     for(let row=a;row<=b;row++){
      const idx=row*w+x;
      let alpha=intensity*min(1,radius+.5-abs(row-y));
      if(dst[idx]){
       // Overlapping strands approach a soft highlight, never a white bar.
       const prior=little?dst[idx]>>>24:dst[idx]&255;
       alpha=prior+alpha*max(0,1-prior/157);
      }
      dst[idx]=table[min(158,alpha|0)];
     }
    }
   }
  }
  return {begin(){dst.fill(0);},end(){pen.putImageData(pix,0,0);},
   light(stops,u0,position,level,phone){
    band(base,stops,u0,1,level);
    band(sheen,[[0,0],[.29,.03],[.47,.37],[.55,.18],[.75,.012],[1,0]],position-.2,position+.31,level*(phone? .85:1));
   },stroke};
 }

 function wavefront(layer,t,side,level,motion){
  const {w,h,lines,hot,crests,profile:points}=layer;
  // Two families of contours, separated by a moving fold. Optical lines
  // travel along the crests. Keep a quiet area over the search text.
  const phone=small;
  const n=phone?15:20;
  const steps=points.length-1;
  const drift=sin(t*.42)*.036+cos(t*.19+.43)*.029;
  const cx=mx*w,cy=my*h,range=phone?89:169;
  const u0=phone?-.015:side? .305:.146;
  const span=1.03-u0;
  function yAt(x,v){
   const k=(v-.5);
   const calm=.027*cos(9*x+v*1.3-t*.59)+.014*sin(19*x-.8*v+t*.42);
   let y;
   if(phone){
    y=side? .384+.173*cos(3.39*x-1.3+drift*3)+.048*sin(5*x-t*.31)
          :.631-.234*x+.074*sin(5.8*x+drift*2.2+1.75);
    y+=k*(.153+.046*cos(5.4*x-1+t*.58))+.57*calm;
   }else{
    if(side){
     y=.13+.29*cos(6.4*x-.14+t*.225)+.406*x+.092*sin(9*x+drift*4.5);
     y+=.76*calm+k*(.235+.12*sin(6*x+.32*t-.4));
    }else{
     y=1.18-1.03*x+.129*sin(7.15*x+.72+drift*5)+.086*sin(11.5*x-.35-t*.27)+drift;
     y+=calm+k*(.261+.142*cos(7.2*x-t*.52))+.066*sin(v*2.8+x*7+t*.41);
    }
   }
   const s=sin(t*.17+v*2.7+x*7.1)*.014;
   return (y+s)*h;
  }
  const stops=phone?
   [[0,.41],[.23,.27],[.5,.135],[.72,.30],[1,.49]]:
   [[0,0],[.17,.014],[.34,.13],[.52,.41],[.65,.26],[.76,.22],[.94,.49],[1,.39]];
  const position=.54+sin(.42*t+.5+side)*.274+(mx-.5)*.08;
  lines.light(stops,u0,position,level,phone);
  for(let j=0;j<n;j++){
   const v=j/(n-1);
   for(let i=0;i<=steps;i++){
    const u=i/steps,x=(u0+u*span)*w;
    let y=yAt(x/w,v);
    {
     const dx=x-cx,dy=y-cy;
     const d2=dx*dx+dy*dy;
     if(d2<range*range*4)y+=dy*exp(-d2/(range*range*.75))*.42;
     if(motion.length)for(const ripple of motion){
      const ds=(y-ripple.y)*ripple.wide;
      const edge=Math.sqrt((x-ripple.x)**2+ds*ds)-ripple.r;
      if(abs(edge)<87)y+=ripple.strength*exp(-edge*edge/1952)*sin(.068*edge);
     }
    }
    points[i]=y;
   }
   if(j===(side?5:Math.floor(n*.66)))crests[side].set(points);
   const alpha=(.38+.625*sin(v*PI))*(.8+.2*cos(v*12-t*.96));
   const thick=j%7===0?1.24:.84;
   lines.stroke(points,u0,side,thick,alpha,j%4===1||j===0);
   if(j%6===1){
     const q=(t*.056+.35*j+side*.71)%1,k=Math.floor(q*steps),du=q*steps-k;
     const x=(u0+q*span)*w,y=points[k]*(1-du)+points[k+1]*du;
     const m=phone?1:step(.21,.56,q);
     const br=(.18+.72*sin(q*PI))*m;
     hot.push([x,y,2.7+2.4*(.5+.49*cos(j*.783+t*.78)),br,1.38]);
   }
  }
 }
 // A narrow copper reflection slides along an existing contour. Light
 // is spread along its tangent so it curves with the current under a tap.
 function ribbon(p,side,t){
  const {w,crests}=mainLayer,points=crests[side],n=points.length-1;
  const origin=small?-.015:side?.305:.146;
  const width=(1.03-origin)*w/n;
  const u=.52+.39*sin(t*.367+side*2.54+.443)+(mx-.5)*.067;
  const gain=.71+.24*cos(t*.628+side*2.03),tint=side?mint:gold;
  const at=u*n;
  const r=small?54:112;
  const half=Math.ceil(r/width);
  const lo=max(0,Math.floor(at)-half),hi=min(n,Math.ceil(at)+half);
  for(let i=lo;i<=hi;i+=2){
   const x=origin*w+width*i,y=points[i];
   const angle=Math.atan2(points[min(n,i+1)]-points[max(0,i-1)],width*2);
   const d=abs(i-at)*width/r;
   const fade=small?1:step(.34,.53,x/w);
   const level=gain*(1-step(.06,1,d))*fade;
   if(level<.012)continue;
   fog(p,x,y,width*3.65,small?9:14,angle,tint,level*.086);
  }
  const k=min(n-1,Math.floor(at)),x=w*origin+at*width;
  const y=points[k]+(at-k)*(points[k+1]-points[k]);
  const level=gain*(small?1:step(.37,.54,x/w));
  if(level>.03){
   const angle=Math.atan2(points[k+1]-points[k],width);
   fog(p,x,y,small?27:41,3.1,angle,side?ice:warm,.39*level);
   fog(p,x,y,small?12:18,10,angle,tint,.25*level);
   glow(p,x,y,4.3,.92*level,1.2);
  }
 }
 function motes(p,w,h,t){
  for(const [a,b,c,d] of sparks){
   const u=(a+.009*t*(.52+d))%1,v=(b+.025*sin(.57*t+a*TAU)+1)%1;
   const alpha=(.5+.5*cos(.7*t+d*TAU))*sin(u*PI)*sin(v*PI);
   if(small?(v>.657||v<.27):u<.355&&v>.21&&v<.85)continue;
   if(alpha<.125)continue;
   const x=u*w,y=v*h;
   p.fillStyle=rgb(d>.42?gold:ice,alpha*.59);
   p.beginPath();p.arc(x,y,.42+c*1.13,0,TAU);p.fill();
   if(c>.72)glow(p,x,y,4+c*3.2,alpha*.52);
  }
 }
 function paint(now,still,x,y,frame,visible){
  const time=backdrop?.clock(now,still)??(still?0:now*.001);
  const mouseX=still? .5:x,mouseY=still? .5:y;
  const due=visible&&mainLayer&&(still||now-lastPlate>=(frame?40:32));
  backdrop?.paint(now,still,mouseX,mouseY,frame,due);
  if(!due)return;
  const response=1-exp(-min(88,now-lastPlate)/156);
  mx+=(aimX-mx)*response;my+=(aimY-my)*response;
  lastPlate=now;
  const {w,h,pen:p}=mainLayer;
  if(still){touches=[];drive=null;mx=aimX=.62;my=aimY=.48;}
  touches=touches.filter(a=>now-a.time<1570);
  const breadth=min(757,w*.89);
  const motion=touches.filter(a=>a.time<now).map(a=>{
   const u=(now-a.time)/1570;
   return {...a,r:5+(1-(1-u)**2.32)*breadth,strength:(1-u)*a.gain*(small?14:18)};
  });
  mainLayer.hot.length=0;
  mainLayer.lines.begin();
  wavefront(mainLayer,time*.78,1,.79,motion);
  wavefront(mainLayer,time*.78,0,1.08,motion);
  mainLayer.lines.end();
  mainLayer.water?.paint(p,time,.97,(mx-.5)*11,(my-.5)*10);
  veil(p,w,h,time,mouseX,mouseY,.83);
  ribbon(p,1,time);ribbon(p,0,time);
  for(const glint of mainLayer.hot)glow(p,...glint);
  motes(p,w,h,time);
  for(const touch of touches)impulse(p,touch,now,breadth);
  if(frame&&drive){
   const u=frame/PRESS_MS;
   if(drive.source!=='dial')energize(p,u);
   const emit=step(.56,.806,u);
   if(emit>0)fog(p,baseX,baseY,dialR*1.77,dialR*1.29,0,'255,169,71',.33*emit);
  }
 }
 return {resize,paint,start,delay:backdrop?.delay,reset(){touches=[];drive=null;}};
}
