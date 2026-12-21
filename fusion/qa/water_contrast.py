"""Measure settled text above multiple phases of the moving enamel.
The normal contrast probe is reused. This is sampling, not WCAG certification.
"""
from contrast import prep,probe,sync_playwright,root
from render import file
from spotlight import driver
import hashlib,json
# Sample simulated times deterministically. The page's own drawing,
# opacity limits and wave calculation are untouched.
init=driver.split(' let index=0;')[0].replace('if(window===window.top)return;','')+"""
 window.stepTo=async end=>{
  while(end-now>.001){
   now=Math.min(end,now+1000/12);
   animate();await Promise.resolve();
   for(const [id,obj] of [...timers]){
    if(obj.at<=now){timers.delete(id);obj.cb(...obj.argv)}
   }
   for(const [id,cb] of [...requests])if(requests.delete(id))cb(now);
   animate();await Promise.resolve();
  }
 };
})();"""
def test(browser,w,h,route):
 p=prep(browser,w,h);errors=[];data={}
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.add_init_script(init)
 p.goto('https://offline.test/#'+route,wait_until='load')
 p.evaluate('document.fonts.ready.then(()=>true)')
 p.wait_for_timeout(135);p.evaluate('stepTo(140)');p.wait_for_timeout(85)
 for i,t in enumerate([1450,2530,4720,8180,11300,16250,21800]):
  if route=='home' and i==1:
   p.evaluate("""()=>{
    const el=document.querySelector('.machine'),r=el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,pointerType:'mouse',button:0,isPrimary:true,
     bubbles:true,clientX:r.left+r.width*.51,clientY:r.top+r.height*.32}));
   }""")
   p.evaluate('stepTo(1710)')
   shots=[1710,t]
  else:shots=[t]
  for at in shots:
   p.evaluate('ms=>stepTo(ms)',at)
   records=probe(p)
   assert len(records)>0 and not errors,(route,w,errors)
   under=[r for r in records if r[0]<r[1]]
   if under:print('review',route,w,at,under[:6],flush=True)
   data[str(at)]=dict(text_boxes=len(records),lowest=records[:3],under=under)
 p.close()
 print(w,route,len(data),sum(r['text_boxes'] for r in data.values()),flush=True)
 return data
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  report=dict(sha256=hashlib.sha256(file.read_bytes()).hexdigest(),browser=b.version)
  report['phases']={f'{w}x{h}-{view}':test(b,w,h,view) for w,h in [(1440,900),(390,844)] for view in ['home','results','read']}
  b.close()
  (root/'qa/water-contrast.json').write_text(json.dumps(report,ensure_ascii=False,indent=1),encoding='utf-8')
  checks=[r for rows in report['phases'].values() for r in rows.values()]
  print(len(checks),'frames,',sum(c['text_boxes'] for c in checks),'sampled boxes')
  assert not any(r['under'] for r in checks)
