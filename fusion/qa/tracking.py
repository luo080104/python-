"""Live rAF samples from the standalone document. No test clock or injected styles."""
from render import root, prep, sync_playwright
import json
events=r"""async (mode)=>{
 const one=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
 const point=(p,t)=>p.getPointAtLength(t*p.getTotalLength()).matrixTransform(p.getScreenCTM());
 const rect=e=>e.getBoundingClientRect();
 const mid=r=>[r.left+r.width*.5,r.top+r.height*.5];
 const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 const f=n=>Math.round(1000*n)/1000;
 const result={mode,frames:0,points:0,maxStart:0,maxEnd:0,maxSight:0,arrivals:[],errors:[]};
 function error(k,n){result[k]=Math.max(result[k],f(n));}
 if(mode==='rank'){
  const input=one('#weight-knob');
  const values=[30,0,2,7,10,30,40,45,50,65,70,80,95,100,70,65,40,25,70,83,100,77,52,45,30,0,100,30];
  const swaps=new Set();
  const sample=()=>{
   result.frames++;
   swaps.add(all('.rank-row').map(n=>n.dataset.id).join());
   for(const link of all('.threads g[data-link]')){
    const wire=link.querySelector('.rank-line');
    const nodes=all('.rank-row').filter(b=>b.dataset.id===link.dataset.link);
    if(nodes.length!==2){result.errors.push('missing row');continue;}
    for(const [i,row] of nodes.entries()){
     const r=rect(row),p=point(wire,i);
     error(i?'maxEnd':'maxStart',Math.hypot((i?r.left:r.right)-p.x,mid(r)[1]-p.y));
     result.points++;
    }
   }
  };
  for(const value of values){
   input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));
   await frame();sample();
  }
  const t=performance.now();
  while(performance.now()-t<360){await frame();sample();}
  result.states=swaps.size;
  const buttons=all('.rank-row[data-lane="TF-IDF"]');
  result.right=[],result.single=0;
  for(const b of buttons){
   b.click();await frame();sample();
   const anim=all('.wire-head').flatMap(p=>p.getAnimations().filter(a=>a.playState==='running'));
   if(!one('.picked-line')){
    result.single++;
    if(anim.length)result.errors.push('false connection');
   }else if(anim.length!==1)result.errors.push(['parallel pulses',anim.length]);
   else{
    result.right.push(b.dataset.id);
    const keys=anim[0].effect.getKeyframes();
    if(parseFloat(keys[0].strokeDashoffset)>=parseFloat(keys.at(-1).strokeDashoffset))result.errors.push('direction');
   }
  }
  return result;
 }
 // Select early in the route animation; then interrupt a return with another selection.
 one('.mast [data-page=atlas]')?.click();
 if(!one('.node'))one('.access[data-page=atlas]')?.click();
 await frame();
 const pick=one('.node[data-key="国际合作"]');
 pick.click();
 const start=performance.now();let last=null;
 const ready=new Set();
 while(true){
  await frame();result.frames++;
  const now=performance.now()-start;
  const dot=rect(one('.chosen .starlight')),sight=rect(one('.star-sight'));
  const [cx,cy]=mid(dot);
  error('maxSight',Math.hypot(cx-sight.left,cy-sight.top));
  const groups=all('.trails g'),cards=all('.star-card');
  const taps=groups.length>cards.length;
  for(const [i,g] of groups.entries()){
   const card=cards[i-(taps?1:0)];
   const p=g.querySelector('path');
   if(g.matches('.no-light')){
    if(card&&!card.disabled)result.errors.push('card opened early');
    continue;
   }
   if(!i||!taps){
    const s=point(p,0);
    error('maxStart',Math.abs(Math.hypot(cx-s.x,cy-s.y)-dot.width*.5));
   }
   if(!card)continue;
   const r=rect(card),e=point(p,1);
   error('maxEnd',Math.hypot(r.left-e.x,mid(r)[1]-e.y));
   result.points++;
   const ink=parseFloat(p.style.strokeDasharray);
   if(g.matches('.arrived')!==!card.disabled||(!card.disabled&&ink<.9999))result.errors.push(['untimed',i,ink]);
   if(!card.disabled&&!ready.has(i)){
    ready.add(i);result.arrivals.push({i,at:Math.round(now),article:card.dataset.id});
   }
  }
  if(!last&&one('.trails g:not(.no-light)')){last=now;result.firstLight=Math.round(now);}
  if(one('#sky-map.done'))break;
  if(now>5000)throw Error('stalled');
 }
 if(!one('.chosen[data-key="国际合作"]')||ready.size!==5)result.errors.push('wrong selection');
 one('.flight-caption button').click();
 const reset=performance.now();
 while(performance.now()-reset<197)await frame();
 const map=rect(one('#sky-map'));
 let b=all('.node').find(n=>{
  const [x,y]=mid(rect(n.querySelector('.starlight')));
  return x>map.x+5&&x<map.right-5&&y>map.y+5&&y<map.bottom-5&&n.dataset.key!=='国际合作';
 })||all('.node')[2];
 const before=mid(rect(b.querySelector('.starlight')));
 b.click();
 const after=mid(rect(one('.chosen .starlight')));
 result.interruptShift=f(Math.hypot(before[0]-after[0],before[1]-after[1]));
 if(b.dataset.key!==one('.chosen').dataset.key)result.errors.push('wrong recovery');
 one('.map-control [data-action=star-reset]').click();
 await frame();
 if(one('.chosen')||one('.trails path'))result.errors.push('stale emission after reset');
 return result;
}"""
if __name__=='__main__':
 records=[];issues=[]
 with sync_playwright() as playwright:
  browser=playwright.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
  for w,h in [(1440,900),(390,844),(320,690),(768,1024)]:
   for case in ('atlas','rank'):
    p=prep(browser,w,h,2 if w==390 else 1)
    p.on('pageerror',lambda e:issues.append(str(e)))
    p.goto('https://offline.test/#'+('home' if case=='atlas' else 'rank'))
    p.evaluate('document.fonts.ready.then(()=>true)')
    rec=p.evaluate(events,case)
    rec['viewport']=f'{w}x{h}'
    print(w,case,{k:v for k,v in rec.items() if k not in ('arrivals','mode','errors')},rec['errors'][:3],flush=True)
    records.append(rec)
    p.close()
  browser.close()
 (root/'qa/tracking.json').write_text(json.dumps(dict(traces=records,js=issues),indent=1,ensure_ascii=False))
 for r in records:
  assert not issues and not r['errors'],(issues,r['errors'][:3])
  assert r['points'] and max(r['maxStart'],r['maxEnd'],r['maxSight'],r.get('interruptShift',0))<1.2,r
  if r['mode']=='rank':assert r['states']>1 and len(r['right'])>=2 and r['single']+len(r['right'])==5
  else:assert r['firstLight']>1200 and len(r['arrivals'])==5
