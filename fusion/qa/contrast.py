"""Screen-sample gradient backgrounds under settled, visible text in Chromium.
This is a design diagnostic, not a browser or WCAG conformance certificate.
"""
from render import prep,sync_playwright,finish,root
from io import BytesIO
from PIL import Image
import numpy as np,json,re,sys
ranges=r"""()=>{
 const rows=[];
 for(const el of document.querySelectorAll('#work :is(button,span,strong,mark,h1,h2,p,label,output,time,b,em,small,li,a,option:checked,summary)')){
  if(el.closest('[hidden],[inert],.sr,svg,select,details:not([open])>*:not(summary)'))continue;
  const st=getComputedStyle(el);let node=el,alpha=1;
  while(node){alpha*=+getComputedStyle(node).opacity;node=node.parentElement;}
  if(alpha<.5||st.visibility!=='visible')continue;
  const size=parseFloat(st.fontSize),weight=+st.fontWeight;
  if(size<9)continue;
  for(const txt of [...el.childNodes].filter(x=>x.nodeType===3&&x.textContent.trim())){
   const range=document.createRange();range.selectNodeContents(txt);
   const name=(el.closest('button')?.dataset.action||'')+' '+(el.className||el.parentElement.className||el.tagName).toString();
   for(const r of range.getClientRects()){
    if(r.width<5||r.height<5||r.y<0||r.bottom>innerHeight||r.x<0||r.right>innerWidth+1)continue;
    if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))continue;
    const rgba=st.color.match(/[\d.]+/g).map(Number);
    if(rgba.length<3||rgba[3]===0)continue;
    rows.push({name:name.trim().slice(0,35),label:txt.textContent.trim().slice(0,18),color:rgba,alpha,size,weight,rect:[r.x,r.y,r.width,r.height]});
   }
  }
 }
 return rows;
}"""
def luminance(color):
 rgb=color/255
 return np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)@np.array([.2126,.7152,.0722])
def probe(p):
 spans=p.evaluate(ranges)
 # Test-only: leave colour, currentColor, dimensions and painted surfaces
 # in place. Hide type while capturing the underlying gradient in memory.
 css=p.add_style_tag(content='body *{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}')
 image=Image.open(BytesIO(p.screenshot(type='png')))
 pixels=np.asarray(image)[:,:,:3].astype(float)
 css.evaluate('n=>n.remove()')
 records=[]
 for s in spans:
  x,y,w,h=s['rect']
  part=pixels[round(y+.23*h):round(y+.77*h),round(x+.1*w):round(x+.9*w)]
  if part.size==0:continue
  # Ignore overlays on a different scroll plane and jagged glyph contours.
  a=s['alpha']*(s['color'][3] if len(s['color'])>3 else 1)
  fg=np.array(s['color'][:3])
  lum=luminance(part)
  ltext=luminance(fg*a+part*(1-a))
  ratios=(np.maximum(lum,ltext)+.05)/(np.minimum(lum,ltext)+.05)
  small=s['size']<24 and not (s['weight']>=700 and s['size']>=18.667)
  goal=4.5 if small else 3
  if '--colors' in sys.argv and np.percentile(ratios,10)<goal:
   print('sample',s['label'],s['color'],s['alpha'],round(x),round(y),np.median(part,axis=(0,1)),pixels.shape,flush=True)
  records.append([round(float(np.percentile(ratios,10)),2),goal,s['name'],s['label']])
 return sorted(records)
def run(browser,w,h):
 p=prep(browser,w,h,reduce=True)
 data={}
 for view in ['home','results','verify','audit','read','saved','pair','rank','room','atlas']:
  p.goto('https://offline.test/#'+view);p.wait_for_selector('body[data-view='+view+']')
  if view=='audit':p.locator('[data-action=inspect]').click()
  if view=='read':
   p.locator('.ribbon-tab').click()
   p.wait_for_selector('#toast.show',state='hidden')
  if view=='room' or view=='home':p.wait_for_timeout(260)
  finish(p)
  def collect(k):
   recs=probe(p)
   low=[r for r in recs if r[0]<r[1]]
   if low:print(w,k,len(low),low[:5],flush=True)
   data[k]=dict(spans=len(recs),under=low,lowest=recs[:3])
  collect(view)
  if view=='atlas':
   p.locator('.node').first.click();finish(p)
   collect('atlas-selected')
  elif view in ['home','room','verify','read']:
   p.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
   p.wait_for_timeout(140);collect(view+'-lower')
 p.close()
 return data
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
  report={f'{w}x{h}':run(b,w,h) for w,h in [(1440,900),(390,844)]}
  b.close()
  (root/'qa/contrast.json').write_text(json.dumps(report,ensure_ascii=False,indent=1))
  cases=[test for s in report.values() for test in s.values()]
  print(len(cases),'states',sum(e['spans'] for e in cases),'sampled boxes',sum(len(e['under']) for e in cases),'for review')
