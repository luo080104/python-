// Both plates use the 960 × 640 coordinates of the campus engraving.
// The roof stays fixed. Only the sky behind its cut edges is repainted.
import { motionOK } from './util.js';

const smooth = n => {
  const t = Math.min(1, Math.max(0, n));
  return t*t*(3-2*t);
};

export function dawnAt(ms) {
  const lift = smooth((ms-310)/2150);
  return {
    x: 494 + 116*lift,
    y: 352 - 151*lift,
    light: Math.sin(Math.PI*lift),
    flight: smooth((ms-120)/2750)
  };
}

function birds(c, flight) {
  c.strokeStyle = '#254d42';
  c.lineCap = 'round';
  c.lineWidth = 2;
  const flock = [[278,108,1.2],[245,95,.9],[218,82,.68],[204,123,1],[176,141,.8],[141,148,.6],[109,135,.55]];
  for (const [i,[x,y,k]] of flock.entries()) {
    const u = x + flight*(90+24*k);
    const v = y + (1-flight)*(60-5*i);
    const beat = Math.sin(17*flight+i*1.8);
    c.beginPath();
    for (const sign of [-1,1]) {
      c.moveTo(u,v);
      c.quadraticCurveTo(u+sign*5*k,v-6*k, u+sign*13*k,v-(4+beat*6+sign*2)*k);
    }
    c.stroke();
  }
}

function paint(c, ms) {
  const {x,y,light,flight} = dawnAt(ms);
  c.clearRect(0,0,960,640);
  const wash = (cx,cy,r,color,opacity) => {
    const g = c.createRadialGradient(cx,cy,0,cx,cy,r);
    g.addColorStop(0,`rgba(${color},${opacity})`);
    g.addColorStop(1,`rgba(${color},0)`);
    c.fillStyle = g;
    c.fillRect(cx-r,cy-r,2*r,2*r);
  };
  c.save();
  c.scale(1,.55);
  wash(353,315,346,'78,131,132',.31*(1-flight));
  wash(579,416,373,'255,163,55',.18+.68*light);
  c.restore();

  birds(c,flight);
  // Keep the disc off the paper until the ink wipe covers the full roof.
  if (ms < 530) return;
  c.save();
  c.globalAlpha = smooth((ms-530)/210);
  // The first amber rim deepens to vermilion as the disc clears the tiles.
  const r = 147;
  const sun = c.createLinearGradient(x,y-r,x,y+60);
  sun.addColorStop(0,`rgb(240,${108+96*light},${59+55*light})`);
  sun.addColorStop(.36,`rgb(223,${82+54*light},49)`);
  sun.addColorStop(1,'#be422b');
  c.fillStyle = sun;
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fill();

  // A few broken streaks of unprinted paper move across the face of the sun.
  c.fillStyle = '#fff2c6';
  for (const [left,top,w,h] of [[532,111,96,2],[560,116,40,1],[684,143,132,3],
    [662,149,98,1.5],[710,155,134,1],[440,180,217,2],[701,226,140,2]]) {
    const a = left+flight*38;
    c.beginPath();
    c.moveTo(a,top);
    c.lineTo(a+w*.63,top-h);
    c.lineTo(a+w,top);
    c.lineTo(a+w*.28,top+h*.6);
    c.fill();
  }
  c.restore();
}

// A rapid close/reopen starts a fresh morning. Changing the article within
// this dialog keeps the same sky, even if the sun is still rising.
const frames = new WeakMap();
export function sunrise(room) {
  const sky = room.querySelector('.morning');
  if (!frames.has(sky)) {
    const scale = Math.min(2,window.devicePixelRatio || 1);
    sky.width = 960*scale;
    sky.height = 640*scale;
    room.addEventListener('close', () => {
      if (!room.open) cancelAnimationFrame(frames.get(sky));
    });
  }
  cancelAnimationFrame(frames.get(sky));
  const c = sky.getContext('2d');
  c.setTransform(sky.width/960,0,0,sky.height/640,0,0);
  const start = performance.now();
  const draw = now => {
    const ms = motionOK() ? Math.max(0,now-start) : 2870;
    paint(c,ms);
    if (ms < 2870) frames.set(sky,requestAnimationFrame(draw));
    else frames.set(sky,0);
  };
  draw(start);
}
