// The original shot, sampled in src/core/dial-pose.js, drives a new brass
// assembly. Use an orthographic projection, rather than asking for a WebGL
// context on every trip home. All dimensions are in units of the lid radius.
const brassStock={};
for(const [k,src] of Object.entries({dome:'art/dome.webp',collar:'art/collar.webp',grip:'art/diamond.webp'})){
 const im=new Image();im.src=src;brassStock[k]=im;
}
function pulseStep(from,to,x){
 const u=Math.max(0,Math.min(1,(x-from)/(to-from)));return u*u*(3-2*u);
}
function rotaryCamera(t,hover=0){
 const p=dialPose(t);
 // Raise the resting camera enough to read two Song characters on a phone.
 // Keep the original spread and travel and give the dolly a smaller window.
 p.aim=.216+.365*p.spread-.19*p.sink+.053*p.lift;
 p.half=1.755+.147*p.spread-.155*p.zoom+.033*p.lift;
 p.altitude=.676-.211*p.spread+.144*p.sink+.016*p.zoom;
 p.rotation+=.19+.027*hover;
 p.headY+=.031*hover;
 return p;
}
// Small submissions share the lathe's projection but use a short return,
// leaving the full disassembly to the physical dial and the presentation.
function lathePose(frame,hover,quick){
 const f=frame/PRESS_MS;
 if(!quick||!frame){const t=filmTime(frame);return {t,p:rotaryCamera(t,hover)};}
 const amount=quick==='button'?1:.59;
 const pressure=pulseStep(0,.29,f)*(1-pulseStep(.36,.82,f));
 const rebound=Math.exp(-12*Math.max(0,f-.65))*Math.sin(24*Math.max(0,f-.65));
 const t=3.25+4.1*pulseStep(.035,.33,f)+2.38*pulseStep(.31,.90,f);
 const p=rotaryCamera(.78,hover);
 const sink=amount*.33*pressure;
 p.headY+=-.775*sink+.032*rebound;
 p.sink=sink;p.aim-=sink*.23;
 p.half-=.06*pressure;p.altitude+=.12*sink;
 p.rotation-=.091*amount*pressure;p.zoom=pressure*.31;
 return {t,p};
}
function newLathe(canvas){
 const c=canvas.getContext('2d',{willReadFrequently:true});
 if(!c){canvas.parentNode.classList.add('lathe-fallback');return;}
 const TAU=Math.PI*2,pi=Math.PI,{sin,cos}=Math;
 const step=pulseStep;
 let W,H;
 let ca,sa,aim,half,cap,light;
 const stock=brassStock;
 const has=im=>im.complete&&im.naturalWidth;
 const N=150;
 // Cut a fine, continuous rosette with a single pen pass. This is part
 // of the rotating face and follows its orientation, including at a tilt.
 const rosette=new Path2D();
 for(let i=0;i<=1152;i++){
  const a=TAU*i/1152,r=.791+.0245*sin(48*a);
  const x=r*cos(a),y=r*sin(a);
  if(!i)rosette.moveTo(x,y);else rosette.lineTo(x,y);
 }
 const divisions=[new Path2D(),new Path2D(),new Path2D()];
 for(let i=-60;i<=60;i++){
  const j=i%10===0?2:i%5===0?1:0;
  const a=i*pi/72,r=1.298,x=sin(a),y=cos(a),len=[.032,.057,.091][j];
  divisions[j].moveTo(x*r,y*r);divisions[j].lineTo(x*(r-len),y*(r-len));
 }
 const box=(w,h,dpr)=>{
  if(w<1||h<1)return;
  const k=Math.min(915/w,Math.max(1.12,dpr));
  W=Math.round(w*k);H=Math.round(h*k);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
 };
 const yAt=z=>(aim-z)*ca;
 function disc(r,fill,x=0,y=0){
  c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=fill;c.fill();
 }
 function ring(r,width,fill,start=0,end=TAU){
  c.beginPath();c.arc(0,0,r,start,end);c.lineWidth=width;c.strokeStyle=fill;c.stroke();
 }
 function stops(g,list){
  for(const [t,col] of list)g.addColorStop(t,col);
  return g;
 }
 function linear(x,y,X,Y,colors){return stops(c.createLinearGradient(x,y,X,Y),colors);}
 function radial(x,y,r,a){return stops(c.createRadialGradient(x,y,0,x,y,r),a);}
 function flat(z,draw){
  c.save();c.translate(0,yAt(z));c.scale(1,sa);draw();c.restore();
 }
 function top(z,r,map,under){
  flat(z,()=>{
   disc(r,under);
   if(has(map)){
    c.clip();c.drawImage(map,-r,-r,2*r,2*r);
   }
  });
 }
 const brass=[[0,'#432819'],[.018,'#ab7841'],[.048,'#efbc78'],[.076,'#4b3016'],[.128,'#8e5d2d'],[.184,'#cd9b60'],[.223,'#ffdf9f'],[.263,'#ffefa7'],[.307,'#ce9655'],[.36,'#8f5730'],[.4,'#a16c37'],[.509,'#5a3519'],[.578,'#d3994a'],[.602,'#ffdd94'],[.644,'#d3984f'],[.682,'#9c6736'],[.775,'#5f3b1c'],[.811,'#9f6a35'],[.867,'#ca934e'],[.896,'#ffda90'],[.926,'#6c431e'],[.968,'#edb963'],[1,'#402813']];
 const jade=[[0,'#040e0d'],[.058,'#2b4235'],[.13,'#091811'],[.233,'#4f6858'],[.277,'#2a3b32'],[.345,'#0c1e19'],[.475,'#0e1a16'],[.576,'#1d3126'],[.625,'#243f34'],[.68,'#0a1d19'],[.782,'#091712'],[.868,'#304338'],[.91,'#0b130f'],[.966,'#25382c'],[1,'#091611']];
 function strip(r,key){
  const slip=light*.075*r;
  return linear(-r+slip,0,r+slip,0,key);
 }
 // Polygon bounded by two true projected circular profiles. The top and
 // the bottom lip can differ in radius, as on the taper of the piston.
 function wall(r,z0,z1,paint,bottom=r){
  if(z1<=0||z1<=z0)return;
  const y0=yAt(Math.max(0,z0)),y1=yAt(z1);
  c.beginPath();c.ellipse(0,y0,bottom,bottom*sa,0,0,pi);
  c.ellipse(0,y1,r,r*sa,0,pi,0,true);c.closePath();
  c.fillStyle=typeof paint==='string'?paint:strip(r,paint);c.fill();
 }
 function shoulder(r,h,inner){
  flat(h,()=>{
   disc(r,strip(r,brass));
   disc(r-.018,strip(r,jade));
   disc(r-.058,'#020a07');
   ring(inner+.060,.015,strip(r,brass));ring(inner+.017,.017,'#1a261d');
   ring(inner,.009,'#f8ce84aa');
  });
 }
 // Cylindrical unwrap. Angular projection allocates fewer pixels to flutes
 // at grazing angles. Tangent-plane strips carry the actual sleeve rotation.
 function facets(r,z0,z1,angle,pitch,texture,shade){
  if(z1<=0||z0>=z1)return;
  const lo=Math.max(0,z0),height=(z1-lo)*ca,y=yAt(z1),im=stock.grip;
  wall(r,lo,z1,brass);
  c.save();c.clip();
  if(texture&&has(im)){
   const n=W<490?60:84,period=pi*2/pitch;
   const part=(z1-lo)/(z1-z0),px=half*2/W;
   for(let i=0;i<n;i++){
    const a=-pi/2+pi*i/n,b=-pi/2+pi*(i+1)/n;
    const x=r*sin(a),dx=r*sin(b)-x,dy=r*sa*(cos(b)-cos(a));
    const u=((a-angle)/period%1+1)%1,v=(b-a)/period;
    c.save();c.transform(dx,dy,0,height,x,y+r*sa*cos(a));
    const extend=1+px/dx;
    if(u+v<=1)c.drawImage(im,u*im.width,0,v*im.width,im.height*part,0,0,extend,1);
    else{
     const mid=(1-u)/v;
     c.drawImage(im,u*im.width,0,im.width*(1-u),im.height*part,0,0,mid+.024,1);
     c.drawImage(im,0,0,im.width*(u+v-1),im.height*part,mid,0,extend-mid,1);
    }
    c.restore();
   }
  }else{
   c.fillStyle='#180e08';
   const d=TAU/pitch;
   for(let i=0;i<=pitch/2;i++){
    const a=i*d-pi*.5+((angle%d)+d)%d;
    if(a>pi*.5)break;
    const w=r*d*Math.max(.035,cos(a)),x=r*sin(a);
    c.fillRect(x,y-.015,w*.56,r*sa+height+.08);
    c.fillStyle='#fff2c78c';c.fillRect(x+w*.6,y-.015,w*.147,r*sa+height+.08);c.fillStyle='#160d06';
   }
  }
  c.globalAlpha=shade;
  c.fillStyle=linear(-r+.06*light,0,r+.06*light,0,[[0,'#100906d9'],[.145,'#311609b0'],[.245,'#32200b08'],[.36,'#250e04ad'],[.51,'#120b08cc'],[.62,'#2710076b'],[.78,'#140902d0'],[.902,'#23140b43'],[1,'#160b06cb']]);
  c.fillRect(-r,y,2*r,height+sa*r+.02);c.restore();
 }
 // A convex aperture, with its scale physically attached to the stationary
 // collar. A short light follows the pointer. The long trace is a drive pulse.
 function chassis(phase){
  const R=1.454;
  const shadow=yAt(-.054);
  c.save();c.translate(.01,shadow);c.scale(1,sa+.018);
  disc(1.72,radial(0,0,1.72,[[0,'#020908ea'],[.74,'#010a09ec'],[.862,'#000703a0'],[.917,'#03110d4a'],[1,'#01080300']]));
  c.restore();
  flat(-.012,()=>{
   ring(1.538,.004,'#efd59b4a');
   ring(1.5,.009,'#07191490');
   ring(1.482,.012,'#d5bf7c30',.08,pi-.05);
  });
  wall(R,0,.059,jade,1.478);wall(R,.009,.022,'#030d09',1.455);
  top(.061,R,stock.collar,'#12251d');
  flat(.062,()=>{
   const shift=.52*light+.22*phase;
   const flash=linear(-1.13+shift,-.43,.81+shift,.67,[[0,'#ffe8a200'],[.13,'#ffe9ba4f'],[.23,'#ffecbc00'],[.66,'#fff5d400'],[.74,'#ffe9aa31'],[.78,'#ffeabb00'],[1,'#ffe09f00']]);
   ring(1.373,.072,flash);
   disc(1.038,'#07130f');
   // Separate major, fifth and hairline divisions into only three draw calls.
   const pos=phase*.72;
   for(let j=0;j<3;j++){
    c.strokeStyle=['#dfc68ba6','#edd496','#fee8b0'][j];c.lineWidth=[.005,.007,.011][j];c.stroke(divisions[j]);
   }
   c.font='bold 11px "Liberation Mono",monospace';c.textAlign='center';c.textBaseline='middle';
   c.fillStyle='#efd398';
   for(let i=0;i<=12;i++){
    const a=(i-6)*pi/7.2;
    c.save();c.translate(sin(a)*1.164,cos(a)*1.164);c.rotate(-a);c.scale(1/N,1/N);
    c.fillText(String(i*5).padStart(2,'0'),0,0);c.restore();
   }
   // Shadow projecting from the raised sleeve onto the engraved scale.
   disc(1.322,radial(.03,.01,1.28,[[0,'#010302ec'],[.795,'#030704b5'],[.96,'#07130f00'],[1,'#07130f00']]));
   const max=2.613;
   const sweep=-max+2*max*pos+.13*light;
   const a=pi*.5+sweep;
   const color=phase>.6?'#ffe197':'#f6be66';
   c.save();c.rotate(sweep);
   c.fillStyle=color;c.beginPath();c.moveTo(0,1.223);c.lineTo(.032,1.329);c.lineTo(-.032,1.329);c.closePath();c.fill();
   c.restore();
   c.globalAlpha=.9;
   ring(1.313,.015,'#170f08',pi*.5-max,pi*.5+max);
   ring(1.313,.012,'#ffc06e',pi*.5-max,Math.max(pi*.5-max+.001,a));
   const gx=1.31*cos(a),gy=1.31*sin(a);
   disc(.183,radial(gx,gy,.183,[[0,'#fffdd0'],[.19,'#ffae4fa7'],[1,'#fa702900']]),gx,gy);
  });
 }
 function fire(phase,bright){
  if(bright<=0)return;
  flat(-.008,()=>{
   const reach=.22+phase*1.04;
   const a=pi*.5-reach,b=pi*.5+reach;
   c.lineCap='round';
   for(const [out,al,col] of [[.235,.065,'#ff6534'],[.148,.12,'#ff5129'],[.095,.23,'#ff5223'],[.059,.54,'#ff8538'],[.042,.82,'#ff933b'],[.017,1,'#fffbd8']]){
    c.globalAlpha=al*bright;ring(1.506,out,col,a,b);
   }
   for(const t of [a,b]){
    const x=1.506*cos(t),y=1.506*sin(t);
    disc(.114,radial(x,y,.114,[[0,'#fffde6'],[.24,'#ffcf736c'],[1,'#fa662500']]),x,y);
   }
  });
 }
 function movement(p,t,load){
  const {sleeve,spread,sink,lift,rotation}=p;
  const foot=.025-.38*sink+.38*lift;
  const mid=foot+.265+.407*sleeve-.415*sink+.32*lift;
  const stem=p.headY-.064*load;
  const topOfGrip=Math.min(mid+.25,stem-.10);
  if(foot+.25>0){
   wall(.971,foot,foot+.248,jade);
   wall(.979,foot+.03,foot+.065,brass);
   wall(.975,foot+.069,foot+.092,'#080c08');
   wall(.978,foot+.102,foot+.121,brass);
   wall(.973,foot+.184,foot+.193,'#0a110a');
   wall(.97,foot+.219,foot+.244,brass);
   shoulder(.97,foot+.245,.747);
  }
  wall(.417,foot+.09,stem-.14,brass);
  wall(.537,foot+.19,stem-.31,jade);
  const spindle=mid-.062-.184*sleeve;
  facets(.743,spindle,spindle+.127,-rotation-.32*sleeve,52,false,.53);
  wall(.637,spindle+.09,mid+.06,jade);
  if(topOfGrip>0){
   wall(.959,mid-.01,topOfGrip,jade);
   wall(.982,mid,mid+.019,brass);
   facets(.982,mid+.025,topOfGrip-.025,rotation+.19*spread+.42*sink,4.25,true,.99);
   wall(.986,topOfGrip-.029,topOfGrip-.008,brass);
   wall(.984,topOfGrip-.009,topOfGrip,'#3c250f');
   shoulder(.984,topOfGrip,.745);
   flat(topOfGrip,()=>{
    disc(.553,'#07100c');ring(.604,.038,strip(.62,brass));
    ring(.566,.023,'#121811');ring(.77,.035,'#081510bb');
   });
  }
  wall(.38,topOfGrip,stem-.17,brass);
  wall(.66,stem-.303,stem-.23,jade,.52);
  wall(.84,stem-.252,stem-.197,brass,.66);
  wall(.845,stem-.20,stem-.153,'#091109');
  wall(.908,stem-.159,stem-.128,brass,.864);
  wall(.924,stem-.127,stem-.013,jade);
  wall(.927,stem-.093,stem-.084,'#edd18380');
  wall(.966,stem-.061,stem-.008,brass,.935);
  wall(.97,stem-.019,stem+.001,'#341d0d');
  cap=stem+.006;
 }
 function surface(p,d,t){
  const {touch,count,load}=d;
  const [u,v]=touch,q=p.rotation;
  const smoke=step(3.27,5.78,t);
  const erase=step(7.55,7.955,t),reveal=step(7.95,8.32,t);
  const wave=step(7.33,7.95,t)*(1-step(8.47,9.14,t));
  const tilt=.155*load+.039*step(.78,.93,t)*(1-step(.93,1.49,t));
  const cross=(u*cos(q)+v*sin(q))*tilt,along=(v*cos(q)-u*sin(q))*tilt;
  // The bearing tips about the point opposite the applied force. The
  // elliptical face below is the projection used to invert the pointer.
  c.save();c.translate(0,yAt(cap));
  c.transform(1,ca*cross,0,sa+ca*along,0,0);
  const r=.968;
  disc(r,'#dbae73');c.clip();
  if(has(stock.dome))c.drawImage(stock.dome,-r,-r,2*r,2*r);
  const bl=(light+.56*p.zoom-.48*p.spread+cross*4+along*2.8)*.65;
  // A compact highlight moves with the perceived normal at the pressed edge.
  if(load>.015){
   const ax=u*1.14,ay=v*1.08;
   c.save();c.globalAlpha=Math.min(1,load);
   disc(.9,radial(ax,ay,.79,[[0,'#fffcdf9b'],[.36,'#fff2af37'],[.84,'#ffefbc00'],[1,'#ffe5bb00']]));
   c.restore();
  }
  const shine=linear(-1+bl,-.51,1+bl,.65,[[0,'#71180000'],[.2,'#fffad900'],[.32,'#fffdde6e'],[.48,'#ffefb107'],[.72,'#67301019'],[.82,'#fffdd42b'],[1,'#fde6b900']]);
  disc(.846,shine);
  if(smoke>0){
   c.globalAlpha=smoke;
   const lacquer=radial(-.24,-.54,1.43,[[0,'#39564d'],[.31,'#213c33'],[.58,'#122720'],[1,'#060e0c']]);
   disc(.853,lacquer);ring(.825,.005,'#edca8366');ring(.819,.002,'#bd955e');
   const glass=linear(-.82+bl,-.5,1+bl,.54,[[0,'#f8fbdd00'],[.18,'#f8fbdd28'],[.34,'#f8fbdd00'],[.76,'#f8fbdd00'],[.85,'#ffdfad23'],[1,'#efffe600']]);
   disc(.85,glass);
   c.globalAlpha=1;
  }
  c.rotate(-q);
  if(smoke<.97){
   c.save();c.globalAlpha=(1-smoke)*.71;
   c.strokeStyle='#623a1799';c.lineWidth=.004;c.stroke(rosette);
   c.rotate(pi/48);c.strokeStyle='#ffeabdde';c.stroke(rosette);
   ring(.821,.005,'#6143288f');ring(.767,.004,'#fff4c3d6');c.restore();
  }
  // A thin inlaid lead mark rotates with the lid.
  c.fillStyle=smoke>.6?'#ffefa1':'#402b15';
  c.beginPath();c.moveTo(-.035,-.829);c.lineTo(.035,-.829);c.lineTo(0,-.757);c.closePath();c.fill();
  ring(.725,.006,smoke>.6?'#f1dab988':'#52310b8a',.166*pi,.834*pi);
  const lit=(smoke>.5);
  const text=(s,x,y,size,font,max,color,alpha=1)=>{
   if(alpha<=0)return;
   c.save();c.translate(x,y);
   if(wave>0){
    const dx=x-u,dy=y-v,r=Math.max(.001,Math.hypot(dx,dy));
    const front=r-(t-7.325)*.65-.047;
    const slope=wave*Math.exp(-front*front/.078)*Math.cos(18*front);
    c.translate(.038*dx/r*slope,.038*dy/r*slope);
    c.scale(1-.129*slope,1+.085*slope);
   }
   c.scale(1/N,1/N);c.globalAlpha=alpha;
   c.font=font.replace('@',size+'px');c.textAlign='center';c.textBaseline='middle';
   c.fillStyle=lit?'#040a07':'#ffedbac9';
   c.fillText(s,0,1.6,max*N);
   c.fillStyle=color;c.fillText(s,0,0,max*N);c.restore();
  };
  const ink=lit?'#fff3cf':'#332511';
  if(erase<1){
   // Incised nameplate, small decorative rule and flanking pins.
   c.save();c.globalAlpha=1-erase;
   ring(.67,.013,lit?'#f5d694':'#4e391f',-pi*.657,-pi*.343);
   ring(.627,.005,lit?'#f0dba4':'#77512b',-pi*.630,-pi*.370);
   for(const i of [-1,1]){
    disc(.018,lit?'#efc07a':'#68461b',i*.476,.268);
    c.fillStyle=ink;c.fillRect(.341*i-.067,.266,.134,.007);
   }
   c.restore();
   const f='700 @ Wushan,"Songti SC","Noto Serif CJK SC",serif';
   text('检',-.241,-.103,65,f,.452,ink,1-erase);
   text('索',.241,-.103,65,f,.452,ink,1-erase);
   text('S C U T',0,.263,16,'bold @ Georgia,serif',.449,ink,1-erase);
   text('I N S I G H T',0,.443,11.5,'bold @ Georgia,serif',.719,ink,1-erase);
  }
  if(reveal>0){
   const value=resultFraction(count,articles.size);
   const mark=pi*(-1.218+1.436*value*step(7.95,8.86,t));
   c.save();c.globalAlpha=reveal;
   for(let i=0;i<=36;i++){
    const a=pi*(-1.218+i/36*1.436);
    ring(.712,i%6===0? .112:.057,a<=mark?'#ffefaf':'#eac38793',a-.007,a+.007);
   }
   const dx=.707*cos(mark),dy=.707*sin(mark);
   disc(.131,radial(dx,dy,.13,[[0,'#fffed6'],[.32,'#ffd26465'],[1,'#ffac4b00']]),dx,dy);
   ring(.686,.134,'#ffe594',mark-.019,mark+.019);
   c.restore();
   text(String(count),0,-.064,100,'600 @ Georgia,"Times New Roman",serif',.875,'#fff4ce',reveal);
   text('相关报道',0,.387,20,'700 @ WushanSans,"Noto Sans CJK SC",sans-serif',.636,'#edc687',reveal);
  }
  if(wave>0){
   // The wave lives in lid coordinates. A contact to the left remains
   // there as the camera dollies in and the head turns on its spindle.
   c.save();c.beginPath();c.arc(0,0,.844,0,TAU);c.clip();
   const radius=.047+(t-7.325)*.65;
   c.globalAlpha=wave;
   for(const [offset,intensity] of [[-.403,.46],[0,.937]]){
    const a=radius+offset;
    if(a<.012)continue;
    const ka=.198;
    const range=a+ka;
    const f=radial(u,v,range,[[0,'#05100d00'],[Math.max(0,(a-ka)/range),'#010e0a00'],
     [Math.max(0,(a-.11)/range),'#070908a8'],[Math.max(0,(a-.05)/range),'#ca965565'],
     [a/range,'#ffe39ebf'],[(a+.038)/range,'#f7c67554'],[(a+.118)/range,'#15170976'],[1,'#05110c00']]);
    c.globalAlpha=wave*intensity;disc(range,f,u,v);
    c.save();c.translate(u,v);
    const g=linear(-.36,-.57,.16,.51,[[.01,'#fffed4'],[.41,'#f9d6821f'],[.72,'#dbffdc34'],[1,'#fff4bd']]);
    ring(a,.022,g);ring(a+.022,.008,'#e6b77492');
    c.restore();
   }
   c.restore();
  }
  c.restore();
 }
 // Escape must not run the disassembly movie in reverse or expose a
 // rejected query's count. Start from the last pose actually painted,
 // even if a second press cuts into a previous return.
 let lastPose=null,release=null;
 function settle(now,quick){
  if(lastPose)release={...lastPose,at:now,span:quick?168:245};
 }
 return {box,settle,paint(d){
  if(!W||!H)return;
  const {p,t:movieTime}=lathePose(d.frame,d.hover,d.quick);
  let t=movieTime,fraction=d.frame/PRESS_MS;
  if(release){
   const u=d.still?1:within((d.now-release.at)/release.span,0,1);
   const rest=Math.pow(1-u,3)*(1+2.2*u);
   for(const key of Object.keys(p))p[key]+=(release.p[key]-p[key])*rest;
   // Dim the interrupted lacquer, and clear its digits immediately.
   t+=(Math.min(release.t,6.76)-t)*rest;
   fraction+=(release.fraction-fraction)*rest;
   if(u>=1)release=null;
  }
  lastPose={p,t,fraction};
  const bright=step(7.38,8.36,t);
  half=p.half;ca=cos(p.altitude);sa=sin(p.altitude);aim=p.aim;
  light=d.light+.22*p.spread-.35*p.sink+.5*p.lift;
  const k=W/(2*half);
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);
  c.setTransform(k,0,0,k,W/2,H/2);
  const phase=step(.04,.87,fraction)+(.237+.065*d.load)*(1-step(.05,.8,fraction));
  chassis(phase);
  movement(p,t,d.load);
  surface(p,d,t);
  fire(step(7.55,9.14,t),bright);
 }};
}

