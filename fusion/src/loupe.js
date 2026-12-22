// A proof slip and a moving hand lens. The glass samples the same typeset
// surface that lies beneath it. Nothing on the slip is a second search result.
function makeLoupe(listen,schedule){
 const canvas=$('.proof-lens');
 const c=canvas?.getContext('2d');
 if(!c)return null;
 const mode=canvas.dataset.kind;
 const target=canvas.closest('.access,.source-identity,.audit-plate');
 const {sin,cos,PI,abs,min,max}=Math,TAU=2*PI;
 const proof=mode==='proof',audit=mode==='audit';
 const entry=byPid(proof?state.pid:startPid);
 const accurate=proof&&checkPassage(entry.p).ok;
 const literal=proof?activeQuote()?.text||entry.p.text:entry.p.text;
 const heading=entry.a.title;
 // Prefer actual evidence for the active search, including its quantity.
 const origin=proof&&lastResults?.results.find(row=>row.evidence.includes(entry.p.passage_id));
 const exact=origin?.hit;
 const terms=new Set((exact||[]).map(x=>x.toLowerCase()));
 const relevant=proof&&literal.match(/\b[A-Za-z0-9]{2,9}\b/g)?.find(x=>terms.has(x.toLowerCase()));
 const quantity=origin&&!origin.evidence_notice&&origin.excerpt?.text===literal&&/(?:多少|几名|how (?:many|much)|number of)/i.test(state.q)
  &&literal.match(/\b\d{1,3}(?:,\d{3})*\b(?= (?:[a-z]{2,16} )?(?:singers?|participants?|people|countries|students?|researchers?|athletes?|experts?|universities|members?)\b)/i)?.[0];
 const word=quantity||relevant||literal.match(/\bSCUT\b/i)?.[0]||literal.match(/\b(?:[A-Z][A-Za-z]{2,5}|\d{1,4})\b/)?.[0]||literal.match(/\b[a-zA-Z]{3,6}\b/)?.[0]||'';
 const face='Georgia,"Times New Roman",serif';
 const sheet={x:170,y:173,tilt:-.162};
 const tokenX=39;
 const cap=(x,a,b)=>Math.max(a,Math.min(x,b));
 let visible=true,last=-Infinity,trigger=proof?sceneTime():-5000,hoverAt=-10000;
 let hover=false,xTarget=0,yTarget=0,mx=0,my=0;
 let lastStamp,scale=1,ox=0,oy=0,canvasWidth=0,canvasHeight=0;
 const pen=document.createElement('canvas'),w=420,h=350,factor=2;
 pen.width=w*factor;pen.height=h*factor;
 const ink=pen.getContext('2d');
 function shade(g,colors){
  colors.forEach(([stop,color])=>g.addColorStop(stop,color));
  return g;
 }
 function card(g,x,y,w,h,r,fill){
  g.beginPath();
  g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);
  g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);
  g.closePath();g.fillStyle=fill;g.fill();
 }
 function circle(g,x,y,r,col){
  g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=col;g.fill();
 }
 function typeset(mark){
  lastStamp=mark;
  const g=ink;
  g.setTransform(factor,0,0,factor,0,0);g.clearRect(0,0,w,h);
  g.save();g.translate(sheet.x,sheet.y);g.rotate(sheet.tilt);
  // The turned corner and split page edge cast independent shadows.
  g.shadowColor='#040e0bb5';g.shadowBlur=26;g.shadowOffsetY=15;
  g.save();g.rotate(-.067);card(g,-119,-123,226,268,5,'#af905e');g.restore();
  g.shadowColor='transparent';
  card(g,-113,-131,226,271,5,'#876b43');
  card(g,-112,-133,225,270,3,'#d7b980');
  card(g,-111,-135,222,268,2,'#aa8a54');
  g.beginPath();g.moveTo(-110,-139);g.lineTo(75,-139);g.lineTo(111,-103);
  g.lineTo(111,128);g.bezierCurveTo(31,127,-50,126,-110,131);g.closePath();
  g.fillStyle=shade(g.createLinearGradient(-95,-110,111,34),[[0,'#efdcb5'],[.14,'#fcf3da'],[.57,'#f2e4c5'],[.85,'#f0deb8'],[1,'#e3c99a']]);g.fill();
  g.save();g.clip();
  let seed=3907;
  const random=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
  for(let l=0;l<5200;l++){
   g.fillStyle=l%2?'#704b2a15':'#fffde324';g.fillRect(-110+224*random(),-141+276*random(),1.12,.94);
  }
  g.restore();
  g.strokeStyle='#82592e70';g.lineWidth=1.15;g.strokeRect(-99,-128,198,247);
  g.fillStyle='#a36b3852';g.beginPath();g.moveTo(73,-138);g.lineTo(111,-86);g.lineTo(67,-102);g.fill();
  g.beginPath();g.moveTo(75,-139);g.lineTo(74,-103);g.lineTo(111,-103);g.closePath();
  g.fillStyle=shade(g.createLinearGradient(70,-103,93,-122),[[0,'#d6b17c'],[.45,'#fff2d3'],[1,'#bd965e']]);g.fill();
  g.fillStyle='#253c34';g.textBaseline='alphabetic';g.textAlign='left';
  g.font='bold 33px '+face;g.fillText('SCUT',-86,-88,97);
  g.font='italic 15px '+face;g.fillText('Insight',18,-92,52);
  g.fillRect(-87,-78,173,2.9);g.fillRect(-87,-72,173,.94);
  g.font='bold 10px '+face;g.fillText(heading.slice(0,37),-86,-56,171);
  const words=literal.split(/\s+/);
  // Print the selected passage, and set one exact token as a pull quote.
  const lines=[];let line='';
  g.font='12px '+face;
  for(const fragment of words){
   if(line&&g.measureText(line+' '+fragment).width>168){lines.push(line);line='';}
   line+=(line?' ':'')+fragment;if(lines.length>=7)break;
  }
  if(line)lines.push(line);
  for(let i=0;i<lines.length;i++){
   g.fillStyle='#584c36';g.fillText(lines[i],-86,[-39,-24,30,45,60,76,92][i],170);
  }
  g.fillStyle='#ce8a2a83';g.fillRect(-86,-16,172,24);
  g.fillStyle='#213d33';g.font=(word.length<4?'bold 27px ':'bold 25px ')+face;g.textAlign='center';
  g.fillText(word,tokenX,4,58);
  g.fillStyle='#954825';g.fillRect(-81,10,159,1.6);
  g.fillStyle='#776344';g.font='10px '+face;g.fillText(entry.a.publication_date,36,110);
  g.restore();
  if(mark){
   // Red wax. The actual proof mark is drawn only after a successful check.
   g.save();g.translate(111,274);g.rotate(-.19);
   g.shadowColor='#54280780';g.shadowBlur=6;g.shadowOffsetY=4;
   const wax=shade(g.createRadialGradient(-8,-16,1,0,0,32),[[0,'#f17552'],[.69,'#bc3923'],[.88,'#982415'],[1,'#ce5635']]);
   g.beginPath();for(let i=0;i<93;i++){
    const a=i*TAU/92,r=32.5+1.55*cos(7*a)+2*sin(5*a+.55)+.75*sin(12*a);
    g.lineTo(cos(a)*r,sin(a)*r);
   }
   g.closePath();g.fillStyle=wax;g.fill();g.shadowColor='transparent';
   circle(g,0,0,26,'#f88752');circle(g,0,-1.2,24.7,'#a32713');circle(g,0,1.3,22,'#cd4121');
   g.lineCap='round';g.lineJoin='round';g.strokeStyle='#ffefba';g.lineWidth=5;
   if(mark===2){g.beginPath();g.moveTo(-11,0);g.lineTo(-3,9);g.lineTo(13,-10);g.stroke();}
   else{
    g.strokeStyle='#ffdf9c';g.lineWidth=2.7;
    g.beginPath();g.moveTo(-12,7);g.lineTo(0,12);g.lineTo(12,7);g.moveTo(-12,2);g.lineTo(0,6);g.lineTo(12,2);
    g.moveTo(-6,-2);g.lineTo(-6,-9);g.lineTo(0,-12);g.lineTo(6,-9);g.lineTo(6,-2);g.moveTo(0,-10);g.lineTo(0,0);g.stroke();
   }
   g.restore();
  }
 }
 const bezel=[[0,'#674223'],[.092,'#f2c87d'],[.14,'#fff9d6'],[.24,'#d59448'],[.32,'#804821'],[.45,'#dfab65'],[.56,'#ffebb1'],[.61,'#926134'],[.72,'#6d431e'],[.82,'#f6d497'],[.884,'#fff4cd'],[.935,'#b78646'],[1,'#58371c']];
 const enamel=[[0,'#071a13'],[.23,'#204c43'],[.36,'#6a9987'],[.45,'#315c4b'],[.61,'#0b342c'],[.83,'#061a17'],[1,'#3d573f']];
 function paintLens(x,y,roll,q,shine){
  c.save();
  c.translate(x,y);
  const R=87;
  c.rotate(roll);
  // A ferrule and a turned dark-jade grip.
  c.shadowColor='#02170fb8';c.shadowBlur=7*scale;c.shadowOffsetY=9*scale;
  const band=(pos,len,r,col=bezel,round=3)=>{
   const fill=shade(c.createLinearGradient(0,-r,0,r),col);
   card(c,pos,-r,len,r*2,round,fill);
  };
  band(75,47,11);band(101,94,16,enamel,15);c.shadowColor='transparent';
  band(105,80,16,enamel,12);
  band(84,10,15);band(95,7,10);band(100,9,15);band(109,6,18);
  band(115,2,16);band(119,3,16);band(167,3,16);band(174,6,17);band(181,12,16,bezel,6);band(192,5,12);
  c.rotate(-roll);
  c.shadowColor='#291806c4';c.shadowBlur=14*scale;c.shadowOffsetY=10*scale;c.shadowOffsetX=3*scale;
  circle(c,0,4,R+2,'#211a0f');
  c.shadowColor='transparent';
  circle(c,0,4,R,shade(c.createLinearGradient(-77,-16,82,12),bezel));
  circle(c,0,0,R,'#362819');
  circle(c,0,-.4,R-1.5,shade(c.createLinearGradient(-72,-53,74,74),bezel));
  circle(c,0,-.4,R-4.9,'#ffe8a1');
  circle(c,.4,0,R-6.5,shade(c.createLinearGradient(78,24,-80,-30),bezel));
  circle(c,0,0,R-12,'#42311b');
  circle(c,0,0,R-14,'#f8e2a7');
  circle(c,0,0,71.5,'#17382e');
  // Slight barrel distortion. The annular samples converge towards the
  // edge where convex glass changes magnification most quickly.
  const mag=1.73+q*.31;
  for(let i=6;i>=0;i--){
   c.save();
   const f=i/6;
   c.beginPath();c.arc(0,0,69.4-21*(1-f),0,TAU);c.clip();
   const zoom=mag-.155*f*f;
   const window=144/zoom,off=window*.5;
   c.drawImage(pen,(x-off)*factor,(y-off)*factor,window*factor,window*factor,-72,-72,144,144);
   c.restore();
  }
  circle(c,0,0,70,shade(c.createRadialGradient(-3,-4,16,0,0,70),[[0,'#cffff400'],[.48,'#a6ffdc0f'],[.71,'#6cd4ca43'],[.9,'#18554ba1'],[1,'#081e1bdb']]));
  circle(c,0,0,69.5,shade(c.createLinearGradient(-46+shine,-69,22+shine,61),[[0,'#eefffab3'],[.28,'#effffa25'],[.305,'#effffb72'],[.34,'#effffb42'],[.37,'#f5ffe304'],[.7,'#417e710c'],[.95,'#bafffc3c']]));
  c.lineCap='round';
  for(const [a,b,size,ink] of [[3.57,4.44,5.3,'#f9fffaed'],[4.52,4.65,3.4,'#fffcebda'],[.41,1.26,2.2,'#baffeeac']]){
   c.beginPath();c.arc(0,0,62.8,a+shine*.005,b+shine*.005);c.strokeStyle=ink;c.lineWidth=size;c.stroke();
  }
  c.restore();
 }

 function resize(){
  const cw=canvas.clientWidth,ch=canvas.clientHeight;
  if(!cw||!ch){canvasWidth=0;return;}
  const dpr=min(3,max(2,devicePixelRatio));
  canvasWidth=Math.round(cw*dpr);canvasHeight=Math.round(ch*dpr);
  canvas.width=canvasWidth;canvas.height=canvasHeight;
  scale=min(canvasWidth/w,canvasHeight/h);
  ox=.5*(canvasWidth-w*scale);oy=.5*(canvasHeight-h*scale);
  last=-Infinity;
 }
 function replay(){trigger=sceneTime();last=-Infinity;resize();schedule();}
 listen(target,'focus',()=>{if(!proof&&!audit&&!touring&&target.matches(':focus-visible'))replay();});
 listen(target,'pointerenter',e=>{
  if(e.pointerType!=='mouse'||reduced()||touring)return;
  hover=true;hoverAt=sceneTime();
  if(!proof&&!audit)trigger=hoverAt;
  schedule();
 });
 listen(target,'pointermove',e=>{
  if(!hover||reduced()||touring)return;
  const b=target.getBoundingClientRect();
  xTarget=((e.clientX-b.left)/b.width-.5)*64;
  yTarget=((e.clientY-b.top)/b.height-.5)*43;
 },{passive:true});
 listen(target,'pointerleave',()=>{hover=false;hoverAt=sceneTime();xTarget=0;yTarget=0;});
 if('IntersectionObserver' in window){
  const ob=new IntersectionObserver(e=>{
   visible=e[0].isIntersecting;
   if(visible){last=-Infinity;schedule();}
  });
  ob.observe(canvas);
  onExit(()=>ob.disconnect());
 }
 function moving(now){return visible&&(now-trigger<2600||hover||now-hoverAt<650);}
 function paint(now,still){
  if(!canvasWidth||!visible)return;
  const active=moving(now);
  if(!still&&now-last<(active?26:73))return;
  const dt=min(110,max(1,now-last));last=now;
  const t=still?0:now/1000;
  const q=still?0:hover?pulseStep(0,360,now-hoverAt):1-pulseStep(0,510,now-hoverAt);
  const u=still?3000:max(0,now-trigger);
  const slide=pulseStep(0,1080,u),back=pulseStep(1190,2290,u);
  const scan=1-slide;
  const travel=1-back;
  const ease=1-Math.exp(-dt*.012);
  mx+=(xTarget-mx)*ease;my+=(yTarget-my)*ease;
  // Work in sheet coordinates. The full optical aperture must stay on
  // paper even when the pointer is over a corner of the surrounding tile.
  const zoom=q+scan;
  const edge=72/(1.73+zoom*.31-.155);
  const slideX=tokenX-17*scan-42*travel+4.7*sin(t*.86)+q*mx*(.087+.45*travel);
  const slideY=-6-96*scan+40*travel+3.4*cos(t*.83)+q*my*(.095+.40*travel);
  const localX=cap(slideX,-91+edge,91-edge);
  const localY=cap(slideY,-118+edge,108-edge);
  const x=sheet.x+localX*cos(sheet.tilt)-localY*sin(sheet.tilt);
  const y=sheet.y+localX*sin(sheet.tilt)+localY*cos(sheet.tilt);
  const tilt=.785+.04*sin(.92*t)-.153*travel-.087*q;
  const roll=min(tilt,Math.asin(cap((h-y-16)/197,0,1)));
  const flag=proof?accurate:audit?currentReport&&currentReport.flagged.length===0:false;
  const mark=flag&&u>2330?2:proof||audit?0:1;
  if(lastStamp!==mark)typeset(mark);
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvasWidth,canvasHeight);
  c.setTransform(scale,0,0,scale,ox,oy);
  c.drawImage(pen,0,0,w,h);
  paintLens(x,y,roll,zoom,10*sin(t*1.4)+12*slide+mx*.5);
 }
 return {paint,resize,replay,active:()=>visible,moving};
}
