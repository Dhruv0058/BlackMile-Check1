import assert from 'node:assert/strict';
import test from 'node:test';
import R from '../node_modules/@dimforge/rapier3d-compat/rapier.es.js';
import {Chamber,FixedClock,STEP} from '../client/sandbox/physics.js';
await R.init();

test('the default core breaks the gate and reaches the receiver at 30, 60 and 144 Hz',()=>{
  let baseline;
  for(const fps of [30,60,144]) {
    const impacts=[],sim=new Chamber(R,kind=>impacts.push(kind)),clock=new FixedClock();
    try {
      sim.launch(0,20);
      assert(Math.abs(sim.core.body.angvel().x)>0);
      for(let frame=0;frame<fps*8&&sim.status==='rolling';frame++)clock.advance(1/fps,()=>sim.step());
      assert.equal(sim.status,'won');
      assert(impacts.includes('panel'));
      assert(sim.parts.some(p=>p.kind==='panel'&&p.body.isDynamic()));
      baseline??=sim.elapsed;assert.equal(sim.elapsed,baseline);
    } finally {sim.dispose();}
  }
});
test('CCD stops a diagnostic high-speed core at the thin end rail and floor',()=>{
  const sim=new Chamber(R);
  try {
    const body=sim.core.body;
    body.setTranslation({x:4,y:.46,z:-8},true);
    body.setLinvel({x:0,y:0,z:-600},true);
    sim.world.step();
    assert(body.translation().z>=-11);
    body.setTranslation({x:4,y:2,z:0},true);
    body.setLinvel({x:0,y:-600,z:0},true);
    sim.world.step();
    assert(body.translation().y>=0);
  } finally {sim.dispose();}
});
test('three missed cores end the round and rearming preserves the body cap',()=>{
  const sim=new Chamber(R),initial=sim.parts.length;
  try {
    for(let shot=1;shot<=3;shot++) {
      sim.launch(15,18);
      sim.core.body.setTranslation({x:20,y:-3,z:5},true);
      sim.step();assert.equal(sim.status,shot===3?'lost':'retry');sim.rearm();
      assert.equal(sim.parts.length,initial);
    }
    const clock=new FixedClock();let ticks=0;clock.advance(30,()=>ticks++);
    assert.equal(ticks,Math.round(.1/STEP));
  } finally {sim.dispose();}
});
