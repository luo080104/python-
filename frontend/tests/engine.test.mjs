// 演示检索引擎的输入→输出测试。运行：node --test tests/
// 只测排序、筛选、查询解析与空结果等业务输出，不测浏览器或框架行为。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DemoEngine, parseQuery, tokenize } from '../js/engine.js';

const corpus = JSON.parse(readFileSync(new URL('../data/demo-corpus.json', import.meta.url)));
const engine = new DemoEngine(corpus.articles);

// 作用：复数归一化与停用词去除。边界：长度≤3 的词（如 "gas"）和以 ss 结尾的词不应被截掉 s
test('tokenize 去停用词并归一化复数，短词与 ss 结尾不截断', () => {
  assert.deepEqual(tokenize('The Partners of SCUT'), ['partner']);
  assert.deepEqual(tokenize('gas class'), ['gas', 'class']);
  assert.deepEqual(tokenize('sodium-ion'), ['sodium', 'ion']);
});

// 作用：中文主题词按词表扩展且扩展词单独列出；“最新”识别为新近意图并从检索词中移除
test('parseQuery 区分原句词与词表扩展词，并识别新近意图', () => {
  const p = parseQuery('最新 国际合作');
  assert.equal(p.recency, true);
  assert.deepEqual(p.own, []);
  assert.ok(p.added.includes('partner') && p.added.includes('joint'));
  const e = parseQuery('latest research');
  assert.equal(e.recency, true);
  assert.deepEqual(e.own, ['research']);
});

// 作用：标题与正文都命中的文章排第一，且返回的最佳原句包含全部检索词
test('search 返回按相关度排序的文章与可核对的最佳原句', () => {
  const r = engine.search({ q: 'joint programme' });
  assert.equal(r.status, 'ok');
  assert.equal(r.results[0].article_id, 'd07');
  const best = corpus.articles.find(a => a.article_id === 'd07').passages.find(p => p.passage_id === r.results[0].best);
  // BM25 不考虑词序与相邻：最佳原句包含全部检索词即可，不要求是连续短语
  assert.match(best.text, /joint/i);
  assert.match(best.text, /programme/i);
  // 支持段落按原文顺序排列
  const ord = r.results[0].evidence.map(id => Number(id.split('-p')[1]));
  assert.deepEqual(ord, [...ord].sort((a, b) => a - b));
});

// 作用：语料里没有的词返回 empty，空白查询返回 blank，二者都不返回任何文章
test('search 对无命中与空白查询给出不同状态', () => {
  assert.equal(engine.search({ q: 'volcanic eruption' }).status, 'empty');
  assert.equal(engine.search({ q: '   ' }).status, 'blank');
  assert.equal(engine.search({ q: 'the of and' }).results.length, 0);
});

// 作用：显式筛选先约束集合。边界：2026-04 月有 2 篇（d07、d19），只有 d07 属于国际合作
test('search 的类别与月份筛选在排序前生效', () => {
  const r = engine.search({ q: 'students', month: '2026-04' });
  assert.ok(r.results.every(x => corpus.articles.find(a => a.article_id === x.article_id).publication_date.startsWith('2026-04')));
  const t = engine.search({ q: 'joint programme', topic: '国际合作', month: '2026-04' });
  assert.deepEqual(t.results.map(x => x.article_id), ['d07']);
});

// 作用：标题权重 w=1 时只看标题分，仅正文命中的文章得分为 0 并排在标题命中之后
test('title_weight 改变排序：w=1 时标题命中优先', () => {
  const r = engine.search({ q: 'joint laboratory', title_weight: 1 });
  assert.equal(r.results[0].article_id, 'd08');
  const bodyOnly = r.results.filter(x => x.title_score === 0);
  assert.ok(bodyOnly.every(x => x.score === 0));
});

// 作用：新近意图只在已命中集合内调整，不引入未命中的新文章
test('新近意图不改变命中集合', () => {
  const plain = new Set(engine.search({ q: 'research' }).results.map(x => x.article_id));
  const recent = new Set(engine.search({ q: 'latest research' }).results.map(x => x.article_id));
  assert.deepEqual(recent, plain);
});
