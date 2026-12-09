import * as T from '/three.js';
import {chapters} from '/shared/campaign.js';
import {height,points,loot,aim,eye,wallRange} from '/shared/world.js';
import {createEnvironment} from './environment.js';
import {createRenderEffects} from './renderEffects.js';
import {dressActor} from './actors.js';
import {openingShot} from './timeline.js';

export function createScene(container) {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(68,1,.08,1800);
  camera.rotation.order='YXZ';
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.09;
  container.append(renderer.domElement);
  scene.add(camera);
  const resize=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);};
  addEventListener('resize',resize);
  const world=createEnvironment(scene,renderer),post=createRenderEffects(renderer,scene,camera,world);
  let quality='ultra',scale=1,slowFrames=0,fastFrames=0,lastFrame=0;
  const caps={ultra:2,high:1.45,medium:1.12,balanced:.88};
  function setQuality(value) {
    quality=value;scale=1;slowFrames=fastFrames=0;
    renderer.setPixelRatio(Math.min(devicePixelRatio,caps[value]));
    resize();world.setQuality(value);
  }
  const materials=new Map();
  function mat(color,glow=false) {
    const key=color+':'+glow;
    if(!materials.has(key)) materials.set(key,new T.MeshStandardMaterial({color,emissive:glow?color:0,emissiveIntensity:glow?.85:0}));
    return materials.get(key);
  }
  function part(group,w,h,d,x,y,z,color,glow=false) {
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat(color,glow));
    mesh.position.set(x,y,z);group.add(mesh);return mesh;
  }
  function label(text,x,y,z) {
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=196;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#26362b';ctx.fillRect(0,0,1024,196);
    ctx.strokeStyle='#c2ad7c';ctx.lineWidth=7;ctx.strokeRect(15,15,994,166);
    ctx.fillStyle='#ded8ad';ctx.textAlign='center';ctx.font='bold 72px Georgia';ctx.fillText(text,512,125,925);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    const sign=new T.Mesh(new T.PlaneGeometry(5.6,1.07),new T.MeshStandardMaterial({map,roughness:.91}));
    sign.position.set(x,y,z);sign.receiveShadow=true;scene.add(sign);
  }
  const relayMeshes=points.map((p,i)=>{
    const h=height(p.x,p.z);label(p.name.toUpperCase(),p.x,h+4.85,p.z-3.02);
    part(scene,.76,1.28,.47,p.x,h+.64,p.z,0x3e4a40);
    part(scene,.89,.082,.56,p.x,h+1.249,p.z,0x727770);
    part(scene,.273,.40,.49,p.x,h+.94,p.z,0x202927);
    return part(scene,.116,.071,.51,p.x,h+1.026,p.z,i?0xffb94e:0xc4e7ff,true);
  });
  const lootMeshes=loot.map((p,i)=>part(scene,.56,.25,.46,p.x,height(p.x,p.z)+.22,p.z,[0xffbd77,0xffbd77,0x7ce1ff,0xd986ff,0xd986ff,0xd986ff,0xa6ed86,0xa6ed86,0xffbd77][i%9],true));
  const models=new Map(),fx=new Map(),shots=[];
  const modelPosition=new T.Vector3();
  const extraction=new T.Group();scene.add(extraction);
  const green=new T.PointLight(0x79ff63,650,95);green.position.set(0,10,0);extraction.add(green);
  const flare=part(extraction,.7,2,.7,0,15,0,0x79ff63,true);
  extraction.visible=false;
  const atmosGeometry=new T.PlaneGeometry(1,1);
  const beacon=new T.Mesh(new T.OctahedronGeometry(.5),new T.MeshBasicMaterial({color:0xffce80,wireframe:true}));
  scene.add(beacon);
  const motesGeometry=new T.BufferGeometry();
  const seeds=new Float32Array(96*3);
  for(let i=0;i<seeds.length;i+=3) {
    seeds[i]=Math.sin(i*17.4)*11;seeds[i+1]=(i%29)/6;seeds[i+2]=Math.cos(i*3.7)*11;
  }
  motesGeometry.setAttribute('position',new T.BufferAttribute(seeds,3));
  const motes=new T.Points(motesGeometry,new T.PointsMaterial({size:.035,transparent:true,opacity:.52,depthWrite:false}));
  scene.add(motes);
  const fogCanvas=document.createElement('canvas');fogCanvas.width=fogCanvas.height=64;
  const context=fogCanvas.getContext('2d'),gradient=context.createRadialGradient(32,32,2,32,32,31);
  gradient.addColorStop(0,'rgba(170,189,194,.35)');gradient.addColorStop(1,'rgba(170,189,194,0)');
  context.fillStyle=gradient;context.fillRect(0,0,64,64);
  const fogTexture=new T.CanvasTexture(fogCanvas);
  const mist=Array.from({length:32},()=>{const s=new T.Sprite(new T.SpriteMaterial({map:fogTexture,transparent:true,depthWrite:false,opacity:0,fog:false}));s.scale.set(30,4,1);scene.add(s);return s;});
  function rounded(group,geometry,sx,sy,sz,x,y,z,color) {
    const mesh=new T.Mesh(geometry,mat(color));
    mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);mesh.castShadow=true;mesh.receiveShadow=true;
    group.add(mesh);return mesh;
  }
  const settle=(value,goal,dt,speed)=>T.MathUtils.lerp(value,goal,1-Math.exp(-dt*speed));
  const textureCanvas=document.createElement('canvas');textureCanvas.width=textureCanvas.height=96;
  const grain=textureCanvas.getContext('2d');grain.fillStyle='#777';grain.fillRect(0,0,96,96);
  for(let n=0;n<1700;n++){const x=Math.random()*96,y=Math.random()*96;
    grain.strokeStyle=n%2?'#484848':'#b6b6b6';grain.beginPath();grain.moveTo(x,y);grain.lineTo(x+1,y+3+Math.random()*4);grain.stroke();}
  const hideGrain=new T.CanvasTexture(textureCanvas);
  const cookieCanvas=document.createElement('canvas');cookieCanvas.width=cookieCanvas.height=128;
  const ctx=cookieCanvas.getContext('2d'),radial=ctx.createRadialGradient(64,64,2,64,64,63);
  for(const [at,color] of [[0,'white'],[.55,'#dedede'],[.73,'#888'],[.79,'#aaa'],[1,'black']])radial.addColorStop(at,color);
  ctx.fillStyle=radial;ctx.fillRect(0,0,128,128);const cookie=new T.CanvasTexture(cookieCanvas);
  function makeModel(p) {
    const group=new T.Group(),bear=p.kind==='bear',hollow=p.kind==='hollow';
    const bodyColor=bear?0x594638:hollow?0x555d43:[0,0xaf9855,0x639180,0x627d9b,0x915d66,0x9b7453][p.index];
    const limbs=[];
    let expression;
    if(p.kind==='deer') {
      const fur=0x936746, oval=new T.SphereGeometry(1,12,8);
      rounded(group,oval,.37,.48,.86,0,1.18,0,fur);
      rounded(group,oval,.22,.43,.26,0,1.63,-.58,fur);
      rounded(group,oval,.21,.22,.38,0,1.99,-.76,fur);
      for(const side of [-1,1]){
        rounded(group,oval,.09,.21,.07,side*.18,2.2,-.64,fur);
        for(const end of [-1,1]){
          const joint=new T.Group();joint.position.set(side*.22,.96,end*.55);group.add(joint);
          rounded(joint,oval,.075,.48,.09,0,-.43,0,fur);
          limbs.push({joint,sign:side*end});
        }
      }
    } else if(bear) {
      rounded(group,new T.SphereGeometry(1,22,14),.70,.83,1.43,0,1.24,.10,bodyColor);
      rounded(group,new T.SphereGeometry(1,18,12),.61,.69,.74,0,1.72,-.75,bodyColor);
      rounded(group,new T.SphereGeometry(1,18,12),.49,.46,.57,0,2.13,-1.3,bodyColor);
      rounded(group,new T.SphereGeometry(1,14,9),.34,.24,.34,0,1.98,-1.71,0x3c3025);
      rounded(group,new T.SphereGeometry(1,12,8),.19,.12,.08,0,2,-1.98,0x201e1b);
      for(const [xi,x] of [-.45,.45].entries()) {
        rounded(group,new T.SphereGeometry(1,12,8),.19,.23,.145,x*.82,2.46,-1.04,bodyColor);
        part(group,.09,.062,.04,x*.55,2.20,-1.745,0xff6c26,true);
        for(const [zi,z] of [-.82,.92].entries()) {
          const joint=new T.Group();joint.position.set(x,1.04,z);group.add(joint);
          rounded(joint,new T.CapsuleGeometry(1,1.3,5,10),.23,.27,.25,0,-.41,0,bodyColor);
          rounded(joint,new T.SphereGeometry(1,10,7),.22,.12,.28,0,-.91,-.10,0x423428);
          limbs.push({joint,sign:(xi+zi)%2?1:-1});
        }
      }
    } else {
      expression=dressActor(group,p,limbs);
    }
    let light;
    if(bear){
      group.scale.setScalar(1.09);
      const hide=group.children[0].material.clone();hide.bumpMap=hideGrain;hide.bumpScale=.045;
      group.children[0].material=hide;group.userData.hide=hide;
    }
    if(hollow){
      for(const x of [-.056,.056]) part(group,.039,.014,.018,x,1.73,-.145,0xeec585,true);
    }
    if(!p.kind) {
      part(group,.033,.05,.017,.13,1.32,.28,0x39ff88,true);
      light=new T.SpotLight(0xf4ffff,240,57,.28,.45,1.55);
      light.shadow.mapSize.set(1024,1024);light.shadow.bias=-.0004;light.shadow.normalBias=.026;
      light.map=cookie;scene.add(light,light.target);
    }
    let breath;
    if(bear){breath=new T.Sprite(new T.SpriteMaterial({map:fogTexture,color:0xb2c3c8,transparent:true,depthWrite:false}));group.add(breath);}
    scene.add(group);return {group,light,limbs,expression,breath,stride:0,cycle:0};
  }
  const held=new T.Group();camera.add(held);
  const glove=0x383a31,polymer=0x282b2d,metal=0x4d5355;
  const pistol=new T.Group(),flashlight=new T.Group(),knife=new T.Group();held.add(pistol,flashlight,knife);
  let shownSlot=1,switchLift=0,bodyStride=0,walkCycle=0,cameraY=null;
  for(const [group,x] of [[pistol,.172],[flashlight,.21],[knife,.18]]) {
    const arm=rounded(group,new T.CapsuleGeometry(1,3,6,13),.057,.088,.055,x,-.20,-.34,glove);
    arm.rotation.x=1.14;
  }
  const slide=part(pistol,.076,.071,.22,.171,-.128,-.48,metal);
  part(pistol,.067,.08,.22,.171,-.173,-.467,polymer);
  part(pistol,.066,.134,.074,.171,-.196,-.408,polymer).rotation.x=-.23;
  const magazine=part(pistol,.058,.034,.062,.171,-.259,-.398,metal);
  for(const z of [-.385,-.405,-.425,-.445]) part(pistol,.078,.026,.005,.171,-.12,z,polymer);
  part(pistol,.05,.012,.015,.171,-.085,-.395,polymer);
  part(pistol,.022,.013,.013,.171,-.086,-.568,0xadb88e);
  const suppressor=new T.Mesh(new T.CylinderGeometry(.032,.032,.14,18),mat(polymer));
  suppressor.rotation.x=Math.PI/2;suppressor.position.set(.171,-.131,-.65);pistol.add(suppressor);
  const lampBody=new T.Mesh(new T.CylinderGeometry(.036,.045,.19,18),mat(polymer));
  lampBody.rotation.x=Math.PI/2;lampBody.position.set(.212,-.158,-.48);flashlight.add(lampBody);
  const lampGlass=new T.Mesh(new T.CylinderGeometry(.054,.044,.035,20),mat(0xc5d2ca));
  lampGlass.rotation.x=Math.PI/2;lampGlass.position.set(.212,-.158,-.58);flashlight.add(lampGlass);
  part(knife,.061,.056,.15,.179,-.155,-.422,polymer);
  for(const z of [-.37,-.39,-.41,-.43]) part(knife,.064,.062,.007,.179,-.155,z,glove);
  part(knife,.114,.016,.019,.179,-.155,-.491,metal);
  const blade=new T.Shape();blade.moveTo(-.032,0);blade.lineTo(.033,0);blade.lineTo(.021,.15);blade.lineTo(-.009,.24);blade.lineTo(-.028,.175);blade.lineTo(-.032,0);
  const alloy=new T.MeshPhysicalMaterial({color:0xbcc3c2,roughness:.28,metalness:.62,clearcoat:.23});
  const bladeMesh=new T.Mesh(new T.ExtrudeGeometry(blade,{depth:.005,bevelEnabled:true,bevelThickness:.002,bevelSize:.005,bevelSegments:2,steps:1}),alloy);
  bladeMesh.rotation.x=-Math.PI/2;bladeMesh.position.set(.179,-.155,-.505);knife.add(bladeMesh);
  for(let i=0;i<5;i++)part(knife,.011,.008,.013,.152,-.153,-.515-i*.016,metal).rotation.y=-.6;
  const arc=new T.Mesh(new T.RingGeometry(.18,.21,24,1,.35,1.55),
    new T.MeshBasicMaterial({color:0xd4ded8,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide}));
  arc.position.set(-.02,-.16,-.61);knife.add(arc);
  const toolRig=new T.Group(),medRig=new T.Group();held.add(toolRig,medRig);
  const scanner=part(toolRig,.14,.20,.055,.16,-.17,-.43,polymer);
  const display=part(toolRig,.106,.12,.007,.16,-.154,-.398,0x40b0a0,true);
  const sweep=part(toolRig,.09,.005,.006,.16,-.15,-.392,0xa8ffc4,true);
  const scannerDots=Array.from({length:4},()=>part(toolRig,.006,.007,.003,.16,-.15,-.39,0xffbd64,true));
  const launcher=part(toolRig,.078,.086,.24,.17,-.14,-.48,0xb26535);
  const spool=rounded(toolRig,new T.CylinderGeometry(1,1,1,12),.065,.11,.065,.15,-.15,-.42,0x57594a);
  const kit=part(medRig,.15,.10,.10,.15,-.17,-.44,0xa18c69);
  const wrap=part(medRig,.046,.105,.105,.15,-.17,-.44,0xd5d3b3);
  const injector=part(medRig,.034,.18,.035,.15,-.17,-.43,0xb6d1c9);
  const flareGlowMaterial=new T.SpriteMaterial({map:fogTexture,color:0x78ff60,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const flareGlow=new T.Sprite(flareGlowMaterial);flareGlow.scale.set(14,14,1);extraction.add(flareGlow);

  function shot(event) {
    const {origin,direction,range,quiet,impact}=event;
    const source=new T.Vector3(origin.x,origin.y,origin.z);
    source.addScaledVector(direction,.6);
    const end=new T.Vector3(origin.x,origin.y,origin.z).addScaledVector(direction,range);
    const line=new T.Line(new T.BufferGeometry().setFromPoints([source,end]),new T.LineBasicMaterial({color:quiet?0xd9b37e:0xffd391,transparent:true,opacity:.68}));
    const flash=new T.PointLight(0xffbc72,quiet?9:75,10);flash.position.copy(source);scene.add(line,flash);
    shots.push({line,flash,until:performance.now()+65});
    if(!quiet){
      const casing=new T.Color(0xcfa657);
      if(impactBursts.length<96) impactBursts.push({start:source.clone(),time:performance.now(),color:casing,vx:-direction.z*2,vz:direction.x*2,vy:1.5});
    }
    if(impact) emitImpact(end,direction,impact);
  }
  const impactColors={wood:0xcd9b63,concrete:0xe0d9c8,gravel:0xb3916b,grass:0x918960,water:0xa2dae4,blood:0xad2634};
  const impactBursts=[];
  const impactGeometry=new T.BufferGeometry();
  const impactPositions=new Float32Array(96*3);
  const impactTints=new Float32Array(96*3);
  impactGeometry.setAttribute('position',new T.BufferAttribute(impactPositions,3).setUsage(T.DynamicDrawUsage));
  impactGeometry.setAttribute('color',new T.BufferAttribute(impactTints,3).setUsage(T.DynamicDrawUsage));
  impactGeometry.setDrawRange(0,0);
  const impactCloud=new T.Points(impactGeometry,new T.PointsMaterial({vertexColors:true,size:.085,transparent:true,opacity:.8,depthWrite:false}));
  impactCloud.frustumCulled=false;scene.add(impactCloud);
  function emitImpact(position,direction,surface) {
    const time=performance.now(),color=new T.Color(impactColors[surface]??impactColors.gravel);
    const start=position.clone().addScaledVector(direction,-.1);
    for(let i=0;i<(quality==='balanced'?4:8);i++) {
      if(impactBursts.length>=96) impactBursts.shift();
      impactBursts.push({start,time,color,vx:Math.random()*2-1-direction.x*.8,
        vz:Math.random()*2-1-direction.z*.8,vy:Math.random()*1.7+.5});
    }
  }
  function updateImpacts(now) {
    while(impactBursts.length&&now-impactBursts[0].time>390) impactBursts.shift();
    impactGeometry.setDrawRange(0,impactBursts.length);
    impactBursts.forEach(({start,time,color,vx,vz,vy},i)=>{
      const age=Math.max(0,(now-time)*.001),fade=1-age/.39;
      impactGeometry.attributes.position.setXYZ(i,start.x+vx*age,start.y+vy*age-4.9*age**2,start.z+vz*age);
      impactGeometry.attributes.color.setXYZ(i,color.r*fade,color.g*fade,color.b*fade);
    });
    if(impactBursts.length) {
      impactGeometry.attributes.position.needsUpdate=true;
      impactGeometry.attributes.color.needsUpdate=true;
    }
  }
  let boomLength=0, skipped=false, lastElapsed=Infinity, shotYaw=0, shotPitch=0;
  const caption=document.createElement('div');caption.id='scene-caption';document.body.append(caption);
  const boom=new T.Vector3(),pivot=new T.Vector3();
  function draw(s,local,yaw,pitch,recoil,shake,dt,now,firstPerson=false,focus=false) {
    const v=s?.night??0,playing=!!s&&s.phase!=='lobby'&&s.phase!=='ended';
    // Use hysteresis so an occasional shader compilation or tab switch cannot change resolution.
    const frameMs=now-lastFrame;lastFrame=now;
    if(playing&&frameMs>0&&frameMs<1200&&quality!=='balanced'){
      slowFrames=frameMs>23?slowFrames+1:0;fastFrames=frameMs<17.5?fastFrames+1:0;
      const next=slowFrames>=22?Math.max(.65,scale-.1):fastFrames>=165?Math.min(1,scale+.05):scale;
      if(next!==scale){scale=next;slowFrames=fastFrames=0;renderer.setPixelRatio(Math.min(devicePixelRatio,caps[quality])*scale);}
    }
    const targetY=eye(local)+(playing?0:1.38)-(local.landing??0)*.10,locomotion=local.locomotion;
    const fov=settle(camera.fov,focus&&playing?49:locomotion==='sprint'&&playing?76:68,dt,6);
    if(Math.abs(camera.fov-fov)>.02) {camera.fov=fov;camera.updateProjectionMatrix();}
    if(cameraY===null||Math.abs(cameraY-targetY)>2||!playing) cameraY=targetY;
    cameraY=settle(cameraY,targetY,dt,14);
    const stride=locomotion==='sprint'?1:locomotion==='walk'?.56:locomotion==='crouch'?.28:locomotion==='limp'?.68:0;
    bodyStride=settle(bodyStride,stride,dt,8);
    walkCycle+=dt*(locomotion==='sprint'?14:locomotion==='crouch'?6:9.5);
    camera.position.set(local.x,cameraY+Math.sin(walkCycle)*bodyStride*.025,local.z);
    camera.rotation.set(pitch+recoil+Math.sin(now*.1)*shake,yaw,Math.cos(now*.069)*shake*.55,'YXZ');
    let cinematic=null,cameraClearance=4;
    if(playing){
      if(s.elapsed<lastElapsed){skipped=false;shotYaw=yaw;shotPitch=pitch;}
      lastElapsed=s.elapsed;
      if(Math.abs(yaw-shotYaw)+Math.abs(pitch-shotPitch)>.04||stride||local.attack||recoil>.01) skipped=true;
      cinematic=skipped||window.__BLACKOUT_CUTSCENES__===false?null:openingShot(s.elapsed);
      const back=cinematic?.back??3.1,side=cinematic?.side??.63,up=cinematic?.up??.48;
      pivot.copy(camera.position);
      boom.set(side,up,back).applyEuler(camera.rotation);
      const length=boom.length();boom.normalize();
      const goal=firstPerson&&!cinematic?0:length;
      boomLength=settle(boomLength,goal,dt,12);
      cameraClearance=Math.min(boomLength,Math.max(0,wallRange(pivot,boom,length)-.18));
      boomLength=cameraClearance;
      camera.position.addScaledVector(boom,cameraClearance);
      const dir=aim(yaw,pitch),reach=Math.max(2,wallRange(pivot,dir,95));
      camera.lookAt(pivot.x+dir.x*reach,pivot.y+dir.y*reach,pivot.z+dir.z*reach);
     }else {
      lastElapsed=Infinity;
      const angle=.58+now*.000032;
      camera.position.set(Math.sin(angle)*31,6.1+Math.sin(angle*.8)*1.2,Math.cos(angle)*31);
      camera.lookAt(0,3,-8);
    }
    const line=playing&&!s?.story?.paused?(s.story?.line||(cinematic?(s.story?chapters[s.story.index].intro:cinematic.line):'')):'';
    if(caption.textContent!==line) caption.textContent=line;
    world.update(camera,local,v,now,playing?s.elapsed:0);
    beacon.visible=!!s?.story?.goal&&playing;
    motes.visible=beacon.visible&&quality!=='balanced';
    if(beacon.visible) {
      const target=s.story.goal;
      beacon.material.color.set(chapters[s.story.index].color);
      beacon.position.set(target.x,height(target.x,target.z)+2.2+.16*Math.sin(now*.002),target.z);
      beacon.rotation.y=now*.0008;
      motes.material.color.copy(beacon.material.color);
      motes.position.set(target.x,height(target.x,target.z)+.3*Math.sin(now*.0009),target.z);
      motes.rotation.y=now*.00007;
    }
    if(s?.self.outside) {
      scene.fog.density=Math.max(scene.fog.density,.029);
      scene.fog.color.set(0x221c2e);
    }
    held.visible=playing&&cameraClearance<.45&&local.status==='up';
    const swing=local.attack?Math.sin(local.attack.progress*Math.PI):0;
    arc.material.opacity=swing*.30;
    const showKnife=s?.self.slot===5||!!local.attack;
    const slot=showKnife?5:s?.self.slot??1;
    if(slot!==shownSlot) {shownSlot=slot;switchLift=.15;}
    switchLift=settle(switchLift,0,dt,14);
    const steadiness=1-(s?.self.boost??0)*.0045;
    held.position.set(Math.sin(walkCycle*.5)*.012*bodyStride*steadiness-swing*.10,
      Math.cos(walkCycle)*.012*bodyStride*steadiness-switchLift,
      -recoil*.23-swing*.11);
    const reload=local.reloading;
    const reloadTilt=reload==null?0:Math.sin(reload*Math.PI);
    const tool=s?.self?.tool,med=s?.self?.cast?.kind??s?.self?.selectedMed;
    toolRig.visible=slot===3&&!!tool;medRig.visible=slot===4||!!s?.self?.cast;
    scanner.visible=display.visible=sweep.visible=tool==='Thermal Scanner';
    sweep.position.y=-.154+Math.sin(now*.004)*.045;
    scannerDots.forEach((dot,i)=>{
      const enemy=s?.enemies?.[i],dx=(enemy?.x??0)-local.x,dz=(enemy?.z??0)-local.z;
      dot.visible=display.visible&&s?.self?.scan&&enemy?.state!=='dead'&&!!enemy&&Math.hypot(dx,dz)<110;
      if(dot.visible) dot.position.set(.16+(dx*Math.cos(yaw)-dz*Math.sin(yaw))*.00042,
        -.15-(dx*Math.sin(yaw)+dz*Math.cos(yaw))*.00042,-.39);
    });
    launcher.visible=tool==='Flare Gun';spool.visible=tool==='Tripwire Alarm';
    injector.visible=med==='adrenaline';kit.visible=wrap.visible=!injector.visible;
    medRig.rotation.z=s?.self?.cast?Math.sin(now*.009)*.18:0;
    magazine.position.y=-.259-(reload==null?0:Math.max(0,1-Math.abs(reload-.45)*3)*.17);
    magazine.visible=reload==null||reload<.42||reload>.57;
    held.rotation.set(recoil*1.9+swing*.62+reloadTilt*.37,swing*-.82-reloadTilt*.28,swing*1.08+reloadTilt*.45);
    slide.position.z=-.48+recoil*.92;
    held.position.x-=focus?.16:0;held.position.y+=focus?.065:0;
    held.rotation.z+=bodyStride*(locomotion==='sprint'?-.18:0);
    held.position.y-=(local.landing??0)*.05;
    pistol.visible=slot===1&&!medRig.visible;flashlight.visible=slot===2&&!medRig.visible;knife.visible=slot===5&&!medRig.visible;
    suppressor.visible=s?.self.pistol==='Silenced 9mm';
    lampGlass.material=local.beam===1?mat(0xf4fcf1,true):local.beam===2?mat(0xff4141,true):mat(0xc5d2ca);
    let localSpot;
    mist.forEach((sprite,i)=>{
      sprite.visible=v>.01&&(quality==='ultra'||i<16);
      const angle=i*2.399+now*.000014,ring=11+(i%11)*4.9;
      sprite.position.set(local.x+Math.sin(angle)*ring,height(local.x,local.z)+1.1,local.z+Math.cos(angle)*ring);
      sprite.material.opacity=v*.33;
    });
    {
      extraction.visible=!!s?.extraction;flare.position.y=14+2*Math.sin(now*.002);
      flareGlow.position.copy(flare.position);flareGlow.material.opacity=.62+.16*Math.sin(now*.007);
      (s?.relays??[false,false,false]).forEach((on,i)=>relayMeshes[i+1].material=mat(on?0x83ff74:0xffb94e,true));
      lootMeshes.forEach((m,i)=>m.visible=!s?.taken.includes(i));
      const wanted=new Set();
      for(const p of [...s?.players??[],...s?.enemies??[]]) {
        wanted.add(p.id);
        if(!models.has(p.id)) models.set(p.id,makeModel(p));
        const m=models.get(p.id),own=p.id===local.id;
        const px=own?local.x:p.x,pz=own?local.z:p.z;
        if(!m.initialized) {m.group.position.set(px,height(px,pz),pz);m.initialized=true;}
        const drift=Math.hypot(px-m.group.position.x,pz-m.group.position.z);
        m.group.position.lerp(modelPosition.set(px,height(px,pz)+(p.jumpHeight??0),pz),1-Math.exp(-dt*18));
        const moving=p.kind?Math.min(1,drift*3.7):
          {walk:.55,sprint:1,crouch:.33,limp:.60}[p.locomotion]??0;
        m.stride=settle(m.stride,moving,dt,9);
        const lunge=p.state==='ambush'||p.state==='lunge',limp=p.locomotion==='limp';
        m.cycle+=dt*(p.locomotion==='sprint'||lunge?15:limp?7.4:10.2);
        const swing=p.attack?Math.sin(p.attack.progress*Math.PI):0;
        const yawTargetForFeet=own?yaw:p.yaw||0;
        for(const limb of m.limbs) {
          const legStep=Math.sin(m.cycle+(limp&&limb.sign<0?.51:0))*limb.sign*m.stride;
          const jumpPose=p.locomotion==='jump'?(limb.arm?-.30:.25*limb.sign):0;
          const reloadPose=limb.arm&&p.reloading!=null?-Math.sin(p.reloading*Math.PI)*.55:0;
          const target=(limb.base??0)+legStep*(lunge?.91:limp?.47:.64)-(limb.arm?swing*1.25:0)+jumpPose+reloadPose;
          limb.joint.rotation.x=settle(limb.joint.rotation.x,target,dt,18);
          if(!limb.arm&&!p.kind){
            const lateral=limb.sign*.13,footX=px+lateral*Math.cos(yawTargetForFeet),footZ=pz-lateral*Math.sin(yawTargetForFeet);
            limb.joint.position.y=.84+T.MathUtils.clamp(height(footX,footZ)-height(px,pz),-.065,.065);
          }
          if(limb.arm) limb.joint.rotation.z=settle(limb.joint.rotation.z,swing*.33*limb.sign,dt,17);
        }
        const yawTarget=own?yaw:p.yaw||0;
        const turn=Math.atan2(Math.sin(yawTarget-m.group.rotation.y),Math.cos(yawTarget-m.group.rotation.y));
        m.group.rotation.y+=turn*(1-Math.exp(-dt*15));
        m.group.rotation.x=settle(m.group.rotation.x,p.state==='stunned'?-.19:p.state==='enraged'?.24:lunge?.32:p.locomotion==='sprint'?.13:0,dt,9);
        m.group.rotation.z=settle(m.group.rotation.z,p.fall?-p.fall*1.49:limp?.09:0,dt,11);
        m.group.scale.y=settle(m.group.scale.y,p.status==='down'?.27:p.crouch?.65:1,dt,15);
        if(p.kind==='hollow') m.group.rotation.y+=Math.sin(now*.031)*Math.cos(now*.007)*dt*(p.state==='stunned'?2:.24);
        m.expression?.(now,p,m.stride);
        m.group.visible=playing&&(!own||cameraClearance>=.45)&&(p.status!=='lost'||(p.fall>0&&p.fall<1));
        if(m.light) {
          const mode=p.beam,d=aim(own?yaw:p.yaw,own?pitch:p.pitch);
          m.light.visible=playing&&mode>0;
          m.light.castShadow=own&&m.light.visible&&mode===1&&quality==='ultra'&&v>.18;
          if(own) localSpot=m.light;
          m.light.color.set(mode===1?0xf7f6df:0xff2727);m.light.intensity=mode===1?290:65;m.light.distance=mode===1?58:19;
          m.light.position.set(m.group.position.x+.15*Math.cos(yawTarget),eye(own?local:p)-.12,m.group.position.z-.15*Math.sin(yawTarget));
          m.light.target.position.copy(m.light.position).addScaledVector(d,10);
          m.light.target.position.y+=Math.sin(m.cycle)*m.stride*.09;
        }
      }
      for(const [id,m] of models) if(!wanted.has(id)) {
        scene.remove(m.group);m.group.userData.hide?.dispose();m.breath?.material.dispose();m.group.traverse(node=>{if(node.isSkinnedMesh)node.skeleton.dispose();else if(node.isMesh)node.geometry.dispose();});
        if(m.light) {scene.remove(m.light,m.light.target);m.light.dispose();}
        models.delete(id);
      }
      const effects=new Set();
      for(const p of [...s?.trails??[],...s?.devices??[]]) {
        effects.add(p.id);
        if(!fx.has(p.id)) {
          const groundMark=!p.kind,flaring=p.kind==='flare';
          const marker=groundMark?new T.Mesh(atmosGeometry,mat(0x3f1415)):
            part(scene,.24,.18,.24,p.x,height(p.x,p.z)+.17,p.z,flaring?0xff3032:0xefac39,true);
          if(groundMark) {marker.rotation.x=-Math.PI/2;marker.scale.set(.3,.19,1);marker.position.set(p.x,height(p.x,p.z)+.045,p.z);scene.add(marker);}
          const light=flaring?new T.PointLight(0xff2225,150,34):null;
          if(light) {light.position.set(p.x,height(p.x,p.z)+.65,p.z);scene.add(light);}
          fx.set(p.id,{marker,light,groundMark});
        }
      }
      for(const [id,f] of fx) if(!effects.has(id)) {
        scene.remove(f.marker);if(!f.groundMark)f.marker.geometry.dispose();
        if(f.light){scene.remove(f.light);f.light.dispose();}fx.delete(id);
      }
    }
    while(shots.length&&shots[0].until<now) {
      const {line,flash}=shots.shift();scene.remove(line,flash);line.geometry.dispose();line.material.dispose();flash.dispose();
    }
    updateImpacts(now);
    // Localised vapour uses the existing transparent mist material and pooled sprites.
    for(const m of models.values()) if(m.breath){
      const phase=T.MathUtils.euclideanModulo(now*.0008+m.group.position.x*.07,1);
      m.breath.visible=v>.24&&m.group.visible;
      m.breath.position.set(0,2.05+phase*.24,-1.9-phase*.65);
      m.breath.scale.setScalar(.2+phase*.5);
      m.breath.material.opacity=.20*(1-phase);
    }
    if(localSpot?.castShadow) renderer.shadowMap.needsUpdate=true;
    post(quality,s,local,now,localSpot);
  }
  return {draw,shot,setQuality};
}




