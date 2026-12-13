import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]);
const {indexCorpus}=await import(pathToFileURL(root+'/js/search.js'));
const corpus=JSON.parse(readFileSync(root+'/data/corpus.json'));
const run=indexCorpus(corpus);
const sample=JSON.parse(readFileSync(new URL(process.argv[3]||'questions.json',import.meta.url)));
const rows=sample.map(([q,id,phrase])=>{
 const source=corpus.articles.find(a=>a.article_id===id);
 assert(source.passages.some(p=>p.text.includes(phrase)),phrase);
 const r=run({q}).results[0],article=r?.article_id===id;
 return {q,first:r?.article_id??null,article,quote:article&&!!r.excerpt?.text.includes(phrase),text:r?.excerpt?.text??''};
});
console.log(JSON.stringify({digest:corpus.corpus_sha256,count:rows.length,first:rows.filter(x=>x.article).length,quote:rows.filter(x=>x.quote).length,rows},null,2));
