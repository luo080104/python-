// Animate the material independently of its fixed keyboard and pointer target.
import { motionOK } from './util.js';

export function mountGlassNav(nav, gsap) {
  const cursor = document.createElement('span');
  cursor.className = 'glass-cursor';
  cursor.setAttribute('aria-hidden','true');
  document.body.append(cursor);
  let cycle, active, held;
  function clear() {
    held = null;
    cycle?.kill();
    if (active) gsap.set(active, {clearProps:'--light,--travel,--tilt,--squash,--caustic'});
    gsap.set(cursor,{clearProps:'--light,--travel,--tilt'});
    gsap.set(nav,{clearProps:'--spill'});
  }
  document.querySelector('#motionToggle').addEventListener('change',clear);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',clear);
  function point(event) {
    const fine = event.pointerType === 'mouse' && matchMedia('(pointer:fine)').matches;
    nav.classList.toggle('glass-pointer',fine);
    cursor.hidden = !fine;
    if (fine) {
      cursor.style.left=event.clientX+'px';
      cursor.style.top=event.clientY+'px';
    }
  }
  function hide() {cursor.hidden=true;nav.classList.remove('glass-pointer');}
  nav.addEventListener('pointermove',point);
  nav.addEventListener('pointerleave',hide);
  nav.addEventListener('pointercancel',hide);
  function release(event) {
    if (held == null || event.pointerId !== held) return;
    held = null;
    if (cycle?.paused()) cycle.resume();
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  window.addEventListener('blur',()=>{hide();clear();});
  cursor.hidden=true;
  for (const key of nav.querySelectorAll('button[data-view]')) {
    const label=key.textContent.trim();
    const face = document.createElement('span');
    face.className='glass-skin';
    face.setAttribute('aria-hidden','true');
    const caustic=document.createElement('span');
    caustic.className='glass-caustic';
    face.append(caustic);
    const ink=document.createElement('span');
    ink.className='glass-label';ink.textContent=label;
    const refracted=document.createElement('span');
    refracted.className='glass-refraction';refracted.textContent=label;
    refracted.setAttribute('aria-hidden','true');
    key.replaceChildren(face,ink,refracted);
    key.addEventListener('pointerdown',e=>{if(e.isPrimary && e.button===0){point(e);strike(key,e);}});
    key.addEventListener('click',e=>{if(e.detail===0) strike(key);});
  }
  nav.classList.add('glass-nav');
  function strike(key,event) {
    clear();active=key;
    if (!motionOK()) return;
    held = event?.pointerId;
    const a=key.getBoundingClientRect(), n=nav.getBoundingClientRect();
    const x = event ? Math.min(a.width,Math.max(0,event.clientX-a.left)) : a.width/2;
    const y = event ? Math.min(a.height,Math.max(0,event.clientY-a.top)) : a.height/2;
    const torque = x/a.width*2-1;
    key.style.setProperty('--touch-x',100*x/a.width+'%');
    key.style.setProperty('--touch-y',100*y/a.height+'%');
    nav.style.setProperty('--hit-x',(a.left+x-n.left)+'px');
    cycle=gsap.timeline({onComplete:clear});
    // Compress towards the actual contact. Its reflection reaches the glass
    // rail and the pointer just after the cap goes down.
    cycle.fromTo(key,{'--light':0,'--travel':'0px','--tilt':'0deg','--squash':1},
        {'--light':1,'--travel':'2.65px','--tilt':torque*1.55+'deg','--squash':.937,duration:.095,ease:'power2.out'},0)
      .fromTo(nav,{'--spill':0},{'--spill':.87,duration:.125},.025)
      .fromTo(cursor,{'--light':0,'--tilt':'0deg','--travel':'0px'},
        {'--light':1,'--travel':'2px','--tilt':'-4deg',duration:.082},.035)
      .fromTo(key,{'--caustic':100*x/a.width+'%'},
        {'--caustic':torque>0?'11%':'89%',duration:.36,ease:'sine.inOut'},.052)
      .call(()=>{ if (held != null) cycle.pause(.105); },[],.105)
      .to(key,{'--travel':'-1.1px','--tilt':-torque*.6+'deg','--squash':1.022,duration:.142,ease:'sine.inOut'},.105)
      .to(cursor,{'--light':0,'--travel':'-.6px','--tilt':'1deg',duration:.19},.143)
      .to(key,{'--travel':'.42px','--tilt':torque*.24+'deg','--squash':.991,duration:.105},.247)
      .to(key,{'--light':0,duration:.28,ease:'sine.inOut'},.154)
      .to(key,{'--travel':'0px','--tilt':'0deg','--squash':1,duration:.16},.352)
      .to(cursor,{'--travel':'0px','--tilt':'0deg',duration:.17},.333)
      .to(nav,{'--spill':0,duration:.4,ease:'power2.out'},.175);
  }
}
