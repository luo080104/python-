import { motionOK, svg } from './util.js';

// Supersede only our own animations. Finish at the underlying semantic state
// when either the OS preference or the in-app motion switch changes.
const running=new Set();
function play(el, frames, options) {
  if (!motionOK()) return;
  const a=el.animate(frames,{easing:'cubic-bezier(.18,.73,.22,1)',...options});
  running.add(a);
  a.oncancel=a.onfinish=()=>running.delete(a);
  return a;
}

export function stopCollectionMotion() {
  for (const a of running) a.cancel();
  running.clear();
}

export function readIn(room, first) {
  if (!motionOK()) return;
  if (first) {
    const art=room.querySelector('.engraved .roofline');
    const wipe=x=>{
      const edge=Array.from({length:65},(_,i)=>{
        const tip=x + 3*Math.sin(i*7.12)+1.7*Math.cos(i*.7)+7*(1-i/64);
        return tip+'% '+(i/64*100)+'%';
      });
      return 'polygon(0 0,'+edge.join(',')+',0 100%)';
    };
    play(art,[{clipPath:wipe(-14)},{clipPath:wipe(108)}],{duration:740,easing:'cubic-bezier(.42,0,.16,1)'});
    play(room.querySelector('.engraved small'),[
      {opacity:0,transform:'translateY(-16px) rotate(18deg) scale(2.1)'},
      {opacity:1,transform:'translateY(1px) rotate(6deg) scale(.93)',offset:.65},
      {opacity:1,transform:'rotate(7deg) scale(1)'}
    ],{duration:325,delay:760,fill:'backwards',easing:'ease-in-out'});
  }
  const article=room.querySelector('#roomReader .reader');
  play(article,[{opacity:.06,transform:'translateY(15px)'},{opacity:1,transform:'none'}],{duration:440});
  const proof=article.querySelector('.proof-quote');
  play(proof,[{backgroundSize:'0% 100%'},{backgroundSize:'100% 100%'}],{
    duration:760,delay:first?320:90,fill:'backwards'
  });
  cascade(room.querySelectorAll('#related .folio-row'));
}

export function cascade(rows) {
  for(const [i,el] of [...rows].slice(0,5).entries()) {
    play(el,[{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'translateY(0)'}],
      {duration:390,delay:70+i*52,fill:'backwards'});
  }
}

// Snapshot physical positions before a reorder, including a half-completed lift.
export function cardPositions(stack) {
  if (!motionOK() || !stack.isConnected || !stack.offsetWidth) return null;
  return [...stack.children].map(el=>{
    const css=getComputedStyle(el);
    return {left:css.left,top:css.top,transform:css.transform,zIndex:css.zIndex};
  });
}

export function deal(stack, before, selected) {
  if (!before) return;
  [...stack.children].forEach((el,i)=>{
    el.getAnimations().forEach(a=>a.cancel());
    const css=getComputedStyle(el);
    const end={left:css.left,top:css.top,transform:css.transform,zIndex:css.zIndex};
    const start=before[i];
    if (i!==selected) {
      play(el,[start,end],{duration:560});
      return;
    }
    // Clear the old top card before bringing this one forward, then settle.
    play(el,[start,
      {offset:.32,left:'15%',top:'3%',transform:'rotate(7deg) rotateX(11deg)',zIndex:5},
      {offset:.78,left:'4%',top:'20%',transform:'rotate(-5.4deg)',zIndex:5},
      {...end,zIndex:5}
    ],{duration:750,easing:'cubic-bezier(.32,.04,.22,1)'});
    play(el.querySelector('canvas'),[{rotate:'-28deg'},{rotate:'4deg',offset:.75},{rotate:'0deg'}],
      {duration:880});
  });
}

// The light follows the actual cubic path, independent of SVG stretching.
export function lightRoute(g, reverse, arrival) {
  if (!motionOK() || !g) return ()=>{};
  const path=g.querySelector('path');
  const length=path.getTotalLength();
  const light=svg('g',{'aria-hidden':true,class:'route-light'});
  const sparks=[0,1,2,3,4,5].map(i=>svg('circle',{r:Math.max(1,5-i*.76),fill:i?'inherit':'#fffcea',opacity:1-i*.16}));
  light.append(...sparks);
  g.append(light);
  const start=performance.now();
  let frame, flash;
  const draw=now=>{
    if (!motionOK() || !g.isConnected) {light.remove();return;}
    const t=Math.max(0,(now-start)/650);
    sparks.forEach((el,i)=>{
      const p=Math.max(0,Math.min(1,t-.018*i));
      const point=path.getPointAtLength(length*(reverse?1-p:p));
      el.setAttribute('cx',point.x);
      el.setAttribute('cy',point.y);
    });
    if(t<1) frame=requestAnimationFrame(draw);
    else {
      light.remove();
      if (arrival) flash=play(arrival,[
        {backgroundColor:'var(--spot)',color:'#10271e'}, {backgroundColor:'transparent',color:'var(--spot)'}
      ],{duration:560});
    }
  };
  draw(start);
  return ()=>{cancelAnimationFrame(frame);light.remove();flash?.cancel();};
}

// Exact critically damped solution. Velocity carries through a rapid reversal.
export function vesselStep(position, speed, destination, dt) {
  const k=7.6, offset=position-destination;
  const v=speed+k*offset, decay=Math.exp(-k*dt);
  return [destination+(offset+v*dt)*decay,(speed-k*v*dt)*decay];
}

const boats=new WeakMap();
export function dockBoat(boat, target) {
  const state=boats.get(boat)||{x:target,speed:0};
  boats.set(boat,state);
  if (target===state.target) return;
  state.target=target;
  cancelAnimationFrame(state.frame);
  const still=()=>{
    state.x=target; state.speed=0;
    boat.style.setProperty('--dock',target+'%');
    boat.style.rotate='';
    boat.classList.remove('sailing');
  };
  if (!motionOK() || !boat.offsetWidth || state.x===target) {still();return;}
  let last=performance.now(), lastDrop=0;
  boat.classList.add('sailing');
  const tick=now=>{
    if (!motionOK() || !boat.offsetWidth) {still();return;}
    [state.x,state.speed]=vesselStep(state.x,state.speed,target,Math.max(0,(now-last)/1000));
    last=now;
    boat.style.setProperty('--dock',state.x+'%');
    boat.style.rotate=Math.max(-6,Math.min(6,state.speed*.06))+'deg';
    if (Math.abs(state.speed)>3 && now-lastDrop>72) {
      lastDrop=now;
      const ripple=document.createElement('i');
      ripple.className='wake';
      ripple.style.left=state.x+'%';
      boat.parentNode.append(ripple);
      const a=play(ripple,[
        {opacity:.85,transform:'translate(-50%,0) scale(.24)'},
        {opacity:0,transform:'translate(-50%,5px) scale(1.5)'}
      ],{duration:1040});
      if (a) a.finished.then(()=>ripple.remove(),()=>ripple.remove());
      else ripple.remove();
    }
    if(Math.abs(state.x-target)<.02 && Math.abs(state.speed)<.15) still();
    else state.frame=requestAnimationFrame(tick);
  };
  state.frame=requestAnimationFrame(tick);
}

// Echo the selected text on a paper slip. It folds into the actual bookmark
// without moving the sentence, its focus target or the surrounding controls.
export function foldQuote(pin,quote) {
  if (!motionOK()) return;
  pin.querySelector('.paper-slip')?.remove();
  const slip=document.createElement('span');
  slip.className='paper-slip';
  slip.setAttribute('aria-hidden','true');
  slip.textContent=quote.textContent;
  pin.append(slip);
  const dst=slip.getBoundingClientRect(), src=quote.getBoundingClientRect();
  const up=Math.max(-135, Math.min(-32,src.top-dst.top));
  const x=Math.max(-30,Math.min(60,src.left-dst.left));
  const anim=play(slip,[
    {opacity:0,transform:'translate('+x+'px,'+up+'px) rotate(-4deg)'},
    {opacity:1,offset:.21},
    {transform:'translate(10px,-27px) rotate(6deg) scale(.78)',offset:.54},
    {transform:'translate(0,0) rotate(0) scale(.078,.67)',opacity:1,offset:.9},
    {transform:'scale(.078,.67)',opacity:0}
  ],{duration:650,easing:'cubic-bezier(.4,.04,.18,1)'});
  anim.finished.then(()=>slip.remove(),()=>slip.remove());
}

// A short sweep runs on a separate, non-interactive SVG layer. It never
// changes the measured star centres or delays the selection flight.
export function lightAtlas(atlas) {
  if (!motionOK() || !atlas.world?.isConnected) return;
  const lights=svg('g',{'pointer-events':'none','aria-hidden':'true',class:'first-light'});
  const group=atlas.world;
  group.insertBefore(lights,group.querySelector('.core-g'));
  const stop=()=>lights.remove();
  const ready=[];
  for (const edge of atlas.edges) {
    const dest=atlas.nodes.get(edge.to);
    const color=edge.core?'#ffdd90':'#a0efdc';
    const delay=edge.core?0:340+((dest.y+dest.x)*.5)%200;
    const path=svg('path',{d:edge.el.getAttribute('d'),pathLength:1,fill:'none',
      stroke:color,'stroke-width':edge.core?2.4:1.3,'stroke-linecap':'round',
      'stroke-dasharray':'.17 1.1'});
    lights.append(path);
    ready.push(play(path,[{strokeDashoffset:'.17',opacity:0},{opacity:.85,offset:.32},
      {opacity:.65,offset:.83},{strokeDashoffset:'-1',opacity:0}],
      {delay,duration:edge.core?470:680,easing:'linear',fill:'both'}));
  }
  for (const dest of atlas.nodes.values()) {
    const main=dest.kind==='topic';
    const dot=svg('circle',{cx:dest.x,cy:dest.y,r:main?17:10,fill:'none',
      stroke:main?'#ffe8a3':'#a9fff4','stroke-width':1});
    lights.append(dot);
    const delay=main?305:800+((dest.y+dest.x)*.5)%200;
    ready.push(play(dot,[{scale:'.38',opacity:0},{opacity:.9,offset:.28},{scale:'1.38',opacity:0}],
      {duration:430,delay,fill:'both'}));
  }
  // Terminate the decorative pass on the first intent to interact.
  const signal=new AbortController();
  for(const event of ['pointerdown','keydown','click']) {
    atlas.svg.addEventListener(event,stop,{once:true,capture:true,signal:signal.signal});
  }
  Promise.allSettled(ready.map(a=>a.finished)).then(()=>{signal.abort();stop();});
}
