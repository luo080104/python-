"""Estimate JavaScript work for the lake.paint call in two local builds.
Inject two timestamp reads in the in-memory copy, never in release output.
The numbers include the browser's canvas API calls, not later compositing.
"""
from render import root,file,finish,sync_playwright
from pathlib import Path
import argparse,statistics,hashlib,json
call='lake?.paint(now,still,px,py,frame,onscreen);'
measured='{const start=performance.now();'+call+'window.lakeTimes?.push(performance.now()-start);}'
capture="""async scene=>{
 const origin=performance.now();
 window.lakeTimes=[];
 const end=await new Promise(resolve=>{
  if(scene==='press')document.querySelector('.key').click();
  function sample(t){
   const done=scene==='press'?document.body.dataset.view==='results':t-origin>=2450;
   if(done||t-origin>6500)resolve(t);
   else requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
 });
 const times=window.lakeTimes;
 delete window.lakeTimes;
 return {ms:end-origin,times,view:document.body.dataset.view};
}"""
def run(browser,source,w,h):
 html=source.read_text(encoding='utf-8')
 assert html.count(call)==1
 html=html.replace(call,measured)
 p=browser.new_page(viewport=dict(width=w,height=h),device_scale_factor=2 if w<500 else 1,
   locale='zh-CN',has_touch=w<500,is_mobile=w<500,offline=True,reduced_motion='no-preference')
 errors=[]
 p.route('**/*',lambda r:r.fulfill(body=html,content_type='text/html;charset=utf-8') if r.request.url=='https://timed.test/' else r.abort())
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto('https://timed.test/');finish(p)
 out={}
 for scene in ['home','press','results']:
  p.wait_for_timeout(390)
  sample=p.evaluate(capture,scene)
  times=sample['times'];ms=sample['ms']
  assert len(times)>5 and sample['view']==('home' if scene=='home' else 'results') and not errors
  row=dict(elapsed_ms=round(ms,2),calls=len(times),ms_per_second=round(1000*sum(times)/ms,2),
    mean_ms=round(statistics.mean(times),3),p95_ms=round(statistics.quantiles(times,n=100,method='inclusive')[94],2),
    samples_ms=[round(t,2) for t in times])
  out[scene]=row
  print(w,scene,row['ms_per_second'],'ms/s',row['mean_ms'],'ms/call',flush=True)
 assert p.locator('.match-reading b').inner_text()=='2'
 p.close()
 return out
if __name__=='__main__':
 parser=argparse.ArgumentParser()
 parser.add_argument('--baseline',type=Path)
 old=parser.parse_args().baseline
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  report={'browser':b.version,'method':'Elapsed JS time surrounding lake.paint in an instrumented in-memory copy, one pass per cell'}
  for label,path in [('previous',old),('current',file)]:
   if not path:continue
   print(label,flush=True)
   report[label]={'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
   for w,h in [(1440,900),(390,844)]:
    report[label][str(w)]=run(b,path,w,h)
  b.close()
 (root/'qa/water-cost.json').write_text(json.dumps(report,indent=1),encoding='utf-8')
