import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectCorpus } from '../js/integrity.js';

const story = {
  article_id:'c640a42', title:'News', publication_date:'2024-02-29',
  source_url:'https://www.scut.edu.cn/en/2024/0301/c640a42/page.htm',
  passages:[{passage_id:'p1',text:'First sentence.'}],
};
const lookup = () => ({article:story,passage:story.passages[0]});

test('an official URL with a different filing date is valid', () => {
  const r = inspectCorpus([story], lookup, 'v1');
  assert.deepEqual(r.flagged,[]);
  assert.deepEqual(r.items.map(x=>x.passed),[1,1,1,1]);
  assert.equal(r.scope,'local_snapshot');
});

test('invalid dates, unrelated addresses and stale passage text are flagged', () => {
  const bad = {...story,publication_date:'2025-02-29', source_url:story.source_url.replace('cn/', 'cn.example/'),
    passages:[{passage_id:'p1',text:'Edited.'}]};
  const r = inspectCorpus([bad],lookup,'v2');
  assert.deepEqual(r.items.map(x=>x.passed),[0,0,1,0]);
  assert.deepEqual(r.flagged,[story.article_id]);
});

test('shared passage IDs invalidate both references, missing text cannot pass', () => {
  const other = {...story,article_id:'c640a43',title:' '};
  const r = inspectCorpus([story,other],lookup,'v3');
  assert.deepEqual(r.items.map(x=>x.passed),[1,2,1,0]);
  assert.deepEqual(r.flagged,[other.article_id,story.article_id]);
  assert.deepEqual(inspectCorpus([{...story,passages:[]}],lookup,'v4').items.map(x=>x.passed),[1,1,0,0]);
});
