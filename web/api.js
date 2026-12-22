import { newer,newerSample,previous } from './feed.mjs';
import { indexCorpus } from './search.mjs';
export const DEMO=false, MOCK_ASK=false;
let corpus, run, bundled;
const byId = new Map(), byPassage = new Map();
export const readOnly=()=>true;
export const corpusVersion=()=>corpus?.corpus_version||'';
export const corpusHash=()=>corpus?.corpus_sha256;
export const articles=()=>corpus?.articles||[];
export const article=id=>byId.get(id);
export const findPassage=pid=>byPassage.get(pid)||null;
async function data(id){
  const response=await fetch('./data/'+encodeURIComponent(id)+'.json');
  if(!response.ok) throw Error('载入失败，请刷新页面重试');
  return response.json();
}
export async function loadCorpus(progress){
  progress({stage:'download',done:0,total:null});
  const snapshot=await data('corpus');
  bundled=new Set(snapshot.articles.map(a=>a.article_id));
  const saved=await previous(snapshot);
  const remote=newer(saved);
  let wanted=false;
  try{
    wanted=sessionStorage.getItem('scut-fetch-latest')==='yes';
    sessionStorage.removeItem('scut-fetch-latest');
  }catch{}
  corpus=wanted?await remote:await Promise.race([remote,new Promise(resolve=>setTimeout(()=>resolve(saved),150))]);
  corpus.index.expand=snapshot.index.expand;
  corpus.index.intent=snapshot.index.intent;
  try{run=indexCorpus(corpus);}
  catch{corpus=snapshot;run=indexCorpus(corpus);}
  for(const a of corpus.articles){
    byId.set(a.article_id,a);
    for(const passage of a.passages) byPassage.set(passage.passage_id,{article:a,passage});
  }
  remote.then(update=>{
    if(update.articles.length<=corpus.articles.length) return;
    const refresh=document.createElement('button');
    refresh.className='chip';
    refresh.textContent='有 '+(update.articles.length-corpus.articles.length)+' 篇新报道，点击载入';
    refresh.onclick=()=>{
      try{ sessionStorage.setItem('scut-fetch-latest','yes'); }catch{}
      location.reload();
    };
    document.getElementById('bootline').append(' ',refresh);
  });
  const total=articles().length;
  for(const stage of ['index','ready']) progress({stage,total,done:total});
  return corpus;
}
export async function search(req){ return run(req); }
export async function ask(req){
  const r=run(req);
  const evidence=r.evidence_notice?[]:r.results.slice(0,5).filter(x=>x.best&&!x.evidence_notice)
    .map(x=>({article_id:x.article_id,passage_id:x.best,excerpt:x.excerpt}));
  return {status:evidence.length?'missing_api_key':'insufficient_evidence',claims:[],evidence,cutoff:r.cutoff};
}
export async function labReport(){return {available:false};}
export async function fetchRawArticle(id){
  const a=article(id);
  if(!a) throw Error('未找到报道');
  return {...a,...(bundled.has(id)?await data(id):await newerSample(id))};
}
export async function importBatch(){throw Error('请在本地课堂版导入');}
export const coverage=()=>corpus?.coverage;
export const supportsHybrid=false;
