import test from 'node:test';
import assert from 'node:assert/strict';
import { dawnAt } from '../js/sunrise.js';

test('the sun starts behind the eaves and rises across the ridge without reversing',()=>{
  const radius = 147, ridge = 144;
  let prior = dawnAt(0);
  assert.ok(prior.y-radius > ridge);
  for (let ms=0; ms<3000; ms+=13) {
    const sky = dawnAt(ms);
    assert.ok(sky.y <= prior.y && sky.x >= prior.x);
    assert.ok(sky.y-radius > 0 && sky.x+radius < 960);
    prior = sky;
  }
  assert.ok(prior.y-radius < ridge);
  assert.deepEqual(prior, dawnAt(2870));
});

test('the strongest glow accompanies the rise and the birds settle afterwards',()=>{
  assert.ok(dawnAt(1385).light > .99);
  assert.ok(dawnAt(2460).light < .001);
  assert.ok(dawnAt(2460).flight < 1);
  assert.equal(dawnAt(2870).flight,1);
});
