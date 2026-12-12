// Only the public dataset is ever requested. No search text, bookmarks or credentials.
const base='https://raw.githubusercontent.com/luo080104/python-/news-data/';
const get=async (name,signal)=>{
  const r=await fetch(base+name+'.json',{credentials:'omit',referrerPolicy:'no-referrer',signal});
  if(!r.ok) throw Error('Archive unavailable');
  return r;
};
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  n=>n.toString(16).padStart(2,'0')).join('');

export async function newer(snapshot) {
  if(!snapshot.corpus_version.startsWith('live-')) return snapshot;
  try{
    const meta=await (await get('latest',AbortSignal.timeout(1800))).json();
    if(meta.count<=snapshot.articles.length) return snapshot;
    const data=await (await get('corpus',AbortSignal.timeout(6000))).arrayBuffer();
    if(await digest(data)!==meta.sha256) return snapshot;
    const candidate=JSON.parse(new TextDecoder().decode(data));
    if(!extendsSnapshot(candidate,meta,snapshot))return snapshot;
    try{
      localStorage.setItem('scut-live-news',JSON.stringify({meta,data:new TextDecoder().decode(data)}));
    }catch{}
    return candidate;
  }catch {return snapshot;}
}

export async function previous(snapshot){
  if(!snapshot.corpus_version.startsWith('live-'))return snapshot;
  try{
    const {meta,data}=JSON.parse(localStorage.getItem('scut-live-news')||'null');
    if(meta.count<=snapshot.articles.length || await digest(new TextEncoder().encode(data))!==meta.sha256)return snapshot;
    const candidate=JSON.parse(data);
    return extendsSnapshot(candidate,meta,snapshot)?candidate:snapshot;
  }catch{return snapshot;}
}

function extendsSnapshot(candidate,meta,snapshot){
    if(!candidate.read_only||candidate.corpus_version!=='live-'+meta.digest.slice(0,16)
        ||candidate.corpus_sha256!==meta.digest||candidate.articles.length!==meta.count) return false;
    const found=new Map();
    for(const a of candidate.articles) {
      if(!/^c\d+a\d+$/.test(a.article_id)||!a.passages.length||found.has(a.article_id)
          ||!/^https:\/\/www\.scut\.edu\.cn\/en\/\d{4}\/\d{4}\/c\d+a\d+\/page\.htm$/.test(a.source_url)
          ||!a.source_url.endsWith('/'+a.article_id+'/page.htm')
          ||!a.passages.every(p=>candidate.index.spans[p.passage_id]?.length)) return false;
      found.set(a.article_id,a.content_hash);
    }
    if(snapshot.articles.some(a=>found.get(a.article_id)!==a.content_hash)) return false;
    return true;
}

export async function newerSample(id){
  if(!/^c\d+a\d+$/.test(id)) throw Error('无效的报道编号');
  return (await get(id,AbortSignal.timeout(6500))).json();
}
