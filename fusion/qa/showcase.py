"""Macro shots of the locally built site. No image stand-ins or network resources.
Application events and native animations are sampled on a 30 fps clock. Only
the crop, chapter labels, and the playback rail belong to the recording.
"""
from cinema import sync_playwright, file, qa, release, encoder
from spotlight import driver as base
import sys
board="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;width:1280px;height:720px;color:#f3dbab;overflow:hidden;
 font:500 19px "Noto Sans CJK SC",sans-serif;
 background:radial-gradient(ellipse at 23% -9%,#24463b,transparent 73%),linear-gradient(112deg,#102a22,#091d19)}
header,footer{position:absolute;left:43px;right:43px;display:flex;align-items:center}
header{top:0;height:74px;gap:14px}
header strong{font:700 28px "Liberation Serif",serif;letter-spacing:-.8px}
header svg{width:38px;height:38px}
nav{margin-left:auto;display:flex;position:relative;width:648px}
nav span{text-align:center;width:108px;color:#a0b7a7;font-size:17px;letter-spacing:.08em}
nav span.selected{color:#ffda93}
#index{bottom:-11px;left:33px;width:42px;position:absolute;height:2px;border-radius:2px;background:linear-gradient(90deg,#ac7337,#fada99,#b8834a)}
#index:before{content:"";position:absolute;top:-1.5px;width:5px;height:5px;left:18px;background:#ffe5aa;rotate:45deg;box-shadow:0 0 6px #ffd88d}
main{width:1198px;height:521px;position:absolute;left:50%;top:348px;translate:-50% -50%;overflow:hidden;isolation:isolate;border-radius:25px;
 box-shadow:0 0 0 1px #bea77668,0 1px #071611,0 8px 24px #07181055}
iframe{position:absolute;width:1440px;height:900px;border:0;display:block;transform-origin:0 0;background:#142a23}
footer{height:91px;bottom:0;gap:22px}
footer b{font:italic 29px "Liberation Serif",serif;color:#e8bc75;letter-spacing:.02em}
footer i{width:1px;height:23px;background:#c3ba8157}
footer span{font-size:23px;letter-spacing:.045em;color:#faf0d2}
aside{margin-left:auto;width:260px;position:relative;height:3px;border-radius:20px;background:#455d4e}
aside div{position:absolute;inset:0;transform-origin:left;background:linear-gradient(90deg,#b7823b,#f9d69e);box-shadow:0 0 11px #edaf5330;border-radius:20px}
</style>
<header id="mark"><strong>SCUT Insight</strong>
<nav><span>检索</span><span>原句</span><span>核对</span><span>排名</span><span>主题</span><span>阅览室</span><i id="index"></i></nav></header>
<main><iframe src="/desk#home"></iframe></main>
<footer><b></b><i></i><span></span><aside><div></div></aside></footer></html>"""
# Use the same offline clock and pointer events as the close-up.
driver=base.split(' let index=0;')[0]+""" let index=0;
 const one=s=>document.querySelector(s);
 const press=(s,x=.5,y=.5)=>gesture(s,'pointerdown',x,y);
 function lift(s,x=.5,y=.5){gesture(s,'pointerup',x,y);one(s).click();}
 function go(k){one('.navigation [data-page="'+k+'"]').click();}
 function weight(n){const knob=one('#weight-knob');knob.value=n;knob.dispatchEvent(new Event('input',{bubbles:true}));}
 const actions=[
 [100,()=>press('[data-method=tfidf]')],
 [200,()=>lift('[data-method=tfidf]')],
 [485,()=>press('[data-method=bm25]')],
 [585,()=>lift('[data-method=bm25]')],
 [690,()=>gesture('.key','pointerenter',.41,.41)],
 [805,()=>press('.key',.35,.3)],
 [1095,()=>lift('.key',.35,.3)],
 [3585,()=>press('.result .expand')],[3695,()=>lift('.result .expand')],
 [4260,()=>press('.result .save')],[4380,()=>lift('.result .save')],
 [5220,()=>one('.result [data-action=verify]').click()],
 [7970,()=>go('rank')],
 [9030,()=>press('.rank-row[data-lane="TF-IDF"]')],
 [9150,()=>lift('.rank-row[data-lane="TF-IDF"]')],
 [11430,()=>go('atlas')],
 [12050,()=>one('.node[data-key="国际合作"]').click()],
 [15270,()=>go('room')],
 [18230,()=>press('[data-place=bridge]')],
 [18330,()=>lift('[data-place=bridge]')],
 [19060,()=>gesture('.reflections','pointerdown',.62,.49)]
 ];
 // A macro crop of the current live viewport. No repositioning of controls
 // or alteration of artwork inside the document.
 const shots={
  home:[0,103,82,1234,537,'按下黄铜检索键，盘面显示找到几篇报道'],
  results:[1,94,81,1252,613,'展开原段，收藏提到 43 位歌手的那一句'],
  verify:[2,96,224,1248,575,'对照保存的网页，逐字核对这段英文'],
  rank:[3,100,228,1240,649,'改变标题权重，金线跟着同一篇报道移动'],
  atlas:[4,103,230,1234,565,'点亮国际合作，沿着光线找到对应的报道'],
  room:[5,104,83,1232,395,'换个角度看日出，轻点湖面泛起涟漪']
 };
 const instant=1100;
 const v=()=>document.body.dataset.view;
 window.shot=async t=>{
  const end=t+instant;
  do{
   now=Math.min(end,now+1000/30);
   const at=now-instant;
   animate();
   while(index<actions.length&&actions[index][0]<=at){actions[index++][1]();}
   for(const [id,data] of [...timers.entries()]){
    if(data.at<=now){timers.delete(id);data.cb(...data.argv);}
   }
   if(at>=9790&&at<=11000){
    const u=Math.min(1,(at-9790)/1180);
    const move=q=>.5-.5*Math.cos(q*Math.PI);
    const w=u<.48?30+65*move(u/.48):95-79*move((u-.48)/.52);
    weight(Math.round(w));
   }
   for(const [id,cb] of [...requests.entries()])if(requests.delete(id))cb(now);
   animate();await Promise.resolve();
  }while(end-now>.001);
  const view=v();
  const sun=one('.disc')?.getAnimations().find(a=>a.animationName==='daybreak');
  if(view==='room'&&one('.by-bridge')&&!(sun?.currentTime>2820))throw Error('Camera change lost the incoming daylight');
  const set=shots[view];
  return {view,set,t,brightness:one('.dial-reading')?.textContent,
          evidence:!!one('.slip.opened'),saved:!!one('.result .save.filled'),
          count:document.querySelectorAll('.star-card.arrived').length,bridge:!!one('.by-bridge')};
 };
})();"""
update="""async t=>{
 const f=document.querySelector('iframe'),win=f.contentWindow;
 const state=await win.shot(t);
 const [index,x,y,w,h,caption]=state.set;
 const stage=f.parentNode;
 const scale=Math.min(1198/w,543/h);
 stage.style.width=w*scale+'px';stage.style.height=h*scale+'px';
 f.style.transform='scale('+scale+') translate('+-x+'px,'+-y+'px)';
 const all=[...document.querySelectorAll('nav span')];
 all.forEach((el,j)=>el.classList.toggle('selected',j===index));
 const start=[0,2975,5220,7970,11430,15270][index];
 const u=Math.min(1,Math.max(0,(t-start)/345));
 const q=1-Math.pow(1-u,3);
 const pos=index===0?0:108*(index-1+q);
 document.querySelector('#index').style.transform='translateX('+pos+'px) scaleX('+(1+.53*Math.sin(Math.PI*u))+')';
 const note=document.querySelector('footer span');
 note.textContent=caption;note.style.opacity=index===0?1:.48+.52*q;note.style.transform='translateY('+(index===0?0:6*(1-q))+'px)';
 document.querySelector('footer b').textContent='0'+(index+1);
 document.querySelector('aside div').style.transform='scaleX('+Math.min(1,t/20000)+')';
 if(!document.querySelector('header svg')){
  document.querySelector('#mark').prepend(win.document.querySelector('.brand svg').cloneNode(true));
 }
 return state;
}"""
def run(sample=False):
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
  page=b.new_page(viewport=dict(width=1280,height=720),device_scale_factor=1.25,locale='zh-CN')
  errors=[]
  def route(r):
   u=r.request.url.split('#')[0]
   if u=='https://motion.test/':r.fulfill(body=board,content_type='text/html;charset=utf-8')
   elif u=='https://motion.test/desk':r.fulfill(path=str(file),content_type='text/html;charset=utf-8')
   else:errors.append(u);r.abort()
  page.route('**/*',route);page.add_init_script(driver)
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto('https://motion.test/')
  page.evaluate("""async()=>{const doc=document.querySelector('iframe').contentDocument;
    await Promise.all([document.fonts.ready,doc.fonts.ready])}""")
  page.wait_for_timeout(450)
  if sample:
   times=[0,380,960,1570,2220,2825,3120,3520,4140,4830,5660,6660,7820,8950,9400,10100,11200,11880,12620,13190,14030,14980,16230,17990,18510,19330]
  else:
   movie=encoder(release/'SCUT-Motion.mp4')
   times=[i*1000/30 for i in range(600)]
  scenes=[];flags=set()
  for n,t in enumerate(times):
   st=page.evaluate(update,t)
   if not scenes or st['view']!=scenes[-1]:scenes.append(st['view'])
   if st.get('brightness')=='2 篇相关报道':flags.add('dial')
   if st['saved'] and st['evidence']:flags.add('pin')
   if st['count']==5:flags.add('atlas')
   if st['bridge']:flags.add('bridge')
   assert not errors,errors
   frame=page.screenshot(type='jpeg',quality=95)
   if sample:(qa/('macro-%05d.jpg'%t)).write_bytes(frame)
   else:movie.stdin.write(frame)
   if sample or n%60==0:print(n,round(t),st['view'],sorted(flags),flush=True)
  if not sample:movie.stdin.close();assert movie.wait()==0
  assert scenes==['home','results','verify','rank','atlas','room'] and len(flags)==4,(scenes,flags)
  b.close()
if __name__=='__main__':run('--sample' in sys.argv)
