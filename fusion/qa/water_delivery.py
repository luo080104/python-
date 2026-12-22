"""Exercise the actual split release offline at #results, including rotation.
The optional tar file is read in memory; it is never unpacked to disk.
"""
from static_bundle import files,types,sync_playwright,root
from waterlight import capture
import argparse,json,hashlib,tarfile
from pathlib import Path

def digest(data):return hashlib.sha256(data).hexdigest()
def inputs(archive):
 expected={name:path.read_bytes() for name,path in files.items()}
 if archive is None:return expected
 with tarfile.open(archive) as tar:
  members=[m for m in tar.getmembers() if m.isfile()]
  assert len(members)==1+len(expected)
  assert {m.name for m in members}=={'.openai/hosting.json',*('dist/'+k for k in expected)}
  manifest=json.load(tar.extractfile('.openai/hosting.json'))
  assert manifest['static']['directory']=='dist'
  actual={name:tar.extractfile('dist/'+name).read() for name in expected}
  assert actual==expected
  return actual

def check(browser,content,w,h,steps,touch):
 p=browser.new_page(viewport=dict(width=w,height=h),device_scale_factor=2 if touch else 1,
  locale='zh-CN',is_mobile=touch,has_touch=touch,reduced_motion='no-preference',
  offline=True,service_workers='block')
 p.set_default_timeout(10000)
 p.add_init_script(capture)
 origin='https://delivered.test/'
 failures=[]
 p.on('pageerror',lambda e:failures.append(str(e)))
 def route(r):
  url=r.request.url.split('#')[0]
  name=(url[len(origin):] or 'index.html') if url.startswith(origin) else None
  if name not in content:failures.append('unexpected request');return r.abort()
  return r.fulfill(body=content[name],content_type=types[Path(name).suffix])
 p.route('**/*',route)
 p.goto(origin+'#results',wait_until='load')
 p.wait_for_selector('.match-reading')
 p.evaluate('document.fonts.ready.then(()=>true)')
 def wait(ms=315):p.wait_for_timeout(ms)
 def rendering(selector):
  p.wait_for_function('s=>stamp(s)!==0',arg=selector)
  value=p.evaluate('s=>stamp(s)',selector)
  p.wait_for_function('a=>stamp(a.s)!==a.v',arg=dict(s=selector,v=value))
 def frozen(selectors):
  wait()
  a=p.evaluate('args=>args.map(s=>stamp(s))',selectors)
  wait(435)
  assert all(a) and a==p.evaluate('args=>args.map(s=>stamp(s))',selectors)
 def operate(selector):
  control=p.locator(selector).first
  if touch:control.tap()
  else:control.click()
 def check_view(x,y,quiet):
  assert p.evaluate('[innerWidth,innerHeight]')==[x,y]
  assert p.locator('.match-reading b').inner_text()=='2'
  assert '43 young singers' in p.locator('.quote').first.inner_text()
  assert p.locator('.bank-light').is_visible()==(x>960)
  assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
  if quiet:frozen(['#backwater']+(['.bank-light'] if x>960 else []))
  else:
   rendering('#backwater')
   if x>960:rendering('.bank-light')
  if x<=960:
   p.wait_for_selector('.filter-toggle')
   a=p.evaluate('stats.bank');wait(285)
   assert p.evaluate('stats.bank')==a
  return {'viewport':[x,y],'still':quiet,'engraving':x>960}
 rows=[check_view(w,h,False)]
 for x,y in steps:
  p.set_viewport_size(dict(width=x,height=y));wait()
  rows.append(check_view(x,y,False))
 operate('.footer [data-action=motion]')
 p.wait_for_selector('body.quiet-motion')
 p.reload(wait_until='load')
 p.wait_for_selector('body.quiet-motion')
 rows.append(check_view(x,y,True))
 for x,y in (steps[0],(w,h)):
  p.set_viewport_size(dict(width=x,height=y));wait()
  rows.append(check_view(x,y,True))
 operate('.footer [data-action=motion]')
 p.wait_for_function("!document.body.classList.contains('quiet-motion')")
 p.evaluate("scrollTo({top:0,behavior:'instant'})")
 wait()
 rows.append(check_view(w,h,False))
 # Running the history cycle repeatedly must not append duplicate canvases.
 for _ in range(3):
  operate('.brand');p.wait_for_selector('.machine')
  rendering('.tidelines')
  p.locator('#query-form input').press('Enter')
  p.wait_for_selector('.quote')
  assert p.locator('#backwater').count()==p.locator('.bank-light').count()==1
  assert p.locator('.tidelines').count()==0
  assert p.locator('.match-reading b').inner_text()=='2'
  rendering('#backwater')
  if w>960:rendering('.bank-light')
 assert not failures,failures
 print(w,'×',h,len(rows),'states and 3 return searches ok',flush=True)
 p.close()
 return dict(steps=rows,errors=failures,return_searches=3)
if __name__=='__main__':
 args=argparse.ArgumentParser()
 args.add_argument('--archive',type=Path)
 archive=args.parse_args().archive
 assets=inputs(archive)
 record={'archive_sha256':digest(archive.read_bytes()) if archive else None,
    'entries':{k:digest(v) for k,v in sorted(assets.items())}}
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  record['checks']={str(w):check(b,assets,w,h,steps,touch) for w,h,steps,touch in [
   (1440,900,[(960,850),(961,850),(1440,900)],False),
   (390,844,[(844,390),(390,844)],True),
   (1024,768,[(768,1024),(1024,768)],True)]}
  b.close()
 (root/'qa/water-delivery.json').write_text(json.dumps(record,indent=1),encoding='utf-8')
