"""Exercise the split static build (fonts, image decodes, video ranges and routes).
All browser requests go to an in-memory .test origin. This is not a hosted-site test.
"""
import hashlib, json, re
from render import root, sync_playwright

base=root/'build/site'
types={'.woff2':'font/woff2','.webp':'image/webp','.mp4':'video/mp4','.html':'text/html;charset=utf-8'}
files={str(p.relative_to(base)):p for p in base.rglob('*') if p.is_file()}

def run(browser,w,h,prefix):
 small=w<500
 ctx=browser.new_context(viewport=dict(width=w,height=h),has_touch=small,is_mobile=small,
   device_scale_factor=2 if small else 1,locale='zh-CN',offline=True,
   reduced_motion='reduce' if small else 'no-preference',service_workers='block')
 p=ctx.new_page()
 p.set_default_timeout(9500)
 origin='https://static.test/'+prefix
 requested=set()
 failures=[];ranges=[]
 def asset(route):
  url=route.request.url.split('#')[0]
  key=(url[len(origin):] or 'index.html') if url.startswith(origin) else None
  if not key or key not in files:
   failures.append('outside manifest')
   return route.abort()
  requested.add(key)
  f=files[key]
  kind=types[f.suffix]
  block=route.request.headers.get('range')
  if block and f.suffix=='.mp4':
   data=f.read_bytes()
   match=re.fullmatch(r'bytes=(\d+)-(\d*)',block)
   assert match,block
   lo=int(match[1]);hi=min(len(data)-1,int(match[2] or len(data)-1))
   assert 0<=lo<=hi
   ranges.append([lo,hi])
   return route.fulfill(status=206,headers={'Accept-Ranges':'bytes','Content-Range':f'bytes {lo}-{hi}/{len(data)}'},
                        content_type=kind,body=data[lo:hi+1])
  route.fulfill(content_type=kind,path=str(f))
 ctx.route('**/*',asset)
 p.on('pageerror',lambda e:failures.append(str(e)))
 p.on('console',lambda e:failures.append(e.text[:160]) if e.type=='error' else None)
 p.goto(origin+'#home')
 p.wait_for_selector('.machine')
 fonts=p.evaluate("""async()=>{await document.fonts.ready;return [...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family)}""")
 assert set(fonts)=={'Wushan','WushanSans'},fonts
 p.locator('#query-form input').fill('华工合唱团多少人参演？')
 if small:p.locator('.key').tap()
 else:p.locator('#query-form input').press('Enter')
 p.wait_for_selector('.result')
 assert p.locator('.match-reading b').inner_text()=='2'
 assert '43 young singers' in p.locator('.quote').first.inner_text()
 p.locator('.result [data-action=verify]').first.click()
 p.wait_for_selector('.verified')
 assert '逐字一致' in p.locator('.verified').inner_text()
 p.locator('.checking [data-page=audit]').click()
 p.wait_for_selector('.slime')
 p.locator('[data-action=inspect]').click()
 p.wait_for_function("""()=>{let v=document.querySelector('.slime video');return v.readyState>=2&&v.videoWidth>0&&v.currentTime>.05}""")
 assert '412' in p.locator('.audit-status').inner_text()
 p.goto(origin+'#atlas')
 p.wait_for_selector('.node')
 p.locator('.node[data-key="国际合作"]').click()
 p.wait_for_function("document.querySelectorAll('.star-card.arrived:enabled').length===5")
 p.goto(origin+'#room')
 p.wait_for_selector('.by-lake.live-water')
 p.locator('[data-place=bridge]').click()
 p.wait_for_selector('.by-bridge.live-water')
 assert p.locator('.room-head button').all_inner_texts()==['双篇对读','校区报道']
 p.wait_for_function("!document.querySelector('.scene-leaving')")
 assert p.locator('.by-bridge .academy').evaluate("img=>img.naturalWidth>300&&img.src.endsWith('art/bridge.webp')")
 # Include optional backgrounds only used by some variants of the layout.
 seen=sorted(requested)
 images=[k for k in files if k.endswith('.webp')]
 sizes=p.evaluate("""names=>Promise.all(names.map(async name=>{
    const bitmap=new Image();bitmap.src=name;await bitmap.decode();
    return [bitmap.naturalWidth,bitmap.naturalHeight];
 }))""",images)
 assert all(min(pair)>0 for pair in sizes)
 assert requested==set(files),set(files)-requested
 assert not failures,failures
 print(w,h,len(seen),'requested in flow,',len(requested),'checked,',len(ranges),'media ranges')
 ctx.close()
 return dict(browser=browser.version,base_path='/'+prefix,loaded_in_flow=seen,
   loaded_fonts=fonts,decoded_images=dict(zip(images,sizes)),video_ranges=ranges,
   checks=['choir x2','43 young singers','verification','audit 412','slime playback frame','atlas 5 cards','lake and bridge'],
   outside_or_script_errors=failures)

if __name__=='__main__':
 assert len(files)==16
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  data={'index_sha256':hashlib.sha256(files['index.html'].read_bytes()).hexdigest(),
   '1440x900':run(browser,1440,900,''),'390x844':run(browser,390,844,'insight/')}
  browser.close()
 (root/'qa/static_bundle.json').write_text(json.dumps(data,indent=1,ensure_ascii=False))
