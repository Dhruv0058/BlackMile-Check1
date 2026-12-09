import {active,aim,dist,points,visible} from '../shared/world.js';
import {outsideZone} from '../shared/survival.js';

export const whiteBeam=(p,e,range)=>{
  if(!active(p)||p.beam!==1||!visible(p,e)) return false;
  const distance=dist(p,e),d=aim(p.yaw,p.pitch);
  return distance<range&&(d.x*(e.x-p.x)+d.z*(e.z-p.z))/Math.max(distance,.1)>.93;
};
const sees=(e,p,dark)=>{
  if(!active(p)||!visible(e,p)) return false;
  const d=dist(e,p),view=aim(e.yaw??0,0);
  const range=p.beam===1?83:p.beam===2?43:p.crouch?dark?13:24:dark?30:55;
  return d<range&&(d<14||(view.x*(p.x-e.x)+view.z*(p.z-e.z))/d>-.24);
};

export class ZombieJumpscareTrigger {
  constructor(landmark,offset,id,pack=null) {
    this.id=id;this.kind='hollow';this.hp=85;this.pack=pack;this.attackAt=0;
    this.state=pack?'roam':'dormant';
    this.x=landmark.x+offset;this.z=landmark.z-(pack?0:8);
    this.door=pack?null:{x:landmark.x,z:landmark.z-4};
    this.home={x:this.x,z:this.z};this.yaw=Math.random()*Math.PI*2;
  }

  seekNoise(g) {
    const heard=g.noises.findLast(n=>dist(this,n)<n.radius*(n.kind==='step'?.86:1.08));
    if(heard) {this.interest=heard;this.interestUntil=g.now+9;}
    return this.interestUntil>g.now&&dist(this,this.interest)>2?this.interest:null;
  }

  tick(g,players,dt) {
    if(!this.hp) return;
    const nearby=players.filter(active).sort((a,b)=>dist(this,a)-dist(this,b));
    if(this.state==='dormant') {
      const opener=nearby.find(p=>dist(p,this.door)<8);
      if(!opener) return;
      this.state='lunge';this.lungeUntil=g.now+.75;this.attackAt=g.now+.25;
      this.pursuing=opener.id;
      g.emit('scare',{x:this.x,z:this.z,id:opener.id});
    }
    const feral=outsideZone(this,g.currentZone);
    if(!feral&&players.some(p=>whiteBeam(p,this,23))) {this.state='stunned';return;}
    const found=feral?nearby.find(p=>dist(this,p)<135&&visible(this,p)):nearby.find(p=>sees(this,p,g.match.elapsed>=120));
    if(found) {
      this.pursuing=found.id;
      this.lastSeen={x:found.x,z:found.z};this.memoryUntil=g.now+12;
      if(this.pack) {this.pack.target=this.lastSeen;this.pack.until=g.now+10;}
    }
    const remembered=nearby.find(p=>p.id===this.pursuing);
    const hunt=found||(this.lungeUntil>g.now?remembered:null)||(this.memoryUntil>g.now?this.lastSeen:null);
    const heard=this.seekNoise(g),rally=this.pack?.until>g.now?this.pack.target:null;
    let goal=g.match.extraction?points[0]:hunt||heard||rally;
    this.state=this.lungeUntil>g.now?'lunge':feral?'feral':hunt?'chase':goal?'investigate':'roam';
    if(!goal) {
      if(!this.routePoint||dist(this,this.routePoint)<2) {
        const a=Math.random()*Math.PI*2,r=7+Math.random()*22;
        this.routePoint={x:this.home.x+Math.cos(a)*r,z:this.home.z+Math.sin(a)*r};
      }
      goal=this.routePoint;
    }
    const speed={lunge:12.4,feral:11.7,chase:7.45,investigate:5.85,roam:2.35}[this.state];
    const victim=nearby.find(p=>dist(p,this)<1.8&&visible(p,this));
    if(victim&&g.now>=this.attackAt) {
      g.combat.hurt(victim,feral?30:22,'hollow');this.attackAt=g.now+.92;
    } else g.steer(this,goal,speed,dt);
  }
}

