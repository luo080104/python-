import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dockScale, launchTime, projectStar, lightPlan, pulse, LOCK_MS, FLIGHT_MS} from '../js/atlas-motion.js';

test('the camera holds its source, approaches it and docks without substituting a second bead', () => {
  for (const width of [320,390,820,1440]) {
    const center = {x:.49*width,y:210}, dock = {x:.18*width,y:110};
    for (const star of [{x:width*.65,y:70,radius:9},{x:width*.12,y:320,radius:4}]) {
      const at = ms => projectStar(ms,star,center,dock);
      assert.deepEqual(at(0),at(LOCK_MS));
      assert.equal(at(0).x,star.x);
      assert.equal(at(0).y,star.y);
      assert.ok(at(845).scale>2.8);
      assert.ok(Math.abs(at(FLIGHT_MS).x-dock.x)<1e-6);
      assert.ok(Math.abs(at(FLIGHT_MS).y-dock.y)<1e-6);
      for (let t=1;t<=FLIGHT_MS;t++) {
        const p=at(t), prev=at(t-1);
        assert.ok(Math.hypot(p.x-prev.x,p.y-prev.y)<2);
        assert.equal(p.radius,star.radius*p.scale);
      }
    }
  }
});

test('phone taps light only when a single pulse reaches each junction', () => {
  const segments = [{length:340}, ...[110,180,260,340].map(junction=>({junction,length:29}))];
  const [trunk,...taps]=lightPlan(segments,true);
  taps.forEach((tap,i)=>{
    const reached = pulse(tap.start,trunk.travel,340).distance * 340;
    assert.ok(Math.abs(reached-segments[i+1].junction)<1e-6);
    assert.equal(pulse(tap.travel-1,tap.travel,29).arrived,false);
    assert.equal(pulse(tap.travel,tap.travel,29).arrived,true);
  });
});

test('desktop signals keep a pixel budget and release cards in order',()=>{
  const wires=[{length:430},{length:210},{length:370}];
  const plan=lightPlan(wires,false);
  plan.forEach(({start,travel},i)=>{
    if (i) assert.ok(start>plan[i-1].start);
    const l=wires[i].length;
    assert.equal(pulse(-1,travel,l).opacity,0);
    assert.ok(Math.abs(pulse(travel/2,travel,l).tail*l-24)<1e-6);
    assert.equal(pulse(travel,travel,l).distance,1);
    assert.equal(pulse(travel+125,travel,l).opacity,0);
  });
});

test('the light leaves during the retreat and touches the first card after docking', () => {
  for (const compact of [true,false]) {
    const star = {x:180,y:100,radius:9};
    const center = {x:155,y:190}, dock = {x:60,y:140};
    const at = t => projectStar(t,star,center,dock,compact);
    const launch = launchTime(compact);
    assert.ok(at(890).scale > at(launch).scale);
    assert.ok(at(launch).x > dock.x);
    assert.ok(Math.abs(at(FLIGHT_MS).radius - 9*dockScale(compact)) < 1e-6);
    const segments = compact ? [{length:360},{junction:86,length:25}] : [{length:305}];
    const first = lightPlan(segments,compact).at(-1);
    assert.ok(launch + first.start + first.travel > FLIGHT_MS);
  }
});
