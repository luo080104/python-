import {h} from './util.js';

// Offer corrections, never silently replace a user's query or quoted phrase.
function oneEdit(a,b) {
  if (Math.abs(a.length-b.length)>1) return false;
  if(a.length>b.length) return oneEdit(b,a);
  let i=0;
  while(i<a.length && a[i]===b[i]) i++;
  if(a.length!==b.length) return a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}

export function suggestions(corpus) {
  const tokens=new Map();
  for(const a of corpus.articles) {
    for(const text of [a.title,...a.passages.map(p=>p.text)]) {
      for(const word of text.match(/[A-Za-z][a-zA-Z0-9-]{2,}/g)||[]) {
        const key=word.toLowerCase();
        if(!tokens.has(key)) tokens.set(key,word);
      }
    }
  }
  const aliases=Object.entries(corpus.query_expansion||corpus.index?.expand||{})
    .filter(([name,words])=>/[一-鿿]/.test(name)&&words.some(w=>tokens.has(w)));
  return query=>{
    const q=query.trim().toLowerCase();
    if(!q||q.length>55||/^["“]/.test(q))return [];
    const items=aliases.filter(([name])=>name.includes(q))
      .map(([name,words])=>[name,words.filter(w=>tokens.has(w)).slice(0,3).join(' · ')]);
    if(/^[a-z0-9-]{2,}$/.test(q)){
      for(const [key,name] of tokens)
        if(key.startsWith(q)&&key!==q)items.push([name,'原文用词']);
      if(q.length>=4&&!tokens.has(q)){
        const near=[...tokens].filter(([key])=>oneEdit(q,key)).slice(0,2);
        items.unshift(...near.map(([,name])=>[name,'可能想搜']));
      }
    }
    return items.slice(0,4);
  };
}

export function bindHints(input,corpus,search) {
  const get=suggestions(corpus);
  const menu=h('div',{class:'index-hints',id:'queryHints',role:'listbox','aria-label':'搜索建议',hidden:true});
  input.closest('form').after(menu);
  input.setAttribute('role','combobox');
  input.setAttribute('aria-controls',menu.id);
  input.setAttribute('aria-autocomplete','list');
  let active=-1,rows=[];
  function close(){
    menu.hidden=true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    active=-1;
  }
  function choose(i){
    const term=rows[i][0]; close();input.blur();search(term);
  }
  function render(){
    close();rows=get(input.value);
    if(!rows.length)return;
    menu.replaceChildren(...rows.map(([name,note],i)=>h('div',{
      id:'hint'+i,role:'option',onmousedown:e=>e.preventDefault(),onclick:()=>choose(i)
    },h('strong',{},name),h('small',{},note))));
    menu.hidden=false;input.setAttribute('aria-expanded','true');
  }
  close();
  input.addEventListener('input',e=>{if(!e.isComposing)render();});
  input.addEventListener('compositionend',render);
  input.addEventListener('focus',render);
  input.addEventListener('blur',close);
  input.form.addEventListener('submit',close);
  input.addEventListener('keydown',e=>{
    if(e.isComposing||menu.hidden)return;
    if(e.key==='Escape'){e.stopPropagation();close();return;}
    if(e.key==='Enter'&&active>=0){e.preventDefault();choose(active);return;}
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();
    active=(active+(e.key==='ArrowDown'?1:active<0?0:-1)+rows.length)%rows.length;
    [...menu.children].forEach((node,i)=>node.setAttribute('aria-selected',String(i===active)));
    input.setAttribute('aria-activedescendant',menu.children[active].id);
  });
}
