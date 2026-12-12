// A sheet folds about a moving crease. Reflect only the lifted part of the
// old sheet, so its unturned edge and the new print never slide together.
import { motionOK, h } from './util.js';
import { printCover } from '../studio/art.js';

const clamp = n => Math.max(0, Math.min(1, n));

export function foldGeometry(width, height, amount, direction) {
  const p = clamp(amount);
  const angle = -.19 * Math.sin(Math.PI * p);
  const edge = (direction > 0 ? 1-p : p) * width;
  return {edge, angle:angle*direction, middle:height/2};
}

function fold(ctx, old, next, amount, dir) {
  const {width:w,height:h}=ctx.canvas;
  const {edge,angle,middle}=foldGeometry(w,h,amount,dir);
  const span=w+h;
  ctx.clearRect(0,0,w,h);
  ctx.drawImage(next,0,0);
  ctx.save();
  ctx.translate(edge,middle);
  ctx.scale(dir,1);
  ctx.rotate(angle*dir);
  const base=ctx.getTransform();
  const side=sign=>{
    ctx.beginPath();
    ctx.rect(0,-span,span*sign,2*span);
    ctx.clip();
  };
  ctx.save();
  side(-1);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.drawImage(old,0,0);
  ctx.restore();

  // Shading is calculated in the crease's own coordinate system.
  const radius=w*(.015+.075*Math.sin(Math.PI*amount));
  const shadow=ctx.createLinearGradient(0,0,radius,0);
  shadow.addColorStop(0,'#281a0db0');
  shadow.addColorStop(1,'#54361900');
  ctx.fillStyle=shadow;
  ctx.fillRect(0,-span,radius,2*span);

  ctx.save();
  side(-1);
  ctx.scale(-1,1);
  const inverse=base.inverse();
  ctx.transform(inverse.a,inverse.b,inverse.c,inverse.d,inverse.e,inverse.f);
  ctx.shadowColor='#4329075a';
  ctx.shadowBlur=radius*.52;
  ctx.fillStyle='#e8cca0';
  ctx.fillRect(0,0,w,h);
  ctx.shadowBlur=0;
  ctx.globalAlpha=.12;
  ctx.drawImage(old,0,0);
  ctx.globalAlpha=1;
  ctx.beginPath(); ctx.rect(0,0,w,h); ctx.clip();
  ctx.setTransform(base);
  const shade=ctx.createLinearGradient(-radius*2.7,0,0,0);
  for(const [at,color] of [[0,'#71461a00'],[.45,'#be854957'],[.83,'#fff8dfda'],[.97,'#fff9e7f5'],[1,'#a27243']])
    shade.addColorStop(at,color);
  ctx.fillStyle=shade;
  ctx.fillRect(-radius*2.7,-span,radius*2.7,2*span);
  ctx.restore();
  ctx.restore();
}

export function bindPaper(panel, disc, count, commit) {
  const sheet=h('canvas',{class:'folding-sheet',hidden:true,'aria-hidden':'true'});
  panel.append(sheet);
  let index=0, frame=0, pointer=null, startX=0, progress=0, dir=1;
  let old, next;
  const cache=new Map();
  function print(i) {
    const motif=i%4;
    if (!cache.has(motif)) {
      const art=document.createElement('canvas');
      printCover(art,motif);
      cache.set(motif,art);
    }
    return cache.get(motif);
  }
  function setPage(i,d) {
    index=i;
    const art=print(index);
    disc.width=art.width;
    disc.height=art.height;
    disc.getContext('2d').drawImage(art,0,0);
    commit(index,d);
  }
  setPage(0,0);
  if (count<2) return;
  panel.classList.add('turnable');
  const adjacent=d=>(index+d+count)%count;
  const finish=()=>{
    cancelAnimationFrame(frame);
    sheet.hidden=true;
    panel.classList.remove('folding');
    progress=0;
    old=next=null;
  };
  function prepare(d) {
    finish();
    dir=d;
    panel.classList.add('folding');
    const w=panel.clientWidth, height=panel.clientHeight;
    const scale=Math.min(devicePixelRatio,1.6);
    const rotation=parseFloat(getComputedStyle(disc).rotate)||0;
    const make=i=>{
      const canvas=document.createElement('canvas');
      canvas.width=sheet.width=Math.round(w*scale);
      canvas.height=sheet.height=Math.round(height*scale);
      const c=canvas.getContext('2d');
      const paper=c.createLinearGradient(0,0,canvas.width,0);
      paper.addColorStop(0,'#f0d8af');
      paper.addColorStop(1,'#f6e2bc');
      c.fillStyle=paper;
      c.fillRect(0,0,canvas.width,canvas.height);
      c.translate(canvas.width/2,canvas.height/2);
      c.rotate(rotation*Math.PI/180);
      const size=disc.clientWidth*scale;
      c.drawImage(print(i),-size/2,-size*.375,size,size*.75);
      return canvas;
    };
    old=make(index);
    next=make(adjacent(dir));
    sheet.hidden=false;
  }
  function draw(p) {
    progress=clamp(p);
    fold(sheet.getContext('2d'),old,next,progress,dir);
  }
  function settle(accept) {
    const from=progress, to=accept?1:0;
    if (accept) setPage(adjacent(dir),dir);
    const start=performance.now();
    const duration=170+630*Math.abs(to-from);
    const tick=now=>{
      if (!sheet.isConnected || !motionOK() || now-start>=duration) {finish();return;}
      const t=clamp((now-start)/duration);
      draw(from+(to-from)*(.5-.5*Math.cos(t*Math.PI)));
      frame=requestAnimationFrame(tick);
    };
    tick(start);
  }
  panel.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0 || pointer!==null) return;
    finish();
    pointer=e.pointerId;
    startX=e.clientX;
    panel.setPointerCapture(pointer);
  };
  panel.onpointermove=e=>{
    if (pointer!==e.pointerId) return;
    const delta=startX-e.clientX;
    if (!old && Math.abs(delta)<6) {progress=0;return;}
    const d=delta>=0?1:-1;
    if (motionOK()){
      if (!old || d!==dir) prepare(d);
      draw(Math.abs(delta)/panel.clientWidth);
    } else {
      dir=d;
      progress=clamp(Math.abs(delta)/panel.clientWidth);
    }
  };
  const end=e=>{
    if (e.pointerId!==pointer) return;
    pointer=null;
    const accept=e.type==='pointerup' && progress>=.19;
    if (old) settle(accept);
    else {
      if (accept) setPage(adjacent(dir),dir);
      finish();
    }
  };
  panel.onpointerup=panel.onpointercancel=panel.onlostpointercapture=end;
  return d=>{
    pointer=null;
    if (!motionOK()) { finish();setPage(adjacent(d),d);return; }
    prepare(d);
    settle(true);
  };
}
