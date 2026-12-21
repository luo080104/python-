from render import *
import time,json
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
 for w,h in [(390,844),(1440,900)]:
  p=prep(b,w,h)
  p.goto('https://offline.test/#home');finish(p)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.locator('#query-form input').fill('keep this draft')
  p.locator('.try-tour').click()
  start=time.monotonic()
  sequence=[]
  while time.monotonic()-start<39:
   elapsed=round(time.monotonic()-start,2)
   data=p.evaluate('''()=>[document.body.dataset.view,document.querySelector('#narrator').innerText,!!document.querySelector('#tour').hidden, localStorage.length, scrollY,document.querySelectorAll('.star-card.arrived').length]''')
   if not sequence or data[:2]!=sequence[-1][1][:2] or data[2]:
    sequence.append((elapsed,data))
    print(w,sequence[-1],flush=True)
    if data[2]:break
   p.wait_for_timeout(100)
  assert not errors,errors
  s=list(dict.fromkeys([d[1][0] for d in sequence]))
  assert s==['home','results','verify','rank','atlas','room'],s
  assert all(d[1][3]==0 for d in sequence)
  assert p.locator('#tour').is_hidden() and p.locator('#query-form input').input_value()=='keep this draft'
  (root/'qa'/f'tour-{w}.json').write_text(json.dumps(sequence,ensure_ascii=False,indent=1))
  p.close()
 b.close()
