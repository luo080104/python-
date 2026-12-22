import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
import assert from 'node:assert/strict';
const corpus=JSON.parse(readFileSync(resolve(root,'fusion/src/news.json')));
const data=corpus.articles;
const {indexCorpus}=await import('../src/core/search.mjs');
const {createFusionSearch}=await import('../src/core/query.mjs');
const before=indexCorpus(corpus),after=createFusionSearch(corpus,indexCorpus);
const sentences=new Map(data.flatMap(article=>article.passages.map(p=>[p.passage_id,{...p,article_id:article.article_id}])));
// Public question text only. These are unfiltered UI checks, not benchmark scores.
const tests=readFileSync(resolve(root,'benchmarks/dev/queries.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line).query);
const checks=['SCUT’s Choir','留学生','第四届文化节','华工的毕业典礼有多少人观看','新生开学典礼有多少人观看直播？','华工合唱团多少人参演？','第二届文化节有多少留学生参加','开学典礼有多少人看','How many people watched the opening ceremony?','华工毕业典礼有多少人看','开学典礼有几位观众','毕业典礼的直播播放次数','第十一届文化节','第三届暑期学校有多少留学生','What are the latest research achievements at SCUT?','Find news related to international cooperation','"Guangzhou International Campus"','When did the SCUT choir perform?','国际合作','国际学生学费','华工巴里孔子学院在哪一天揭牌'];
const probes=JSON.parse(readFileSync(resolve(root,'tests/fixtures/campus-queries.json')));
const stats={cases:0,results:0,quoted:0,exact:0,exactRows:0,teacher:0};

for(const method of ['bm25','tfidf']){
 for(const q of new Set([...checks,...tests,...probes])) {
  if(checks.slice(14,16).includes(q)){
    assert.deepEqual(after({q,method}).results,before({q,method}).results,q);
    stats.teacher++;
  }
  for(const title_weight of [0,.3,1]) {
   const response=after({q,method,title_weight});stats.cases++;
   assert.equal(new Set(response.results.map(r=>r.article_id)).size,response.results.length);
   for(const [i,row] of response.results.entries()){
    stats.results++;
    assert.equal(i+1,row.rank);
    assert.ok(Number.isFinite(row.score));
    if(!row.excerpt)continue;
    stats.quoted++;
    const p=sentences.get(row.best);
    assert.equal(p.article_id,row.article_id);
    assert.ok(row.evidence.includes(row.best));assert.equal(row.best,row.excerpt.passage_id);
    const {start,end,text}=row.excerpt;
    assert.equal(Array.from(p.text).slice(start,end).join(''),text);
    assert.ok(corpus.index.spans[row.best].some(([a,b])=>a===start&&b===end));
   }
  }
 }
 // Generate a deterministic verbatim query from every single indexed sentence.
 for(const p of sentences.values())for(const [a,b] of corpus.index.spans[p.passage_id]){
  const selected=Array.from(p.text).slice(a,b).join('');
  const words=selected.match(/\b[A-Za-z]{2,}(?:\s+[A-Za-z]{2,}){1,5}\b/);
  // A short journal abbreviation can be an entire indexed span.
  const q='"'+(words?.[0]||selected)+'"';
  const prev=before({q,method}),now=after({q,method});
  assert.deepEqual(now.results,prev.results,q);
  assert.ok(now.results.some(r=>r.article_id===p.article_id),q);
  stats.exact++;stats.exactRows+=now.results.length;
 }
}
assert.equal(stats.exact,2*Object.values(corpus.index.spans).flat().length);
console.log(JSON.stringify(stats));
