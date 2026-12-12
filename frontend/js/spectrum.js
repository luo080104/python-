import { h, svg } from './util.js';

const pigments = ['#205545','#bc563b','#deaa50','#80b4ac'];

// Horizontal tangents keep every band non-negative between adjacent samples.
export function curve(points) {
  return points.map(([x,y],i)=>{
    if (!i) return 'M'+x+' '+y;
    const [px,py]=points[i-1];
    const mid=(px+x)/2;
    return 'C'+mid+' '+py+' '+mid+' '+y+' '+x+' '+y;
  }).join(' ');
}

export function spectrum(root, articles, months, topics, pick) {
  root.hidden = !months.length;
  if (!months.length) return;
  const table = new Map(months.map(m=>[m,topics.map(()=>0)]));
  for (const article of articles) {
    const row=table.get(article.publication_date?.slice(0,7));
    const j=topics.indexOf(article.topic);
    if (row && j>=0) row[j]++;
  }
  const sum = row=>row.reduce((a,b)=>a+b,0);
  const counts = [...table.values()];
  const totals = counts.map(sum);
  const scale = 136/Math.max(...totals,1);
  const width=months.length*80;
  const picture = svg('svg',{viewBox:'0 0 '+width+' 200',preserveAspectRatio:'none','aria-hidden':true});
  const paths = topics.map((_,j)=>{
    const top=[], bottom=[];
    counts.forEach((row,i)=>{
      const y=100+(sum(row.slice(0,j))-totals[i]/2)*scale;
      top.push([40+i*80,y]);
      bottom.push([40+i*80,y+row[j]*scale]);
    });
    for (const points of [top,bottom]) {
      points.unshift([0,points[0][1]]);
      points.push([width,points.at(-1)[1]]);
    }
    const d = curve(top)+' '+curve(bottom.reverse()).replace(/^M/,'L')+'Z';
    const path=svg('path',{d,fill:pigments[j]});
    picture.append(path);
    return path;
  });
  const labels = h('div',{class:'spectrum-key'});
  const total = h('small');
  const keys=months.map((m,i)=>h('button',{type:'button',
    'aria-description':m+'，'+totals[i]+' 篇。'+topics.map((t,k)=>t+' '+counts[i][k]).join('，'),
    onclick:()=>pick(m)},h('b',{},String(totals[i])),h('span',{},m.slice(5)+'月')));
  const graph=h('div',{class:'river',style:'--months:'+months.length},picture,keys);
  const cursor=h('div',{class:'river-cursor','aria-hidden':'true'});
  graph.append(cursor);
  let last=-1;
  const link=h('button',{type:'button',class:'spectrum-return',onclick:()=>{
    const target = document.querySelector('#ovList');
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  }});
  root.replaceChildren(h('h3',{},'发文光谱',total),h('div',{class:'river-scroll'},graph),labels,
    h('p',{class:'note'},'数字为当月总篇数，色带显示各类别分布。点选月份查看报道，再点一次清除。'),link);
  return (month,topic)=>{
    const selected=months.indexOf(month);
    const row=selected<0?topics.map((_,j)=>sum(counts.map(x=>x[j]))):counts[selected];
    link.hidden = selected < 0;
    link.textContent = '阅读 '+(month||'')+(topic?' · '+topic:'')+' 的报道 ↑';
    total.textContent=(month||'全部月份')+'　 /　 '+sum(row)+' 篇';
    labels.replaceChildren(...topics.map((t,j)=>h('span',{style:'--tone:'+pigments[j]},
      t+'　'+row[j], t===topic && ' · 已筛选')));
    paths.forEach((p,j)=>p.style.opacity=topic && topics[j]!==topic ? '.2' : '1');
    keys.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
    if(selected!==last) {
      if(selected>=0) {
        cursor.style.setProperty('--index',selected);
        let y=100-totals[selected]*scale/2;
        const dots=row.map((n,j)=>{
          const center=y+n*scale/2;
          y+=n*scale;
          return n && h('i',{style:'--tone:'+pigments[j]+';top:'+center/2+'%;--lag:'+(last<0?70:390+j*55)+'ms'});
        });
        cursor.replaceChildren(...dots.filter(Boolean));
      }
      cursor.classList.toggle('picked',selected>=0);
      last=selected;
    }
    const b=keys[selected], rail=graph.parentElement;
    if (b && rail.clientWidth && (b.offsetLeft<rail.scrollLeft || b.offsetLeft+b.offsetWidth>rail.scrollLeft+rail.clientWidth))
      rail.scrollLeft=b.offsetLeft-(rail.clientWidth-b.offsetWidth)/2;
  };
}
