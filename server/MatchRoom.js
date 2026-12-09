import {performance} from 'node:perf_hooks';
import {points,dist,move,active,walls} from '../shared/world.js';
import {MEDICINE,BOOST_SECONDS,outsideZone} from '../shared/survival.js';
import {MatchDirector} from './MatchDirector.js';
import {PlayerCombatAndTools} from './PlayerCombatAndTools.js';
import {ZombieJumpscareTrigger} from './ZombieJumpscareTrigger.js';
import {Deer} from './Deer.js';
import {BearAIController} from './BearAIController.js';
import {StoryDirector} from './StoryDirector.js';

// Each room owns its match clock, roster, AI, loot and transient effects.
export function createRoom(io,code,mode='coop',chapter=0) {
  const hideouts=[[51,115],[-78,-112],[-132,26],[95,-62]];
  const [bx,bz]=hideouts[Math.floor(Math.random()*hideouts.length)];
  const room={
    code,channel:'match:'+code,host:null,now:performance.now()/1000,
    match:new MatchDirector(mode),currentZone:null,nextHorde:mode==='survival'?2:123,
    players:new Map(),serial:1,taken:new Set(),trails:[],devices:[],noises:[],
    enemies:[
      ...points.flatMap((p,i)=>[-2,2].map((x,j)=>new ZombieJumpscareTrigger(p,x,'h'+i+j))),
      new BearAIController('a1',-110,-135),new BearAIController('a2',170,170),
      new Deer('stag',58,-68),new Deer('doe',-94,85),new BearAIController('a4',-240,96),new BearAIController('a5',132,-95),new BearAIController('a3',160,-245),new BearAIController('ambush',bx,bz,true)
    ],
    emit(kind,data) {io.to(this.channel).emit('cue',{kind,...data});},
    sound(kind,p,radius,extra={}) {
      const data={x:p.x,z:p.z,radius,id:p.id,...extra};
      this.noises.push({...data,kind,until:this.now+1.5});
      for(const q of this.players.values()) {
        if(q.id===p.id||dist(q,p)<radius||(kind==='shot'&&dist(q,p)<110)) io.to(q.id).emit('cue',{kind,...data});
      }
    },
    wash(owner) {
      for(const e of this.enemies) if(e.investigate?.id===owner) e.interestUntil=0;
    },
    steer(e,goal,speed,dt,r=.38) {
      let x=goal.x,z=goal.z;
      const building=points.find(p=>Math.abs(p.x-e.x)<13&&e.z>p.z-20&&e.z<p.z-3.3);
      const destination=points.find(p=>Math.abs(p.x-x)<12&&z>p.z-19&&z<p.z-4);
      if(building&&building!==destination) {x=building.x;z=building.z+1;}
      if(!building&&destination) {
        if(e.z<destination.z-4&&Math.abs(e.x-destination.x)<14.5) {
          x=destination.x+(e.x>destination.x?16:-16);z=e.z;
        } else if(e.z<destination.z-2.5) {
          x=e.x;z=destination.z-1.7;
        } else if(Math.abs(e.x-destination.x)>2) {
          x=destination.x;z=destination.z-1.7;
        }
      }
      const distance=Math.hypot(x-e.x,z-e.z);
      if(distance<.05) return;
      const s=Math.min(speed*dt,distance)/distance,dx=(x-e.x)*s,dz=(z-e.z)*s;
      const oldX=e.x,oldZ=e.z;
      move(e,dx,dz,r);
      if(dist(e,{x:oldX,z:oldZ})<.005&&speed) {
        e.detour??=e.x<x?-1:1;
        move(e,e.detour*speed*dt,0,r);
        if(e.x===oldX) move(e,0,speed*dt,r);
      } else if(Math.abs(e.z-oldZ)>.01) e.detour=null;
      e.yaw=Math.atan2(-dx,-dz);
    },
    spawnHorde(roster) {
      const elapsed=this.match.elapsed;
      if(elapsed<this.nextHorde) return;
      this.nextHorde=elapsed+19+Math.random()*11;
      const live=this.enemies.filter(e=>e.hp&&e.kind==='hollow'&&e.state!=='dormant').length;
      if(live>=26) return;
      const targets=roster.filter(active);
      const near=targets[Math.floor(Math.random()*targets.length)];
      if(!near) return;
      const angle=Math.random()*6.283,r=40+Math.random()*29;
      const x=Math.max(-759,Math.min(759,near.x+Math.sin(angle)*r));
      const z=Math.max(-759,Math.min(759,near.z+Math.cos(angle)*r));
      const pack={target:null,until:0};
      for(let i=0;i<Math.min(26-live,elapsed<90?3:elapsed<250?4:6);i++) {
        const p={x:x+(i%3-1)*4,z:z+Math.floor(i/3)*5};
        if(targets.some(target=>dist(target,p)<24)||walls.some(w=>Math.abs(p.x-w.x)<w.w/2+1&&Math.abs(p.z-w.z)<w.d/2+1)) continue;
        this.enemies.push(new ZombieJumpscareTrigger(p,0,'pack'+this.serial++,pack));
      }
    },
    tick(now,dt) {
      const roster=[...this.players.values()];
      if(mode==='story') {
        if(this.match.paused||this.match.phase==='ended') return;
        this.now+=dt;
        this.match.tick(dt,roster[0]);
      } else {
        this.now=now/1000;
        this.match.tick(now,roster,(kind,data)=>this.emit(kind,data));
      }
      if(this.match.phase==='lobby'||this.match.phase==='ended') return;
      this.trails=this.trails.filter(t=>t.until>this.now);
      this.devices=this.devices.filter(t=>t.until>this.now);
      this.noises=this.noises.filter(n=>n.until>this.now);
      this.currentZone=this.match.zone();
      this.combat.tick(dt);
      this.enemies=this.enemies.filter(e=>e.hp||(e.diedAt??0)+1.25>this.now);
      if(this.match.phase!=='golden'||mode==='survival') {
        if(mode!=='story') this.spawnHorde(roster);
        else if(this.match.chapter.wave&&this.match.step===2&&!this.waveSent) {
          this.waveSent=true;
          const pack={};
          for(const [i,x] of [19,28].entries()) this.enemies.push(new ZombieJumpscareTrigger({x,z:387},0,'dock'+i,pack));
        }
        for(const e of this.enemies) e.tick(this,roster,dt);
        for(const trap of this.devices.filter(d=>d.kind==='tripwire')) {
          if(this.enemies.some(e=>e.hp&&e.state!=='dormant'&&e.state!=='hidden'&&dist(e,trap)<2)) {
            trap.until=0;this.sound('alarm',trap,140);
          }
        }
      }
      this.match.resolveSurvivor(roster);
    },
    snapshot() {
      const roster=[...this.players.values()];
      const base={...this.match.snapshot(),code:this.code,host:this.host,lobbyCount:roster.length,
        alive:roster.filter(active).length,taken:[...this.taken],trails:this.trails,devices:this.devices};
      const pose=({id,index,x,z,yaw,pitch,beam,crouch,status,slot,locomotion,attack,diedAt,jumpHeight,reload,landingUntil})=>
        ({id,index,x,z,yaw,pitch,beam,crouch,status,slot,locomotion,jumpHeight,
          landing:Math.max(0,(landingUntil-this.now)/.2),
          reloading:reload?Math.max(0,(this.now-reload.startedAt)/(reload.endsAt-reload.startedAt)):null,
          fall:diedAt===undefined?0:Math.min(1,(this.now-diedAt)*2),attack:attack?{
          takedown:attack.takedown,progress:Math.max(0,Math.min(1,(this.now-attack.startedAt)/(attack.endsAt-attack.startedAt)))
        }:null});
      const enemies=this.enemies.filter(e=>e.state!=='dormant'&&e.state!=='hidden');
      const poses=roster.map(pose);
      for(const p of roster) {
        const players=mode==='survival'&&this.match.phase!=='lobby'?poses.filter(q=>q.id===p.id||dist(q,p)<130):poses;
        const perceptible=enemies.filter(e=>dist(p,e)<128);
        const {slot,pistol,ammo,magazine,tool,charges,hp,stamina,medicine,selectedMed,cast,boostUntil,flares,revive,bleedUntil,scanUntil}=p;
        const closest=enemies.reduce((d,e)=>e.hp?Math.min(d,dist(p,e)):d,65);
        io.to(p.id).volatile.emit('snapshot',{...base,players,
          enemies:perceptible.map(({id,kind,x,z,yaw,state,diedAt})=>({id,kind,x,z,yaw,state,fall:state==='dead'?Math.min(1,(this.now-diedAt)*2):0})),
          self:{slot,pistol,ammo,magazine,tool,charges,hp,stamina,medicine,selectedMed,flares,revive,
            cast:cast?{kind:cast.kind,remaining:Math.max(0,cast.endsAt-this.now),duration:MEDICINE[cast.kind].duration}:null,
            boost:Math.max(0,(boostUntil-this.now)/BOOST_SECONDS)*100,danger:Math.max(0,1-closest/65),
            outside:outsideZone(p,base.zone),bleed:Math.max(0,(bleedUntil??0)-this.now),scan:(scanUntil??0)>this.now,
            wound:Math.max(0,(p.woundedUntil??0)-this.now),hit:Math.max(0,(p.hitUntil??0)-this.now),
            blackout:Math.max(0,(p.blackoutUntil??0)-this.now)}});
      }
    }
  };
  if(mode==='story') {
    room.match=new StoryDirector(chapter);
    const level=room.match.chapter;
    room.enemies=[
      ...level.hollows.map(([x,z],i)=>new ZombieJumpscareTrigger({x,z},0,'sentry'+i)),
      new Deer('woodland',level.hollows[0]?.[0]??55,(level.hollows[0]?.[1]??0)+16),
      ...level.bears.map(([x,z],i)=>new BearAIController('stalker'+i,x,z,true))
    ];
  }
  room.combat=new PlayerCombatAndTools(room);
  return room;
}


