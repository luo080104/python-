"""Record the two standalone deliverables on the same 30 fps timeline.
A single caption appears below the two crops. Page state is driven by its own
walkthrough. No live website or server is involved in making this film.
"""
import sys,time,subprocess,re,json
from pathlib import Path
from playwright.sync_api import sync_playwright
from render import file,root
release=root/'release'
qa=root/'qa'
FPS=30
board="""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<style>
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(ellipse at 39% -10%,#214138,#0c211d 48%,#081512);color:#e8dfc3;font-family:"Noto Sans CJK SC",sans-serif;display:grid;grid-template-columns:1440px 390px;grid-template-rows:84px 844px 152px;height:1080px;column-gap:30px;padding-inline:30px}
iframe{display:block;border:none;width:100%;height:844px;border-radius:19px}
article{height:844px;box-shadow:0 0 0 1.3px #eed6a35c,0 1px 1px #ffffff22,0 19px 38px #04100a66;border-radius:19px;overflow:hidden}
header,aside{display:flex;align-items:center;gap:24px;color:#eac98b;font-size:20px;font-weight:500;letter-spacing:.09em;padding-inline:8px}
header span,aside span{display:flex;align-items:center;gap:16px;color:#d1e0d4;font-size:18px}
header i,aside i{height:1px;background:#cab4784d;flex:1}
header strong{font:700 29px Georgia,"Times New Roman";letter-spacing:-.02em}
header b{height:20px;width:1px;background:#ceb17959}
small{font:16px monospace;color:#a4bbad;letter-spacing:0}
footer{display:flex;align-items:center;justify-content:space-between;grid-column:1/-1;gap:35px;position:relative;padding-inline:19px}
#scene{display:flex;align-items:center;gap:17px;width:285px;font-size:22px;color:#e6c689;font-weight:500;letter-spacing:.05em}
#timer{font:18px monospace;width:285px;color:#a0b5a5;text-align:right}
#sub{font-size:31px;color:#fff5de;font-weight:500;letter-spacing:.06em}
section{position:absolute;inset:auto 21px 22px;height:3px;border-radius:5px;background:#254237}
section i{display:block;transform-origin:left;background:linear-gradient(90deg,#c08649,#ffda91);height:100%}
</style></head>
<body><header><strong>SCUT Insight</strong><b></b>华南理工大学 · 英文新闻<i></i><span>桌面端<small>1440 × 844</small></span></header>
<aside><i></i><span>手机端<small>390 × 844</small></span></aside>
<article><iframe src="/desktop#home"></iframe></article><article><iframe src="/mobile#home"></iframe></article>
<footer><div id="scene"></div><div id="sub"></div><div id="timer"></div><section><i></i></section></footer></body></html>"""
# Pause document animations, progressively sample the real application clock and
# requestAnimationFrame callbacks. This prevents encoding speed affecting movement.
clock="""()=>{
 let t=0;
 const frames=Array.from(document.querySelectorAll("iframe")).map(f=>f.contentWindow);
 const drivers=frames.map(win=>{
  const doc=win.document;
  let count=0,last=-1;
  const requests=new Map(),effects=new WeakMap();
  const style=doc.createElement('style');style.textContent='#tour{display:none!important}';doc.head.append(style);
  win.requestAnimationFrame=f=>{const id=++count;requests.set(id,f);return id;};
  win.cancelAnimationFrame=id=>requests.delete(id);
  Object.defineProperty(win.performance,'now',{value:()=>t});
  doc.querySelector('.try-tour').click();
  function sync(){
   doc.body.offsetWidth;
   for(const a of doc.getAnimations()){
    if(!effects.has(a)){
     a.pause();effects.set(a,t);
    }
    const end=a.effect?.getComputedTiming().endTime??Infinity;
    const age=t-effects.get(a);
    // Finish, rather than merely seeking a paused effect to the end.
    // WAAPI completion handlers remove the carried plate and bookmark.
    if(age>=end){if(a.playState!=='finished')a.finish();}
    else a.currentTime=age;
   }
   doc.body.offsetWidth;
  }
  sync();
  return ()=>{
   sync();
   const q=[...requests.keys()];
   for(const id of q){const cb=requests.get(id);if(cb){requests.delete(id);cb(t);}}
   sync();
   const key=doc.body.dataset.view,guide=doc.querySelector('#narrator').innerText;
   return [key,guide,win.scrollY,doc.querySelectorAll('.star-card.arrived').length];
  }
 });
 window.tick=async at=>{
  let poses;
  do{
   t=Math.min(t+1000/30,at);poses=drivers.map(step=>step());await Promise.resolve();
  }while(at>t+.0001);
  const [[key,guide]]=poses;
  if(t>4650&&frames.some(win=>win.document.querySelector('.spent-brass')))throw Error('plate not removed');
  const scenes={home:'黄铜检索台',results:'英文原句',verify:'原文核对',rank:'比较排名',atlas:'按主题找',room:'书院阅览室'};
  document.querySelector('#scene').textContent=scenes[key];
  document.querySelector('#sub').textContent=guide;
  document.querySelector('section i').style.transform='scaleX('+t/26850+')';
  document.querySelector('#timer').textContent='00:'+String(Math.floor(t/1000)).padStart(2,'0')+'  /  00:27';
  return poses;
 };
}"""
def start(b,errors):
 pg=b.new_page(viewport=dict(width=1920,height=1080),device_scale_factor=1,locale='zh-CN')
 def serve(r):
  u=r.request.url.split('#')[0]
  if u=='https://film.test/':r.fulfill(body=board,content_type='text/html;charset=utf-8')
  elif u in ('https://film.test/desktop','https://film.test/mobile'):r.fulfill(path=str(file),content_type='text/html;charset=utf-8')
  else:raise AssertionError(u)
 pg.route('**/*',serve)
 pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.goto('https://film.test/')
 pg.evaluate("""async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('iframe')].map(f=>f.contentDocument.fonts.ready))}""")
 assert len(pg.frames)==3
 pg.wait_for_timeout(800)
 pg.evaluate(clock)
 return pg
def encoder(fp,fps=30):
 return subprocess.Popen(['ffmpeg','-loglevel','error','-nostdin','-y','-framerate',str(fps),'-f','image2pipe','-vcodec','mjpeg','-i','pipe:0','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-vcodec','libx264','-crf','16','-preset','fast','-threads','3','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart','-an',str(fp)],stdin=subprocess.PIPE)
def run(quick=False):
 errors=[]
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  pg=start(b,errors)
  start_time=time.monotonic()
  samples=[1200,2170,2710,4270,5420,6130,7200,8400,9750,11900,14780,15850,16690,17300,18000,19500,20300,21420,24430]
  samples=[1200,2170,2410,2700,3190,3610,4010,4230,4340,4470,4820]+[t+1000 for t in samples if t>3100]
  times=samples if quick else [min(26880,round(n*1000/FPS,3)) for n in range(27*FPS)]
  if not quick:movie=encoder(release/'SCUT-Fusion.mp4')
  for n,t in enumerate(times):
   data=pg.evaluate('t=>tick(t)',t)
   assert data[0][:2]==data[1][:2],data
   assert not errors,errors
   frame=pg.screenshot(type='jpeg',quality=96)
   if quick:
    (qa/('frame-%05d.jpg'%t)).write_bytes(frame)
    if t in (2170,25430):(release/('SCUT-Home.jpg' if t==2170 else 'SCUT-GZIC.jpg')).write_bytes(frame)
   else:
    movie.stdin.write(frame)
   if quick or not n%60:print(n,t,data[0][:2],data[0][2:],data[1][2:],round(time.monotonic()-start_time,2),flush=True)
  if not quick:
   movie.stdin.close();assert movie.wait()==0
  b.close()
if __name__=='__main__':run('--sample' in sys.argv)
