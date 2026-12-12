import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { newer,previous } from '../../web/feed.mjs';
const article=id=>({article_id:id,source_url:'https://www.scut.edu.cn/en/2025/0703/'+id+'/page.htm',
  content_hash:'original',passages:[{passage_id:id}]});
const base={corpus_version:'live-original',articles:[article('c640a1')]};
const added={corpus_version:'live-new',corpus_sha256:'new',read_only:true,articles:[...base.articles,article('c640a2')],
  index:{spans:{c640a1:[[0,1]],c640a2:[[0,1]]}}};
function simulate(t, next=added, invalid=false) {
  const bytes=JSON.stringify(next);
  const meta={count:2,digest:'new',sha256:invalid?'corrupt':createHash('sha256').update(bytes).digest('hex')};
  const orig=globalThis.fetch;
  globalThis.fetch=async path=>new Response(path.endsWith('/latest.json')?JSON.stringify(meta):bytes);
  t.after(()=>globalThis.fetch=orig);
}
test('accept verified extension and reuse it offline',async t=>{
  const cache=new Map();
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k,v)=>cache.set(k,v),getItem:k=>cache.get(k)}});
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;});
  simulate(t);
  assert.deepEqual(await newer(base),added);
  assert.deepEqual(await previous(base),added);
});
test('reject invalid digest without losing bundled articles',async t=>{
  simulate(t,added,true);
  assert.equal(await newer(base),base);
});
test('reject a feed which swaps a previously published article',async t=>{
  simulate(t,{...added,articles:[article('c640a3'),article('c640a2')]});
  assert.equal(await newer(base),base);
});
test('offline classroom edition never requests remote data',async t=>{
  const frozen={...base,corpus_version:'scut-2026-12-10-v2'};
  const spy=t.mock.method(globalThis,'fetch',async()=>{throw Error('no network');});
  assert.equal(await newer(frozen),frozen);
  assert.equal(spy.mock.callCount(),0);
});
