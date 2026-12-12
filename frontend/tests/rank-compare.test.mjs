import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = {search:'?demo=1'};
const {compareRanks} = await import('../js/rank-compare.js');
const rank = s => [...s].map((article_id, i) => ({article_id, rank:i+1}));

test('the comparison preserves both top eights, including unmatched titles', () => {
  const merged = compareRanks(rank('abcdefghij'), rank('ibacdefjh'));
  assert.equal(merged.length,10);
  assert.deepEqual(merged.map(r => r.result.article_id).join(''),'abcdefghij');
  assert.deepEqual(merged.map(r => [r.bm25, r.tfidf]),
    [[1,3],[2,2],[3,4],[4,5],[5,6],[6,7],[7,undefined],[8,undefined],[undefined,1],[undefined,8]]);
});
test('an empty method contributes no ranks or phantom matches', () => {
  assert.deepEqual(compareRanks([], []), []);
  assert.deepEqual(compareRanks([],rank('a')), [{result:rank('a')[0], tfidf:1}]);
});
