import {active,dist,visible} from '../shared/world.js';

export class Deer {
  constructor(id,x,z) {
    Object.assign(this,{id,x,z,kind:'deer',hp:65,state:'graze',yaw:0,ready:0});
  }
  tick(g,players,dt) {
    if(!this.hp) return;
    const p=players.find(q=>active(q)&&dist(q,this)<15&&visible(this,q));
    if(p&&g.now>=this.ready) {
      this.ready=g.now+28;
      this.target=p.id;
      this.until=g.now+1.4;
      this.state='charge';
      g.emit('deer-scare',{id:p.id,x:this.x,z:this.z});
    }
    const target=players.find(q=>q.id===this.target&&active(q));
    if(target&&this.state==='charge'&&g.now<this.until) {
      g.steer(this,target,11,dt);
      if(dist(this,target)<2&&visible(this,target)) {
        g.combat.hurt(target,14,'deer');this.until=g.now;
      }
    } else if(target&&g.now<this.until+2) {
      this.state='flee';
      g.steer(this,{x:2*this.x-target.x,z:2*this.z-target.z},8,dt);
    } else this.state='graze';
  }
}
