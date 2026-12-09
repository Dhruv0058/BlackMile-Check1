import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {io as connect} from 'socket.io-client';
import {createHost} from '../server/index.js';
import {MatchDirector} from '../server/MatchDirector.js';
import {PlayerCombatAndTools,makePlayer} from '../server/PlayerCombatAndTools.js';
import {ZombieJumpscareTrigger} from '../server/ZombieJumpscareTrigger.js';
import {BearAIController} from '../server/BearAIController.js';
import {points} from '../shared/world.js';

test('clock transitions, ramps over 15 seconds and emits one extraction cue',()=>{
  const m=new MatchDirector(),events=[],emit=(...e)=>events.push(e),p=makePlayer('p',3);
  assert(m.start(1000));assert(!m.start(2000));
  const tick=s=>m.tick(1000+s*1000,[p],emit);
  tick(119);assert.equal(m.phase,'golden');
  tick(120);assert.equal(m.phase,'blackout');assert.equal(m.snapshot().night,0);
  tick(127.5);assert.equal(m.snapshot().night,.5);
  tick(135);assert.equal(m.snapshot().night,1);
  tick(420);assert(!m.extraction);
  m.relays.fill(true);tick(422);tick(450);tick(480);
  assert.equal(events.filter(([kind])=>kind==='extraction').length,1);
  assert.equal(m.phase,'ended');assert.equal(m.snapshot().remaining,0);assert(m.won);
});

test('revive requires five seconds and creek washes the replicated trail',()=>{
  const a=makePlayer('a',3),b=makePlayer('b',4);
  const g={now:1,players:new Map([[a.id,a],[b.id,b]]),trails:[],emit(){},wash(){},sound(){}};
  const combat=new PlayerCombatAndTools(g);
  combat.hurt(a,100);
  for(let i=0;i<49;i++) {g.now+=.1;combat.input(b,{revive:true},g.now);combat.tick(.1);}
  assert.equal(a.status,'down');
  for(let i=0;i<2;i++) {g.now+=.1;combat.input(b,{revive:true},g.now);combat.tick(.1);}
  assert.equal(a.status,'up');assert(a.tracking);
  a.x=85+Math.sin(360/60)*9;a.z=360;
  g.trails=[{owner:a.id},{owner:b.id}];
  combat.tick(.1);assert(!a.tracking);assert.deepEqual(g.trails,[{owner:b.id}]);
  combat.hurt(a,100);g.now+=20;combat.tick(.1);assert.equal(a.status,'lost');
});

test('doorway wakes Hollow and bear reacts to sound, white beam and flare',()=>{
  const p=makePlayer('p',3),z=new ZombieJumpscareTrigger(points[0],0,'z');
  const events=[];
  const g={now:121,match:{extraction:false},emit:kind=>events.push(kind),steer(){},
    noises:[],trails:[],devices:[],combat:{hurt(){}}};
  z.tick(g,[p],.025);assert.equal(z.state,'lunge');assert.deepEqual(events,['scare']);
  const b=new BearAIController('b',40,50);
  p.x=40;p.z=95;p.yaw=0;
  g.noises=[{x:40,z:95,radius:140}];b.tick(g,[p],.025);assert.equal(b.state,'investigate');
  p.beam=1;b.tick(g,[p],.025);assert.equal(b.state,'enraged');
  g.devices=[{kind:'flare',x:40,z:65}];b.tick(g,[p],.025);assert.equal(b.state,'blinded');
});

const send=(client,event,...args)=>client.timeout(1200).emitWithAck(event,...args);
function waitSnapshot(client,predicate) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{client.off('snapshot',read);reject(new Error('Expected snapshot not received'));},1600);
    function read(packet) {
      if(!predicate(packet)) return;
      clearTimeout(timer);client.off('snapshot',read);resolve(packet);
    }
    client.on('snapshot',read);
  });
}
test('room codes admit up to five players, gate start and isolate replicated play', {timeout:9000},async()=>{
  const host=createHost(),clients=[];
  host.http.listen(0,'127.0.0.1');await once(host.http,'listening');
  const url='http://127.0.0.1:'+host.http.address().port;
  async function player() {
    const client=connect(url,{forceNew:true,reconnection:false});
    clients.push(client);await once(client,'connect');return client;
  }
  try {
    for(const asset of ['/','/three.js','/environment.js','/shared/lobby.js','/touch.js','/healthz'])
      assert.equal((await fetch(url+asset)).status,200,asset);
    const leader=await player(),guest=await player(),outsider=await player();
    const {code}=await send(leader,'host-game');
    assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/);
    const separate=await send(outsider,'host-game');
    assert.notEqual(code,separate.code);
    assert.match((await send(leader,'start')).error,/At least two/);
    assert.match((await send(guest,'join-game','X')).error,/six-character/);
    const missing=['ZZZZZZ','222222','AAAAAA'].find(c=>c!==code&&c!==separate.code);
    assert.match((await send(guest,'join-game',missing)).error,/Room not found/);
    assert.equal((await send(guest,'join-game',code.toLowerCase())).code,code);
    assert.match((await send(guest,'start')).error,/Only the room host/);

    const squad=[leader,guest];
    for(let i=0;i<3;i++) {
      const operator=await player();
      assert.equal((await send(operator,'join-game',code)).ok,true);
      squad.push(operator);
    }
    const sixth=await player();
    assert.match((await send(sixth,'join-game',code)).error,/full/);
    const ready=await waitSnapshot(leader,s=>s.players.length===5);
    assert.equal(ready.host,leader.id);
    assert.equal((await send(leader,'start')).ok,true);
    const running=await Promise.all(squad.map(c=>waitSnapshot(c,s=>s.phase==='golden')));
    for(const s of running) {assert.equal(s.code,code);assert.equal(s.players.length,5);}
    assert.match((await send(sixth,'join-game',code)).error,/already started/);
    assert.equal((await waitSnapshot(outsider,s=>s.code===separate.code)).phase,'lobby');

    const foreignCues=[];
    outsider.on('cue',event=>foreignCues.push(event));
    const guestShot=once(guest,'cue'),ownShot=once(leader,'cue');
    leader.emit('action','use');
    assert.equal((await ownShot)[0].kind,'shot');
    assert.equal((await guestShot)[0].id,leader.id);
    leader.emit('input',{});
    await new Promise(resolve=>setTimeout(resolve,100));
    leader.emit('action','filter');
    const lit=await waitSnapshot(squad[3],s=>s.players.some(p=>p.id===leader.id&&p.beam===1));
    assert.equal(lit.code,code);
    assert.deepEqual(foreignCues,[]);
  } finally {clients.forEach(c=>c.disconnect());await host.close();}
});

test('start eligibility tracks exits and the oldest guest takes over the lobby', {timeout:7000},async()=>{
  const host=createHost(),clients=[];
  host.http.listen(0,'127.0.0.1');await once(host.http,'listening');
  const url='http://127.0.0.1:'+host.http.address().port;
  async function player() {
    const client=connect(url,{forceNew:true,reconnection:false});
    clients.push(client);await once(client,'connect');return client;
  }
  try {
    const a=await player(),b=await player(),c=await player();
    const {code}=await send(a,'host-game');
    assert.equal((await send(b,'join-game',code)).ok,true);
    assert.equal((await send(a,'leave-game')).ok,true);
    const alone=await waitSnapshot(b,s=>s.players.length===1);
    assert.equal(alone.host,b.id);
    assert.match((await send(b,'start')).error,/At least two/);
    assert.equal((await send(c,'join-game',code)).ok,true);
    const departing=waitSnapshot(b,s=>s.players.length===1);
    c.disconnect();await departing;
    assert.match((await send(b,'start')).error,/At least two/);
    assert.equal((await send(b,'leave-game')).ok,true);
    assert.equal(host.rooms.size,0);
    assert.match((await send(a,'join-game',code)).error,/Room not found/);
  } finally {clients.forEach(c=>c.disconnect());await host.close();}
});


test('medical casts cap bandages, consume supplies on completion and cancel on movement or firing',()=>{
  const p=makePlayer('p',3),m=new MatchDirector(),sounds=[];
  m.start(0);
  const g={now:1,match:m,players:new Map([[p.id,p]]),enemies:[],sound:(kind)=>sounds.push(kind)};
  const combat=new PlayerCombatAndTools(g);
  assert.deepEqual(p.medicine,{bandage:5,firstAid:1,adrenaline:1});
  p.hp=73;
  combat.action(p,'med:bandage');
  assert.equal(p.cast.kind,'bandage');assert.equal(p.medicine.bandage,5);
  g.now=2.74;combat.tick(.025);assert.equal(p.hp,73);
  g.now=2.8;combat.tick(.025);assert.equal(p.hp,75);assert.equal(p.medicine.bandage,4);
  combat.action(p,'med:bandage');assert.equal(p.cast,null);
  p.hp=65;
  combat.action(p,'med:firstAid');
  combat.input(p,{sprint:true,z:-1},g.now);combat.tick(.025);
  assert.equal(p.cast,null);assert.equal(p.medicine.firstAid,1);
  g.now=3.9;combat.input(p,{},g.now);combat.tick(.025);
  combat.action(p,'med:firstAid');combat.action(p,'use');
  assert.equal(p.cast,null);assert.equal(p.medicine.firstAid,1);
  assert(sounds.includes('shot'));
  combat.action(p,'med:firstAid');g.now+=3.6;combat.tick(.025);
  assert.equal(p.hp,100);assert.equal(p.medicine.firstAid,0);
  p.hp=80;
  combat.action(p,'med:adrenaline');g.now+=5.4;combat.tick(.025);
  assert.equal(p.medicine.adrenaline,1);
  g.now+=.11;combat.tick(.2);
  assert.equal(p.medicine.adrenaline,0);assert(p.boostUntil-g.now>=99);assert(p.hp>80);
  for(let i=0;i<16;i++) {g.now+=.025;combat.input(p,{sprint:true,z:-1},g.now);combat.tick(.025);}
  assert(-p.vz>11,'Boost increases sprint speed after acceleration');
});

test('jump conserves horizontal momentum until landing and cannot retrigger in the air',()=>{
  const p=makePlayer('p',3),match=new MatchDirector(),sounds=[];
  match.start(0);
  const g={now:1,match,players:new Map([[p.id,p]]),sound:kind=>sounds.push(kind)};
  const combat=new PlayerCombatAndTools(g);
  combat.input(p,{z:-1},g.now);
  combat.tick(.1);
  const takeoffSpeed=p.vz;
  combat.action(p,'jump');
  combat.tick(.1);
  assert(p.jumpHeight>0);
  const vertical=p.jumpVelocity;
  combat.input(p,{x:1},g.now);
  combat.action(p,'jump');
  assert.equal(p.jumpVelocity,vertical);
  assert.equal(p.vz,takeoffSpeed);
  for(let i=0;i<40;i++) {g.now+=.025;combat.tick(.025);}
  assert.equal(p.jumpHeight,0);
  assert.equal(sounds.filter(kind=>kind==='land').length,1);
});

test('reload blocks firing, consumes reserve on completion, and starts on empty fire',()=>{
  const p=makePlayer('p',3),match=new MatchDirector(),sounds=[];
  match.start(0);
  const g={now:1,match,players:new Map([[p.id,p]]),enemies:[],sound:kind=>sounds.push(kind)};
  const combat=new PlayerCombatAndTools(g);
  combat.action(p,'use');
  assert.equal(p.magazine,11);
  combat.action(p,'reload');
  g.now=2;
  combat.action(p,'use');
  assert.equal(sounds.filter(kind=>kind==='shot').length,1);
  g.now=2.6;
  combat.tick(.025);
  assert.equal(p.magazine,12);
  assert.equal(p.ammo,5);
  p.magazine=0;
  combat.action(p,'use');
  assert(p.reload);
  combat.action(p,2);
  assert.equal(p.reload,null);
  assert.equal(p.ammo,5);
});

test('creature wounds bleed, dim vision, and retain the co-op revive window',()=>{
  const p=makePlayer('p',3),match=new MatchDirector();
  match.start(0);
  const g={now:10,match,players:new Map([[p.id,p]])};
  const combat=new PlayerCombatAndTools(g);
  combat.hurt(p,26,'hollow');
  assert.equal(p.hp,74);
  assert.equal(p.woundedUntil,16);
  assert(p.blackoutUntil>g.now);
  g.now=11;
  combat.tick(.025);
  assert.equal(p.hp,72);
  combat.hurt(p,100,'bear');
  assert.equal(p.status,'down');
  assert.equal(p.bleedUntil,31);
  assert(p.blackoutUntil>13);
});

test('confirmed shots carry the same blood impact cue for operators, Hollows, and bears',()=>{
  for(const kind of [null,'hollow','bear']) {
    const p=makePlayer('p',3),match=new MatchDirector('survival'),sounds=[];
    match.start(0);
    const victim=Object.assign(makePlayer('q',4),{x:44,z:36,kind,state:'roam'});
    Object.assign(p,{x:44,z:42,pitch:-.075});
    const g={now:10,match,players:new Map(kind?[[p.id,p]]:[[p.id,p],[victim.id,victim]]),
      enemies:kind?[victim]:[],sound:(name,who,radius,cue)=>sounds.push(cue)};
    new PlayerCombatAndTools(g).action(p,'use');
    assert(victim.hp<100,String(kind));
    assert.equal(sounds[0].impact,'blood');
  }
});

test('backstab eliminates a rival without an acoustic cue, while co-op prevents friendly melee',()=>{
  const attacker=makePlayer('a',1),opponent=makePlayer('b',2),cues=[];
  Object.assign(attacker,{x:50,z:52,yaw:0});
  Object.assign(opponent,{x:50,z:50.5,yaw:0});
  const m=new MatchDirector(),g={now:1,match:m,players:new Map([[attacker.id,attacker],[opponent.id,opponent]]),
    enemies:[],sound:kind=>cues.push(kind),emit:kind=>cues.push(kind)};
  m.start(0);
  const combat=new PlayerCombatAndTools(g);
  combat.action(attacker,'knife');assert.equal(opponent.hp,100);
  g.match=new MatchDirector('survival');g.match.start(0);g.now=3;
  combat.action(attacker,'knife');
  assert.equal(opponent.status,'lost');assert.equal(attacker.attack.takedown,true);assert.deepEqual(cues,[]);
  g.match.resolveSurvivor([attacker,opponent]);
  assert.equal(g.match.snapshot().winner,attacker.id);
});

test('safe circle contracts smoothly, applies periodic damage, and makes nearby Hollows feral',()=>{
  const m=new MatchDirector('survival'),p=makePlayer('p',1),q=makePlayer('q',2);
  m.start(0);m.tick(53000,[p,q],()=>{});
  assert.equal(m.zone().radius,605);assert(m.zone().shrinking);
  Object.assign(p,{x:745,z:10});
  const g={now:53,match:m,players:new Map([[p.id,p]]),sound(){},noises:[],steer(){},currentZone:m.zone()};
  const combat=new PlayerCombatAndTools(g);
  combat.tick(.025);assert.equal(p.hp,93);g.now=53.2;combat.tick(.025);assert.equal(p.hp,93);
  g.now=54.1;combat.tick(.025);assert.equal(p.hp,86);
  const hollow=new ZombieJumpscareTrigger({x:740,z:45},0,'h',{target:null,until:0});
  hollow.tick(g,[p],.025);assert.equal(hollow.state,'feral');
  m.tick(490000,[p,q],()=>{});assert.equal(m.zone().radius,0);
  m.resolveSurvivor([p,q]);assert.notEqual(m.phase,'ended');
  p.status=q.status='lost';m.resolveSurvivor([p,q]);assert.equal(m.winner,null);
});

test('Hollows hear shots and a hidden Apex only lunges when approached unseen',()=>{
  const p=makePlayer('p',1),events=[];
  Object.assign(p,{x:52,z:60,yaw:Math.PI,pitch:0});
  const g={match:{elapsed:160,extraction:false},now:160,emit:kind=>events.push(kind),steer(){},
    noises:[{kind:'shot',x:52,z:70,radius:140}],trails:[],devices:[],combat:{hurt(){}}};
  const hollow=new ZombieJumpscareTrigger({x:52,z:10},0,'h',{target:null,until:0});
  hollow.tick(g,[p],.025);assert.equal(hollow.state,'investigate');
  const apex=new BearAIController('apex',52,55,true);
  apex.tick(g,[p],.025);assert.equal(apex.state,'ambush');assert.deepEqual(events,['bear-scare']);
  const spotted=new BearAIController('spotted',52,55,true);
  p.yaw=0;p.beam=1;
  spotted.tick(g,[p],.025);assert.notEqual(spotted.state,'ambush');assert.deepEqual(events,['bear-scare']);
});

test('Last Survivor replicates the same winner to both clients', {timeout:7000},async()=>{
  const host=createHost(),clients=[];
  host.http.listen(0,'127.0.0.1');await once(host.http,'listening');
  const url='http://127.0.0.1:'+host.http.address().port;
  try {
    for(let i=0;i<2;i++) {
      const client=connect(url,{forceNew:true,reconnection:false});clients.push(client);await once(client,'connect');
    }
    const [a,b]=clients,{code}=await send(a,'host-game','survival');
    assert.equal((await send(b,'join-game',code)).ok,true);
    const room=host.rooms.get(code);
    Object.assign(room.players.get(a.id),{x:52,z:62,yaw:0});
    Object.assign(room.players.get(b.id),{x:52,z:60.5,yaw:0});
    assert.equal((await send(a,'start')).ok,true);
    const active=await waitSnapshot(b,s=>s.phase==='golden');
    assert.equal(active.mode,'survival');assert.equal(active.alive,2);assert.equal(active.zone.radius,700);
    const cues=[];b.on('cue',e=>cues.push(e.kind));
    const result=clients.map(c=>waitSnapshot(c,s=>s.phase==='ended'));
    a.emit('action','knife');
    for(const snapshot of await Promise.all(result)) {
      assert.equal(snapshot.winner,a.id);assert.equal(snapshot.alive,1);
    }
    assert.deepEqual(cues,[]);
  } finally {clients.forEach(c=>c.disconnect());await host.close();}
});

