import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {indexCorpus} from '../../web/search.mjs';
const data=JSON.parse(readFileSync(process.argv[2]+'/data/corpus.json'));
const run=indexCorpus(data);
const cases=JSON.parse(readFileSync(new URL('aliases.json',import.meta.url)));
let n=0;
for(const {q,article_id,quote,baseline_rank} of cases){
  const source=data.articles.find(a=>a.article_id===article_id);
  assert(source.passages.some(p=>p.text.includes(quote)),q);
  const hit=run({q}).results.find(r=>r.article_id===article_id);
  console.log(q,baseline_rank,hit?.rank,hit?.excerpt?.passage_id);
  if(hit?.rank<=3)n++;
}
console.log('Development checks, article Hit@3',n,'/',cases.length);
assert.equal(run({q:'“孔子学院”'}).results.length,0);
