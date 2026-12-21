"""DOM geometry, exact keyword memberships and sunlight keyframes in the portable motion document."""
from render import *
import re,json,time,statistics
qa=root/'qa'
news=json.loads((root/'src/news.json').read_text())['articles']
keywords=list(dict.fromkeys(s for a in news for s in a['keywords']))
topics=['科研进展','国际合作','人才培养','校园活动']
campus={a['article_id'] for a in news if 'guangzhou international campus' in (a['title']+' '+ ' '.join(p['text'] for p in a['passages'])).lower()}
assert len(campus)==9
sizes=[(320,690),(360,720),(375,667),(390,844),(428,926),(550,888),(690,928),(760,1024),(768,1024),(810,1040),(916,412),(1000,764),(1180,790),(1280,720),(1440,900),(1560,850),(1920,1080)]
hits="""()=>{
 const controls=[...document.querySelectorAll('#work button,#work select,#work a,#work input')].filter(el=>el.offsetWidth>0&&!el.disabled&&!(el.closest('.node-set')?.inert));
 const issues=[];
 for(const el of controls){
  const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
  if(x<0||x>innerWidth)issues.push(['off-screen',el.className]);
  if(y<0||y>=innerHeight||el.matches('.sentence'))continue;
  const other=document.elementFromPoint(Math.floor(x),Math.floor(y))?.closest('button,select,input,a');
  if(other!==el)issues.push(['occluded',el.className,el.dataset.action,other?.className]);
 }
 let set=[...document.querySelectorAll('.node .star-label')].map(el=>el.getBoundingClientRect());
 for(let i=0;i<set.length;i++){
 const r=set[i];for(let j=i+1;j<set.length;j++){
 const s=set[j];
 if(r.x+2<s.right&&s.x+2<r.right&&r.y+2<s.bottom&&s.y+2<r.bottom)issues.push(['star-overlap',i,j]);
 }}
 const a=document.querySelector('.academy-hall'),sun=document.querySelector('.disc');
 let d=0;
 if(a&&sun){
 const ar=a.getBoundingClientRect(),sr=sun.getBoundingClientRect();d=sr.top-ar.top;
 if(d<10||sr.right>ar.right-10)issues.push(['sun',d]);
 const switchBox=a.querySelector('.view-switch').getBoundingClientRect();
 const head=a.querySelector('.room-head').getBoundingClientRect();
 if(switchBox.right>ar.right||switchBox.bottom>ar.bottom||switchBox.left<ar.left)issues.push(['camera-outside']);
 if(switchBox.left<head.right&&switchBox.right>head.left&&switchBox.top<head.bottom&&switchBox.bottom>head.top)issues.push(['camera-on-label']);
 if(innerWidth<=760){
  const shore=a.querySelector('.reflections').getBoundingClientRect();
  if(switchBox.top<shore.top+shore.height*.7)issues.push(['camera-high',switchBox.top,shore.bottom]);
 }
 }
 if(document.documentElement.scrollWidth>innerWidth+1)issues.push(['overflow',document.documentElement.scrollWidth,innerWidth]);
 return {issues,count:controls.length,d};
}"""
paths="""()=>{
 const dot=document.querySelector('.chosen .starlight'),r=dot.getBoundingClientRect();
 const cx=r.left+r.width/2,cy=r.top+r.height/2;
 const svg=document.querySelector('.trails');
 const rect=svg.getBoundingClientRect(),gs=[...svg.querySelectorAll('g')];
 const cards=[...document.querySelectorAll('.star-card')],small=gs.length>cards.length;
 const direct=gs[0].querySelector('path'),src=direct.getPointAtLength(0);
 const startErr=Math.abs(Math.hypot(rect.left+src.x-cx,rect.top+src.y-cy)-r.width/2);
 const errs=cards.map((card,i)=>{
  const path=gs[i+(small?1:0)].querySelector('path');
  const b=card.getBoundingClientRect(),t=path.getPointAtLength(path.getTotalLength());
  return Math.hypot(b.left-(rect.left+t.x),b.top+b.height/2-(rect.top+t.y));
 });
 return {small,startErr,err:Math.max(...errs),cards:cards.map(c=>c.dataset.id),illuminated:cards.every(b=>b.matches('.arrived:enabled'))};
}"""
def enter(p,item):
 p.evaluate("""k=>{const button=document.querySelector('.mast [data-page="'+k+'"]');if(button)button.click();else{location.hash=k;}}""",item)
 p.wait_for_selector('body[data-view="'+item+'"]')
 p.evaluate('''async()=>{await document.fonts.ready;document.body.offsetWidth}''')
def matrix(b):
 p=prep(b,1280,800,reduce=True);errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto('https://offline.test/#home');finish(p)
 report={};total=0
 for view in ('home','room','atlas','verify','rank','saved','results','pair','read','audit'):
  enter(p,view)
  for w,h in sizes:
   p.set_viewport_size(dict(width=w,height=h))
   p.evaluate("""()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))""")
   record=p.evaluate(hits);total+=record['count']
   if record['issues']:print('issue',view,w,h,record['issues'],flush=True)
   report[f'{view}:{w}x{h}']=record
 print('layout',len(report),'conditions',total,'controls;',len(errors),'errors',flush=True)
 (qa/'geometry.json').write_text(json.dumps({'cases':report,'errors':errors},ensure_ascii=False,indent=1))
 assert not errors and all(not case['issues'] for case in report.values()),'See qa/geometry.json'
 p.close()
def atlas(b):
 p=prep(b,390,844,reduce=True);errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto('https://offline.test/#atlas');finish(p);report=[];total=0
 for w,h in [sizes[0],sizes[3],sizes[7],sizes[8],sizes[14]]:
  p.set_viewport_size(dict(width=w,height=h))
  finish(p)
  points=p.evaluate("""()=>[...document.querySelectorAll('.node')].map(e=>({key:e.dataset.key,x:e.getBoundingClientRect().x+e.offsetWidth/2,y:e.getBoundingClientRect().top+26}))""")
  for xy in points:
   p.mouse.click(xy['x'],xy['y'])
   assert p.locator('.chosen').get_attribute('data-key')==xy['key'],(w,xy)
   m=p.evaluate(paths)
   assert m['illuminated'] and m['err']<1.2 and m['startErr']<1.2,(w,xy,m)
   report.append({'w':w,'node':xy,**m})
   p.evaluate("document.querySelector('.flight-caption button').click()")
  if w in [390,1440]:
   for key in topics+keywords:
    expected=[a['article_id'] for a in news if a['topic']==key or key in a['keywords']]
    p.evaluate("""key=>{let a=document.querySelector('[data-field=starPick]');a.value=key;a.dispatchEvent(new Event('change',{bubbles:true}));}""",key)
    found=[]
    while True:
     x=p.evaluate(paths)
     assert x['illuminated'] and x['err']<1.2 and x['startErr']<1.2,(key,x)
     found+=x['cards']
     assert len(found)<=len(expected) and not errors,(key,'pager did not advance',errors[:1])
     next=p.evaluate("""()=>{const next=document.querySelector('.chart-turn [data-step="1"]');if(!next||next.disabled)return false;next.click();return true;}""")
     if not next:break
    assert found==expected,(key,found,expected)
    total+=len(found)
   p.evaluate("document.querySelector('.flight-caption button').click()")
  print('chart',w,len(report),'clicked nodes, records checked',total,flush=True)
 assert not errors,errors
 (qa/'star-coordinates.json').write_text(json.dumps(report,ensure_ascii=False,indent=1));p.close()
def campus_filter(b):
 p=prep(b,390,844,reduce=True);p.goto('https://offline.test/#room');finish(p)
 p.locator('.gzic-only').click()
 ids=set(p.locator('.entry-title').evaluate_all('els=>els.map(e=>e.dataset.id)'))
 assert campus==ids,(campus,ids)
 p.locator('.gzic-only').click();assert p.locator('#room-total').inner_text()=='共 117 篇'
 p.goto('https://offline.test/#gzic');p.wait_for_selector('.result')
 for k in ['广州国际校区','华南理工大学广州国际校区','GZIC','国际校区','Guangzhou International Campus']:
  p.locator('#query-form input').fill(k);p.locator('#query-form input').press('Enter')
  p.wait_for_selector('.alias-hint')
  p.locator('.more').click()
  got=set(p.locator('.result').evaluate_all('els=>els.map(e=>e.dataset.article)'))
  assert got==campus,(k,got)
 print('Verified all five GZIC terms and 9 exact article identities in search and archive',flush=True)
 p.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 for step in sys.argv[1:] or ['campus_filter','atlas','matrix']:globals()[step](b)
 b.close()
