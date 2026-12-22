// Compare the actual static index against the running Python server.
import { pathToFileURL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { deepStrictEqual as same } from 'node:assert';
const [root,url='http://127.0.0.1:8000']=process.argv.slice(2);
const data=JSON.parse(readFileSync(root+'/data/corpus.json'));
const modulePath=existsSync(root+'/js/search.mjs')?root+'/js/search.mjs':root+'/js/search.js';
const {indexCorpus}=await import(pathToFileURL(modulePath));
const run=indexCorpus(data);
const queries=readFileSync('benchmarks/dev/queries.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x).query);
queries.push('国际合作','最新科研成果','“Confucius Institute in Bari”','"in the"','"day at neverland"','CO₂','2026','');
queries.push(...JSON.parse(readFileSync("reports/course/aliases.json")).map(row=>row.q),"巴里","孔子学院","唐洪武","意大利孔院","“巴里”");
queries.push(...JSON.parse(readFileSync("reports/polish/questions.json")).map(([q])=>q));
queries.push(...JSON.parse(readFileSync("reports/polish/transfer.json")).map(([q])=>q),
  '巴里孔院揭牌的具体日期','巴里孔子学院学费','“混双”','女双冠军是谁','巴里孔院哪天揭牌','On what date was the Confucius Institute of Bari unveiled?');
queries.push(...JSON.parse(readFileSync("reports/polish/field.json")).map(([q])=>q));
queries.push('学校第四次办的国际文化节具体在哪个广场','去北京演出的华工合唱队一共去了几个人',
  '广东省科学技术奖今年华工拿了多少项一等奖','华工获得几项广东省科技奖二等奖','出访巴里的代表团住在哪家酒店');
queries.push(...JSON.parse(readFileSync('tests/fixtures/campus-queries.json','utf8')));
let count=0,rows=0;
for(const q of queries) for(const method of ['bm25','tfidf']){
  const req={q,method};
  const expected=await (await fetch(url+'/api/search?'+new URLSearchParams(req))).json();
  const actual=run(req);
  if(!q && expected.detail) continue;
  delete actual.latency_ms;
  delete expected.latency_ms;
  same(actual.status,expected.status,q);
  same(actual.intent,expected.intent,q);
  same(actual.parsed,expected.parsed,q);
  same(actual.evidence_notice,expected.evidence_notice,q);
  same(actual.evidence_reason,expected.evidence_reason,q);
  same(actual.evidence_message,expected.evidence_message,q);
  same(actual.results.length,expected.results.length,q);
  actual.results.forEach((r,i)=>same(r,expected.results[i],q+' '+method+' '+i));
  rows+=actual.results.length;
  count++;
}
for(const a of data.articles){
  const raw=JSON.parse(readFileSync(root+'/data/'+a.article_id+'.json'));
  if(!raw.raw_html_excerpt) throw Error(a.article_id);
}
console.log(count,'search comparisons;',rows,'identical results including ranks, offsets, quotes;',data.articles.length,'raw samples.');
