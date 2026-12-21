// A fine engraving in the unused part of the results header. The tower,
// round windows and low bridge follow the reading room's GZIC elevation.
// Ink on the bank never moves. Only the reflected scan lines sample it.
let etchedBank=null;
function drawCampusBank(){
 const ink=document.createElement('canvas');
 ink.width=1120;ink.height=120;
 const c=ink.getContext('2d');
 if(!c)return null;
 c.scale(2,2);c.lineCap='round';c.lineJoin='round';
 const gold='#f2ce86',pale='#ffe1a3',green='#82bc9e';
 function line(d,width=.85,opacity=.68,color=gold){
  c.strokeStyle=color;c.globalAlpha=opacity;c.lineWidth=width;
  c.stroke(new Path2D(d));
 }
 function fill(x,y,w,h,opacity=.12,color=gold){
  c.fillStyle=color;c.globalAlpha=opacity;c.fillRect(x,y,w,h);
 }
 function tree(x,y,r){
  c.save();c.translate(x,y);c.scale(r,r);
  line('M0 0Q1 -8 -4 -14M0 -4L5 -12M-1 -7L-7 -10 M-9 -10C-16 -12 -10 -17 -7 -17C-5 -22 -1 -21 2 -19C5 -20 10 -18 9 -16C16 -15 13 -10 8 -10',.86,.72,green);
  line('M-13 -13Q-11 -12 -9 -14M4 -14Q6 -16 7 -14M-3 -16L0 -13',.74,.49,gold);
  c.restore();
 }
 // Long folds in the opposite bank, broken under the building line.
 line('M4 52 Q61 52 86 47 T122 47 Q139 47 148 43 T178 40 Q199 39 218 47 T261 47 Q269 45 286 45 Q408 39 465 47 Q507 53 538 47',.9,.34,green);
 line('M72 48C128 46 154 21 202 37S240 32 253 34 Q274 34 287 43 M379 42 Q414 20 448 34 T521 42',.77,.38,green);
 line('M110 43Q158 35 172 36M193 40Q222 47 241 38M425 33Q446 35 468 40',.75,.24,green);
 for(const v of [[161,58,.55],[182,57,.64],[211,58,.79],[439,57,.6],[453,58,.48]])tree(...v);
 function roof(x,y,w){
  line('M'+(x-2)+' '+y+'l6 -5 h'+(w-8)+'l6 5 M'+(x-3)+' '+y+'q4 2 8 1.8 h'+(w-10)+'q4 .2 8 -1.8',1.05,.82);
  for(let i=x+6;i<x+w-3;i+=4.1)line('M'+i+' '+(y-4)+'l-1.45 3.5',.7,.47,green);
 }
 function gallery(x,y,w,n){
  roof(x,y,w);fill(x,y+2,w,56-y,.084);
  line('M'+x+' 58 V'+(y+2)+'h'+w+'V58 M'+x+' '+(y+9)+'h'+w,.82,.59);
  const dx=(w-5)/n;
  for(let j=0;j<n;j++){
   const a=x+2.6+j*dx;
   line('M'+a+' 58v-6 q'+(dx*.37)+' -4.1 '+(dx*.74)+' 0 v6 M'+a+' '+(y+7)+'v-3 h'+(dx*.68)+'v3',.8,.62);
   fill(a,y+4,dx*.65,3,.21,green);
  }
 }
 gallery(229,39,42,6);gallery(275,37,50,6);
 line('M263 58 V33 h16 V58 M266 58 V46a5 5 0 0 1 10 0V58 M268 34 v4 M271 34v4 M274 34v4',1,.76);
 roof(263,32,16);
 // Slender brick clock tower, lantern and pitched cap.
 fill(338,21,10,37,.105);fill(344,21,4,37,.18);
 line('M337.5 58V21L343 18L348.5 21V58 M343 21V57 M337 21V13L343 6L349 13V21 M335 14L343 3L351 14 M343 3V1',1.08,.91,pale);
 line('M335.8 21L343 19L350.2 21 M340 18v-5l3 -3 3 3v5 M343 10v8 M339.8 26V40 M346 27V42',.8,.72);
 line('M338 28H343 M338 32H343 M338 36H343 M338 40H343 M338 44H343',.57,.37);
 gallery(357,37,44,5);
 fill(365,37,14,16,.14);
 line('M365 56 V34 H380 V53 M368 39a5 5 0 1 1 0 7a5 5 0 0 1 0 -7 M368 39l7 7 M375 39l-7 7',.9,.8);
 roof(365,33,15);
 line('M395 46V31H431V49 M396 33H430 M395 38H431 M395 43H431',1,.69);
 for(let i=399;i<=429;i+=4)line('M'+i+' 34v14',.7,.61,green);
 tree(222,59,.8);tree(304,59,.68);tree(322,59,.95);
 // Bridge deck, parapet and the gaps between piers.
 line('M351 54Q425 42 531 52 M350 56Q425 44 531 54 M354 51Q433 39 530 49',1,.79);
 for(let i=360;i<528;i+=8){
  const y=44.9+(i-438)**2*.00068;
  line('M'+i+' '+y+' v2.8',.62,.62);
 }
 for(let i=369;i<519;i+=26){
  const y=49.65+(i-440)**2*.00065;
  line('M'+i+' '+y+' V59 h3 V'+y,.96,.77);
 }
 line('M6 58.7 H548 M85 56.4 H261 M280 56.4 H360 M443 57.4 H531',.81,.58);
 line('M47 54.5H101 M135 54.5H167 M184 54H196 M467 55H493',.82,.39,green);
 return ink;
}

function makeCampusReflection(){
 const header=$('.result-count');
 if(!header)return null;
 const canvas=document.createElement('canvas');
 canvas.width=1120;canvas.height=168;
 canvas.className='bank-light';canvas.setAttribute('aria-hidden','true');
 header.append(canvas);
 const p=canvas.getContext('2d');
 if(!p)return null;
 const {sin,cos,PI}=Math;
 let shown=innerWidth>960;
 let last=-Infinity;
 if('IntersectionObserver' in window){
  const ob=new IntersectionObserver(rows=>{shown=rows[0].isIntersecting;});
  ob.observe(canvas);onExit(()=>ob.disconnect());
 }
 function paint(t,still){
  if(innerWidth<=960||(!shown&&!still)||(!still&&t>=last&&t-last<.065))return;
  if(!etchedBank)etchedBank=drawCampusBank();
  if(!etchedBank)return;
  last=t;
  p.setTransform(1,0,0,1,0,0);
  p.clearRect(0,0,1120,168);
  p.globalAlpha=.72;p.drawImage(etchedBank,0,0);
  for(let i=0;i<23;i++){
   const v=i/23,y=120+i*2;
   const drift=sin(v*19+t*1.65)*4.7+sin(v*32-t*2.15)*3.5;
   const sample=116-i*4+Math.floor(sin(i*7.3+t*1.17)*3);
   p.globalAlpha=.38*(1-v)*(.68+.32*sin(i*6.83+t));
   p.drawImage(etchedBank,0,sample,1120,3,drift*(.53+v),y,1120,2);
  }
  p.setTransform(2,0,0,2,0,0);
  // Moving slivers of light in the gaps between the reflected masonry.
  for(let i=0;i<35;i++){
   const d=sin(i*31.3+t*1.64);
   p.globalAlpha=(.5+.48*cos(i*.913+t*1.9))*((i%3)?.34:.67);
   p.fillStyle=i%3?'#83ccb0':'#ffe8ad';
   p.fillRect(68+(i*141.1)%454+d*4,60.5+(i*5.3)%16,4+8*(1+d),.73);
  }
  const v=.5+.5*sin(t*.58+.27),x=357+155*v,y=49+(x-440)**2*.00068;
  const s=.55+.32*sin(t*1.15);
  const glow=p.createRadialGradient(x,y,0,x,y,11);
  glow.addColorStop(0,'#fff6cd');glow.addColorStop(.17,'#ffdda18a');glow.addColorStop(1,'#ffe09900');
  p.globalAlpha=s;p.fillStyle=glow;p.fillRect(x-11,y-11,22,22);
  p.fillStyle='#fff4d5';p.fillRect(x-4,y-.5,8,1);
  // Two distant egrets over the far shore. The beat and the travel
  // are continuous, with a soft entrance and exit at either end.
  for(let k=0;k<2;k++){
   const u=(t/32+.316+k*.073)%1;
   const x=40+u*254,y=25-7*sin(u*PI)+k*6+1.85*sin(t*.52+k);
   const wing=-2+1.73*sin(t*3.6+1.7*k);
   p.globalAlpha=.79*pulseStep(.03,.16,u)*(1-pulseStep(.78,.96,u));
   p.beginPath();p.moveTo(x-5,y+wing);p.quadraticCurveTo(x-2.5,y+wing*.61,x,y);
   p.quadraticCurveTo(x+1.6,y+wing-1,x+4.65,y+wing-.23);
   p.lineWidth=.93;p.strokeStyle='#f2d7a4';p.stroke();
  }
  p.globalAlpha=1;
 }
 return {paint};
}
