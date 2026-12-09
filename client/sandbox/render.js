import * as T from 'three';
import {EffectComposer} from './fx/postprocessing/EffectComposer.js';
import {RenderPass} from './fx/postprocessing/RenderPass.js';
import {UnrealBloomPass} from './fx/postprocessing/UnrealBloomPass.js';
import {OutputPass} from './fx/postprocessing/OutputPass.js';
import {receiver,inWind} from './physics.js';

export function makeView(stage) {
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
  renderer.shadowMap.type=T.PCFSoftShadowMap;stage.append(renderer.domElement);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.1,120);
  scene.background=new T.Color(0x26343c);scene.fog=new T.FogExp2(0x40525a,.024);
  const composer=new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene,camera));
  const bloom=new UnrealBloomPass(new T.Vector2(1,1),.32,.42,1);
  composer.addPass(bloom);composer.addPass(new OutputPass());
  scene.add(new T.HemisphereLight(0xf3ffff,0xb18d6c,2.25));
  const sun=new T.DirectionalLight(0xffefd5,3.2);
  sun.position.set(-10,17,5);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-16,right:16,top:16,bottom:-16});sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.025;
  scene.add(sun);
  const texCanvas=document.createElement('canvas');texCanvas.width=texCanvas.height=128;
  const ctx=texCanvas.getContext('2d');ctx.fillStyle='#b1b1b1';ctx.fillRect(0,0,128,128);
  for(let i=0;i<6000;i++){ctx.fillStyle=i%2?'#999':'#ccc';ctx.fillRect(Math.random()*128,Math.random()*128,2,1);}
  ctx.strokeStyle='#444';ctx.strokeRect(1,1,126,126);
  const grain=new T.CanvasTexture(texCanvas);grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.repeat.set(4,7);
  const mat=(color,metalness,roughness,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,...extra});
  const materials={
    floor:mat(0x688483,.18,.73,{bumpMap:grain,bumpScale:.055,roughnessMap:grain}),
    rail:mat(0x37535c,.57,.36),panel:mat(0xd4863d,.03,.71,{bumpMap:grain,bumpScale:.025}),
    crate:mat(0x386866,.37,.56),core:mat(0xe9f3eb,.52,.26)
  };
  const box=new T.BoxGeometry(),sphere=new T.SphereGeometry(.45,32,24);
  const teal=mat(0x25bbad,.25,.32,{emissive:0x0fc7ac,emissiveIntensity:2.2});
  function block(x,y,z,w,h,d,material) {
    const mesh=new T.Mesh(box,material);mesh.scale.set(w,h,d);mesh.position.set(x,y,z);mesh.receiveShadow=true;scene.add(mesh);return mesh;
  }
  block(0,-1.15,0,17,1.3,25,materials.rail);
  block(0,-2.2,0,160,.5,160,mat(0xaebbb4,.04,.96));
  for(const x of [-7.5,7.5])for(let z=-10;z<=10;z+=4) {
    block(x,-.1,z,.36,1.65,.46,materials.rail);block(x,.75,z,.4,.10,.49,teal);
  }
  for(const x of [-5.75,5.75])for(let z=-10;z<=10;z++)block(x,.012,z,.23,.018,.045,materials.core);
  const ring=new T.Mesh(new T.TorusGeometry(receiver.radius,.07,10,72),teal);
  ring.rotation.x=Math.PI/2;ring.position.set(0,.08,receiver.z);scene.add(ring);
  const shaftMat=new T.MeshBasicMaterial({color:0xffe4b2,transparent:true,opacity:.034,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
  for(let z=-8;z<=8;z+=4){
    const shaft=new T.Mesh(new T.PlaneGeometry(.67,7.4),shaftMat);
    shaft.position.set(-5.85,3.05,z);shaft.rotation.z=-.39;scene.add(shaft);
  }
  const halo=ring.clone();halo.scale.setScalar(.78);halo.position.y=.46;scene.add(halo);
  for(const x of [-8,8]){
    block(x,2.4,0,.8,5,24,materials.floor);
    block(x*.948,2.9,0,.07,.06,23,teal);
    for(let z=-10;z<=10;z+=4)block(x*.95,4.7,z,2,.18,.45,materials.rail);
  }
  const glow=new T.PointLight(0x4bffe0,24,7);glow.position.set(0,1.2,receiver.z);scene.add(glow);
  const arrow=new T.ArrowHelper(new T.Vector3(0,0,-1),new T.Vector3(0,.18,8),3,0xffd278,.5,.36);scene.add(arrow);
  const contact=document.createElement('canvas');contact.width=contact.height=64;
  const cc=contact.getContext('2d'),shadow=cc.createRadialGradient(32,32,0,32,32,32);
  shadow.addColorStop(0,'rgba(12,23,21,.6)');shadow.addColorStop(1,'rgba(12,23,21,0)');
  cc.fillStyle=shadow;cc.fillRect(0,0,64,64);
  const shadowMat=new T.MeshBasicMaterial({map:new T.CanvasTexture(contact),transparent:true,depthWrite:false});
  const plane=new T.PlaneGeometry(1.65,1.65),geoTorus=new T.TorusGeometry(.448,.022,8,40);
  const meshes=new Map(),targetQ=new T.Quaternion();
  // One draw call for all impacts and wind tracers, with fixed storage.
  const count=220,pos=new Float32Array(count*3),rgb=new Float32Array(count*3),vel=new Float32Array(count*3),life=new Float32Array(count);
  pos.fill(-999);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('color',new T.BufferAttribute(rgb,3).setUsage(T.DynamicDrawUsage));
  const particles=new T.Points(geometry,new T.PointsMaterial({size:.074,vertexColors:true}));particles.frustumCulled=false;scene.add(particles);
  let cursor=0,tracer=0,quality='High',clock=0;
  function particle(x,y,z,vx,vy,vz,color,ttl) {
    const n=cursor++%count,k=n*3;pos[k]=x;pos[k+1]=y;pos[k+2]=z;
    vel[k]=vx;vel[k+1]=vy;vel[k+2]=vz;color.toArray(rgb,k);life[n]=ttl;
  }
  const wood=new T.Color(0xffb360),steel=new T.Color(0xffed9c),dust=new T.Color(0xb9b6a4),air=new T.Color(0x89dad7);
  function impact(kind,p,strength) {
    const color=kind==='panel'?wood:kind==='rail'?steel:dust;
    for(let i=0;i<Math.min(quality==='Low'?6:22,2+strength*2);i++)
      particle(p.x,p.y,p.z,(Math.random()-.5)*strength,.5+Math.random()*strength*.52,(Math.random()-.5)*strength,color,.25+Math.random()*.65);
  }
  function effects(dt) {
    tracer+=dt;
    if(tracer>(quality==='Low'?.12:.045)){tracer=0;particle(-4.9,.6+Math.random()*1.4,-3+Math.random()*5.7,3,.2,0,air,1.6);}
    for(let n=0;n<count;n++)if(life[n]>0) {
      const k=n*3;life[n]-=dt;
      if(life[n]<=0){pos[k+1]=-999;continue;}
      if(inWind({x:pos[k],y:pos[k+1],z:pos[k+2]}))vel[k]+=8*dt;
      vel[k+1]-=(rgb[k]===Math.fround(air.r)?1:8)*dt;
      for(let a=0;a<3;a++) pos[k+a]+=vel[k+a]*dt;
      if(pos[k+1]<.04){pos[k+1]=.04;vel[k+1]=Math.abs(vel[k+1])*.24;}
    }
    geometry.attributes.position.needsUpdate=geometry.attributes.color.needsUpdate=true;
  }
  function clear() {
    for(const {mesh,shade} of meshes.values())scene.remove(mesh,shade);
    meshes.clear();life.fill(0);pos.fill(-999);traceCount=0;traceGeo.setDrawRange(0,0);
  }
  let azimuth=.42,elevation=.80,drag=null;
  const canvas=renderer.domElement;
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];};
  canvas.onpointermove=e=>{if(!drag)return;azimuth-=(e.clientX-drag[0])*.007;elevation=T.MathUtils.clamp(elevation+(e.clientY-drag[1])*.004,.38,1.3);drag=[e.clientX,e.clientY];};
  canvas.onlostpointercapture=()=>{drag=null;};
  const destination=new T.Vector3();camera.position.set(12,21,23);
  function resize() {
    const dpr=Math.min(devicePixelRatio,{High:1.7,Medium:1.2,Low:.85}[quality]);
    renderer.setPixelRatio(dpr);renderer.setSize(innerWidth,innerHeight);
    composer.setPixelRatio(dpr);composer.setSize(innerWidth,innerHeight);
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  }
  addEventListener('resize',resize);
  function setQuality(value){quality=value;renderer.shadowMap.enabled=value!=='Low';resize();}
  const tracePoints=new Float32Array(18*3),traceGeo=new T.BufferGeometry();
  traceGeo.setAttribute('position',new T.BufferAttribute(tracePoints,3).setUsage(T.DynamicDrawUsage));
  const trace=new T.Line(traceGeo,new T.LineBasicMaterial({color:0x69e4d6,transparent:true,opacity:.58}));trace.frustumCulled=false;
  scene.add(trace);let traceCount=0;
  let trailAt=0;
  function draw(sim,alpha,dt,angle,power) {
    clock+=dt;halo.rotation.set(Math.PI/2+.37*Math.sin(clock),clock*.64,0);glow.intensity=22+4*Math.sin(clock*2.8);
    for(const [part,item] of meshes)if(!sim.parts.includes(part)){scene.remove(item.mesh,item.shade);meshes.delete(part);}
    for(const part of sim.parts) {
      let item=meshes.get(part);
      if(!item){
        const mesh=new T.Mesh(part.kind==='core'?sphere:box,materials[part.kind]);
        if(part.kind==='core'){mesh.add(new T.Mesh(geoTorus,teal));}
        else mesh.scale.set(...part.size);
        mesh.castShadow=part.kind!=='floor';mesh.receiveShadow=true;
        const shade=new T.Mesh(plane,shadowMat);shade.rotation.x=-Math.PI/2;
        shade.visible=['core','crate','panel'].includes(part.kind);scene.add(mesh,shade);
        item={mesh,shade};meshes.set(part,item);
      }
      item.mesh.position.copy(part.old).lerp(part.body.translation(),alpha);
      if(part.kind==='core'&&sim.status!=='ready'&&clock>=trailAt){
        trailAt=clock+.055;const p=item.mesh.position;
        tracePoints.copyWithin(3,0,tracePoints.length-3);p.toArray(tracePoints,0);
        traceGeo.setDrawRange(0,Math.min(18,++traceCount));traceGeo.attributes.position.needsUpdate=true;particle(p.x,p.y,p.z,0,.12,0,air,.34);
      }
      item.mesh.quaternion.copy(part.oldQ).slerp(targetQ.copy(part.body.rotation()),alpha);
      item.shade.position.set(item.mesh.position.x,.017,item.mesh.position.z);
    }
    const a=angle*Math.PI/180;arrow.visible=sim.status==='ready';
    arrow.setDirection(destination.set(Math.sin(a),0,-Math.cos(a)));arrow.setLength(power*.18,.45,.28);
    const r=Math.max(29,22/camera.aspect);
    destination.set(r*Math.cos(elevation)*Math.sin(azimuth),r*Math.sin(elevation),r*Math.cos(elevation)*Math.cos(azimuth));
    camera.position.lerp(destination,1-Math.exp(-dt*9));camera.lookAt(0,0,0);
    if(quality==='High')composer.render();else renderer.render(scene,camera);
  }
  return {draw,effects,impact,clear,setQuality};
}
