"""Test the complete HTML in an offline Chromium profile on the memory-only .test origin.
For systems where opening a local HTML file is allowed, --file tests the file scheme.
"""
from render import file,root,sync_playwright
import json,hashlib,sys
def run(browser):
 context=browser.new_context(viewport={'width':1280,'height':820},locale='zh-CN',accept_downloads=True,
  reduced_motion='reduce',offline=True)
 p=context.new_page();p.set_default_timeout(9000)
 errors=[];outside=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 direct='--file' in sys.argv
 home=file.resolve().as_uri() if direct else 'https://offline.test/'
 if not direct:
  p.route('**/*',lambda r:r.fulfill(path=str(file),content_type='text/html;charset=utf-8') if r.request.url.split('#')[0]==home else r.abort())
 p.on('request',lambda r:outside.append(r.url[:80]) if r.url.startswith(('http:','https:')) and r.url.split('#')[0]!=home else None)
 p.goto(home,wait_until='load')
 assert p.evaluate("location.protocol")==('file:' if direct else 'https:')
 p.wait_for_selector('.machine')
 p.locator('#query-form input').fill('华工合唱团多少人参演？')
 p.locator('#query-form input').press('Enter')
 p.wait_for_selector('.result')
 hits=p.locator('.match-reading b').inner_text()
 assert hits=='2'
 p.locator('.expand').first.click()
 text=p.locator('.quote').first.inner_text()
 assert '43 young singers' in text
 p.locator('.save').first.click()
 p.locator('.shelf-link').click()
 p.wait_for_selector('.note')
 p.reload();p.wait_for_selector('.note')
 with p.expect_download() as event:p.locator('[data-action=json]').click()
 q=json.loads(event.value.path().read_text())
 assert len(q['quotes'])==1 and '43 young singers' in q['quotes'][0]['text']
 p.locator('.note [data-action=verify]').click()
 assert '逐字一致' in p.locator('.verified').inner_text()
 p.locator('.checking [data-page=audit]').click()
 p.locator('[data-action=inspect]').click()
 p.wait_for_function("document.querySelector('.slime video').currentTime>14")
 assert p.evaluate("document.querySelector('.slime video').readyState")>=1
 assert '412' in p.locator('.audit-status').inner_text()
 p.locator('.navigation [data-page=room]').click()
 p.locator('[data-place=bridge]').click()
 p.wait_for_selector('.by-bridge.live-water')
 assert not outside and not errors,(outside,errors)
 record=dict(transport='file' if direct else 'isolated in-memory HTTPS response',sha256=hashlib.sha256(file.read_bytes()).hexdigest(),browser=browser.version,
  external_requests=outside,errors=errors,hits=int(hits),selected='43 young singers',persistence_after_reload=True,
  export_one_exact_quote=True,source_match=True,source_passages=412,slime_media_loaded=True,bridge_water=True)
 print(record)
 (root/'qa'/('portable-file.json' if direct else 'portable.json')).write_text(json.dumps(record,indent=1))
 context.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  run(b)
  b.close()
