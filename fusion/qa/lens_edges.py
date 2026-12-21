"""Check what glass actually samples at the four extremes of its card."""
from spotlight import driver, file, sync_playwright, qa
import json
probe="""(()=>{
 if(window===top)return;
 const P=CanvasRenderingContext2D.prototype;
 const draw=P.drawImage;
 window.samples=[];
 P.drawImage=function(bitmap,sx,sy,sw,sh,dx,dy,dw,dh){
  if(this.canvas.classList.contains('proof-lens')&&bitmap.width===840&&arguments.length===9&&dw===144){
   const x=(sx+sw*.5)/2-170,y=(sy+sh*.5)/2-173,a=.162;
   const X=x*Math.cos(a)-y*Math.sin(a),Y=x*Math.sin(a)+y*Math.cos(a),r=sw/4;
   samples.push([X,Y,r]);
  }
  return draw.apply(this,arguments);
 };
 window.edge=(t,x,y)=>{
  window.frameAt(t);
  const card=document.querySelector('.proof-tile');
  const b=card.getBoundingClientRect();
  function push(type){
   card.dispatchEvent(new PointerEvent(type,{pointerId:5,isPrimary:true,pointerType:'mouse',clientX:b.x+x*b.width,clientY:b.y+y*b.height,bubbles:true}));
  }
  push('pointerenter');push('pointermove');samples.length=0;
  window.frameAt(t+2600);
  push('pointerleave');
  const positions=samples.slice();
  const margins=positions.map(([u,v,r])=>Math.min(109-Math.abs(u)-r,127-v-r,137+v-r,(176-u+v)/Math.sqrt(2)-r));
  return [Math.round(Math.min(...margins)*100)/100,positions.length,positions.at(-1)];
 };
})();"""
def test(b,w,h):
 p=b.new_page(viewport={'width':w,'height':h})
 p.add_init_script(driver.replace("actions=path===", "actions=path==='/study'?[]:path==="));p.add_init_script(probe)
 initial='<!DOCTYPE html><style>*{margin:0;border:0}iframe{display:block;width:100vw;height:100vh}</style><iframe src="/study"></iframe>'
 p.route("https://checked.test/**",lambda route:route.fulfill(body=initial,content_type='text/html;charset=utf-8') if route.request.url.endswith('.test/') else route.fulfill(path=str(file),content_type='text/html;charset=utf-8'))
 p.goto('https://checked.test/')
 f=p.frames[1];errs=[]
 p.on('pageerror',lambda e:errs.append(str(e)))
 f.evaluate("""()=>{window.frameAt(1200);document.querySelector('.proof-tile').scrollIntoView({block:'center'})}""")
 p.wait_for_timeout(170)
 result=[]
 for i,(x,y) in enumerate([(0,0),(1,0),(1,1),(0,1)]):
  margin,n,end=f.evaluate('args=>edge(...args)',[1600+i*2900,x,y])
  assert n>=154 and margin>0,(margin,n)
  assert abs(end[0]-39)<10 and abs(end[1]+6)<8,end
  result.append({'x':x,'y':y,'minMarginOnPaper':margin,'samples':n,'end':end[:2]})
  print(w,x,y,'sheet margin',margin,'samples',n,flush=True)
 assert not errs,errs
 p.close()
 return result
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 checks={w:test(b,w,h) for w,h in [(1440,900),(390,844)]}
 (qa/'lens-corners.json').write_text(json.dumps(checks,indent=1))
 b.close()
