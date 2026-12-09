import {aim,active,creek,dist,eye,height,loot,move,points,surfaceAt,visible,wallRange} from '../shared/world.js';
import {MEDICINE,BOOST_SECONDS,outsideZone} from '../shared/survival.js';

export const MAGAZINE_SIZE=12;
const RELOAD_SECONDS=1.55;
const GRAVITY=13.5;
export function makePlayer(id,index,mode='coop') {
  const angle=(index-1)*Math.PI*2/5;
  return {id,index,x:mode==='survival'?Math.sin(angle)*138:(index-3)*2,z:mode==='survival'?Math.cos(angle)*138:3,
    yaw:mode==='survival'?angle:0,pitch:0,hp:100,stamina:100,status:'up',slot:1,
    pistol:'9mm Pistol',magazine:MAGAZINE_SIZE,ammo:6,flashlight:true,beam:0,tool:null,charges:0,flares:1,
    vx:0,vz:0,jumpHeight:0,jumpVelocity:0,landingUntil:0,reload:null,
    medicine:Object.fromEntries(Object.entries(MEDICINE).map(([k,v])=>[k,v.initial])),
    selectedMed:'bandage',boostUntil:0,input:{},shotAt:0,stepAt:0,trailAt:0,revive:0,lastInput:0,
    attackAt:0,weaponReadyAt:0,locomotion:'idle'};
}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const number=(n)=>Number.isFinite(n)?n:0;
const forwardDot=(p,q)=>{
  const d=aim(p.yaw??0,0);
  return (d.x*(q.x-p.x)+d.z*(q.z-p.z))/Math.max(.001,dist(p,q));
};

export class PlayerCombatAndTools {
  constructor(game) { this.game=game; }
  input(p,raw,now) {
    if(!raw||typeof raw!=='object') return;
    p.input={x:clamp(number(raw.x),-1,1),z:clamp(number(raw.z),-1,1),sprint:raw.sprint===true,
      crouch:raw.crouch===true,revive:raw.revive===true};
    p.yaw=number(raw.yaw)%(Math.PI*2);
    p.pitch=clamp(number(raw.pitch),-1.5,1.5);
    p.lastInput=now;
  }
  hurt(p,damage,source) {
    if(!active(p)) return;
    const now=this.game.now;
    const wasWounded=p.woundedUntil>now;
    p.hp=Math.max(0,p.hp-damage);
    p.hitUntil=now+.38;
    this.cancelMedicine(p);
    if(p.hp>0) {
      if(source==='bear'||source==='hollow') {
        if(!wasWounded) p.nextBleedAt=now+1;
        p.woundedUntil=now+6;
        p.blackoutUntil=Math.max(p.blackoutUntil??0,now+(source==='bear'?.85:.45));
      }
      return;
    }
    p.beam=0;p.rescuer=null;p.revive=0;p.attack=null;p.locomotion='idle';
    p.reload=null;p.jumpHeight=p.jumpVelocity=p.vx=p.vz=0;p.woundedUntil=0;
    p.blackoutUntil=now+2.3;
    if(this.game.match?.mode==='survival') {
      p.status='lost';p.diedAt=this.game.now;
      return;
    }
    p.status='down';p.bleedUntil=this.game.now+20;
  }
  cancelMedicine(p) { p.cast=null; }
  beginMedicine(p,kind) {
    const item=Object.hasOwn(MEDICINE,kind)?MEDICINE[kind]:null;
    if(!item||p.cast||!p.medicine[kind]||p.locomotion==='sprint') return;
    if(item.cap&&p.hp>=item.cap) return;
    p.selectedMed=kind;
    p.cast={kind,startedAt:this.game.now,endsAt:this.game.now+item.duration};
  }
  tickMedicine(p,dt,running) {
    const now=this.game.now;
    if(running) this.cancelMedicine(p);
    if(p.cast&&now>=p.cast.endsAt) {
      const {kind}=p.cast,item=MEDICINE[kind];
      p.medicine[kind]--;
      if(kind==='adrenaline') p.boostUntil=now+BOOST_SECONDS;
      else p.hp=Math.max(p.hp,Math.min(item.cap,p.hp+item.heal));
      this.cancelMedicine(p);
    }
    if(p.boostUntil>now) p.hp=Math.min(100,p.hp+dt*1.25);
  }
  tick(dt) {
    const g=this.game,players=[...g.players.values()];
    const zone=g.match?.zone?.();
    for(const p of players) {
      if(g.now-p.lastInput>.4) p.input={};
      if(!active(p)) continue;
      if(p.woundedUntil>=g.now&&g.now>=p.nextBleedAt) {
        p.nextBleedAt+=1;
        this.hurt(p,2);
        if(!active(p)) continue;
      }
      if(outsideZone(p,zone)&&g.now>=(p.zoneDamageAt??0)) {
        p.zoneDamageAt=g.now+1;
        this.hurt(p,zone.damage);
        if(!active(p)) continue;
      }
      const {x=0,z=0,crouch,sprint}=p.input;
      const magnitude=Math.hypot(x,z);
      p.crouch=!!crouch;
      if(p.stamina<=1) p.exhausted=true;
      if(p.stamina>=25) p.exhausted=false;
      const airborne=p.jumpHeight>0||p.jumpVelocity>0;
      const running=sprint&&!crouch&&!p.exhausted&&!airborne&&z<-.1;
      this.tickMedicine(p,dt,running);
      if(p.attack&&g.now>=p.attack.endsAt) p.attack=null;
      p.stamina=clamp(p.stamina+dt*(running?-16:12),0,100);
      p.locomotion=crouch?(magnitude?'crouch':'crouch-idle'):magnitude?(p.hp<=30?'limp':running?'sprint':'walk'):'idle';
      const injured=p.hp<=30?.82:1,boosted=p.boostUntil>g.now?1.18:1;
      const recovery=p.landingUntil>g.now?.64:1;
      // Water resists grounded movement while preserving airborne momentum.
      const wading=!airborne&&creek(p);
      const directionX=x*Math.cos(p.yaw)+z*Math.sin(p.yaw),directionZ=-x*Math.sin(p.yaw)+z*Math.cos(p.yaw);
      const grade=height(p.x+directionX,p.z+directionZ)-height(p.x,p.z);
      const footing=airborne?1:clamp(1-grade*.8,.87,1.06);
      const speed=footing*(wading ? .76 : 1)*(crouch?2.6:running?9.8*boosted:6.4)*injured*recovery*(p.attack?.takedown ? .4 : 1)/Math.max(1,magnitude);
      if(!airborne) {
        const elapsed=g.match?.elapsed??0;
        const paved=elapsed>=65&&surfaceAt(p)==='concrete';
        const grip=paved?(elapsed>=125?.70:.85):1;
        const blend=1-Math.exp(-dt*(magnitude?12:17)*grip);
        p.vx+=(directionX*speed-p.vx)*blend;
        p.vz+=(directionZ*speed-p.vz)*blend;
      }
      const oldX=p.x,oldZ=p.z;
      move(p,p.vx*dt,p.vz*dt);
      if(p.x===oldX) p.vx=0;
      if(p.z===oldZ) p.vz=0;
      if(airborne) {
        p.locomotion='jump';
        p.jumpHeight+=p.jumpVelocity*dt-GRAVITY*dt*dt*.5;
        p.jumpVelocity-=GRAVITY*dt;
        if(p.jumpHeight<=0) {
          p.jumpHeight=p.jumpVelocity=0;
          p.landingUntil=g.now+.2;
          p.stepAt=g.now+.23;
          g.sound('land',p,24,{surface:surfaceAt(p)});
        }
      }
      if(!airborne&&magnitude&&Math.hypot(p.vx,p.vz)>1&&g.now>=p.stepAt) {
        p.stepAt=g.now+(running?.31:crouch?.7:.56);
        g.sound('step',p,crouch?4:running?62:15,{surface:surfaceAt(p),pace:running?'sprint':crouch?'crouch':'walk'});
      }
      if(p.reload&&g.now>=p.reload.endsAt) {
        const rounds=Math.min(MAGAZINE_SIZE-p.magazine,p.ammo);
        p.magazine+=rounds;p.ammo-=rounds;p.reload=null;
        g.sound('reload-finish',p,12);
      }
      if(p.tracking&&creek(p)) {
        p.tracking=false;g.trails=g.trails.filter(t=>t.owner!==p.id);g.wash(p.id);
      }
      if(p.tracking&&magnitude&&g.now>=p.trailAt) {
        p.trailAt=g.now+.45;
        g.trails.push({id:g.serial++,owner:p.id,x:p.x,z:p.z,until:g.now+35});
      }
    }
    for(const p of players.filter(p=>p.status==='down')) {
      if(g.now>=p.bleedUntil) {p.status='lost';continue;}
      const helper=players.find(q=>active(q)&&q.input.revive&&dist(p,q)<2.7&&visible(p,q)&&
        players.filter(t=>t.status==='down'&&dist(t,q)<2.7&&visible(t,q)).sort((a,b)=>dist(a,q)-dist(b,q))[0]===p);
      if(!helper||p.rescuer!==helper.id) p.revive=0;
      p.rescuer=helper?.id;
      if(helper) p.revive+=dt;
      if(p.revive>=5) {p.hp=45;p.status='up';p.tracking=true;p.revive=0;g.emit('revived',{id:p.id});}
    }
  }
  action(p,action) {
    const g=this.game;
    if(!active(p)||g.match.phase==='lobby'||g.match.phase==='ended') return;
    if(Number.isInteger(action)&&action>=1&&action<=5) {
      if(p.slot!==action) {p.slot=action;p.weaponReadyAt=g.now+.18;p.reload=null;}
      return;
    }
    if(typeof action!=='string') return;
    if(action==='jump') {
      if(!p.jumpHeight&&!p.jumpVelocity&&g.now>=p.landingUntil&&!p.input.crouch) {
        p.jumpVelocity=4.9;
      }
      return;
    }
    if(action==='reload') {this.beginReload(p);return;}
    if(action.startsWith('med:')) {this.beginMedicine(p,action.slice(4));return;}
    if(action==='filter'&&p.flashlight) p.beam=(p.beam+1)%3;
    if(action==='supply') {
      const choices=Object.keys(MEDICINE);
      p.selectedMed=choices[(choices.indexOf(p.selectedMed)+1)%choices.length];
    }
    if(action==='flare'&&p.flares) {p.flares--;this.deploy(p,'flare',16,23);}
    if(action==='knife') {this.cancelMedicine(p);p.reload=null;this.strike(p);return;}
    if(action==='interact') {
      if(g.match.mode==='coop') {
        const relay=points.findIndex((q,i)=>i>0&&!g.match.relays[i-1]&&dist(p,q)<4);
        if(relay>0) {g.match.relays[relay-1]=true;g.emit('relay',{relay});return;}
      }
      const item=loot.filter(q=>!g.taken.has(q.id)&&dist(p,q)<3&&visible(p,q)).sort((a,b)=>dist(p,a)-dist(p,b))[0];
      if(!item) return;
      switch(item.kind) {
        case '9mm Pistol': case 'Silenced 9mm': p.pistol=item.kind;p.ammo+=12;break;
        case 'Tactical Flashlight': p.flashlight=true;break;
        case 'Thermal Scanner': case 'Flare Gun': case 'Tripwire Alarm': p.tool=item.kind;p.charges=item.kind==='Thermal Scanner'?3:2;break;
        case 'Bandage':p.medicine.bandage++;break;
        case 'Red Flare':p.flares++;break;
        case '9mm Ammo':p.ammo+=18;break;
      }
      g.taken.add(item.id);
      g.emit('loot',{id:p.id,item:item.kind});
    }
    if(action!=='use'||g.now<p.weaponReadyAt) return;
    if(p.slot===1) {this.cancelMedicine(p);this.fire(p);}
    if(p.slot===2&&p.flashlight) p.beam=(p.beam+1)%3;
    if(p.slot===3&&p.charges) {
      p.charges--;
      if(p.tool==='Thermal Scanner') p.scanUntil=g.now+5;
      if(p.tool==='Flare Gun') this.deploy(p,'flare',55,14);
      if(p.tool==='Tripwire Alarm') this.deploy(p,'tripwire',2,180);
    }
    if(p.slot===4) this.beginMedicine(p,p.selectedMed);
    if(p.slot===5) {this.cancelMedicine(p);this.strike(p);}
  }
  targets(p) {
    const g=this.game;
    const enemies=g.enemies.filter(e=>e.hp>0&&e.state!=='dormant'&&e.state!=='hidden');
    if(g.match.mode!=='survival') return enemies;
    return enemies.concat([...g.players.values()].filter(q=>q!==p&&active(q)));
  }
  damage(victim,damage) {
    if(!victim.kind) {this.hurt(victim,damage);return;}
    victim.hp=Math.max(0,victim.hp-damage);
    if(victim.hp===0) {victim.state='dead';victim.diedAt=this.game.now;}
  }
  strike(p) {
    const g=this.game;
    if(g.now<p.attackAt||p.stamina<14) return;
    const victim=this.targets(p).filter(q=>dist(p,q)<(q.kind==='bear'?2.6:2.15)&&forwardDot(p,q)>.56&&visible(p,q))
      .sort((a,b)=>dist(p,a)-dist(p,b))[0];
    const takedown=!!victim&&victim.kind!=='bear'&&forwardDot(victim,p)<-.56;
    p.stamina-=takedown?22:14;p.stamina=Math.max(0,p.stamina);
    const length=takedown?.7:.38;
    p.attackAt=g.now+length+.16;
    p.attack={startedAt:g.now,endsAt:g.now+length,takedown};
    if(victim&&victim.kind!=='bear') this.damage(victim,takedown?victim.hp:62);
    // Melee state only replicates as animation. It never enters the acoustic event queue.
  }
  deploy(p,kind,range,life) {
    const d=aim(p.yaw,0),placement={x:p.x,z:p.z};
    const distance=wallRange({x:p.x,y:eye(p),z:p.z},d,range);
    move(placement,d.x*distance*.95,d.z*distance*.95);
    this.game.devices.push({...placement,id:this.game.serial++,kind,until:this.game.now+life});
  }
  fire(p) {
    const g=this.game;
    if(g.now<p.shotAt||p.reload||p.attack) return;
    if(!p.magazine) {this.beginReload(p);return;}
    p.magazine--;p.shotAt=g.now+.32;
    const direction=aim(p.yaw,p.pitch),origin={x:p.x,z:p.z,y:eye(p)};
    const quiet=p.pistol==='Silenced 9mm';
    let range=wallRange(origin,direction,95),victim,damage;
    let impact=range<95?'wood':null;
    // Refine the first terrain crossing so the visual cue rests on the surface.
    if(direction.y<.1) {
      const aboveGround=d=>origin.y+direction.y*d-height(origin.x+direction.x*d,origin.z+direction.z*d);
      let previous=0;
      for(let d=Math.min(1,range);d>previous;d=Math.min(range,d+1)) {
        if(aboveGround(d)<=0) {
          let low=previous,high=d;
          for(let i=0;i<5;i++) {
            const middle=(low+high)*.5;
            if(aboveGround(middle)>0) low=middle;else high=middle;
          }
          range=high;
          impact=surfaceAt({x:origin.x+direction.x*range,z:origin.z+direction.z*range});
          break;
        }
        previous=d;
      }
    }
    for(const e of this.targets(p)) {
      const bear=e.kind==='bear',crouch=!e.kind&&e.crouch;
      for(const [h,r,mult] of [[bear?1.4:crouch?.67:1.02,bear?1.05:.45,1],[bear?2.24:crouch?1.13:1.72,bear?.44:.30,2.5]]) {
        const x=e.x-origin.x,y=height(e.x,e.z)+(e.jumpHeight??0)+h-origin.y,z=e.z-origin.z;
        const projection=x*direction.x+y*direction.y+z*direction.z,delta=r*r-(x*x+y*y+z*z-projection*projection);
        if(delta<0) continue;
        const hit=projection-Math.sqrt(delta);
        if(hit>=0&&hit<range) {range=hit;victim=e;damage=29*mult;}
      }
    }
    if(victim) {this.damage(victim,damage);impact='blood';}
    g.sound('shot',p,quiet?24:140,{quiet,origin,direction,range,impact});
  }
  beginReload(p) {
    const g=this.game;
    if(p.slot!==1||p.reload||p.magazine>=MAGAZINE_SIZE||p.ammo<=0||p.attack) return;
    this.cancelMedicine(p);
    p.reload={startedAt:g.now,endsAt:g.now+RELOAD_SECONDS};
    g.sound('reload-start',p,12);
  }
}



