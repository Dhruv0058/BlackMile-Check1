import test from 'node:test';
import assert from 'node:assert/strict';
import {buildings,height,move,wallRange} from '../shared/world.js';
import {openingShot} from '../client/timeline.js';
import {StoryDirector} from '../server/StoryDirector.js';

test('a long movement and camera ray stop at the same city facade',()=>{
  const b=buildings[0],edge=b.x-b.w/2,start={x:edge-5,z:b.z};
  const ray=wallRange({...start,y:height(start.x,start.z)+1.6},{x:1,y:0,z:0},80);
  assert.equal(ray,5);
  move(start,b.w+12,0);
  assert(start.x<edge&&start.x>edge-1.2);
});
test('opening ends at gameplay camera and the gate setback belongs to the solo chapter',()=>{
  assert(openingShot(0).back>openingShot(2).back);
  assert.equal(openingShot(3.4),null);
  const story=new StoryDirector(1);story.paused=false;
  for(let i=0;i<2;i++) assert(story.interact({...story.objective,status:'up'}));
  assert.equal(story.snapshot().remaining,story.chapter.limit-15);
  assert.match(story.snapshot().story.line,/footbridge/);
  assert.equal(new StoryDirector(1).snapshot().remaining,story.chapter.limit);
});
