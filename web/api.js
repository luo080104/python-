import { indexCorpus } from './search.mjs';
export const DEMO=false, MOCK_ASK=false;
let corpus, run;
export const readOnly=()=>true;
export const corpusVersion=()=>corpus?.corpus_version||'';
export const corpusHash=()=>corpus?.corpus_sha256;
export const articles=()=>corpus?.articles||[];
export const article=id=>articles().find(a=>a.article_id===id);
export function findPassage(pid) {
  for(const a of articles()){
    const passage=a.passages.find(p=>p.passage_id===pid);
    if(passage) return {article:a,passage};
  }
  return null;
}
async function data(id){
  const response=await fetch('./data/'+encodeURIComponent(id)+'.json');
  if(!response.ok) throw Error('载入失败，请刷新页面重试');
  return response.json();
}
export async function loadCorpus(progress){
  progress({stage:'download',done:0,total:null});
  corpus=await data('corpus');
  run=indexCorpus(corpus);
  const total=articles().length;
  for(const stage of ['index','ready']) progress({stage,total,done:total});
  return corpus;
}
export async function search(req){ return run(req); }
export async function ask(req){
  const r=run(req);
  const evidence=r.evidence_notice?[]:r.results.slice(0,5).filter(x=>x.best)
    .map(x=>({article_id:x.article_id,passage_id:x.best,excerpt:x.excerpt}));
  return {status:evidence.length?'missing_api_key':'insufficient_evidence',claims:[],evidence,cutoff:r.cutoff};
}
export async function labReport(){return {available:false};}
export async function fetchRawArticle(id){
  const a=article(id);
  if(!a) throw Error('未找到报道');
  return {...a,...await data(id)};
}
export async function importBatch(){throw Error('请在本地课堂版导入');}
