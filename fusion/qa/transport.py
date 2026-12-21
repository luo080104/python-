"""Ensure guided motion can be paused, resumed and exited without lasting data changes."""
from render import prep, sync_playwright, root
import json
freeze="""()=>{
 const tour=document.querySelector('#tour');
 const view=document.body.dataset.view;
 const take=s=>document.querySelector(s);
 const piece=take('.starlight')&&take('.chosen')?getComputedStyle(take('.space-view')).transform:'';
 const film=take('.timebar i').style.transform;
 const rail=[...tour.querySelectorAll('button')].every(e=>{
  const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight&&document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest("button")===e;
 });
 const canvas=take('.lathe,.proof-lens,.waterline');
 // Twenty uniformly sampled cells are sufficient to detect changes in the disc.
 let trace=0;
 if(canvas?.width){
  const ctx=canvas.getContext('2d');
  for(let i=1;i<21;i++)
   trace+=ctx.getImageData(canvas.width*(.12+.032*i),canvas.height*(.26+.02*i),1,1).data[0]*i;
 }
 return {view,film,rail,piece,trace,held:tour.classList.contains('film-held')};
}"""
def run(browser,w,h):
 p=prep(browser,w,h);errors=[];report=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto('https://offline.test/#home')
 p.locator('#query-form input').fill('Bari + 一条未提交的草稿')
 p.locator('.try-tour').click()
 p.set_default_timeout(13500)
 key=p.locator('[data-action=tour-pause]')
 for selector,delay in [('.executing',370),('.comparison',520),('.node.chosen',385)]:
  p.wait_for_selector(selector)
  p.wait_for_timeout(delay)
  if w<500:key.tap()
  else:key.press('Space')
  p.wait_for_timeout(125)
  before=p.evaluate(freeze);p.wait_for_timeout(680);after=p.evaluate(freeze)
  print(w,selector,before['film'],before['rail'],before==after,flush=True)
  assert before==after and after['held'] and after['rail'],(before,after)
  if selector=='.node.chosen':assert after['piece']!='none'
  if w<500:key.tap()
  else:key.press('Enter')
  p.wait_for_timeout(168)
  resumed=p.evaluate(freeze)
  assert not resumed['held'] and after['film']!=resumed['film'] and resumed['rail']
  if selector=='.node.chosen':assert after['piece']!=resumed['piece']
  report.append(dict(paused=after,resumed=resumed))
 key.click()
 p.keyboard.press('Escape')
 assert p.locator('#tour').is_hidden() and p.locator('#query-form input').input_value()=='Bari + 一条未提交的草稿'
 assert p.evaluate('localStorage.length')==0
 p.locator('.try-tour').click()
 p.wait_for_timeout(180)
 assert not p.evaluate(freeze)['held']
 p.locator('[data-action=tour-exit]').click()
 assert p.locator('#tour').is_hidden() and not errors,errors
 p.close()
 return report
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
  (root/'qa/transport.json').write_text(json.dumps({str(w):run(b,w,h) for w,h in [(1440,900),(390,844)]},indent=1))
  b.close()
