// The caller supplies Rapier so the browser and headless checks use the same simulation.
export const STEP=1/120;
export const receiver={x:0,z:-7,radius:1.9};
export const inWind=p=>p.z<3&&p.z>-3.2&&Math.abs(p.x)<5&&p.y<5;
export class FixedClock {
  carry=0;
  advance(seconds,step) {
    // Bound catch-up after backgrounding. Never vary the solver timestep.
    this.carry+=Math.min(.1,Math.max(0,seconds));
    while(this.carry+1e-10>=STEP){step();this.carry-=STEP;}
    return Math.max(0,this.carry/STEP);
  }
}
export class Chamber {
  constructor(R,onImpact=()=>{}) {
    this.R=R;this.onImpact=onImpact;
    this.world=new R.World({x:0,y:-9.81,z:0});
    this.world.timestep=STEP;
    this.world.integrationParameters.maxCcdSubsteps=4;
    this.events=new R.EventQueue(true);
    this.parts=[];this.lookup=new Map();
    this.attempt=0;this.status='ready';this.elapsed=0;
    this.box('floor',[0,-.2,0],[12,.4,22]);
    for(const x of [-6,6]) this.box('rail',[x,.43,0],[.13,.86,22]);
    for(const z of [-11,11]) this.box('rail',[0,.43,z],[12,.86,.13]);
    // Scored balsa panels are fixed until a sufficiently energetic contact releases them.
    for(let i=-2;i<=2;i++) this.box('panel',[i*.88,.69,1.4],[.82,1.38,.11]);
    for(const [x,z] of [[-3,-2],[3.4,-3],[-3.6,-6]]) this.box('crate',[x,.52,z],[1,1,1],2.5);
    this.spawnCore();
  }
  register(kind,body,collider,size) {
    const part={kind,body,collider,size,old:body.translation(),oldQ:body.rotation(),lastImpact:-1};
    this.parts.push(part);this.lookup.set(collider.handle,part);return part;
  }
  box(kind,[x,y,z],size,mass=0) {
    const R=this.R;
    const desc=mass?R.RigidBodyDesc.dynamic():R.RigidBodyDesc.fixed();
    const body=this.world.createRigidBody(desc.setTranslation(x,y,z).setCcdEnabled(!!mass));
    const shape=R.ColliderDesc.cuboid(...size.map(n=>n/2)).setFriction(kind==='floor'?.38:.65).setRestitution(.19);
    if(mass||kind==='panel') shape.setMass(mass||.32);
    return this.register(kind,body,this.world.createCollider(shape,body),size);
  }
  spawnCore() {
    const R=this.R;
    const body=this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,.47,8)
      .setCcdEnabled(true).setLinearDamping(.11).setAngularDamping(.18));
    const shape=R.ColliderDesc.ball(.45).setMass(4).setFriction(.42).setRestitution(.32)
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS);
    this.core=this.register('core',body,this.world.createCollider(shape,body),[.45]);
  }
  launch(angle,power) {
    if(this.status!=='ready'||!Number.isFinite(angle)||!Number.isFinite(power)) return;
    const speed=Math.max(8,Math.min(26,power)),a=Math.max(-35,Math.min(35,angle))*Math.PI/180;
    const body=this.core.body,m=body.mass(),p=body.translation();
    body.applyImpulseAtPoint({x:m*speed*Math.sin(a),y:m*1.4,z:-m*speed*Math.cos(a)},
      {x:p.x,y:p.y+.12,z:p.z},true);
    this.attempt++;this.elapsed=0;this.status='rolling';
  }
  step() {
    if(this.status!=='rolling') return;
    this.elapsed+=STEP;
    for(const part of this.parts) {
      if(!part.body.isDynamic()) continue;
      part.old=part.body.translation();part.oldQ=part.body.rotation();
      if(inWind(part.old)) part.body.applyImpulse({x:12*STEP,y:0,z:0},true);
    }
    this.world.step(this.events);
    this.events.drainContactForceEvents(event=>{
      const a=this.lookup.get(event.collider1()),b=this.lookup.get(event.collider2());
      const other=a===this.core?b:b===this.core?a:null;
      if(!other) return;
      const impulse=event.totalForceMagnitude()*STEP;
      if(impulse<1||this.elapsed-other.lastImpact<.1) return;
      other.lastImpact=this.elapsed;
      const p=this.core.body.translation();
      if(other.kind==='panel'&&!other.body.isDynamic()&&impulse>2) {
        other.body.setBodyType(this.R.RigidBodyType.Dynamic,true);
        other.body.enableCcd(true);
        other.body.applyImpulseAtPoint({x:.18,y:.55,z:-2.2},{x:p.x,y:p.y+.15,z:p.z},true);
        // The fractured section yields some of the incoming momentum back to the core.
        this.core.body.applyImpulse({x:0,y:0,z:-Math.min(52,impulse*.83)},true);
      }
      this.onImpact(other.kind,p,Math.min(20,impulse/this.core.body.mass()));
    });
    const p=this.core.body.translation(),v=this.core.body.linvel();
    if(p.y<1.2&&Math.hypot(p.x-receiver.x,p.z-receiver.z)<receiver.radius) this.status='won';
    else if(p.y< -2||this.elapsed>7||(this.elapsed>1&&Math.hypot(v.x,v.y,v.z)<.45)) {
      this.status=this.attempt===3?'lost':'retry';
    }
  }
  rearm() {
    if(this.status!=='retry') return;
    const part=this.core;
    this.lookup.delete(part.collider.handle);this.world.removeRigidBody(part.body);
    this.parts.splice(this.parts.indexOf(part),1);
    for(const prop of this.parts) prop.lastImpact=-1;
    this.spawnCore();this.status='ready';
  }
  dispose(){this.events.free();this.world.free();}
}
