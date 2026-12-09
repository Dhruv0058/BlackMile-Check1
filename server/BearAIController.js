import {active,aim,dist,points,visible} from '../shared/world.js';
import {whiteBeam} from './ZombieJumpscareTrigger.js';

export class BearAIController {
  constructor(id,x,z,ambush=false) {
    this.id=id;this.x=x;this.z=z;this.hp=245;this.kind='bear';this.state=ambush?'hidden':'dormant';this.yaw=0;
    this.routes=[{x,z},{x:x+80,z:z+40},{x:x-30,z:z+95},{x:x-90,z:z-45}];
    this.route=1;this.attackAt=0;
  }
  tick(g,players,dt) {
    if(!this.hp) return;
    if(this.state==='hidden') {
      const nearby=players.filter(p=>active(p)&&dist(this,p)<12);
      const sees=nearby.find(p=>{
        if(!visible(p,this)) return false;
        const direction=aim(p.yaw,p.pitch);
        const facing=(direction.x*(this.x-p.x)+direction.z*(this.z-p.z))/Math.max(.01,dist(this,p));
        return facing>.72&&(p.beam>0||g.match.elapsed<120||dist(this,p)<6);
      });
      const blind=nearby.find(p=>dist(this,p)<7&&p!==sees&&visible(this,p));
      if(blind) {
        this.state='ambush';this.ambushId=blind.id;this.lungeUntil=g.now+.88;this.attackAt=g.now+.66;
        g.emit('bear-scare',{x:this.x,z:this.z,id:blind.id});
      } else if(sees||g.match.extraction) this.state='patrol';
      else return;
    }
    if(this.state==='ambush'&&g.now<this.lungeUntil) {
      const target=players.find(p=>p.id===this.ambushId&&active(p));
      if(target) {
        if(dist(this,target)>1.7) g.steer(this,target,15.3,dt,.8);
        if(g.now>=this.attackAt&&dist(this,target)<2.6&&visible(this,target)) {
          g.combat.hurt(target,46,'bear');this.attackAt=g.now+1.3;
        }
      }
      return;
    }
    let goal=this.routes[this.route],speed=4.4;
    this.state='patrol';
    const heard=g.noises.findLast(n=>n.radius>=50&&dist(this,n)<n.radius);
    const track=g.trails.filter(t=>t.id!==this.lastTrack&&dist(this,t)<85).sort((a,b)=>dist(this,a)-dist(this,b))[0];
    const beam=players.find(p=>whiteBeam(p,this,72));
    const close=players.find(p=>active(p)&&dist(this,p)<12&&visible(this,p));
    const flare=g.devices.find(f=>f.kind==='flare'&&dist(this,f)<48&&visible(this,f));
    if(heard) {this.investigate=heard;this.interestUntil=g.now+8;}
    if(this.investigate&&g.now<this.interestUntil) {goal=this.investigate;speed=8;this.state='investigate';}
    if(track) {goal=track;speed=8;this.state='track';if(dist(this,track)<2)this.lastTrack=track.id;}
    if(close) {goal=close;speed=9;this.state='hunt';}
    if(g.match.extraction) {goal=points[0];speed=9;this.state='extraction';}
    if(beam) {this.anger=beam.id;this.angerUntil=g.now+5;}
    const anger=players.find(p=>active(p)&&p.id===this.anger);
    if(anger&&g.now<this.angerUntil) {if(!g.match.extraction) goal=anger;speed=13;this.state='enraged';}
    if(flare) {goal=flare;speed=dist(this,flare)<6?0:4;this.state='blinded';}
    if(this.state==='patrol'&&dist(this,goal)<4) this.route=(this.route+1)%this.routes.length;
    g.steer(this,goal,speed,dt,1);
    const victim=players.find(p=>active(p)&&dist(this,p)<2.8&&visible(this,p));
    if(victim&&!flare&&g.now>=this.attackAt) {g.combat.hurt(victim,this.state==='enraged'?62:46,'bear');this.attackAt=g.now+1.3;}
  }
}


