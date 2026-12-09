import {chapters} from '../shared/campaign.js';
import {dist,visible} from '../shared/world.js';

export class StoryDirector {
  mode='story'; phase='mission'; elapsed=0; step=0; hold=0; paused=true; stars=0;
  constructor(index) {this.index=index;this.chapter=chapters[index];}
  zone() {return null;}
  resolveSurvivor() {}
  get override() {
    return this.index===1&&this.step===1?{x:321,z:-286,label:'Use service override'}:null;
  }
  get objective() {
    if(this.route==='loading-bay'&&this.step===2) return {x:338,z:-280,label:'Hold the loading bay for the bus',seconds:8};
    const row=this.chapter.objectives[this.step];
    return row?{label:row[0],x:row[1],z:row[2],seconds:row[3]??0}:null;
  }
  advance(player) {
    this.step++;this.hold=0;this.beatAt=this.elapsed;
    // Trying the freight gate drains the reserve; the footbridge is now the only route.
    if(this.index===1&&this.step===2&&!this.route) this.reserveLost=15;
    if(this.step===this.chapter.objectives.length) {
      this.phase='ended';this.won=true;
      this.stars=1+Number(this.elapsed<this.chapter.limit*.7)+Number(player.hp>=65);
    }
  }
  interact(player) {
    const alt=this.override;
    if(alt&&this.phase==='mission'&&!this.paused&&player.status==='up'&&dist(player,alt)<=3.5&&visible(player,alt)){
      this.route='loading-bay';this.advance(player);return true;
    }
    const goal=this.objective;
    if(this.phase!=='mission'||this.paused||player.status!=='up'||!goal||goal.seconds||dist(player,goal)>3.5||!visible(player,goal)) return false;
    this.advance(player);return true;
  }
  tick(dt,player) {
    if(this.phase!=='mission'||this.paused||!player) return;
    this.elapsed+=dt;
    if(player.status!=='up'||this.elapsed>=this.chapter.limit-(this.reserveLost??0)) {
      this.phase='ended';this.won=false;return;
    }
    const goal=this.objective;
    if(goal.seconds) {
      this.hold=dist(player,goal)<=5?this.hold+dt:0;
      if(this.hold>=goal.seconds) this.advance(player);
    }
  }
  snapshot() {
    return {mode:this.mode,phase:this.phase,elapsed:this.elapsed,remaining:Math.max(0,this.chapter.limit-this.elapsed-(this.reserveLost??0)),
      night:this.chapter.dusk,zone:null,relays:[false,false,false],won:this.won,story:{
        alternate:this.override,route:this.route??null,
        outcome:this.route==='loading-bay'?'The gate rises. Mira waves from the last bus as it crosses toward the ferry.':null,
        line:this.route==='loading-bay'&&this.elapsed-this.beatAt<5?'Keep the loading bay clear. The bus is moving.':this.elapsed-(this.beatAt??0)<5?this.chapter.beats[this.step]:null,index:this.index,step:this.step,goal:this.objective,hold:this.hold,stars:this.stars,paused:this.paused}};
  }
}
