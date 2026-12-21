const $ = (s,r=document)=>r.querySelector(s);
const $$ = (s,r=document)=>Array.from(r.querySelectorAll(s));
const icons = {
 home:'<path d="m3 10 9-7 9 7v10h-7v-7h-4v7H3z"/>',
 external:'<path d="M19 13v7H4V5h7M8 9h8v7M14 3h7v7"/>',
 spark:'<circle cx="12" cy="12" r="9"/><path d="M12 4v16M4 12h16M7 7l10 10M7 17 17 7"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-6 2-2 6 6-2z"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.4"/>',
 options:'<path d="M3 7h10m4 0h4M3 17h4m4 0h10"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
 stack:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
 reset:'<path d="M4 6a9 9 0 1 1-.4 11M4 2v6h6"/>',
 download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
 upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 16v5h16v-5"/>',
 plus:'<path d="M4 12h16M12 4v16"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 tab:'<path d="M4 4h16v16H4zM9 4v16M13 9h3M13 13h3"/>',
 ago:'<path d="m15 5-7 7 7 7"/>',
 pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',
 bookmark:'<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4.5L6 21z"/>',
 search:'<circle cx="10.6" cy="10.6" r="7.3"/><path d="m16 16 5 5"/>',
 right:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
 left:'<path d="M20 12H4m6-6-6 6 6 6"/>',
 upRight:'<path d="M6 18 18 6H7m11 0v11"/>',
 forward:'<path d="m9 5 7 7-7 7"/>',
 down:'<path d="m5 9 7 7 7-7"/>',
 replay:'<path d="M3 11a9 9 0 1 1 2.46 7 M3 4v7h7"/>',
 play:'<path fill="currentColor" d="M6 4a1 1 0 0 1 1.6-.8l13 8a1 1 0 0 1 0 1.6l-13 8A1 1 0 0 1 6 20z"/>',
 stop:'<rect fill="currentColor" x="5" y="5" width="14" height="14" rx="2.3"/>',
 close:'<path d="M6 6l12 12M6 18 18 6"/>',
 check:'<path d="m4 12 5 5L20 6"/>',
 book:'<path d="M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2Zm0 0v15"/>',
 menu:'<path d="M3 7h18M3 12h18M3 17h18"/>',
 chart:'<path d="M3 5h4l10 14h4M3 12h4l10-7h4M3 19h4l10-7h4"/>',
 scan:'<path d="M9 20H4V3h11l3 3v3M14 3v5h4M7 8h3M7 12h2"/><circle cx="15" cy="15" r="5.15"/><path d="m19 19 3 3m-9.2-7 1.4 1.35 2.8-3"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H4v13h1"/>',
 pin:'<path d="M6 3h12v18l-6-5-6 5z" fill="currentColor"/>',
 line:'<path d="M5 5v15M10 5h10M10 11h8m-8 6h6"/>',
 archive:'<path d="M4 8v12h16V8M3 4h18v4H3zM9 12h6"/>',
 star:'<path d="M12 1q.2 11 11 11Q12 12 12 23 12 12 1 12 12 12 12 1Z" fill="currentColor"/>'
};
const ico = (k,w=18)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]}</svg>`;
const logo = `<svg class="mark" viewBox="0 0 52 46" fill="currentColor" aria-hidden="true">
<path d="M18 28V8L26 3.5 34 8V28H31.3V10l-4-2.2V26H24.7V7.8L20.7 10V28ZM5 10h10v3H5zm32 0h10v3H37zM6 15h3v11H6zm6 0h3v12h-3zm25 0h3v12h-3zm6 0h3v11h-3z"/>
<path d="M2 27q14 0 24 6 10-6 24-6v3.5Q35 31 26 37q-9-6-24-6.5zm0 6.8q13 0 24 6.5Q37 33.8 50 33.8v3.5q-12 0-24 7-12-7-24-7Z"/></svg>`;
const escapeHTML = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=escapeHTML;
function birds(n,x,y,k){
 return `<g transform="translate(${x} ${y}) scale(${k})"><g class="bird" style="--j:${n}"><path class="lw" d="M0 0Q-8-14-23-12Q-7-9-1 3L0 4Z"/><path class="rw" d="M0 0Q8-13 23-9Q10-9 0 4L-1 1Z"/></g></g>`;
}
function campus(rise=false,bridge=state.lakeView==='bridge'){
 const glints=Array.from({length:40},(_,i)=>`<path style="--j:${i%9}" d="M${295+(i*83)%645} ${552+(i*37)%123}h${9+(i*13)%60}"/>`).join('');
 return `<div class="campus ${bridge?'by-bridge':'by-lake'} ${rise?'rise':''}" aria-hidden="true">
 <div class="sky"></div><div class="ridge"></div>
 ${rise?'<div class="disc"><i></i></div><div class="haze"></div>':''}
 <svg class="flock" viewBox="0 0 1200 760"><g class="fly">${birds(1,317,157,.81)}${birds(2,406,114,.58)}${birds(3,265,105,.45)}${birds(4,221,161,.38)}${birds(0,373,176,.46)}</g></svg>
 <img alt="" draggable="false" class="academy" src="${bridge?'art/bridge.webp':'art/academy.webp'}">
 <canvas class="reflections"></canvas>
 <svg class="lake" viewBox="0 0 1200 760"><g>${glints}</g></svg>
 ${rise?'<div class="lakefire"></div>':''}
 </div>`;
}
function instrument(){
 return `<div class="rig"><div class="dial">
 <canvas aria-hidden="true" class="lathe"></canvas>
 <button type="button" aria-label="按下黄铜键，开始检索" data-action="search-dial" class="key"><span class="sr">按下检索</span></button>
 <span class="sr dial-reading" role="status" aria-live="polite"></span>
 </div></div>`;
}
function proofLens(mode='catalogue'){
 return `<canvas class="proof-lens" data-kind="${mode}" aria-hidden="true"></canvas>`;
}
function screws(){return '<i class="screw tl"></i><i class="screw tr"></i><i class="screw bl"></i><i class="screw br"></i>'}

// A portable engraved celestial chart. Planets and guide lines share coordinates.
// Lit panes are traced on the same 1200x760 architectural print, so
// perspective in the tile moves the building and the light together.
function gatewayPanes(){
 const rows=[[.113,.443,.025,.035],[.145,.444,.026,.034],[.178,.443,.023,.035],[.211,.443,.025,.035],[.242,.443,.024,.035],[.274,.443,.024,.035],[.307,.443,.023,.035],[.339,.443,.023,.035]];
 const lit=[];
 for(const [idx,[x,y,w,h]] of rows.entries()){
  for(const [j,u] of [x,1.051-x-w].entries()){
   const top=(y-.015)+(idx*19+j)%3*.073;
   lit.push(`<rect style="--p:${idx}" x="${u*1200}" y="${top*760}" width="${w*1200}" height="${h*760}"/>`);
  }
 }
 return `<svg aria-hidden="true" class="entry-light" viewBox="0 0 1200 760">
 <defs>
 <linearGradient id="path-to-reader" x2="0" y2="1">
 <stop stop-color="#fff3bf"/><stop offset=".38" stop-color="#ffd782" stop-opacity=".73"/><stop offset="1" stop-color="#ffe9a2" stop-opacity="0"/>
 </linearGradient>
 <radialGradient id="arch-light"><stop stop-color="#fffde6"/><stop offset=".45" stop-color="#ffcb6a" stop-opacity=".66"/><stop offset="1" stop-color="#ffe1a0" stop-opacity="0"/></radialGradient>
 </defs>
 <g fill="#ffe19b">${lit.join('')}</g>
 <path class="entry-walk" fill="url(#path-to-reader)" d="M581 539 683 539 815 701 424 701Z"/>
 <ellipse class="entry-arch" fill="url(#arch-light)" cx="632" cy="523" rx="98" ry="79"/>
 </svg>`;
}

function orrery(){
 const ticks=Array.from({length:96},(_,i)=>`<path transform="rotate(${i*3.75} 150 150)" d="M150 19v${i%12===0?11:i%4===0?6:2.8}" stroke-width="${i%4===0?1.3:.72}"/>`).join('');
 const stars=Array.from({length:58},(_,i)=>{
 const k=i*2.39996,r=Math.sqrt((i+1)/59)*114;
 return `<circle cx="${150+Math.cos(k)*r}" cy="${150+Math.sin(k)*r}" r="${.55+(i*11%6)*.16}" opacity="${.25+i%5*.13}"/>`;
 }).join('');
 const coords=[[66,104],[123,140],[188,80],[235,157],[178,212],[95,200],[155,158]];
 return `<svg class="orrery" viewBox="0 0 300 300" fill="none" aria-hidden="true">
 <defs>
 <radialGradient id="skyblue"><stop stop-color="#297977" stop-opacity=".62"/><stop offset="1" stop-color="#17372f" stop-opacity="0"/></radialGradient>
 <radialGradient id="halo"><stop stop-color="#fdf6d2"/><stop offset=".26" stop-color="#fcce70" stop-opacity=".65"/><stop offset="1" stop-color="#e7b760" stop-opacity="0"/></radialGradient>
 <linearGradient id="north" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff1c8"/><stop offset=".55" stop-color="#d9b771"/><stop offset="1" stop-color="#957640"/></linearGradient>
 </defs>
 <circle cx="150" cy="150" r="148" fill="url(#skyblue)"/>
 <g stroke="url(#north)"><circle cx="150" cy="150" r="138" opacity=".45"/><circle cx="150" cy="150" r="133" stroke-width="2"/><circle cx="150" cy="150" r="117"/><circle cx="150" cy="150" r="88" opacity=".52"/><circle cx="150" cy="150" r="57" opacity=".44" stroke-dasharray="3 5"/></g>
 <g fill="#fff8dc">${stars}</g>
 <g stroke="#e8cf97" class="sky-wheel">${ticks}</g>
 <g stroke="#c4ebd3" opacity=".55" stroke-width=".76">
 <ellipse cx="150" cy="150" rx="118" ry="42" transform="rotate(-31 150 150)"/>
 <ellipse cx="150" cy="150" rx="118" ry="45" transform="rotate(37 150 150)"/>
 <path d="M53 87 249 211M128 32 171 267M32 164 267 131"/>
 </g>
 <g stroke="#e9cc82" stroke-width="1.4"><path d="M66 104 123 140 188 80 235 157 178 212 95 200 123 140 155 158 188 80M155 158 235 157M155 158 178 212M95 200 66 104"/></g>
 <path class="orrery-signal" pathLength="1" stroke-width="3.5" stroke-linecap="round" stroke="#fffac6" d="M66 104 123 140 95 200 178 212 155 158 188 80 235 157"/>
 ${coords.map(([x,y],i)=>`<g transform="translate(${x} ${y})"><circle r="${i===6?26:15}" fill="url(#halo)"/><circle r="${i===6?5:3.4}" fill="#fff8da"/><path class="starshine" style="--n:${i}" d="M-13 0Q0-1 0-16Q1-1 13 0Q1 1 0 16Q0 1-13 0" fill="#fff7bd"/></g>`).join('')}</svg>`;
}

// The empty shelf is a small, hinged catalogue with one letterpress slip.
function catalogueMark(){
 const ridges=Array.from({length:11},(_,i)=>`<path d="M46 ${56+i*5}h${i%3===2?59:78}" opacity="${i%3===2?.37:.63}"/>`).join('');
 const ribs=Array.from({length:18},(_,i)=>`<path d="M${51+i*5} 81v31" opacity=".11"/>`).join('');
 return `<svg class="catalogue-mark" viewBox="0 0 202 145" aria-hidden="true">
 <defs>
 <linearGradient id="folio-back" x2=".2" y2="1"><stop stop-color="#9b6535"/><stop offset=".09" stop-color="#f4d096"/><stop offset=".54" stop-color="#804520"/><stop offset="1" stop-color="#d6a862"/></linearGradient>
 <linearGradient id="folio-pulp" x2=".19" y2="1"><stop stop-color="#fffce9"/><stop offset=".52" stop-color="#f4dfb3"/><stop offset="1" stop-color="#c89a64"/></linearGradient>
 <linearGradient id="folio-side" x1="0" x2="1" y2=".8"><stop stop-color="#537b65"/><stop offset=".21" stop-color="#274f3e"/><stop offset=".83" stop-color="#123627"/><stop offset="1" stop-color="#204738"/></linearGradient>
 <linearGradient id="folio-brass" x2=".87" y2=".24"><stop stop-color="#916337"/><stop offset=".17" stop-color="#ffd198"/><stop offset=".52" stop-color="#c98f4e"/><stop offset=".73" stop-color="#ffefb8"/><stop offset="1" stop-color="#c08b50"/></linearGradient>
 <linearGradient id="folio-ribbon"><stop stop-color="#872515"/><stop offset=".19" stop-color="#c95635"/><stop offset=".8" stop-color="#a1351b"/><stop offset="1" stop-color="#772614"/></linearGradient>
 <radialGradient id="folio-shade"><stop stop-color="#020c09" stop-opacity=".93"/><stop offset="1" stop-color="#041509" stop-opacity="0"/></radialGradient>
 </defs>
 <ellipse cx="102" cy="129" rx="100" ry="11" fill="url(#folio-shade)"/>
 <path d="M40 124 25 53Q24 46 32 46h130q9 0 8 7l-12 71Z" fill="url(#folio-back)" stroke="#5e3a1c"/>
 <rect x="42" y="31" width="118" height="81" rx="4" fill="#d8be8a" transform="rotate(9 100 73)" stroke="#88613e"/>
 <g class="file-letter">
 <rect x="39" y="22" width="116" height="86" rx="4" fill="url(#folio-pulp)" stroke="#956137"/>
 <rect x="44" y="27" width="106" height="76" rx="2" fill="none" stroke="#ba9561" stroke-width=".62"/>
 <path d="M47 50h93" stroke="#9e542e" stroke-width="1.3"/>
 <text x="49" y="45" fill="#233527" font-family="Georgia,serif" font-size="16" font-weight="700">SCUT</text>
 <g stroke="#825134" stroke-width="1">${ridges}</g>
 <path d="M125 21h16v44l-8-6-8 6Z" fill="url(#folio-ribbon)" stroke="#6e2018" stroke-width=".7"/>
 <path d="M128 22v37m10-37v37" stroke="#f3bf76" stroke-width=".5"/>
 </g>
 <path d="M25 72Q24 67 30 67h140q7 0 6 5l-13 55q-1 3-5 3H43q-4 0-5-3Z" fill="url(#folio-back)" stroke="#513119"/>
 <path d="m28 71 13 53q.5 3 5 3h109q4 0 5-3l13-53Z" fill="url(#folio-side)"/>
 <path d="m33 75 11 45q.5 3 4 3h105q4 0 4-3l11-45Z" fill="none" stroke="#eac687" stroke-width=".65"/>
 <g stroke="#a1b891" stroke-width=".64">${ribs}</g>
 <g stroke="#522e15"><rect x="72" y="84" width="58" height="26" rx="4.5" fill="url(#folio-brass)"/>
 <rect x="78" y="89" width="46" height="14" rx="2" fill="#e5be83"/><path d="M80 92h42" stroke="#ffe3ae"/>
 <path d="M67 96h5m58 0h5" stroke="#fff1ad" stroke-width="1.3"/></g>
 <path d="M85 100q0-7 7-7h18q7 0 7 7v7q0 6-7 6H92q-7-1-7-6Z" fill="none" stroke="#40270d" stroke-width="5"/>
 <path d="M85 100q0-7 7-7h18q7 0 7 7v7q0 6-7 6H92q-7-1-7-6Z" fill="none" stroke="url(#folio-brass)" stroke-width="3.4"/>
 </svg>`;
}
