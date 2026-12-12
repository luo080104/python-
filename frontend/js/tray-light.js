// Material ④. Film seconds drive an isolated study. The real tray gets its
// state only from import events and never reads this film clock.
export const LIGHT_SECONDS = 9.4;

function ease(t) {
  t = Math.max(0, Math.min(1,t));
  return t*t*(3-2*t);
}

export function platePose(t) {
  const gate = (start, duration, release) =>
    ease((t-start)/duration) * (1-ease((t-release)/.32));
  return {
    pressed:gate(1.19,.16,1.42) + gate(7.79,.17,8.04),
    beads:Array.from({length:5}, (_,i)=>gate(1.63+.39*i,.34,8.69-.065*i)),
    slots:Array.from({length:4}, (_,i)=>gate(3.66+.45*i,.39,8.39-.08*i)),
    bar:gate(5.59,1.04,8.05),
    transfer:gate(6.51,.18,6.86),
    done:gate(6.75,.68,8.02),
  };
}

export function drawPlate(canvas, t) {
  const ctx = canvas.getContext('2d');
  const pose = platePose(t);
  const scale = Math.min(2,window.devicePixelRatio || 1);
  const w = Math.round(canvas.clientWidth*scale), h = Math.round(canvas.clientHeight*scale);
  if (!w || !h) return;
  if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
  const unit = Math.min(w/439,h/362);
  ctx.setTransform(unit,0,0,unit,w/2,h/2);
  ctx.clearRect(-w/unit/2,-h/unit/2,w/unit,h/unit);
  ctx.scale(1,.84);
  ctx.rotate(-Math.PI*.225);
  ctx.translate(-153,-134);
  function fill(gradient, stops) {
    stops.forEach(([offset,color])=>gradient.addColorStop(offset,color));
    return gradient;
  }
  const linear = (y,height,stops) => fill(ctx.createLinearGradient(0,y,0,y+height),stops);
  function pill(x,y,width,height,paint,radius=height/2) {
    ctx.beginPath();
    ctx.roundRect(x,y,width,height,radius);
    ctx.fillStyle=paint;
    ctx.fill();
  }
  function shine(x,y,r,amount) {
    if (!amount) return;
    ctx.save();
    ctx.globalAlpha=amount;
    const light=fill(ctx.createRadialGradient(x,y,0,x,y,r),[[0,'#b6ffa0c9'],[.5,'#adff8548'],[1,'#afff8400']]);
    pill(x-r,y-r,2*r,2*r,light);
    ctx.restore();
  }
  function well(x,y,width,height) {
    pill(x-1,y+1,width+2,height+2,'#fcfff4');
    pill(x+.8,y-1,width,height,linear(y,height,[[0,'#a6aca5'],[1,'#edf4eb']]));
    pill(x,y,width,height,linear(y,height,[[0,'#a4aea0'],[.16,'#c8cfc4'],[.7,'#dfe3da'],[1,'#f8fbf4']]));
    pill(x+1.7,y+3,width-4,height-4,linear(y,height,[[0,'#c2c8bd'],[.22,'#d7dcd1'],[.9,'#e7ebe2']]));
  }
  function channel(x,y,width,height,p) {
    well(x,y,width,height);
    if (!p) return;
    const end=height+(width-height)*p;
    const front=x+end-height/2;
    const strength=Math.min(1,p*6);
    shine(front,y+height*.50,41,strength*(.32+.58*Math.sin(p*Math.PI)));
    ctx.save();
    ctx.globalAlpha=strength;
    pill(x+1,y+1,end-2,height-2,linear(y,height,[
      [0,'#379d49'],[.22,'#a2ee86'],[.6,'#ccffae'],[.85,'#a4fc86'],[1,'#62cd57']]));
    ctx.clip();
    // The moving meniscus focuses light on the bottom of the channel.
    const r=height*.53;
    pill(front-r,y,r*2,height,fill(ctx.createRadialGradient(front,y+r,0,front,y+r,r),[
      [0,'#9eff7266'],[.64,'#6fe06a94'],[.88,'#43b842bd'],[1,'#baff90af']]));
    pill(x+5,y+3,Math.max(1,end-15),1.4,'#fafff199');
    pill(front-3,y+2,6,2,'#ffffffcf');
    ctx.restore();
  }

  // The rim and the lower face are offset in the same direction on all
  // wells. The small specular arcs remain fixed under the studio light.
  ctx.save();
  ctx.shadowColor='#46594140';
  ctx.shadowOffsetY=(3+pose.pressed*4)*unit;
  ctx.shadowBlur=16*unit;
  pill(0,1,306,268,'#b8c2b6',32);
  ctx.restore();
  pill(0,-1,306,268,'#f8fbf4',32);
  pill(1,0,304,266,fill(ctx.createLinearGradient(0,0,300,255),[[0,'#f2f5ee'],[.51,'#dce1d8'],[1,'#ecefe8']]),31);
  pose.beads.forEach((p,i)=>{
    const x=39+57*i, y=42;
    well(x-20,y-20,40,40);
    if (!p) return;
    shine(x,y,55,.6*p);
    ctx.save();
    const squash=1-.12*Math.sin(2*Math.PI*p);
    ctx.translate(x,y-3*p+2*Math.sin(Math.PI*2*p));
    ctx.scale(1/squash,squash);
    ctx.globalAlpha=p;
    const glass=fill(ctx.createRadialGradient(-5,-6,0,0,0,20),[[0,'#d2ffc0'],[.4,'#99f276'],[.72,'#75e665'],[.84,'#baff8f'],[.95,'#5cc853'],[1,'#9eff77']]);
    pill(-20,-20,40,40,glass);
    ctx.strokeStyle='#ffffffba';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.arc(0,0,16.8,3.49,5.12);ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,17,.04,.92);ctx.stroke();
    ctx.lineWidth=3.3;ctx.strokeStyle='#faffed';ctx.lineCap=ctx.lineJoin='round';
    ctx.setLineDash([25,25]);
    ctx.lineDashOffset=25*(1-ease((p-.15)/.78));
    ctx.beginPath();ctx.moveTo(-8,-1);ctx.lineTo(-2,6);ctx.lineTo(9,-6);ctx.stroke();
    ctx.restore();
  });
  // A clear drop crosses the lip of each recess before its green check
  // seats. Its moving caustic is on the plate, underneath the glass.
  if (t>=1.46 && t<3.56) {
    const phase = (t-1.63)/.39;
    const f = phase - Math.floor(phase);
    const rise = Math.sin(Math.PI*f);
    const x = 39+57*(Math.floor(phase)+.65*f + .35*ease(f));
    const y = 42-10*rise;
    const r = 12+3*rise;
    ctx.save();
    ctx.globalAlpha = ease((t-1.46)/.16)*(1-ease((t-3.19)/.37));
    ctx.save();
    ctx.translate(x-4,46+rise*5);
    ctx.scale(1.1,.68);
    pill(-16,-16,32,32,fill(ctx.createRadialGradient(0,0,1,0,0,16),[[0,'#22392248'],[1,'#52615100']]));
    ctx.restore();
    const water=fill(ctx.createRadialGradient(x+3,y+4,0,x,y,r),
      [[0,'#c5ffaf22'],[.47,'#ffffff26'],[.79,'#ffffffaf'],[.93,'#7d9d8d78'],[1,'#f8fffec9']]);
    pill(x-r,y-r,r*2,r*2,water);
    ctx.strokeStyle='#fbfff5';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x,y,r-3,3.4,4.72);ctx.stroke();
    ctx.restore();
  }
  pose.slots.forEach((p,i)=>channel(19+i*68,83,63,19,p));
  channel(19,124,267,16,pose.bar);
  well(18,162,270,82);
  const y=164+pose.pressed*6;
  const p=pose.done;
  ctx.save();
  ctx.shadowBlur=(6-4*pose.pressed)*unit;ctx.shadowColor='#45554670';
  ctx.shadowOffsetY=(4-3*pose.pressed)*unit;
  pill(23,y+5,260,68,'#b4bcb0');
  ctx.restore();
  pill(23,y,260,67,linear(y,67,[[0,'#f8fbf2'],[.35,'#e7eae4'],[.87,'#dfe3dc'],[1,'#fff']]));
  if (pose.transfer) {
    // The last bead crosses the lip first, then draws a narrow neck behind it.
    const u=ease((t-6.51)/.34);
    const x=278-14*u, cy=132+49*u;
    ctx.save();
    ctx.globalAlpha=pose.transfer;
    shine(x,cy,42,.7);
    ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(278,132);ctx.quadraticCurveTo(283,cy,x,cy);
    ctx.lineWidth=3+8*pose.transfer;ctx.strokeStyle='#8ee972cd';ctx.stroke();
    const r=8+5*u;
    pill(x-r,cy-r,2*r,2*r,fill(ctx.createRadialGradient(x-3,cy-4,1,x,cy,r),
      [[0,'#f6fff4'],[.3,'#c2ff80'],[.78,'#7de664'],[1,'#56c451']]));
    ctx.restore();
  }
  if (p) {
    const front=250-193*p;
    shine(front,y+38,72,Math.min(1,5*p)*.8);
    ctx.save();
    ctx.globalAlpha=Math.min(1,6*p);
    ctx.beginPath();ctx.roundRect(23,y,260,67,33.5);ctx.clip();
    const radius=33+7*Math.sin(3*Math.PI*p)*(1-p);
    pill(front-radius,y,284-front+radius,67,linear(y,67,[
      [0,'#50ce54'],[.06,'#c5ffa6'],[.28,'#9afc7b'],[.75,'#87f267'],[.93,'#71e55b'],[1,'#ceffac']]),radius);
    ctx.clip();
    ctx.strokeStyle='#ecffd2ad';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(front,y+33,30,1.9,3.7);ctx.stroke();
    pill(front-13,y+62,270-front,1.5,'#deffbf');
    ctx.restore();
  }
  pill(48,y+4,210,2,'#fff9');
  ctx.fillStyle='#203428';ctx.textAlign='center';ctx.font='600 17px monospace';
  ctx.fillText(p>.82?'DONE !':'UPLOAD',153,y+40);
}
