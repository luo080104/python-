import { h } from './util.js';

export function yearsOf(articles) {
  return [...new Set(articles.map(a=>a.publication_date?.slice(0,4)).filter(Boolean))].sort().reverse();
}

export function yearChoice(years, current, onChange, all=true) {
  const select=h('select', {class:'year-filter chip', 'aria-label':'选择新闻年份',
    onchange:e=>onChange(e.target.value)},
    all && h('option',{value:''},'全部年份'),
    years.map(y=>h('option',{value:y},y+' 年')));
  select.value=current||'';
  return select;
}

// Keep long result lists bounded. The query and its exact rank order survive a page turn.
export function paginate(host, rows, paint, size=10) {
  const count=Math.ceil(rows.length/size);
  const start=h('button',{type:'button'},'上一页');
  const end=h('button',{type:'button'},'下一页');
  const where=h('span',{'aria-live':'polite'});
  const bar=h('nav',{class:'archive-pages','aria-label':'翻阅报道'},start,where,end);
  let page=0;
  function show(i) {
    page=i;
    start.disabled=i===0;
    end.disabled=i+1===count;
    where.textContent='第 '+(i+1)+' / '+count+' 页';
    paint(rows.slice(i*size,(i+1)*size),i);
  }
  const turn=i=>{
    if(i<0||i>=count) return;
    show(i);
    host.querySelector('button')?.focus({preventScroll:true});
    host.scrollIntoView({block:'start',behavior:'instant'});
  };
  start.onclick=()=>turn(page-1);
  end.onclick=()=>turn(page+1);
  host.nextElementSibling?.matches('.archive-pages') && host.nextElementSibling.remove();
  if(count>1) host.after(bar);
  show(0);
  return index=>{
    const target=Math.floor(index/size);
    if(target!==page && target>=0 && target<count) show(target);
  };
}
