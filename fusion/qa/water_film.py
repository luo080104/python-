"""Actual standalone UI rendered on a common clock at 30 frames/second.
The triptych crops the mechanical key and page edge, a mobile reading room
and the desktop results header. Its panels are three independent views.
"""
from spotlight import driver as controls
from cinema import sync_playwright,file,qa,release,encoder,subprocess
from PIL import Image
import json,hashlib,sys
layout="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{background:#0b211a;overflow:hidden;width:1328px;height:488px;padding:12px;margin:0;display:grid;grid-template-columns:768px 524px;grid-template-rows:352px 100px;gap:12px}
section{position:relative;overflow:hidden;isolation:isolate;border-radius:18px;box-shadow:0 0 0 1px #eed18c65,0 4px 15px #09181167}
section:first-child{grid-row:1/3}
iframe{border:none;position:absolute;display:block;transform-origin:0 0;width:1440px;height:900px}
#glass{left:-585px;top:-94px;transform:scale(.94)}
#water{width:390px;height:844px;left:-52px;top:-427px;transform:scale(1.608)}
#etch{left:-1202px;top:-221px;transform:scale(1.31)}
</style><section><iframe id="glass" src="/glass#home"></iframe></section>
<section><iframe id="water" src="/water#room"></iframe></section>
<section><iframe id="etch" src="/etch#results"></iframe></section></html>"""
driver=controls.split(' let index=0;')[0]+"""
 const page=location.pathname;
 const sequence=page==='/glass'?[
 [940,()=>gesture('.machine','pointermove',.54,.24)],
 [1300,()=>gesture('.machine','pointerdown',.546,.28)],
 [1400,()=>gesture('.machine','pointerup',.546,.28)],
 [2550,()=>gesture('.machine','pointermove',.8,.27)],
 [3390,()=>{const b=document.body,r=b.getBoundingClientRect();
   gesture('body','pointerdown',.963,(innerHeight*.455-r.top)/r.height);
   gesture('body','pointerup',.963,(innerHeight*.455-r.top)/r.height)}],
 [4530,()=>gesture('.key','pointerenter',.52,.32)],
 [4930,()=>gesture('.key','pointerdown',.34,.32)],
 [5230,()=>gesture('.key','pointermove',.45,.32)],
 [5350,()=>{gesture('.key','pointerup',.49,.32);document.querySelector('.key').click()}]
 ]:page==='/water'?[
 [2750,()=>gesture('.reflections','pointerdown',.56,.32)],
 [2840,()=>gesture('.reflections','pointerup',.56,.32)]
 ]:[];
 let index=0;
 window.frameAt=async (ms,inspect)=>{
  const target=ms+(page==='/water'?50:940);
  do{
   now=Math.min(target,now+1000/30);
   animate();await Promise.resolve();
   while(index<sequence.length&&sequence[index][0]<=now)sequence[index++][1]();
   for(const [id,entry] of [...timers.entries()]){
    if(entry.at<=now){timers.delete(id);entry.cb(...entry.argv);}
   }
   for(const [id,cb] of [...requests.entries()])if(requests.delete(id))cb(now);
   animate();await Promise.resolve();
  }while(target-now>1e-4);
  const sample={view:document.body.dataset.view};
  if(page==='/glass')sample.reading=document.querySelector('.dial-reading')?.innerText;
  if(inspect){
   const selectors=page==='/glass'?['.tidelines','#backwater']:page==='/water'?['.reflections']:['.bank-light'];
   for(const sel of selectors){
    const c=document.querySelector(sel),ctx=c.getContext('2d');
    const bytes=ctx.getImageData(0,0,c.width,c.height).data;
    let value=5381,total=0;
    for(let i=0;i<bytes.length;i+=4*19){
     total+=bytes[i+3];
     value=Math.imul(value^bytes[i+3]^bytes[i+1],16777619);
    }
    sample[sel]=total?value:0;
   }
  }
  return sample;
 };
})();"""
duration=6200
movie=release/'SCUT-Waterlight.mp4'
mini=release/'SCUT-Waterlight.webp'
def checksum(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def run(sample=False):
 notes={}
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page=br.new_page(viewport={'width':1328,'height':488},locale='zh-CN',device_scale_factor=1.25,offline=True)
  errors=[]
  def source(route):
   url=route.request.url.split('#')[0]
   if url=='https://light.test/':route.fulfill(body=layout,content_type='text/html;charset=utf-8')
   elif url in ['https://light.test/'+s for s in ('glass','water','etch')]:
    route.fulfill(path=str(file),content_type='text/html;charset=utf-8')
   else:errors.append(url);route.abort()
  page.route('**/*',source)
  page.add_init_script(driver)
  page.on('pageerror',lambda error:errors.append(str(error)))
  page.goto('https://light.test/',wait_until='load')
  page.evaluate("async()=>Promise.all(Array.from(document.querySelectorAll('iframe'),f=>f.contentDocument.fonts.ready)).then(()=>true)")
  page.wait_for_timeout(290)
  step="""([t,inspect])=>Promise.all(Array.from(document.querySelectorAll('iframe'),f=>f.contentWindow.frameAt(t,inspect)))"""
  page.evaluate(step,[-35,False]);page.wait_for_timeout(125)
  frames=[0,525,1300,2700,3040,4230,5450,6150] if sample else [n*1000/30 for n in range(duration*30//1000)]
  if not sample:film=encoder(movie)
  else:(qa/'still-water').mkdir(exist_ok=True)
  try:
   for n,t in enumerate(frames):
    record=sample or n%30==0 or n==len(frames)-1
    data=page.evaluate(step,[t,record])
    assert not errors,errors
    assert [s['view'] for s in data]==['home','room','results'],data
    if record:
     notes[round(t)]={key:value for part in data for key,value in part.items() if key[0] in '#.'}
     print(round(t),notes[round(t)],data[0].get('reading'),flush=True)
    buf=page.screenshot(type='jpeg',quality=98)
    if sample:(qa/'still-water'/f'{t:04d}.jpg').write_bytes(buf)
    else:film.stdin.write(buf)
  finally:
   br.close()
   if not sample:film.stdin.close();assert film.wait()==0
  assert data[0].get('reading')=='2 篇相关报道',data
  assert len(notes[0])==4
  for key in notes[0]:
   values={r[key] for r in notes.values()}
   assert 0 not in values and len(values)>=5,(key,values)
 if sample:return
 subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(movie),'-vf','fps=16,scale=988:-2:flags=lanczos','-c:v','libwebp_anim','-q:v','82','-loop','0','-an',str(mini)],check=True)
 report={'source':checksum(file),'observations':notes}
 meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames,codec_name,pix_fmt,avg_frame_rate,duration','-of','json',str(movie)]))['streams'][0]
 assert (meta['width'],meta['height'],int(meta['nb_frames']),meta['avg_frame_rate'])==(1660,610,len(frames),'30/1'),meta
 assert (meta['codec_name'],meta['pix_fmt'])==('h264','yuv420p')
 subprocess.run(['ffmpeg','-v','error','-nostdin','-xerror','-i',str(movie),'-f','null','-'],check=True)
 report[movie.name]={**meta,'sha256':checksum(movie)}
 with Image.open(mini) as img:
  assert img.is_animated and img.n_frames>=95 and img.info['loop']==0
  ms=0
  for i in range(img.n_frames):
   img.seek(i);img.load();ms+=img.info['duration']
  assert abs(ms-duration)<67
  report[mini.name]=dict(sha256=checksum(mini),size=list(img.size),frames=img.n_frames,duration_ms=ms)
 print(meta,report[mini.name],flush=True)
 (qa/'water-film.json').write_text(json.dumps(report,ensure_ascii=False,indent=1),encoding='utf-8')
if __name__=='__main__':run('--sample' in sys.argv)
