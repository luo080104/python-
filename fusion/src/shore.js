// The building is rigid. Only rays below the embankment bounce into
// the lake. Each view samples its own school elevation at runtime.
function makeShore(listen,schedule){
 const hall=$('.academy-hall');
 if(!hall)return null;
 const {abs,min,max,PI,sin,cos,sqrt,exp,round}=Math;
 let scene,water,school,sun,ctx,bank,width,height,cols,rows,view,shades;
 let last=-Infinity,visible=true,dirty=false,disturbance=null;
 const unit=(lo,hi,x)=>min(hi,max(lo,x));
 function resize(){
  if(!school?.complete||!school.naturalWidth||!water.isConnected||!ctx)return;
  const w=round(unit(294,914,water.clientWidth*min(1.32,devicePixelRatio)));
  if(w===width&&bank)return;
  width=w;height=round(w*208/1200);
  water.width=w;water.height=height;
  // One copy of the ink above the waterline, never a stored animation.
  const source=document.createElement('canvas');
  const bh=source.height=round(552*w/1200);
  source.width=w;
  const brush=source.getContext('2d',{willReadFrequently:true});
  if(!brush)return;
  brush.drawImage(school,0,0,w,w*760/1200);
  try{bank=brush.getImageData(0,0,w,bh).data;}
  catch{bank=null;return;} // A blocked canvas can retain the printed fallback.
  view=ctx.createImageData(w,height);
  cols=new Float32Array(w*8);rows=new Float32Array(height*6);
  for(let x=0;x<w;x++){
   const u=x/w,j=x*8;
   cols[j]=sin(22*u);cols[j+1]=cos(22*u);
   cols[j+2]=sin(57*u+.38);cols[j+3]=cos(57*u+.38);
   cols[j+4]=sin(109*u-.34);cols[j+5]=cos(109*u-.34);
   cols[j+6]=u;cols[j+7]=pulseStep(.03,.196,u)*(1-pulseStep(.88,1,u));
  }
  for(let y=0;y<height;y++){
   const v=y/height,i=6*y;
   // Shorter waves at the far bank, broader wavelets at the edge of the sheet.
   const phase=1.63*v-.61*v*v;
   rows[i]=phase*116;rows[i+1]=phase*205;rows[i+2]=phase*54;
   rows[i+3]=(502-327*v)*w/1200;
   rows[i+4]=1.3+9.2*v;
   rows[i+5]=(1-pulseStep(.35,.93,v))*(1-.45*v);
  }
  shades=4*w*bh;
  dirty=true;
  scene.classList.add('live-water');schedule();
 }
 function ready(){if(water.isConnected)resize();}
 function attach(){
  if(school)school.removeEventListener('load',ready);
  scene=$('.campus',hall);water=$('.reflections',scene);school=$('.academy',scene);sun=$('.disc',scene);
  ctx=water.getContext('2d');bank=null;last=-Infinity;disturbance=null;
  school.addEventListener('load',ready);resize();
 }
 function wave(e){
  if(!e.isPrimary||reduced()||touring||e.target.closest('button'))return;
  const b=water.getBoundingClientRect();
  if(!b.width||e.clientX<b.left||e.clientX>b.right||e.clientY<b.top-3||e.clientY>b.bottom)return;
  disturbance={x:(e.clientX-b.left)/b.width,y:(e.clientY-b.top)/b.height,t:sceneTime()};
  schedule();
 }
 onWaterContact(hall,listen,wave);
 if('IntersectionObserver' in window){
  const sensor=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)schedule();});
  sensor.observe(hall);onExit(()=>sensor.disconnect());
 }
 onExit(()=>school?.removeEventListener('load',ready));
 attach();
 function paint(now,still){
  if(!visible||!bank||!ctx||!water.isConnected||(!still&&!dirty&&now-last<39))return;
  dirty=false;last=now;
  const t=still?1.73:now/1000,px=view.data;
  const anim=sun?.getAnimations().find(x=>x.animationName==='daybreak');
  const dawn=still?1:anim?.effect?.getComputedTiming().progress??1;
  // Follow the sun in the two architectural views and the lower tablet crop.
  // Use the projected centre for a moving sun, including when a change
  // of view interrupts the sunrise.
  const solar=sun?.getBoundingClientRect(),surface=water.getBoundingClientRect();
  const sx=solar&&surface.width?(solar.left+solar.width*.5-surface.left)/surface.width:.62;
  const beam=pulseStep(.32,.91,dawn);
  const age=disturbance?(now-disturbance.t)/1640:2;
  if(still||age>1)disturbance=null;
  const radius=disturbance? .265*(1-(1-age)**1.64):0;
  let k=0;
  for(let y=0;y<height;y++){
   const i=y*6,v=y/height,depth=rows[i+3],scale=rows[i+4],fade=rows[i+5];
   const a=cos(rows[i]-.99*t),b=sin(rows[i]-.99*t);
   const d=cos(rows[i+1]+1.65*t),e=sin(rows[i+1]+1.65*t);
   const f=cos(rows[i+2]-1.53*t),g=sin(rows[i+2]-1.53*t);
   const spread=.023+.047*v;
   const rowDY=disturbance?(v-disturbance.y)*.465:0;
   for(let x=0;x<width;x++,k+=4){
    const j=x*8,u=cols[j+6];
    // Surface derivatives of three crossing swells. Use the slopes for
    // both the reflected lookup and the narrow solar highlights.
    const h1=b*cols[j+1]+a*cols[j],h2=e*cols[j+3]+d*cols[j+2],h3=g*cols[j+5]+f*cols[j+4];
    let slope=.46*h1+.22*h2+.32*h3;
    if(disturbance){
     const dx=u-disturbance.x;
     const travel=sqrt(dx*dx+rowDY*rowDY)-radius;
     if(abs(travel)<.109)slope+=sin(travel*239)*exp(-travel*travel*659)*.92*(1-age);
    }
    const bx=unit(0,width-1,round(x+(h2+h1)*scale*.56));
    const by=round(depth+slope*scale*3.15);
    const src=unit(0,shades-4,4*(by*width+bx));
    const ink=bank[src+3]*.00392*(.83-.24*v);
    const delta=u-sx+.019*h2;
    const spec=delta/spread;
    const sunspot=spec*spec<10?beam*exp(-spec*spec*.61):0;
    const peak=pulseStep(.26,.82,slope+.24*h1);
    const ray=sunspot*(.2+.61*peak+.93*peak*peak*peak);
    const sheen=31*slope+44*pulseStep(.45,.87,slope);
    const base=1-ink;
    px[k]=(bank[src]*ink+209*base+sheen+133*ray)*(.84+.16*dawn);
    px[k+1]=(bank[src+1]*ink+201*base+sheen+75*ray)*(.87+.13*dawn);
    px[k+2]=(bank[src+2]*ink+166*base+sheen+14*ray)*(.94+.06*dawn);
    px[k+3]=(112+43*abs(slope)+ray*61)*fade*cols[j+7];
   }
  }
  ctx.putImageData(view,0,0);
 }
 return {attach,resize,paint,active:()=>visible};
}
