"""Live, offline tests of the ambient canvases. No virtual clock or CSS changes."""
from render import root,sync_playwright,file,prep
import json,hashlib

capture="""(()=>{
 const C=CanvasRenderingContext2D.prototype,arc=C.arc,clear=C.clearRect;
 window.stats={wall:0,desk:0,clears:0,bank:0};
 C.arc=function(x,y,r,...args){
  if(r>5){
   if(this.canvas.id==='backwater')stats.wall++;
   if(this.canvas.classList.contains('tidelines'))stats.desk++;
  }
  return arc.call(this,x,y,r,...args);
 };
 C.clearRect=function(...args){
  if(this.canvas.id==='backwater')stats.clears++;
  if(this.canvas.classList.contains('bank-light'))stats.bank++;
  return clear.apply(this,args);
 };
 window.stamp=(selector,part)=>{
  const target=document.querySelector(selector);
  if(!target||!target.width)return 0;
  const [x,y,w,h]=part||[0,0,target.width,target.height];
  const context=target.getContext('2d');
  const data=context.getImageData(x,y,w,h).data;
  let hash=5381,n=0;
  const stride=part?1:31;
  for(let i=0;i<data.length;i+=4*stride){
   hash=Math.imul(hash^data[i+1],16777619);
   hash=Math.imul(hash^data[i+3],16777619);
   n+=data[i+3];
  }
  return n?hash:0;
 };
 window.ink=()=>({clock:stamp('.bank-light',[670,3,36,90]),water:stamp('.bank-light',[160,120,927,48]),
  birds:stamp('.bank-light',[30,0,540,54]),all:stamp('.bank-light')});
 window.testTap=(selector,action)=>{
  const node=document.querySelector(selector),b=node.getBoundingClientRect();
  const x=selector==='body'?3:b.left+b.width*.55,y=selector==='body'?innerHeight*.4:b.top+b.height*.52;
  let prevented=false;
  const event=(type,m=0)=>{
   const e=new PointerEvent(type,{pointerId:11,pointerType:'touch',button:0,clientX:x,clientY:y+m,isPrimary:true,bubbles:true,cancelable:true});
   node.dispatchEvent(e);prevented||=e.defaultPrevented;
  };
  event('pointerdown');
  if(action==='swipe')event('pointermove',64);
  if(action==='cancel')event('pointercancel');
  event('pointerup');
  return !prevented;
 };
})()"""
geometry="""()=>{
 const one=s=>document.querySelector(s),rect=s=>one(s).getBoundingClientRect();
 const bank=one('.bank-light'),r=rect('.bank-light');
 const bound=x=>Math.round(x*100)/100;
 const result={shown:!!r.width,events:getComputedStyle(bank).pointerEvents,aria:bank.getAttribute('aria-hidden')};
 if(!r.width)return result;
 const reference=one('.alias-hint:not([hidden])')||one('.result-feed');
 return {...result,width:bound(r.width),gap:bound(r.left-rect('.result-count h1').right),
    above:bound(r.top-rect('.query-top').bottom),below:bound(reference.getBoundingClientRect().top-r.bottom),
    within:bound(rect('.found').right-r.right)};
}"""
def run(browser,w,h):
 p=prep(browser,w,h,2 if w<500 else 1)
 p.set_default_timeout(9000)
 errors=[];checks=[];measure={}
 p.add_init_script(capture)
 p.on('pageerror',lambda e:errors.append(str(e)))
 def test(v,name):
  assert v,(w,name,errors,measure)
  checks.append(name)
 def wait(ms=380):p.wait_for_timeout(ms)
 def snap(selector='#backwater'):return p.evaluate('s=>stamp(s)',selector)
 def stopped(*selectors):
  a=[snap(s) for s in selectors];wait(450);b=[snap(s) for s in selectors]
  return a==b and all(a)
 def moving(selector):
  p.wait_for_function('s=>stamp(s)!==0',arg=selector)
  first=snap(selector)
  p.wait_for_function('a=>stamp(a.selector)!==a.first',arg=dict(first=first,selector=selector))
  return first and snap(selector)
 p.goto('https://offline.test/#home');p.wait_for_selector('.key')
 p.wait_for_function("stamp('#backwater')&&stamp('.tidelines')")
 test(moving('#backwater') and moving('.tidelines'),'glaze and page move')
 p.evaluate("window.firstWall=document.querySelector('#backwater')")
 for selector,key in [('body','wall'),('.machine','desk')]:
  for action in ('swipe','cancel'):
   test(p.evaluate('a=>testTap(...a)',[selector,action]),key+' '+action+' is passive')
  wait(310)
  test(p.evaluate('k=>stats[k]',key)==0,key+' scroll/cancel produces no circles')
 p.evaluate("testTap('#query-form input','tap')")
 wait(260)
 test(p.evaluate('!stats.wall&&!stats.desk'),'editing the query is quiet')
 for selector,key in [('body','wall'),('.machine','desk')]:
  test(p.evaluate('a=>testTap(...a)',[selector,'tap']),key+' tap is passive')
  p.wait_for_function('k=>stats[k]>0',arg=key)
  test(p.evaluate('k=>stats[k]',key)>0,key+' stationary tap produces circles')
 wait(1750)
 previous=p.evaluate('[stats.wall,stats.desk]');wait()
 test(previous==p.evaluate('[stats.wall,stats.desk]'),'circles expire')
 # Hit the enamel beside the dial via a browser input event as well as
 # dispatching deterministic swipe, tap and cancellation sequences.
 loc=p.evaluate('''()=>{
   const r=document.querySelector('.machine').getBoundingClientRect();
   for(const [a,b] of [[.52,.15],[.12,.436],[.79,.165],[.58,.247],[.1,.48],[.9,.48]]){
    const x=r.left+a*r.width,y=r.top+b*r.height;
    const e=document.elementFromPoint(x,y);
    if(e?.closest('.machine')&&!e.closest('a,label,input,p,button,h1,select,summary'))return [x,y];
   }
 }''')
 test(loc,'empty enamel is reachable')
 if w<500:p.touchscreen.tap(*loc)
 else:p.mouse.click(*loc)
 p.wait_for_function('n=>stats.desk>n',arg=previous[1])
 test(p.evaluate('stats.desk')>previous[1],'native pointer disturbs enamel')
 p.emulate_media(reduced_motion='reduce');p.wait_for_function("document.body.classList.contains('quiet-motion')")
 wait();p.evaluate("testTap('body','tap');testTap('.machine','tap')")
 test(stopped('#backwater','.tidelines'),'static setting removes motion and tap ripples')
 p.emulate_media(reduced_motion='no-preference')
 test(moving('.tidelines'),'motion resumes')
 toggles=[]
 for i in range(14):
  desired=i%2==0
  p.emulate_media(reduced_motion='reduce' if desired else 'no-preference')
  p.wait_for_function('''v=>document.body.classList.contains("quiet-motion")===v&&
   document.querySelector(".footer [data-action=motion]").getAttribute("aria-pressed")===String(v)''',arg=desired)
  wait(136)
  a=snap();wait(174);b=snap()
  toggles.append([desired,a==b])
  assert (a==b)==desired,(w,toggles)
 measure['system_preference_and_static']=toggles
 test(len(toggles)==14,'all OS changes agree with the label and rendered output')
 p.locator('#query-form input').press('Enter');p.wait_for_selector('.result');wait(600)
 test(p.evaluate("firstWall===document.querySelector('#backwater')&&stamp('#backwater')!==0"),'wall retained across search')
 test(p.locator('.match-reading b').inner_text()=='2' and '43 young singers' in p.locator('.quote').first.inner_text(),'result and quote preserved')
 measure['results']=p.evaluate(geometry)
 test(measure['results']['shown']==(w>960),'engraving follows available width')
 if w>960:
  p.wait_for_function('ink().clock!==0')
  a=p.evaluate('ink()');wait(714);z=p.evaluate('ink()')
  test(z['clock']==a['clock'] and a['clock'],'rigid tower')
  test(a['water']!=z['water'] and z['water'],'moving reflection')
  test(a['birds']!=z['birds'],'moving birds')
  p.locator('#query-form input').fill('university')
  p.locator('#query-form input').press('Enter')
  p.wait_for_selector('.result-list .result:nth-child(3)')
  p.evaluate("scrollTo(0,document.documentElement.scrollHeight)");wait(380)
  a=p.evaluate('stats.bank');wait(425)
  test(p.evaluate('stats.bank')==a,'offscreen engraving sleeps')
  p.evaluate("scrollTo(0,0)")
  p.wait_for_function('n=>stats.bank>n',arg=a)
  test(moving('.bank-light'),'engraving wakes')
 else:
  test(p.evaluate('stats.bank===0'),'no animation work for hidden engraving')
  p.locator('.filter-toggle').tap();p.wait_for_selector('.search-pane.exposed')
  test(p.locator('.filter-toggle').get_attribute('aria-expanded')=='true','filters respond to touch')
  p.locator('.filter-toggle').tap()
 p.emulate_media(reduced_motion='reduce');wait(435)
 test(stopped('#backwater',*(['.bank-light'] if w>960 else [])),'results freeze')
 p.emulate_media(reduced_motion='no-preference')
 test(moving('#backwater'),'results resume')
 p.locator('.brand').click();p.wait_for_selector('.machine')
 p.locator('.try-tour').click();p.wait_for_selector('.executing')
 p.locator('[data-action=tour-pause]').click();wait(200)
 test(stopped('#backwater','.tidelines'),'presentation holds both canvas layers')
 p.locator('[data-action=tour-pause]').click()
 test(moving('#backwater'),'presentation resumes backdrop')
 p.keyboard.press('Escape')
 p.wait_for_selector('.machine')
 test(not errors,'no JavaScript exceptions')
 p.close()
 print(w,len(checks),'assertions',flush=True)
 return dict(checks=checks,observations=measure,errors=errors)

def sizes(browser):
 p=prep(browser,1440,900,reduce=True);errors=[];measure={}
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.add_init_script(capture)
 p.goto('https://offline.test/#results')
 p.wait_for_selector('.result')
 p.evaluate('document.fonts.ready.then(()=>true)')
 for n,q in enumerate(['华工合唱团多少人参演？','国际校区','university','zyzzynonexistent']):
  p.locator('#query-form input').fill(q)
  p.locator('#query-form input').press('Enter')
  p.wait_for_selector('.result-count')
  hits=p.locator('.match-reading b').inner_text()
  for w in [320,360,390,480,620,760,768,810,920,960,961,982,1024,1180,1280,1366,1440,1536,1920,2560,3440]:
   p.set_viewport_size(dict(width=w,height=940 if w>=960 else 800))
   p.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
   row=p.evaluate(geometry)
   assert row['events']=='none' and row['aria']=='true' and row['shown']==(w>960),(w,row)
   if row['shown']:
    assert min(row['gap'],row['above'],row['below'])>=1 and row['within']>=-.1,(q,w,row)
    assert p.evaluate("stamp('.bank-light')!==0"),(w,row)
   measure[str(w)+'-'+str(n)]=dict(hits=hits,**row)
 assert not errors,errors
 print('geometry',len(measure),flush=True)
 p.close()
 return measure
if __name__=='__main__':
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
  report=dict(sha256=hashlib.sha256(file.read_bytes()).hexdigest(),browser=browser.version)
  report['states']={str(w):run(browser,w,h) for w,h in [(1440,900),(390,844)]}
  report['layout']=sizes(browser)
  browser.close()
  (root/'qa/waterlight.json').write_text(json.dumps(report,ensure_ascii=False,indent=1),encoding='utf8')
