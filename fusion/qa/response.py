"""Median dispatch-to-results latency observed in the DOM, without polling.
Pass --baseline old.html to measure a locally archived, standalone edition.
"""
import json,argparse,statistics,hashlib
import render
from render import root,sync_playwright,prep,finish
from pathlib import Path
probe="""async action=>{
 const one=s=>document.querySelector(s);
 const input=one('#query-form input');
 const repeat=action==='repeat';
 input.value=repeat?'国际合作':'国际校区';
 const before=one('.result');
 if(action==='enter'||repeat)input.focus();
 else input.blur();
 let origin=performance.now();
 return new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{watch.disconnect();reject(Error(action+' timeout'))},4800);
  const watch=new MutationObserver(()=>{
   const row=one('.result');
   if(document.body.dataset.view!=='results'||row===before||!row)return;
   const elapsed=performance.now()-origin;
   watch.disconnect();clearTimeout(timeout);
   resolve({milliseconds:Math.round(elapsed*10)/10,results:one('.match-reading b')?.textContent,query:one('#query-form input').value});
  });
  watch.observe(document.body,{childList:true,subtree:true});
  origin=performance.now();
  if(action==='enter'||repeat)input.form.requestSubmit();
  else if(action==='example')one('.example[data-q="国际校区"]').click();
  else if(action==='dial')one('.key').click();
  else one('#query-form .plunger').click();
 });
}"""
def suite(browser,w,h,count):
 p=prep(browser,w,h,2 if w<=480 else 1);errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 points={a:[] for a in ('enter','button','example','repeat','dial')}
 for n in range(count):
  for action in ('button','enter','example','dial'):
   if n>0 and action=='dial':continue
   p.goto('https://offline.test/#home')
   p.wait_for_selector('body[data-view=home]')
   finish(p)
   result=p.evaluate(probe,action)
   assert result['query']=='国际校区' and result['results']=='9',result
   points[action].append(result['milliseconds'])
   if action=='enter':
    p.wait_for_timeout(540)
    mid=p.evaluate(probe,'repeat')
    assert mid['query']=='国际合作' and mid['results']!='9',mid
    points['repeat'].append(mid['milliseconds'])
 assert not errors,errors
 p.close()
 medians={a:round(statistics.median(v),1) for a,v in points.items()}
 print(w,h,medians,flush=True)
 return dict(samples_ms=points,median_ms=medians)
if __name__=='__main__':
 cli=argparse.ArgumentParser();cli.add_argument('--baseline',type=Path);cli.add_argument('--runs',type=int,default=3)
 arg=cli.parse_args()
 report={}
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
  artifact=render.file
  for parent,f in [('previous',arg.baseline),('current',artifact)]:
   if not f:continue
   print(parent,flush=True)
   render.file=f.resolve()
   report[parent]={'html_sha256':hashlib.sha256(f.read_bytes()).hexdigest()}
   for w,h in [(1440,900),(390,844)]:
    report[parent][f'{w}x{h}']=suite(b,w,h,arg.runs)
  b.close()
 (root/'qa/response.json').write_text(json.dumps(report,indent=1))
