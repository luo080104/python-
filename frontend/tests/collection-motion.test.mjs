import test from 'node:test';
import assert from 'node:assert/strict';
import {vesselStep} from '../js/collection-motion.js';
import {foldGeometry} from '../js/paper-turn.js';

test('the crease stays within the cover and mirrors in reverse',()=>{
  for(const w of [288,390,690]) {
    for(const p of [-.1,0,.1,.5,.95,1,1.1]) {
      const a=foldGeometry(w,330,p,1), b=foldGeometry(w,330,p,-1);
      assert.ok(a.edge>=0 && a.edge<=w);
      assert.ok(Math.abs(a.edge+b.edge-w)<1e-9);
      assert.equal(a.angle,-b.angle);
    }
  }
});

test('the boat glides monotonically from rest at different frame rates',()=>{
  let positions=[];
  for(const hz of [24,60,120]) {
    let x=77,v=0;
    for(let i=0;i<hz*2;i++){
      const prior=x;
      [x,v]=vesselStep(x,v,22,1/hz);
      assert.ok(x<=prior && x>=22);
      if(i+1===hz/2) positions.push(x);
    }
    assert.ok(Math.abs(x-22)<.01);
  }
  assert.ok(Math.max(...positions)-Math.min(...positions)<1e-9);
});

test('an interrupted crossing retains momentum without jumping to the new month',()=>{
  const [x,v]=vesselStep(70,0,25,.13);
  const [x1,v1]=vesselStep(x,v,74,.01);
  assert.ok(x1<x && v1<0 && v1>v);
  const [x2,v2]=vesselStep(x1,v1,74,2);
  assert.ok(Math.abs(x2-74)<.01 && Math.abs(v2)<.01);
});
