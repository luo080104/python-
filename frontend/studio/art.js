// Original illustrations. Draw in logical coordinates, then scale to the display.
function surface(canvas,w,h,seed=730) {
  const ratio=Math.min(2,window.devicePixelRatio||1);
  canvas.width=w*ratio;canvas.height=h*ratio;
  const c=canvas.getContext('2d');c.scale(ratio,ratio);
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const line=(pts,ink,l=1,paint='')=>{
    c.beginPath();for(const [x,y] of pts)c.lineTo(x,y);
    if(paint){c.fillStyle=paint;c.fill()}
    if(ink){c.strokeStyle=ink;c.lineWidth=l;c.stroke()}
  };
  const rect=(x,y,a,b,fill,ink,l=1)=>{
    if(fill){c.fillStyle=fill;c.fillRect(x,y,a,b)}
    if(ink){c.lineWidth=l;c.strokeStyle=ink;c.strokeRect(x,y,a,b)}
  };
  const dot=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()};
  const gradient=(y,end,...cols)=>{
    const g=c.createLinearGradient(0,y,0,end);cols.forEach((col,i)=>g.addColorStop(i/(cols.length-1),col));return g;
  };
  return {c,random,line,rect,dot,gradient};
}
function campus(canvas, { sky = true } = {}) {
  const {c,random:R,rect,line,dot}=surface(canvas,960,640);
  const ink='#174639',bg='#f8f4e6',shade='#a8b4a1';
  c.lineJoin='round';
  if (sky) dot(598,220,157,'#d55c37');
  for(let i=0;i<520;i++){
    let x=R()*920,y=55+R()*290;
    line([[x,y],[x+R()*70,y]],i%2?'#efe0c34b':'#9273541b',R()*1.5);
  }
  for(let i=0;i<10;i++){
    const x=100+R()*300,y=72+R()*117;
    if (sky) line([[x-9,y-3],[x-4,y-3],[x,y],[x+6,y-6],[x+10,y-7]],ink,1);
  }
  // Back the gaps between stories with paper. Keep the eaves themselves
  // transparent around their contours so they occlude a separate moving sky.
  if (!sky) {
    rect(389,172,190,64,bg);
    rect(256,262,456,68,bg);
    rect(110,335,748,24,bg);
  }
  c.translate(484,0);
  function roof(x,y,w,h){
    for(let sign of [-1,1]){
      c.save(); c.translate(x,y); c.scale(sign,1);
      const top=w*.56;
      const end=i=>h-(i/w)**5*19;
      line([[0,0],[top,0],[w,h-19],[w,h-12],[w*.79,h+6],[0,h+12]],ink,1,bg);
      for(let j=0;j<11;j++){
        const pts=[];
        for(let i=0;i<=w;i+=2)pts.push([i,end(i)+j]);
        line(pts,ink,j%4===0?1.5:.6);
      }
      for(let i=0;i<w;i+=3.2){
        const u=i/w,t=top*u;
        line([[t,0],[t+(i-t)*.44,h*.63-8*u**5],[i,end(i)]],ink,i%3<1?1.6:.76);
      }
      for(let k=1;k<13;k++){
        let a=k/13;
        line([[0,h*a],[top+(w-top)*a*.7,h*a-4*a],[top+(w-top)*a,h*a-19*a]],ink,.65);
      }
      for(let b=0;b<5;b++)line([[0,-b],[top-8,-b],[top+3,-b-2],[top+14,-b-10]],ink,1);
      for(let b=0;b<9;b++)dot(top+7+b*.7,-7-b*.8,1.8,ink);
      for(let i=8;i<w-19;i+=14){
        rect(i,end(i)+8,9,5,ink);rect(i+2,end(i)+12,5,5,ink);rect(i+3,end(i)+8,2,6,bg);
      }
      c.restore();
    }
  }
  function facade(x,y,w,height,n){
    rect(x-w,y,w*2,height,bg,ink,2);
    for(let j=1;j<height;j+=4)line([[x-w,y+j],[x+w,y+j]],shade,.65);
    const pitch=2*w/n;
    for(let i=0;i<n;i++){
      const u=x-w+pitch*i;
      rect(u+4,y,5,height,ink);
      for(let story=0;story<2;story++){
        let v=y+story*height/2+10;
        let a=u+pitch*.22,b=pitch*.59,d=height*.34;
        rect(a-2,v-2,b+4,d+5,bg,ink);
        rect(a,v,b,d,ink);
        for(let k=1;k<5;k++)rect(a+b*k/5,v,1.3,d,bg);
        for(let k=1;k<7;k++)rect(a,v+k*d/7,b,1,bg);
        rect(u,v+d+6,pitch,4,bg,ink);
      }
    }
    for(let k=0;k<6;k++)rect(x-w-4,y+height+3*k,w*2+8,2,ink);
  }
  facade(0,354,376,149,17);roof(0,304,410,46);
  facade(0,293,233,210,9);roof(0,219,270,65);
  facade(0,215,105,107,5);roof(0,144,150,61);
  rect(-144,337,288,173,ink);
  for(let i=-120;i<=120;i+=48){
    rect(i-9,339,18,167,bg,ink,2);
    for(let k=0;k<6;k++)rect(i-7+k*2,340,1,160,k<3?ink:shade);
    rect(i-13,344,26,7,bg,ink);rect(i-14,488,28,20,bg,ink);
    if(i<120)for(let a=0;a<3;a++)rect(i+13+a*8,403,6,91,'',shade,.7);
  }
  roof(0,285,183,48);
  rect(-42,350,84,24,bg,ink);rect(-39,353,78,18,ink);
  c.font='11px serif';c.fillStyle=bg;c.fillText('华 南 理 工 大 学',-36,366);
  for(let i=0;i<15;i++){
    rect(-146-i*4,506+i*4,292+i*8,4,bg,ink,.9);
    rect(-146-i*4,506+i*4,292+i*8,1.7,ink);
  }
  function tree(x,y,h,level){
    const u=x+(R()-.5)*h*.91,v=y-h;
    line([[x,y],[(u+x)/2-3,y-h*.47],[u,v]],ink,Math.max(.8,h*.09));
    if(level>0){for(let k=-1;k<=1;k++)tree(u+k*h*.07,v+h*.09,h*(.48+R()*.29),level-1)}
    else{
      for(let i=0;i<62;i++){
        const a=R()*Math.PI*2,r=R()*38;
        const px=u+Math.cos(a)*r,py=v+Math.sin(a)*r*.49;
        line([[px-3,py+2],[px,py-2],[px+4,py+1]],R()<.18?bg:ink,1.2,ink);
      }
    }
  }
  for(let side of [-1,1]){
    for(let i=0;i<5;i++)tree((200+i*49)*side,532,25+R()*32,3);
    tree(side*372,540,110,4);
    for(let i=0;i<420;i++){
      let x=side*(R()*250+171),y=505+R()*67;
      line([[x,y],[x+side*R()*27,y]],ink,R()*1.4);
    }
  }
  for(let i=0;i<280;i++){
    let x=(R()-.5)*750,y=570+R()*36;
    line([[x,y],[x+R()*96,y]],ink,R()*.84);
  }
  for(let i=0;i<22000;i++)rect(R()*940-470,R()*568+30,1.5,1.6,R()<.7?'#fff8d745':'#153f3122');
}
export function signalHeight(u,s,k){
  return 390+Math.cos(u*5.5+.19)*64+Math.sin(u*11+s*3.7+k*2.52)*(45+155*(1-4*u*(1-u)))+Math.cos(u*18-s*3)*48+80*s;
}
function signal(canvas){
  const {c,dot,line,random:R}=surface(canvas,1600,650);
  for(let i=0;i<1300;i++)dot(R()*1600,R()*650,R()**3*1.5,'#9dbbfa70');
  c.globalCompositeOperation='lighter';
  for(let k=0;k<2;k++){
    for(let i=0;i<83;i++){
      const pts=[],s=i/82;
      for(let x=-10;x<1620;x+=4){
        const u=x/1600;
        const y=signalHeight(u,s,k);
        pts.push([x,y]);
        if(R()<.15)dot(x,y,.48+R()*.69,k?'#259bc95c':'#aa84f44c');
      }
      line(pts,k?'#1685b640':'#6651bc43',.56+Math.cos(i*.16)*.32);
    }
  }
}
function printCover(canvas, motif=0){
  const {c,dot,line,random:R,rect}=surface(canvas,800,600);
  c.translate(400,300);c.rotate(-.29);
  dot(0,0,269,'#f6eeda');
  for(let i=0;i<104;i++){
    const a=i/104*Math.PI*2,pts=[];
    for(let j=0;j<=115;j++){
      const u=j/115*Math.PI*2;
      // Different contours distinguish issues and stories without relying on colour.
      const frequency=[3,6,2,9][motif];
      const r=164+88*Math.cos(frequency*u+a)+34*Math.sin(a);
      const offset=[92,30,102,16][motif];
      pts.push([r*Math.cos(u)+offset*Math.sin(a),r*Math.sin(u)+offset*.7*Math.cos(a)]);
    }
    line(pts,'#211e17',1.7);
  }
  dot(0,0,70,'#1b1a16');dot(0,0,49,'#f04428');dot(0,0,8,'#f9ebd6');
  for(let i=0;i<58000;i++)rect(R()*920-460,R()*800-400,R()*2,1.25,R()>.5?'#ffe8bf56':'#17161733');
}
function lake(canvas, movable=false){
  const {c,random:R,line,dot,rect,gradient}=surface(canvas,1600,850);
  rect(0,0,1600,850,gradient(0,810,'#dae7e4','#fbfaf2','#ddebe5','#fffef7'));
  if (!movable) dot(1182,240,86,'#d96c4d');
  const horizon=608;
  function pine(x,y,h,alpha){
    const ink='rgba(11,57,61,'+alpha+')';
    line([[x,y],[x+.5,y-h]],ink,1.6);
    for(let j=0;j<32;j++){
      let t=R()*.77+.21,dx=R()*h*.24*(1.16-t),v=y-h*t;
      line([[x-dx,v+h*.05],[x,v-4],[x+dx*.8,v+3]],ink,.94);
    }
  }
  for(let k=0;k<6;k++){
    const pts=[];
    let drift=0;
    for(let x=-1;x<=1602;x+=2){
      let u=x/1600;
      drift=drift*.93+(R()-.5)*8;
      let y=411+k*30+Math.cos(u*13+k*1.4)*44+Math.cos(u*25+k*3.66)*21+Math.sin(u*61+k)*7;
      y+=drift+Math.sin(Math.PI*u)*118-175*Math.pow(Math.abs(2*u-1),3);
      pts.push([x,Math.min(y,horizon)]);
    }
    const col=['#98b3b96b','#7fa5a68a','#638e96a0','#496f78cc','#34616add','#153f48'][k];
    line([...pts,[1602,horizon],[-1,horizon]],null,0,gradient(282+k*32,horizon,col,k<4?'#fbfcf300':'#d8e5dc'));
    for(const [x,y] of pts){
      if(k>=3 && y<574 && R()<.52)pine(x,y+5,(k-2)*R()*23,.14*k);
      if(y<590)line([[x,y],[x+R()*15,y+R()*96]],'#153f4713',R()*3);
    }
  }
  for(let i=0;i<1700;i++){
    let x=R()*1600,y=610+R()**2*178;
    line([[x,y],[x+R()*89,y]],R()<.5?'#ffffffa0':'#5a8b941f',R()*2);
  }
  for(let x of [0,1600])for(let j=0;j<80;j++)pine(x+(x?-1:1)*R()**2*190,624,28+R()*135,.85);
  for(let i=0;i<11;i++){
    let x=260+R()*245,y=230+R()*100;
    line([[x-12,y-5],[x-5,y-4],[x,y],[x+5,y-6],[x+11,y-7]],'#16363e',1.8);
  }
  for(let i=0;i<75000;i++)rect(R()*1600,R()*850,1,1,R()<.38?'#153f4844':'#fff8dc55');
  if (movable) return;
  const x=1100,y=663;
  line([[x-41,y-6],[x-24,y+3],[x+26,y+3],[x+41,y-5]],'#153f48',2,'#153f48');
  line([[x,y],[x,y-80]],'#173837',2);
  line([[x+2,y-77],[x+22,y-42],[x+25,y-13],[x+2,y-12]],null,0,'#bb5135');
  line([[x-3,y-55],[x-29,y-10],[x-3,y-12]],null,0,'#f8f3e5');
}
function engraving(canvas,k,t=1){
  const {c,line,dot}=surface(canvas,380,300);
  c.translate(190,150);
  const t1=Math.max(0,Math.min(1,(t-.08)/.70));
  const paths=56*(.42*t1+.58*t1*t1);
  if (k===1) c.rotate(-.31);
  for(let i=0;i<Math.ceil(paths);i++){
    const pts=[],s=i/56;
    for(let j=0;j<=220*Math.min(1,paths-i);j++){
      const t=j*Math.PI/110,a=t+s*Math.PI;
      if (k===1) {
        // Alternate meridians and parallels on the same tilted globe.
        const turn=(Math.floor(i/2)+.5)*Math.PI/28;
        const lat=i%2 ? turn-Math.PI/2 : t;
        const lon=i%2 ? t : turn;
        const x=Math.cos(lat)*Math.cos(lon), z=Math.cos(lat)*Math.sin(lon);
        pts.push([115*x,115*(Math.sin(lat)*Math.cos(.29)+z*Math.sin(.29))]);
      } else {
        const r=[85+40*Math.sin(5*t+8*s),0,75+45*Math.cos(2*t+3*s),88+36*Math.sin(t*7)][k];
        pts.push([r*Math.cos(a),r*Math.sin(a)*.78]);
      }
    }
    line(pts,i+1>paths?'#a23c22':'#254534b0',i+1>paths?1.7:.87);
    if (i+1>paths) dot(...pts.at(-1),4,'#ae3926');
  }
  const strike=Math.max(0,Math.min(1,(t-.77)/.23));
  if(strike>0) {
    const a=Math.min(1,2.4*strike);
    c.globalAlpha=a;
    dot(0,0,17*(1+1.1*(1-a)+.12*Math.sin(strike*12)*(1-strike)),'#bb432a');
    c.globalAlpha=Math.sin(Math.PI*strike)*.72;
    c.strokeStyle='#ae4227';
    c.lineWidth=1.8;
    c.beginPath();c.arc(0,0,17+19*strike,0,2*Math.PI);c.stroke();
    c.globalAlpha=1;
  }
}

export { campus, engraving, lake, printCover, signal };
