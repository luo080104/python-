"""Render local, standalone motion deliverables. No servers or internet."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1]
file=root/'release/SCUT-Insight-Fusion.html'
def prep(b,w=1440,h=900,dpr=1,reduce=False):
 p=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=dpr,has_touch=w<=760,is_mobile=w<=760,locale='zh-CN',reduced_motion='reduce' if reduce else 'no-preference')
 p.set_default_timeout(5000)
 def on_req(route):
  if route.request.url.split('#')[0]=='https://offline.test/':route.fulfill(path=str(file),content_type='text/html;charset=utf-8')
  else:print('request blocked',route.request.url[:60]);route.abort()
 p.route('**/*',on_req)
 p.on('pageerror',lambda e:print('JS error',str(e)[:220],flush=True))
 p.on('console',lambda m:print('Error',m.text[:195],flush=True) if m.type=='error' else None)
 return p
def finish(pg):
 pg.evaluate("""async()=>{await document.fonts.ready; [...document.getAnimations()].forEach(anim=>{if(Number.isFinite(anim.effect.getComputedTiming().endTime)&&anim.playState!=='finished')anim.finish()})}""")
 pg.wait_for_timeout(140)
def capture(pg,name,full=False):
 pg.screenshot(path=str(root/'qa'/f'{name}.jpg'),quality=95,full_page=full)
def status(pg):
 return pg.evaluate("""()=>[document.body.dataset.view, document.documentElement.scrollWidth,document.documentElement.scrollHeight,...[...document.querySelectorAll('button,a,h1,h2,input,strong,select')].filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+4).slice(0,10).map(el=>el.className||el.tagName)]""")
if __name__=='__main__':
 with sync_playwright() as play:
  b=play.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
  for case in sys.argv[1:]:
   w,h,route,*ops=case.replace('optic-meter','optic_meter').split('-')
   ops=[op.replace('_','-') for op in ops]
   pg=prep(b,int(w),int(h))
   pg.goto('https://offline.test/#'+route)
   try:
    finish(pg)
    for op in ops:
     if op=='search':pg.locator('#query-form input').press('Enter');pg.wait_for_selector('.result')
     elif op=='hold':pg.wait_for_timeout(2450)
     elif op=='lower':pg.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
     elif op=='all':continue
     else:pg.locator(f'[data-action="{op}"]').first.click()
     finish(pg)
    capture(pg,case,'all' in ops);print(case,status(pg),flush=True)
   except Exception as e:print('Fail',case,str(e)[:256]);capture(pg,case)
   pg.close()
  b.close()
