import test from 'node:test';
import assert from 'node:assert/strict';
import {platePose, LIGHT_SECONDS} from '../js/tray-light.js';

test('five checks, four channels, the long bar and the capsule fill in order', () => {
  for(let i=0;i<940;++i) {
    const {beads,slots,bar,done,pressed} = platePose(i/100);
    const values=[...beads,...slots,bar,done];
    assert.ok([...values,pressed].every(x=>x>=0 && x<=1));
    assert.ok(values.every((x,k)=>k===0 || x<=values[k-1]));
  }
  assert.deepEqual(platePose(0),platePose(LIGHT_SECONDS));
  assert.equal(platePose(7.55).done,1);
  assert.equal(platePose(5.5).bar,0);
});

test('a bead connects the full bar to the filling capsule, then disappears', () => {
  assert.equal(platePose(6.50).transfer, 0);
  assert.equal(platePose(6.72).bar, 1);
  assert.equal(platePose(6.72).transfer, 1);
  assert.equal(platePose(6.72).done, 0);
  assert.ok(platePose(6.85).done > 0);
  assert.equal(platePose(6.85).transfer, 1);
  assert.equal(platePose(7.43).transfer, 0);
});
