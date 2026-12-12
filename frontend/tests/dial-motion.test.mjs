import test from 'node:test';
import assert from 'node:assert/strict';
import {filmTime, PRESS_MS, dialPose, lidContact, bearingLoad, resultFraction} from '../js/dial-pose.js';

test('hold the dolly before the outgoing wave, then finish at the raised cap', () => {
  for (let t=1; t<=PRESS_MS; ++t) assert.ok(filmTime(t)>filmTime(t-1));
  assert.equal(filmTime(1260),7.49);
  assert.equal(filmTime(0),.78);
  assert.equal(filmTime(3000),9.73);
  assert.equal(dialPose(filmTime(1150)).zoom,1);
  assert.equal(dialPose(filmTime(1150)).lift,0);
  assert.equal(dialPose(filmTime(PRESS_MS)).lift,1);
});

test('a point on the engraved lid unprojects to the same material coordinates', () => {
  for(const t of [0,1.7,4,7.62,9.73]) for (const ratio of [1.6,2,1.25]) {
    const p=dialPose(t), c=Math.cos(p.rotation), s=Math.sin(p.rotation);
    const x=.27, z=-.14;
    const u=.5+(x*c+z*s)/(2*p.half);
    const v=.5+((z*c-x*s)*Math.sin(p.altitude)-(p.headY+.006-p.aim)*Math.cos(p.altitude))*ratio/(2*p.half);
    const [a,b]=lidContact(u,v,ratio,p);
    assert.ok(Math.hypot(a-x,b-z)<1e-6);
    assert.ok(Math.hypot(...lidContact(-1,2,ratio,p))<=.680001);
  }
});

test('cap leads the sleeve and separates cleanly from the knurl', () => {
  assert.ok(dialPose(1).spread > 0);
  assert.equal(dialPose(1).sleeve, 0);
  const open = dialPose(1.55);
  assert.ok(open.headY - .29 > .025 + .53 + .393 * open.sleeve);
  assert.equal(dialPose(2.68).spread, 0);
  assert.equal(dialPose(2.68).sleeve, 0);
  assert.equal(dialPose(9.73).headY, dialPose(12).headY);
});

test('a release partway through a press starts at the current displacement', () => {
  const start = bearingLoad(35, 0, 1);
  assert.ok(start > 0 && start < 1);
  assert.equal(bearingLoad(0, start, 0), start);
  assert.equal(bearingLoad(240, start, 0), 0);
  assert.equal(bearingLoad(1200, 0, 1), 1);
});

test('dial indexes returned articles independently of missing readings', () => {
  assert.equal(resultFraction(8, 60), 8/60);
  assert.equal(resultFraction(0, 60), 0);
  assert.equal(resultFraction(0, 0), null);
  assert.equal(resultFraction('…', 60), null);
  assert.equal(resultFraction(9, 8), 1);
});
