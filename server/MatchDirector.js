import {points,dist,active} from '../shared/world.js';
import {SAFE_ZONES} from '../shared/survival.js';

const ROUND=480;
const OUTER_STAGE=70;
const SHRINK_SECONDS=34;
const clamp=(x)=>Math.max(0,Math.min(1,x));
export class MatchDirector {
  elapsed=0;
  phase='lobby';
  relays=[false,false,false];
  extraction=false;
  nextRadio=14;
  winner=null;

  constructor(mode='coop') {this.mode=mode;}

  start(now) {
    if(this.phase!=='lobby') return false;
    this.startedAt=now;
    this.phase='golden';
    return true;
  }

  zone() {
    if(this.mode!=='survival') return null;
    const step=Math.min(SAFE_ZONES.length-1,Math.floor(this.elapsed/OUTER_STAGE));
    const current=SAFE_ZONES[step],next=SAFE_ZONES[step+1];
    const phaseTime=this.elapsed-step*OUTER_STAGE;
    const startsAt=OUTER_STAGE-SHRINK_SECONDS;
    const blend=next?clamp((phaseTime-startsAt)/SHRINK_SECONDS):0;
    const lerp=(a,b)=>a+(b-a)*blend;
    return {
      x:lerp(current.x,next?.x??current.x),z:lerp(current.z,next?.z??current.z),
      radius:lerp(current.radius,next?.radius??current.radius),next,
      nextIn:next?Math.max(0,startsAt-phaseTime):0,shrinking:blend>0,
      damage:next?7+step*2:26+Math.floor(Math.max(0,this.elapsed-490)/12)*4
    };
  }

  tick(now,players,emit) {
    if(this.phase==='lobby'||this.phase==='ended') return;
    this.elapsed=Math.max(0,(now-this.startedAt)/1000);
    this.phase=this.elapsed<120?'golden':this.elapsed<420?'blackout':this.mode==='coop'?'extraction':'collapse';
    if(this.mode==='coop'&&this.elapsed>=ROUND) {
      this.elapsed=ROUND;
      this.phase='ended';
      this.won=this.extraction&&players.some(p=>active(p)&&dist(p,points[0])<=22);
      return;
    }
    if(this.phase==='extraction'&&!this.extraction&&this.relays.every(Boolean)) {
      this.extraction=true;
      emit('extraction',points[0]);
    }
    if(this.phase==='blackout'&&this.elapsed>=this.nextRadio) {
      this.nextRadio=this.elapsed+18+Math.random()*18;
      const point=points[Math.floor(Math.random()*points.length)];
      emit('radio',{x:point.x,z:point.z,line:Math.floor(Math.random()*3)});
    }
  }

  resolveSurvivor(players) {
    if(this.mode!=='survival'||this.phase==='lobby'||this.phase==='ended') return;
    const survivors=players.filter(active);
    if(survivors.length>1) return;
    this.winner=survivors[0]?.id??null;
    this.phase='ended';
  }

  snapshot() {
    return {
      mode:this.mode,phase:this.phase,elapsed:this.elapsed,remaining:Math.max(0,ROUND-this.elapsed),
      night:clamp((this.elapsed-120)/15),zone:this.zone(),winner:this.winner,
      relays:this.relays,extraction:this.extraction,won:this.won
    };
  }
}

