import assert from 'node:assert/strict';
import {test} from 'node:test';
import {StoryDirector} from '../server/StoryDirector.js';
import {chapters,readRanks} from '../shared/campaign.js';
import {createRoom} from '../server/MatchRoom.js';
import {makePlayer} from '../server/PlayerCombatAndTools.js';

for(const [index,level] of chapters.entries()) {
  test(level.title+' supports ordered objectives, holds, silent completion and ranking',()=>{
    const room=createRoom({to(){return {emit(){}};}},'TEST','story',index);
    const d=room.match,p=makePlayer('solo',1);
    [p.x,p.z]=level.spawn;room.players.set(p.id,p);
    room.tick(120000,.1);assert.equal(d.elapsed,0);
    d.paused=false;assert.equal(d.interact(p),false);
    for(const [label,x,z,seconds] of level.objectives) {
      assert.equal(d.objective.label,label);
      Object.assign(p,{x,z});
      if(seconds) {
        assert.equal(d.interact(p),false);
        d.tick(1,p);assert.equal(d.hold,1);
        p.x+=7;d.tick(.1,p);assert.equal(d.hold,0);p.x=x;
        for(let t=0;t<seconds;t++) d.tick(1,p);
      } else assert(d.interact(p));
    }
    assert.equal(d.phase,'ended');assert.equal(d.stars,3);
    assert.equal(d.interact(p),false);
  });
}
test('story defeat on time or incapacity and safe profile parsing',()=>{
  for(const status of ['up','down']) {
    const d=new StoryDirector(0);d.paused=false;
    d.tick(status==='up'?d.chapter.limit:.025,{status});
    assert.equal(d.phase,'ended');assert.equal(d.won,false);assert.equal(d.stars,0);
  }
  assert.deepEqual(readRanks('bad'),[0,0,0]);
  assert.deepEqual(readRanks('[2,-1,99]'),[2,0,0]);
});

test('east override saves reserve, requires a full hold, and resets on retry',()=>{
  const d=new StoryDirector(1);d.paused=false;
  const p={...d.objective,status:'up',hp:100};assert(d.interact(p));
  Object.assign(p,d.override);assert(d.interact(p));assert.equal(d.snapshot().remaining,d.chapter.limit);
  Object.assign(p,d.objective);d.tick(7,p);assert.equal(d.phase,'mission');
  d.tick(1,p);assert(d.won);assert.match(d.snapshot().story.outcome,/bus/);
  assert.equal(new StoryDirector(1).snapshot().story.route,null);
});
