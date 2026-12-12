// Optional scene studies. Each animation ends at a still image and may be interrupted.
import { motionOK } from './util.js';
import { signalHeight, engraving } from '../studio/art.js';

const running = new WeakMap();
const clamp = t => Math.max(0,Math.min(t,1));
const ease = t => clamp(t)**2*(3-2*clamp(t));
const tau = Math.PI*2;

function sequence(el, duration, paint) {
  cancelAnimationFrame(running.get(el));
  const start = performance.now();
  function draw(now) {
    const ms = !motionOK() || !el.offsetWidth ? duration : Math.max(0,now-start);
    paint(Math.min(1,ms/duration));
    if (ms < duration) running.set(el,requestAnimationFrame(draw));
    else running.delete(el);
  }
  draw(start);
}

function layer(root) {
  let paper = root.querySelector('.study');
  if (!paper) {
    paper = document.createElement('canvas');
    paper.className = 'study';
    paper.setAttribute('aria-hidden','true');
    root.append(paper);
  }
  const w = root.clientWidth, h = root.clientHeight;
  const scale = Math.min(2,devicePixelRatio);
  paper.width = w*scale;
  paper.height = h*scale;
  const ctx = paper.getContext('2d');
  ctx.scale(scale,scale);
  return {paper,ctx,w,h};
}

function glow(c,x,y,r,ink,alpha=1) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,ink);
  g.addColorStop(1,ink+'00');
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle=g;
  c.fillRect(x-r,y-r,r*2,r*2);
  c.restore();
}

const watching = new WeakSet();
export function lakeLight(root,entering=true) {
  if (!watching.has(root)) {
    watching.add(root);
    let width=root.clientWidth;
    new ResizeObserver(()=>{
      if (root.clientWidth && root.clientWidth!==width) {
        width=root.clientWidth;
        lakeLight(root,false);
      }
    }).observe(root);
  }
  const {paper,ctx:c,w,h} = layer(root);
  const sail = root.querySelector('.sail');
  const disc = getComputedStyle(root,'::before');
  const sun = parseFloat(disc.left)+parseFloat(disc.width)/2;
  const water = h*608/850;
  sequence(paper,entering ? 3350 : 1950,t=>{
    c.clearRect(0,0,w,h);
    const part = entering ? ease(t*1.48) : 1;
    if (part < 1) {
      // Two veils roll out of the valley at different speeds.
      c.save();
      c.scale(w/960,h/850);
      for (const side of [-1,1]) {
        for (let i=0;i<6;i++) {
          c.save();
          c.translate(480+side*(72*i+part*(640-32*i)),517+65*Math.sin(i*2+part*3));
          c.scale(1,.33+.11*Math.cos(i));
          glow(c,0,0,540,'#fbfcf3',.87*(1-part));
          c.restore();
        }
      }
      c.restore();
    }
    // Small broken horizontal flecks reflect the disc. Nearer crests are wider.
    const phase = ease(t)*tau;
    for(let i=0;i<110;i++) {
      const z=(i+.5)/110;
      const x=sun+Math.sin(99*i)*(5+z*w*.032)+4*Math.sin(i+phase);
      const y=water+z*h*.236;
      const shimmer=.5+.5*Math.cos(i*93+phase*4);
      c.fillStyle=i%3?'#df7239':'#ffc454';
      c.globalAlpha=part*(1-z*z)*(.31+.65*shimmer);
      c.fillRect(x,y,(3+z*15)*(.55+shimmer),1.1+z*1.4);
    }
    c.globalAlpha=1;
    const hull=sail.getBoundingClientRect(), box=root.getBoundingClientRect();
    const x=hull.left+hull.width/2-box.left, y=hull.bottom-box.top-3, width=sail.offsetWidth;
    // A fragmented inverted sail tracks the boat during rapid course changes.
    for (let i=0;i<25;i++){
      const z=i/25, drift=Math.sin(4*i+phase*2)*width*(.024+.09*z);
      c.fillStyle='#ab4628';
      c.globalAlpha=.65*(1-z);
      c.fillRect(x+drift,y+i*width*.024,width*(.39-.36*z),width*.016);
      c.fillStyle='#214946';
      c.fillRect(x+drift-width*.033,y+i*width*.024,width*.03,width*.02);
      if(i<5)c.fillRect(x+drift-width*.42,y+i*width*.024,width*.86,width*.014);
    }
    c.globalAlpha=1;
    for (let i=0;i<3;i++){
      const p=clamp((t-i*.139)*1.46);
      if (!p || p===1) continue;
      c.beginPath();
      c.ellipse(x,y+3,width*(.34+p*1.28),3+11*p,0,0,tau);
      c.strokeStyle='rgba(33,96,101,'+(.6*Math.sin(p*Math.PI))+')';
      c.stroke();
    }
  });
}

export function intaglio(stack) {
  const card=stack.querySelector('[aria-pressed=true]');
  if (!card) return;
  const canvas=card.querySelector('canvas');
  const k=[...stack.children].indexOf(card);
  sequence(canvas,2130,t=>engraving(canvas,k,t));
}

// Sweep through two strands of the existing background illustration. These
// are decorative, independent of the scores computed by the ranker.
export function duet(root) {
  const {paper,ctx:c,w,h}=layer(root);
  const band = root.querySelector('canvas:not(.study)');
  const ox=band.offsetLeft, oy=band.offsetTop, bw=band.offsetWidth, bh=band.offsetHeight;
  const x=u=>ox+u*bw;
  const y=(u,s,k)=>oy+signalHeight(u,s,k)*bh/650;
  sequence(paper,2450,t=>{
    c.clearRect(0,0,w,h);
    if(t===1)return;
    c.save();
    c.globalCompositeOperation='lighter';
    const strength=ease(t*9)*ease((1-t)*5);
    for (const k of [0,1]) {
      const u=.225+(Math.min(.935,(w-5-ox)/bw)-.225)*(.8*t+.2*ease(t));
      const hue=k?'#ffad57':'#33ddda';
      const cy=y(u,.5,k);
      for(let i=0;i<23;i++) {
        const s=i/22;
        const g=c.createLinearGradient(x(u-.23),0,x(u),0);
        g.addColorStop(0,hue+'00');
        g.addColorStop(.84,hue);
        g.addColorStop(1,'#fffad6');
        c.strokeStyle=g;
        c.globalAlpha=strength*(i===11?.92:.235);
        c.lineWidth=i===11?1.8:.84;
        c.beginPath();
        for(let j=0;j<=74;j++) {
          const a=u-.23*(1-j/74);
          c.lineTo(x(a),y(a,.5+(s-.5)*ease((74-j)/35),k));
        }
        c.stroke();
      }
      c.globalAlpha=strength;
      glow(c,x(u),cy,25,hue,.72);
      glow(c,x(u),cy,7,'#fffce1');
      c.fillStyle='#fff';
      c.beginPath();c.arc(x(u),cy,2.3,0,tau);c.fill();
      if(k && Math.abs(y(u,.5,0)-cy)<18) {
        c.globalAlpha*=1-Math.abs(y(u,.5,0)-cy)/18;
        for(const sign of [-1,1]){
          c.beginPath();
          c.moveTo(x(u)-2,cy);c.lineTo(x(u),cy+sign*22);c.lineTo(x(u)+2,cy);c.fill();
        }
      }
    }
    c.restore();
  });
}
