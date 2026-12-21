"""A short close-up of the dial, lens and GZIC reflection in the portable UI.
Time is sampled before screenshots, independently of video encoding speed.
"""
from cinema import sync_playwright,file,qa,release,subprocess,encoder
import sys
layout="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{background:#0f211c;overflow:hidden;width:1120px;height:500px;padding:12px;margin:0;display:grid;grid-template-columns:692px 392px;grid-template-rows:155px 309px;gap:12px}
section{border-radius:17px;overflow:hidden;isolation:isolate;position:relative;box-shadow:0 0 0 1.2px #eed18c61,0 5px 15px #0917116b}
section:first-child{grid-row:1/3}
iframe{width:1440px;height:900px;border:0;position:absolute;left:-622px;top:-106px;display:block;transform-origin:0 0}
section:first-child iframe{left:-604px;top:-97px;transform:scale(.972)}
#detail{left:-939px;top:-706px}
#pond{width:390px;height:844px;left:-18px;top:-294px;transform:scale(1.105)}
</style>
<section><iframe src="/switch#home"></iframe></section><section><iframe id="detail" src="/glass#home"></iframe></section><section><iframe id="pond" src="/water#room"></iframe></section></html>"""
driver="""(()=>{
 if(window===window.top)return;
 const requests=new Map(),timers=new Map(),timeline=new WeakMap();
 let now=0,idx=1;
 Object.defineProperty(performance,'now',{value:()=>now});
 window.requestAnimationFrame=cb=>{requests.set(++idx,cb);return idx};
 window.cancelAnimationFrame=id=>requests.delete(id);
 window.setTimeout=(cb,d,...argv)=>{timers.set(++idx,{cb,at:now+d,argv});return idx};
 window.clearTimeout=id=>timers.delete(id);
 function animate(){
  document.body.offsetWidth;
  for(const a of document.getAnimations()){
   if(!timeline.has(a)){
    // A camera change transfers an animation's currentTime to the
    // incoming scene. Do not seek that animation back to sunrise zero.
    const carried=now>0&&a.animationName&&a.effect?.target?.closest?.('.campus')
      ? (a.currentTime||0) : 0;
    a.pause();timeline.set(a,now-carried);
   }
   const age=now-timeline.get(a),end=a.effect?.getComputedTiming().endTime??Infinity;
   if(age>=end){if(a.playState!=='finished')a.finish();}
   else a.currentTime=age;
  }
 }
 function gesture(selector,type,x,y){
   const e=document.querySelector(selector);
   const r=e.getBoundingClientRect();
   e.dispatchEvent(new PointerEvent(type,{pointerId:2,pointerType:'mouse',isPrimary:true,button:0,
     clientX:r.left+r.width*x,clientY:r.top+r.height*y,bubbles:true}));
 }
 let index=0;
 const path=location.pathname,actions=path==='/switch'?[
 [1830,()=>gesture('.machine','pointermove',.62,.36)],
 [2290,()=>gesture('.key','pointerenter',.32,.2)],
 [2880,()=>gesture('.key','pointerdown',.34,.279)],
 [3370,()=>{gesture('.key','pointerup',.34,.279);document.querySelector('.key').click()}]
 ]:path==='/glass'?[
 [1790,()=>{gesture('.proof-tile','pointerenter',.54,.33);gesture('.proof-tile','pointermove',.54,.33)}],
 [2880,()=>gesture('.proof-tile','pointermove',.94,.72)],
 [3440,()=>gesture('.proof-tile','pointerleave',.97,.75)]
 ]:[
 [2360,()=>gesture('.reflections','pointerdown',.58,.28)]
 ];
 window.frameAt=t=>{
  // The close-up holds just before the automatic page turn to keep the
  // reading in view. The uncut dual-screen movie includes the entire turn.
  if(path==='/switch')t=Math.min(t+1250,5247);
  if(path==='/glass')t+=1250;
  while(true){
   now=Math.min(t,now+1000/30);
   animate();
   while(index<actions.length&&actions[index][0]<=now){actions[index++][1]();}
   for(const [id,data] of [...timers.entries()]){
    if(data.at<=now){timers.delete(id);data.cb(...data.argv);}
   }
   for(const [id,cb] of [...requests.entries()]){
    if(requests.delete(id))cb(now);
   }
   animate();
   if(now>=t-.0001)break;
  }
  return [path,document.body.dataset.view,document.querySelector('.dial-reading')?.textContent];
 };
})();"""
def film(check=False):
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  p=b.new_page(viewport=dict(width=1120,height=500),locale='zh-CN',device_scale_factor=1)
  problems=[]
  def fetch(r):
   u=r.request.url.split('#')[0]
   if u=='https://detail.test/':r.fulfill(body=layout,content_type='text/html;charset=utf-8')
   elif u in ('https://detail.test/water','https://detail.test/glass','https://detail.test/switch'):r.fulfill(path=str(file),content_type='text/html;charset=utf-8')
   else:problems.append(u);r.abort()
  p.route('**/*',fetch)
  p.add_init_script(driver);p.on('pageerror',lambda e:problems.append(str(e)))
  p.goto("https://detail.test/")
  p.evaluate("async()=>Promise.all([...document.querySelectorAll('iframe')].map(f=>f.contentDocument.fonts.ready)).then(()=>true)")
  p.wait_for_timeout(360)
  update="""t=>Array.from(document.querySelectorAll('iframe'),f=>f.contentWindow.frameAt(t))"""
  samples=[0,900,1720,2320,3110,3500,4060,4770] if check else [n*1000/30 for n in range(147)]
  if not check:movie=encoder(release/'SCUT-Details.mp4')
  for n,t in enumerate(samples):
   data=p.evaluate(update,t)
   assert not problems,problems
   assert [s[1] for s in data]==['home','home','room'],data
   buf=p.screenshot(type='jpeg',quality=97)
   if check:(qa/('detail-'+str(t)+'.jpg')).write_bytes(buf)
   else:movie.stdin.write(buf)
   if check or n%30==0:print(n,t,data,flush=True)
  assert data[0][2]=='2 篇相关报道'
  if not check:movie.stdin.close();assert movie.wait()==0
  b.close()
if __name__=='__main__':film('--sample' in sys.argv)
