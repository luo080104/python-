"""Offline black-box gesture, evidence and reduced-motion regression suite."""
from render import root,prep,finish,sync_playwright
import json,time,sys
js="""(()=>{
 window.interactions={words:[],readings:[],angles:[],centers:[],urls:[]};
 const seen=window.interactions;
 const C=CanvasRenderingContext2D.prototype;
 const fill=C.fillText;
 C.fillText=function(text,x,y,width){
  if(x===39&&y===4&&width===58)seen.words.push(text);
  if(this.canvas.classList.contains('lathe')&&this.font.includes('100px'))seen.readings.push(String(text));
  return fill.apply(this,arguments)
 };
 const arc=C.arc;
 C.arc=function(x,y,r,a,b){
  if(this.canvas.classList.contains('lathe')&&r>.051&&r<1.35&&x!==0&&y!==0&&Math.abs(x)<.7&&Math.abs(y)<.7){
   seen.centers.push([+x.toFixed(3),+y.toFixed(3)]);
  }
  return arc.apply(this,arguments)
 };
 const matrix=C.transform;
 C.transform=function(a,b,c,d,e,f){
   if(this.canvas.classList.contains('lathe')&&a===1&&c===0&&d>.44&&d<.85)seen.angles.push([b,d]);
   return matrix.apply(this,arguments)
 };
 window.signature=sel=>{
  let canvas=document.querySelector(sel);
  let c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  let dat=c.getImageData(0,0,w,h).data;
  let hash=0x5f361539,any=false;
  for(let i=3;i<dat.length;i+=4*43){
   if(dat[i]>0)any=true;
   hash=Math.imul(hash^dat[i-2],16777619);hash=Math.imul(hash^dat[i],16777619)
  }
  return any?hash:0;
 };
})();"""
def case(b,w,h,dp):
 p=prep(b,w,h,dp)
 errors=[]
 p.on('pageerror',lambda err:errors.append(str(err)))
 p.add_init_script(js)
 p.set_default_timeout(8800)
 p.goto("https://offline.test/#home");finish(p)
 p.wait_for_function("signature('.lathe')!==0 && signature('.tidelines')!==0 && signature('#backwater')!==0")
 tag=f'{w}x{h}'
 report={}
 tap=w<760
 def note(k,v):
  report[k]=v;print(tag,k,v,flush=True)
 def goHome():
  p.locator('.brand').click()
  p.wait_for_selector('body[data-view=home]');finish(p)
 def see(sel):return p.evaluate("s=>signature(s)",sel)
 def click(target):
  el=p.locator(target).first
  if tap:el.tap()
  else:el.click()
 def alive(sel):
  a=see(sel)
  p.wait_for_function('arg=>signature(arg.sel)!==0 && signature(arg.sel)!==arg.hash',arg={'sel':sel,'hash':a})
 def inputs():
  return p.locator('#query-form input')
 for key in ['.tidelines','#backwater','.lathe']:alive(key)
 assert p.locator('.disc,.prism,.pane,.keyface').count()==0
 note('animated foreground/background, no home sunrise',True)
 if not tap:
  rect=p.locator('.key').bounding_box()
  x,y=rect['x'],rect['y']
  yy=y+rect['height']*.287
  p.mouse.move(x+.33*rect['width'],yy);p.mouse.down();p.wait_for_timeout(280)
  left=p.evaluate('interactions.angles.at(-1)')
  p.mouse.move(x+.67*rect['width'],yy);p.wait_for_timeout(260)
  right=p.evaluate('interactions.angles.at(-1)')
  p.mouse.move(4,4);p.mouse.up();p.wait_for_timeout(370)
  center=p.evaluate('interactions.angles.at(-1)')
  assert left[0]<-.018 and right[0]>.018 and abs(center[0])<.0001,(left,right,center)
  assert p.locator('body[data-view=home]').count()==1
  note('left and right inclination, recovered after release outside', [round(x[0],4) for x in (left,right,center)])
 else:
  p.locator('.key').evaluate("""el=>{let r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerType:'touch',pointerId:19,isPrimary:true,clientX:r.x+r.width*.32,clientY:r.y+r.height*.2,bubbles:true}))}""")
  p.wait_for_timeout(270)
  p.evaluate("document.dispatchEvent(new PointerEvent('pointercancel',{pointerId:19,bubbles:true}))")
  p.wait_for_timeout(350)
  assert abs(p.evaluate('interactions.angles.at(-1)[0]'))<.0001
  note('cancelled touch releases the bearing',True)
 def query(query,action,want):
  inputs().fill(query)
  p.evaluate('()=>{interactions.readings=[];interactions.centers=[]}')
  start=time.monotonic()
  if action=='enter':inputs().press('Enter')
  elif action=='keyboard':p.locator('.key').press('Space')
  elif action=='dial':
   box=p.locator('.key').bounding_box()
   pos=dict(x=box['width']*.34,y=box['height']*.271)
   if tap:p.locator('.key').tap(position=pos)
   else:p.locator('.key').click(position=pos)
  elif action=='example':click('[data-q="国际校区"]')
  else:click('.plunger')
  p.wait_for_selector('body[data-view=results]')
  total=round((time.monotonic()-start)*1000)
  nums=p.evaluate('interactions.readings')
  actual=int(p.locator('.match-reading b').text_content())
  assert nums and set(nums)=={str(want)} and actual==want,(query,nums,actual,total)
  if action=='dial':
   origin=p.evaluate("interactions.centers.filter(([x,y])=>x<-.19&&Math.hypot(x,y)<.69).at(-1)")
   assert origin, p.evaluate('interactions.centers.slice(-15)')
   note('left-of-center wave on lid',origin)
  note(action,dict(query=inputs().input_value(),on_lid=want,results=actual,wall_ms=total))
 query('', 'dial', 2)
 assert '43 young singers' in p.locator('.quote').first.text_content()
 click('.check-quote')
 p.wait_for_selector('.verify-lens .proof-lens')
 p.wait_for_function("interactions.words.includes('43')")
 alive('.proof-lens')
 click('[data-action=recheck]')
 assert '逐字一致' in p.locator('.verified').text_content()
 note('quantity under the moving loupe after phrase selection','43')
 goHome();query('GZIC','button',9)
 goHome();query('noarticlezznonexistent','keyboard',0)
 assert p.locator('.empty').count()==1
 goHome();query('国际校区','enter',9)
 goHome();query('','example',9)
 goHome();inputs().fill('draft')
 recoil=p.evaluate("""async()=>{
  const q=document.querySelector('#query-form input');
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  const angle=()=>window.interactions.angles.at(-1)?.[1]||1;
  const t=performance.now();document.querySelector('.key').click();
  while(angle()>.54&&performance.now()-t<365)await frame();
  const deep=angle();
  document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  const start=performance.now(),seen=[];
  while(performance.now()-start<390){await frame();seen.push(angle())}
  return {deep,final:seen.at(-1),steps:new Set(seen.map(x=>x.toFixed(3))).size,
          focused:document.activeElement===q,cleared:!document.querySelector('.dial-reading').textContent};
 }""")
 assert recoil['deep']<.57 and recoil['final']>.602 and recoil['steps']>=3 and recoil['focused'] and recoil['cleared'],recoil
 note('mid-lift Escape gives immediate focus and returns the original projection',recoil)
 click('.key');p.keyboard.press('Escape')
 assert not p.locator('form.working').count()
 click('.plunger')
 inputs().fill('new query in flight')
 p.wait_for_timeout(1850)
 assert inputs().input_value()=='new query in flight' and p.locator('.machine:not(.executing)').count()==1
 note('Escape and editing abort pending search',True)
 click('.key')
 p.locator('.library-tile').click()
 p.wait_for_selector('.campus.live-water')
 p.wait_for_timeout(2150)
 assert p.locator('body[data-view=room]').count()==1
 alive('.reflections')
 click('[data-place=bridge]');p.wait_for_selector('.by-bridge.live-water')
 alive('.reflections')
 assert p.locator('.room-head button').all_inner_texts()==['双篇对读','校区报道']
 click('[data-place=lake]');p.wait_for_selector('.by-lake.live-water')
 alive('.reflections')
 note('navigation invalidates delayed search; both water views respond',True)
 goHome()
 p.locator('.proof-tile').scroll_into_view_if_needed();alive('.proof-lens')
 p.emulate_media(reduced_motion='reduce')
 p.wait_for_selector('body.quiet-motion');p.wait_for_timeout(390)
 freeze=['.tidelines','.lathe','.proof-lens','#backwater']
 aa=[see(x) for x in freeze]
 p.wait_for_timeout(490)
 bb=[see(x) for x in freeze]
 assert aa==bb and all(aa), (aa,bb)
 inputs().fill('GZIC')
 p.evaluate("document.querySelector('.key').click()")
 assert p.locator('.match-reading b').text_content()=='9'
 goHome()
 p.emulate_media(reduced_motion='no-preference')
 p.wait_for_function("!document.body.classList.contains('quiet-motion')")
 alive('.tidelines')
 note('live reduced-motion switch, zero wait and restored movement',True)
 assert not errors,errors
 note('JS errors',errors)
 (root/'qa'/f'{tag}-controls.json').write_text(json.dumps(report,indent=2,ensure_ascii=False))
 p.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
 for dims in sys.argv[1:] or ['1440,900,1','390,844,2']:case(b,*map(int,dims.split(',')))
 b.close()
