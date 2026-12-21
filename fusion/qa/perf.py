"""Frame cadence in the local Chromium harness. Not a hardware benchmark."""
from render import *
import statistics,json
measurements=[]
def sample(b,w,h,dpr):
 p=prep(b,w,h,dpr)
 p.add_init_script('''const frames=[];let ft=0;function sample(t){if(ft)frames.push(t-ft);ft=t;requestAnimationFrame(sample)}requestAnimationFrame(sample);window.fps=()=>frames.splice(0);''')
 p.goto('https://offline.test/#home')
 finish(p);p.evaluate('fps()')
 p.wait_for_timeout(2500)
 def report(s):
  a=p.evaluate('fps()')
  assert len(a)>=2
  measurements.append(dict(width=w,height=h,dpr=dpr,scene=s,callbacks=len(a),rate=round(len(a)*1000/sum(a),1),
   p50_ms=round(statistics.median(a),2),p95_ms=round(statistics.quantiles(a,n=100)[94],2),max_ms=round(max(a),2)))
  print(w,h,dpr,s,round(len(a)*1000/sum(a),1),'samples',len(a),'p50/95, peak ms',*[round(m,2) for m in (statistics.median(a),statistics.quantiles(a,n=100)[94],max(a))],flush=True)
 report('idle')
 p.evaluate('document.querySelector(".key").click()')
 p.wait_for_selector('body[data-view="results"]')
 report('press')
 p.wait_for_timeout(1700);report('list')
 p.close()
with sync_playwright() as play:
 b=play.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
 for w,h,d in [(1440,900,1),(390,844,2)]:sample(b,w,h,d)
 b.close()
 (root/"qa/perf.json").write_text(json.dumps(measurements,indent=1))
