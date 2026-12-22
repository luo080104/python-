import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {indexCorpus} from '../../fusion/src/core/search.mjs';
import {createFusionSearch} from '../../fusion/src/core/query.mjs';

const corpus=JSON.parse(readFileSync(new URL('../../fusion/src/news.json',import.meta.url),'utf8'));
const snapshot=structuredClone(corpus.index);
const baseline=indexCorpus(corpus);
const search=createFusionSearch(corpus,indexCorpus);
const articles=new Map(corpus.articles.map(a=>[a.article_id,a]));
const ids=rows=>rows.map(row=>row.article_id).sort();
const first=q=>search({q}).results[0].excerpt.text;

test('frozen index, demo rankings and literal phrases are preserved',()=>{
  for(const method of ['bm25','tfidf']){
    for(const q of ['华工合唱团多少人参演？','人工智能','国际合作','"Guangzhou International Campus"',
      '“SCUT’s Choir”','"summer school"','What are the latest research achievements at SCUT?',
      'Find news related to international cooperation']){
      assert.deepEqual(search({q,method}).results,baseline({q,method}).results,q);
    }
  }
  assert.deepEqual(corpus.index,snapshot);
});

test('possessives and question words are not independent retrieval terms',()=>{
  for(const q of ["SCUT's Choir",'SCUT’s Choir','ＳＣＵＴ’s   Choir']){
    const result=search({q});
    assert.equal(result.query,q);
    assert.ok(!result.parsed.terms.includes('s'));
    assert.equal(result.results.length,1);
    assert.match(result.results[0].excerpt.text,/43 young singers/);
  }
  assert.match(first('When did SCUT choir perform?'),/December 2/);
  assert.match(first('How many students performed in the choir?'),/43 young singers/);
  assert.equal(search({q:'choirzzzzz'}).status,'empty');
});

test('bilingual concepts require supporting titles or text in the same article',()=>{
  const expected=corpus.articles.filter(a=>[a.title,...a.passages.map(p=>p.text)]
    .some(t=>/\binternational students?\b/i.test(t)));
  for(const q of ['留学生','国际学生','international students']){
    const result=search({q});
    assert.deepEqual(ids(result.results),ids(expected));
    assert.ok(result.parsed.required.includes('International students'));
  }
  assert.match(first('第三届暑期学校有多少留学生'),/nearly 140 international students/);
  assert.match(first('华工的合唱团什么时候演出'),/December 2/);
});

test('event editions distinguish similar reports and respect filters',()=>{
  for(const q of ['第四届文化节','第4届国际文化节','4th International Cultural Festival','2026年文化节']){
    const response=search({q});
    assert.equal(response.results.length,1);
    assert.match(response.results[0].excerpt.text,/4th International Culture Festival/);
  }
  assert.match(first('第二届文化节'),/second International Cultural Festival/);
  assert.equal(search({q:'第5届文化节'}).status,'empty');
  assert.equal(search({q:'第四届文化节',month:'2024-12'}).status,'empty');
  assert.equal(search({q:'第四届文化节',topic:'科研进展'}).status,'empty');
  assert.equal(search({q:'文化节',month:'2024-12',topic:'校园活动'}).results.length,1);
});

test('the unit of a count determines the quoted sentence',()=>{
  for(const [q,proof] of [
    ['新生开学典礼有多少人参加？',/16,000 freshmen/],
    ['新生开学典礼的直播观看量',/826,000 views/],
    ['新生开学典礼在几个校区举办？',/three campuses/],
    ['华工的毕业典礼有多少人观看',/1\.7 million online viewers/],
    ['How many people watched the commencement ceremony?',/1\.7 million online viewers/],
    ['华工第四届文化节有多少人参加？',/more than 2,000 teachers and students/],
    ['第二届文化节有多少人参加？',/nearly 2,000 guests/],
    ['2026年华工本科生录取人数',/7,207 undergraduate students/],
  ]){
    for(const method of ['bm25','tfidf']){
      const found=search({q,method});
      assert.match(found.results[0].excerpt.text,proof);
      assert.equal(found.evidence_notice,undefined);
    }
  }
});

test('missing details and actions from excluded editions do not imply proof',()=>{
  const views=search({q:'新生开学典礼有多少人观看直播？'});
  assert.match(views.results[0].excerpt.text,/826,000 views/);
  assert.equal(views.evidence_notice,'views_not_people');
  assert.equal(search({q:'第四届文化节有多少留学生参加'}).evidence_notice,'missing_action');
  assert.equal(search({q:'留学生学费'}).evidence_notice,'missing_detail');
  assert.equal(search({q:'华工巴里孔子学院在哪一天揭牌'}).evidence_notice,'missing_day');
  assert.equal(search({q:'2024年文化节在哪举办'}).evidence_notice,'missing_action');
  assert.equal(search({q:'2019年录取人数'}).status,'empty');
});

test('both rankings retain continuous ranks and original sentence boundaries',()=>{
  for(const method of ['bm25','tfidf'])for(const title_weight of [0,.3,1]){
    for(const q of ['大湾区','留学生','第三届暑校','2026年录取人数','第四届文化节','高被引','校友']){
      const {results}=search({q,method,title_weight});
      assert.ok(results.length,q);
      results.forEach((row,i)=>{
        assert.equal(row.rank,i+1);
        const quote=row.excerpt;
        if(!quote)return;
        const paragraph=articles.get(row.article_id).passages.find(p=>p.passage_id===row.best);
        assert.equal(quote.passage_id,row.best);
        assert.ok(row.evidence.includes(row.best));
        assert.equal(Array.from(paragraph.text).slice(quote.start,quote.end).join(''),quote.text);
        assert.ok(snapshot.spans[row.best].some(([s,e])=>s===quote.start&&e===quote.end));
      });
    }
  }
});

test('people, plays and event attendance are separate measures in either ranking',()=>{
  for(const method of ['bm25','tfidf']){
    for(const q of ['华工开学典礼有几位观众','开学典礼有多少人看','开学典礼有多少人收看',
      'How many people watched the opening ceremony?', 'How many watched the Freshmen Opening Ceremony?',
      'How many students watched the Freshmen Opening Ceremony?']){
      const data=search({q,method});
      assert.match(data.results[0].excerpt.text,/826,000 views/,q);
      assert.equal(data.evidence_notice,'views_not_people',q);
    }
    for(const q of ['华工毕业典礼多少人看','How many people viewed SCUT’s commencement ceremony?']){
      const data=search({q,method});
      assert.match(data.results[0].excerpt.text,/1\.7 million online viewers/,q);
      assert.equal(data.evidence_notice,undefined,q);
    }
    for(const q of ['毕业典礼直播播放次数','How many views did the commencement ceremony have?']){
      assert.equal(search({q,method}).evidence_notice,'people_not_views',q);
    }
    const plays=search({q:'How many times was the Freshmen Opening Ceremony viewed?',method});
    assert.match(plays.results[0].excerpt.text,/826,000 views/);
    assert.equal(plays.evidence_notice,undefined);
  }
});

test('institution-wide figures cannot substantiate attendance for one event',()=>{
  for(const method of ['bm25','tfidf']){
    for(const q of ['第二届文化节有多少留学生参加？','2024年文化节的留学生人数',
       'How many international students attended the second International Cultural Festival?']){
      const data=search({q,method});
      assert.equal(data.evidence_notice,'missing_action',q);
      assert.equal(data.evidence_reason,'event_subgroup',q);
      const row=data.results[0], quote=row.excerpt;
      assert.match(quote.text,/second International Cultural Festival/i);
      assert.doesNotMatch(quote.text,/2,500/);
      assert.equal(quote.passage_id,row.best);
      assert.ok(row.evidence.includes(row.best));
      const source=articles.get(row.article_id).passages.find(p=>p.passage_id===row.best);
      assert.equal(Array.from(source.text).slice(quote.start,quote.end).join(''),quote.text);
    }
    const supported=search({q:'第三届暑期学校有多少留学生？',method});
    assert.match(supported.results[0].excerpt.text,/nearly 140 international students/);
    assert.equal(supported.evidence_notice,undefined);
  }
});

test('a double-digit event number is a constraint even if it yields no article',()=>{
  for(const q of ['第十一届文化节','第 十一 届文化节','第十二届暑校','第二十届国际文化节',
    '第２１届文化节','第九十九届文化节','Eleventh International Cultural Festival','21st International Cultural Festival']){
    const data=search({q});
    assert.equal(data.results.length,0,q);
    assert.equal(data.status,'empty',q);
    assert.ok(data.parsed.required.length>=2,q);
  }
  assert.deepEqual(search({q:'"second International Cultural Festival"'}).results,
    baseline({q:'"second International Cultural Festival"'}).results);
});

test('alternatives are separate searches, deduplicated after filtering in both languages',()=>{
  const clauses=[
    ['开学典礼','或','毕业典礼'],['暑期学校','或者','文化节'],['SCUT Choir',' or ','Summer School'],
    ['"International Cooperation"',' OR ','“Summer School”'],['第二届文化节','或是','第四届文化节'],
    ['第十一届文化节','或','留学生'],['国际学生','或','暑期学校']
  ];
  for(const method of ['bm25','tfidf'])for(const [left,op,right] of clauses){
    for(const options of [{},{month:'2024-12'},{topic:'校园活动'},{title_weight:1},{title_weight:0}]){
      const run=q=>search({q,method,...options});
      const expected=new Set([...ids(run(left).results),...ids(run(right).results)]);
      const {results,parsed}=run(left+op+right);
      assert.deepEqual(parsed.alternatives,[left,right]);
      assert.deepEqual(ids(results),[...expected].sort());
      for(const [i,row] of results.entries()){
        assert.equal(row.rank,i+1);
        assert.ok(i===0||row.score<=results[i-1].score);
        assert.ok([left,right].includes(row.matched_query));
        if(row.matched_phrase&&row.excerpt)assert.ok(row.excerpt.text.toLowerCase().includes(row.matched_phrase.toLowerCase()));
      }
    }
  }
  assert.equal(search({q:'开学典礼或毕业典礼'}).results.length,2);
  assert.equal(search({q:'开学典礼和毕业典礼'}).results.length,0);
  assert.equal(search({q:'开学典礼或开学典礼'}).results.length,1);
  assert.equal(search({q:'开学典礼或者毕业典礼或第四届文化节'}).results.length,3);
  for(const q of ['orchestra','或许有毕业典礼','“in person or online”','"in person or online"']){
    assert.equal(search({q}).parsed.alternatives,undefined,q);
  }
  assert.match(first('"in person or online"'),/in person or online/);
  for(const q of ["How many freshmen attended the opening ceremony in person or online?", "有多少名新生在线或现场参加开学典礼？"]){
    const response=search({q});
    assert.equal(response.parsed.alternatives,undefined);
    assert.equal(response.evidence_notice,undefined);
    assert.match(response.results[0].excerpt.text,/16,000 freshmen/);
  }
});

test('evidence warnings follow each result independently, including OR queries',()=>{
  for(const method of ['bm25','tfidf']){
    for(const [q,reason] of [
      ['开学典礼现场有多少名新生','onsite'],['开学典礼线上有多少名新生','online'],
      ['How many freshmen attended the opening ceremony in person?','onsite'],
      ['第四届国际文化节有多少位老师','subgroup'],['第四届国际文化节多少学生参加','subgroup'],
      ['毕业典礼有多少位家长出席','subgroup'],['毕业典礼一共有多少家长观看直播','subgroup'],
      ['How many parents attended the commencement ceremony?','subgroup']
    ]){
      const result=search({q,method});
      assert.equal(result.evidence_reason,reason,q);
      assert.equal(result.results[0].evidence_reason,reason,q);
      assert.ok(result.evidence_message);
    }
    const ok='毕业典礼有多少人观看', unclear='开学典礼现场有多少人';
    const result=search({q:ok+'或'+unclear,method});
    assert.equal(result.evidence_notice,undefined);
    assert.equal(result.results[1].evidence_reason,'onsite');
    assert.equal(search({q:unclear+'或'+ok,method}).evidence_reason,'onsite');
    assert.equal(search({q:ok,method}).evidence_notice,undefined);
    assert.match(search({q:'第三届暑期学校有多少位国际教师',method}).results[0].excerpt.text,/14 international faculty/);
  }
});

test('new reports with explicit counts are usable even if the first paragraph only has a combined total',()=>{
  const fixtures=JSON.parse(readFileSync(new URL('../../tests/fixtures/campus-counts.json',import.meta.url)));
  for(const {title,sentences,cases} of fixtures){
    const passages=sentences.map((text,i)=>({text,passage_id:'demo-p'+i,ordinal:i+1}));
    const spans=Object.fromEntries(passages.map(p=>[p.passage_id,[[0,Array.from(p.text).length]]]));
    const article={title,passages,article_id:'demo',publication_date:'2026-01-01'};
    const run=createFusionSearch({...corpus,articles:[article],index:{...snapshot,spans}},indexCorpus);
    for(const method of ['bm25','tfidf'])for(const [q,evidence,reason] of cases){
      const response=run({q,method});
      const row=response.results[0];
      assert.ok(row&&row.evidence.includes(row.best),q);
      assert.equal(row.evidence_reason??null,reason,q);
      assert.equal(response.evidence_reason??null,reason,q);
      assert.ok(sentences.includes(row.excerpt.text));
      if(evidence){
        assert.equal(response.evidence_notice,undefined,q);
        assert.ok(row.excerpt.text.includes(evidence),q);
      }else assert.equal(row.evidence_notice,'missing_action',q);
    }
  }
});
