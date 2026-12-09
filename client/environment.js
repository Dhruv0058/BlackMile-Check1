import * as T from '/three.js';
import {SIZE,height,creek,points,buildings,walls,dist,trailDistance} from '/shared/world.js';

function seedRandom(seed) {
  return ()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
}
const sunDirection=new T.Vector3(-.77,.32,.56).normalize();
const fogDay=new T.Color('#bca57d'),fogNight=new T.Color('#0b1720');
const noiseGLSL=`
  float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float noise2(vec2 p) {
    vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
      mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
  }
`;
function makeSky() {
  const shader=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{dark:{value:0},time:{value:0},sunDir:{value:sunDirection}},
    vertexShader:`varying vec3 skyRay;void main(){skyRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform float dark,time;
      uniform vec3 sunDir;
      varying vec3 skyRay;
      ${noiseGLSL}
      void main() {
        vec3 ray=normalize(skyRay);
        float rise=max(ray.y,0.);
        float sun=max(dot(ray,sunDir),0.);
        vec3 day=mix(vec3(.82,.50,.27),vec3(.12,.30,.50),smoothstep(-.04,.68,ray.y));
        day+=vec3(1.,.55,.21)*pow(sun,26.)*.55;
        day+=vec3(7.,3.9,1.8)*smoothstep(.99945,.99985,sun);
        vec2 cloud=ray.xz/(rise+.51)*4.7+vec2(time*.003,.53);
        float bands=noise2(cloud)*.59+noise2(cloud*2.7)*.28+noise2(cloud*6.3)*.13;
        float cover=smoothstep(.49,.78,bands)*smoothstep(.005,.22,ray.y);
        day=mix(day,mix(vec3(.32,.32,.36),vec3(.86,.54,.34),pow(sun,5.)),cover*.77);
        vec2 angles=vec2(atan(ray.z,ray.x)*159.,ray.y*315.);
        float stars=step(.992,hash(floor(angles)))*(1.-smoothstep(.06,.32,length(fract(angles)-.5)))*smoothstep(.07,.26,ray.y);
        vec3 midnight=mix(vec3(.013,.025,.036),vec3(.003,.008,.022),rise)+vec3(.62,.77,1.)*stars*(1.-cover);
        float moon=smoothstep(.99955,.99985,dot(ray,normalize(vec3(-.53,.43,-.69))));
        midnight+=vec3(.63,.79,1.)*moon*(1.-cover*.7);
        gl_FragColor=vec4(mix(day,midnight,dark),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh=new T.Mesh(new T.SphereGeometry(940,24,14),shader);
  mesh.renderOrder=-100;mesh.frustumCulled=false;
  return mesh;
}
function surfaceTexture(random,anisotropy) {
  const dim=512,canvas=document.createElement('canvas');
  canvas.width=canvas.height=dim;
  const context=canvas.getContext('2d'),pixels=context.createImageData(dim,dim);
  for(let y=0;y<dim;y++)for(let x=0;x<dim;x++) {
    const soil=181+10*Math.sin(x*Math.PI/32)*Math.cos(y*Math.PI/16)+random()*30;
    const at=(y*dim+x)*4;
    pixels.data[at]=soil+7;pixels.data[at+1]=soil+4;pixels.data[at+2]=soil;pixels.data[at+3]=255;
  }
  context.putImageData(pixels,0,0);
  for(let i=0;i<5500;i++) {
    const x=random()*dim,y=random()*dim;
    context.strokeStyle=i%4?'#3a301a25':'#f2edc56b';
    context.beginPath();context.moveTo(x,y);context.lineTo(x+random()*7,y+random()*5);context.stroke();
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(210,210);map.anisotropy=anisotropy;
  return map;
}
function makeGround(scene,renderer) {
  const map=surfaceTexture(seedRandom(81),Math.min(16,renderer.capabilities.getMaxAnisotropy()));
  const groundMaterial=new T.MeshStandardMaterial({
    vertexColors:true,map,bumpMap:map,bumpScale:.15,roughnessMap:map,roughness:.82,aoMap:map,aoMapIntensity:.24
  });
  const span=SIZE/8;
  for(let tileX=-4;tileX<4;tileX++) for(let tileZ=-4;tileZ<4;tileZ++){
    const geo=new T.PlaneGeometry(span,span,36,36);
    geo.rotateX(-Math.PI/2);geo.translate((tileX+.5)*span,0,(tileZ+.5)*span);
    const att=geo.attributes.position,colors=[],color=new T.Color();
    const forest=new T.Color('#555656'),meadow=new T.Color('#74706c'),gravel=new T.Color('#998464'),bank=new T.Color('#48463b');
    for(let i=0;i<att.count;i++) {
      const x=att.getX(i),z=att.getZ(i);
      geo.attributes.uv.setXY(i,x/SIZE+.5,.5-z/SIZE);
      att.setY(i,height(x,z));
      const variation=.46+.24*Math.sin(x*.063+z*.011)*Math.cos(z*.052)+.16*Math.sin(x*.37+z*.43);
      color.copy(forest).lerp(meadow,variation);
      const clearing=points.reduce((d,p)=>Math.min(d,dist(p,{x,z})),Infinity);
      const dirt=Math.max(1-T.MathUtils.smoothstep(clearing,18,28),1-T.MathUtils.smoothstep(trailDistance(x,z),3,9));
      color.lerp(gravel,dirt*.95);
      if(creek({x,z})) color.lerp(bank,.78);
      colors.push(color.r,color.g,color.b);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,groundMaterial);mesh.receiveShadow=true;scene.add(mesh);
  }
}
function makeWater(scene) {
  const verts=[],uv=[],idx=[];
  const strips=110,across=8;
  for(let i=0;i<=strips;i++) for(let j=0;j<=across;j++) {
    const z=245+i*555/strips,side=j/across;
    const x=85+Math.sin(z/60)*9+(side-.5)*(19+.5*Math.sin(z*.17));
    verts.push(x,height(x,z)+.073,z);uv.push(side,z);
    const a=i*(across+1)+j;
    if(i<strips&&j<across) idx.push(a,a+across+1,a+1,a+1,a+across+1,a+across+2);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(idx);
  const material=new T.ShaderMaterial({
    fog:true,side:T.DoubleSide,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),time:{value:0},dark:{value:0}},
    vertexShader:`
      uniform float time;varying vec2 tex;varying vec3 toEye;
      #include <fog_pars_vertex>
      void main(){
        tex=uv;vec3 p=position;p.y+=.038*sin(p.z*.47+time*1.4)+.018*cos(p.x*.84-p.z*.65+time);
        toEye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      uniform float time,dark;varying vec2 tex;varying vec3 toEye;
      #include <fog_pars_fragment>
      void main(){
        float a=sin(tex.y*1.1+tex.x*21.-time*2.1),b=sin(tex.y*.63-tex.x*39.+time*1.35);
        vec3 normal=normalize(vec3(a*.12,1.,b*.13));
        float facing=clamp(dot(normal,normalize(toEye)),0.,1.);
        float reflectance=pow(1.-facing,3.);
        float sparkle=pow(max(a*b,0.),14.)*.24;
        vec3 day=mix(vec3(.058,.145,.13),vec3(.42,.47,.45),reflectance)+vec3(.83,.71,.49)*sparkle;
        float moonGlint=pow(max(dot(reflect(-normalize(toEye),normal),normalize(vec3(-.4,.53,-.6))),0.),48.);
        vec3 blue=vec3(.5,.69,.93)*moonGlint+mix(vec3(.009,.025,.03),vec3(.028,.074,.11),reflectance);
        float foam=(1.-smoothstep(0.,.11,min(tex.x,1.-tex.x)))*pow(.5+.5*a*b,3.);
        gl_FragColor=vec4(mix(day,blue,dark)+vec3(.24,.33,.35)*foam*(1.-.8*dark),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  });
  const mesh=new T.Mesh(geometry,material);scene.add(mesh);return material;
}
function makeRidges(scene) {
  const random=seedRandom(830);
  for(let layer=0;layer<2;layer++) {
    const pos=[],index=[],segments=180,radius=730+layer*116;
    for(let i=0;i<=segments;i++) {
      const a=i/segments*Math.PI*2;
      const y=15+layer*23+(Math.sin(a*3+.5+layer)*.5+.5)*50+(Math.sin(a*12+layer)*.5+.5)*33+random()*13;
      pos.push(Math.sin(a)*radius,-18,Math.cos(a)*radius,Math.sin(a)*radius,y,Math.cos(a)*radius);
      if(i<segments) {const k=2*i;index.push(k,k+1,k+2,k+1,k+3,k+2);}
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(index);
    scene.add(new T.Mesh(geo,new T.MeshBasicMaterial({color:layer?0x8c8f91:0x575d54,side:T.DoubleSide})));
  }
}
function needlesTexture() {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d'),random=seedRandom(604);
  function line(x,y,toX,toY,width,color) {
    ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(toX,toY);ctx.stroke();
  }
  line(0,128,504,125,5,'#6e563b');
  for(let i=0;i<33;i++) {
    const along=i/34,x=12+along*477,y=128+Math.sin(along*8)*6;
    for(const side of [-1,1]) {
      const length=(Math.sin(along*Math.PI*.88)*.42+.58)*(1-along*.75);
      const tipX=x+(38+random()*47)*length,tipY=y+(48+random()*80)*length*side;
      line(x,y,tipX,tipY,1+length*2,'#777048');
      for(let j=0;j<21;j++) {
        const t=j/21,w=(.47+random()*.86)*(1-t*.72)*length;
        const px=x+(tipX-x)*t,py=y+(tipY-y)*t;
        const hue=79+Math.floor(random()*32),light=27+Math.floor(random()*23);
        line(px,py,px+39*w,py+(random()-.43)*52*w*side,.8+w*1.7,'hsl('+hue+' 35% '+light+'%)');
      }
    }
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
  return texture;
}
function barkTexture() {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d'),random=seedRandom(196);
  ctx.fillStyle='#aa9b83';ctx.fillRect(0,0,512,512);
  for(let i=0;i<640;i++) {
    const x=random()*512,y=random()*512,length=12+random()*540,w=.2+random()*7;
    ctx.strokeStyle=i%4?'#49362f44':'#f8e9cc69';ctx.lineWidth=w;
    ctx.beginPath();ctx.moveTo(x,y);
    ctx.bezierCurveTo(x+Math.sin(i)*8,y+length*.24,x+Math.cos(i)*10,y+length*.72,x+(random()-.5)*11,y+length);
    ctx.stroke();
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(2,2);texture.anisotropy=8;
  return texture;
}
function pineCanopy() {
  const pos=[],uv=[],colors=[],indices=[],r=seedRandom(736);
  // Each whorl has intersecting needle sprays, preserving negative space between branches.
  for(let tier=0;tier<11;tier++) {
    const height=.23+tier*.067,radius=.27*(1-tier*.085);
    const count=tier<7?8:5;
    for(let branch=0;branch<count;branch++) {
      const angle=branch/count*Math.PI*2+tier*.96+(r()-.5)*.48;
      const dx=Math.sin(angle),dz=Math.cos(angle),length=radius*(.74+r()*.43);
      const base=pos.length/3,size=length*.32,tip=height+(tier>7?.065:.039)+(r()-.5)*.032;
      for(const age of [0,1]) {
        const spread=age?size*.64:size,slant=age?spread*.76:.008,at=base+age*4;
        pos.push(-dz*spread*.25,height-slant,dx*spread*.25,
          dx*length-dz*spread,tip-slant,dz*length+dx*spread,
          dx*length+dz*spread,tip+slant,dz*length-dx*spread,
          dz*spread*.25,height+slant,-dx*spread*.25);
        uv.push(0,0,1,0,1,1,0,1);indices.push(at,at+1,at+2,at,at+2,at+3);
        for(const fade of [.64,.92,1,.73]) colors.push(fade,fade,fade);
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setIndex(indices);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();return geo;
}

function makeForest(scene) {
  const random=seedRandom(1129),dummy=new T.Object3D(),color=new T.Color();
  const barkMap=barkTexture();
  const bark=new T.MeshStandardMaterial({color:0xa38d72,map:barkMap,bumpMap:barkMap,bumpScale:.04,roughness:.94});
  const needles=new T.MeshStandardMaterial({map:needlesTexture(),alphaTest:.33,alphaToCoverage:true,vertexColors:true,side:T.DoubleSide,roughness:.89});
  const wind={value:0};
  needles.onBeforeCompile=shader=>{
    shader.uniforms.pineTime=wind;
    shader.vertexShader='uniform float pineTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n transformed.x+=.012*position.y*position.y*sin(pineTime+instanceMatrix[3].x*.19);');
  };
  const trunkGeometry=new T.CylinderGeometry(.011,.028,1,9),canopyGeometry=pineCanopy();
  for(let tileX=-1;tileX<1;tileX++)for(let tileZ=-1;tileZ<1;tileZ++) {
    const trees=[];
    for(let i=0;i<50;i++) {
      const x=(tileX+random())*78,z=(tileZ+random())*78;
      if(buildings.some(b=>Math.abs(x-b.x)<b.w/2+2&&Math.abs(z-b.z)<b.d/2+2)||points.some(p=>dist(p,{x,z})<20)||trailDistance(x,z)<7||creek({x,z})) continue;
      trees.push({x,z,h:5+Math.pow(random(),.86)*13,r:random()*Math.PI*2,t:random()});
    }
    if(!trees.length) continue;
    const trunks=new T.InstancedMesh(trunkGeometry,bark,trees.length),canopies=new T.InstancedMesh(canopyGeometry,needles,trees.length);
    trees.forEach(({x,z,h,r,t},i)=>{
      const altitude=height(x,z);
      dummy.position.set(x,altitude+h*.37,z);dummy.rotation.set(0,r,0);dummy.scale.set(h,h*.76,h);dummy.updateMatrix();
      trunks.setMatrixAt(i,dummy.matrix);
      dummy.position.y=altitude;dummy.scale.set(h*(.85+t*.28),h,h*(.85+t*.28));dummy.updateMatrix();
      canopies.setMatrixAt(i,dummy.matrix);color.setHSL(.18+t*.071,.12+t*.09,.47+t*.30);canopies.setColorAt(i,color);
    });
    trunks.castShadow=canopies.castShadow=true;
    trunks.receiveShadow=canopies.receiveShadow=true;
    scene.add(trunks,canopies);
  }
  return wind;
}
function woodGrain() {
  const random=seedRandom(24),canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#e0d9cd';ctx.fillRect(0,0,1024,256);
  for(let i=0;i<940;i++) {
    const y=random()*256,x=random()*1024,length=30+Math.pow(random(),.75)*640;
    const deviation=(random()-.5)*12,opacity=.12+random()*.29;
    ctx.strokeStyle=i%4?'rgba(78,69,55,'+opacity+')':'rgba(255,251,222,.31)';
    ctx.lineWidth=.25+random()*1.7;
    ctx.beginPath();ctx.moveTo(x,y);
    ctx.bezierCurveTo(x+length*.33,y+deviation,x+length*.66,y-deviation,x+length,y+2);ctx.stroke();
  }
  for(let i=0;i<13;i++) {
    const x=random()*1024,y=random()*256,stretch=11+random()*35;
    for(let r=1;r<6;r++) {
      ctx.strokeStyle='rgba(79,60,37,'+(1-r/7)*.35+')';
      ctx.beginPath();ctx.ellipse(x,y,stretch*r*.30,r*1.15,.05,0,Math.PI*2);ctx.stroke();
    }
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(2,1);texture.anisotropy=8;
  return texture;
}

function addBuildings(scene) {
  const grain=woodGrain();
  const timber=new T.MeshStandardMaterial({color:0x937253,map:grain,bumpMap:grain,bumpScale:.07,roughness:.86}),dark=new T.MeshStandardMaterial({color:0x352d26,roughness:.86});
  const roof=new T.MeshStandardMaterial({color:0x465050,metalness:.46,roughness:.63});
  const steel=new T.MeshStandardMaterial({color:0x504b43,metalness:.62,roughness:.48});
  const warm=new T.MeshStandardMaterial({color:0xcf9f55,emissive:0xd48b27,emissiveIntensity:.39,roughness:.4});
  const slatColors=[0x594637,0x5c4a3b,0x6c5843,0x756047,0x624e3b].map(color=>new T.MeshStandardMaterial({color,map:grain,bumpMap:grain,bumpScale:.045,roughness:.9}));
  // Batch static pieces per landmark and material; keep the rotated roof/beam transforms.
  const lights=[],batches=new Map(),unitBox=new T.BoxGeometry();
  function box(w,h,d,x,y,z,material,shadow=true) {
    const key=[Math.round(x/100),Math.round(z/100),material.id,shadow].join('/');
    let batch=batches.get(key);
    if(!batch){batch={material,shadow,poses:[]};batches.set(key,batch);}
    const pose=new T.Object3D();pose.scale.set(w,h,d);pose.position.set(x,y,z);batch.poses.push(pose);return pose;
  }
  function beam(from,to,width,material) {
    const a=new T.Vector3(...from),b=new T.Vector3(...to),mid=a.clone().lerp(b,.5);
    const m=box(width,a.distanceTo(b),width,mid.x,mid.y,mid.z,material);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize());
  }
  walls.forEach((w,i)=>{
    box(w.w,4.3,w.d,w.x,w.y+1.85,w.z,dark);
    for(let row=0;row<15;row++) {
      const face=w.d<w.w,offset=(face?w.d:w.w)*.51;
      const y=w.y+row*.268+.124;
      const material=slatColors[(row*7+i*3)%slatColors.length];
      box(face?w.w:.16,.243,face?.16:w.d,w.x+(face?0:(w.x<points[Math.floor(i/5)].x?-offset:offset)),y,w.z+(face?offset:0),material,false);
    }
  });
  points.forEach((p,i)=>{
    const h=height(p.x,p.z),ridge=h+6.7,eave=h+3.72,depth=18.6;
    const gable=new T.Shape();gable.moveTo(-13.9,eave);gable.lineTo(0,ridge);gable.lineTo(13.9,eave);gable.lineTo(-13.9,eave);
    for(const z of [p.z-3.2,p.z-20.7]) {
      const fills=new T.Mesh(new T.ShapeGeometry(gable),timber);fills.material.side=T.DoubleSide;
      fills.position.set(p.x,0,z);fills.castShadow=true;scene.add(fills);
    }
    for(const side of [-1,1]) {
      const angle=-side*Math.atan2(ridge-eave,14.8),span=Math.hypot(14.8,ridge-eave);
      const sheet=box(span,.21,depth,p.x+side*7.4,(ridge+eave)/2,p.z-12,roof);sheet.rotation.z=angle;
      for(let row=0;row<12;row++) {
        const t=(row+.5)/12,x=p.x+side*t*14.8,y=ridge+(eave-ridge)*t;
        box(.064,.13,depth+.04,x,y+.15,p.z-12,steel,false);
      }
    }
    box(.28,.24,depth+.2,p.x,ridge+.17,p.z-12,steel);
    box(25.4,.29,5,p.x,h+.01,p.z-1.15,timber);
    for(let j=-24;j<=24;j++) box(.035,.022,5,p.x+j*.50,h+.166,p.z-1.15,dark,false);
    for(const x of [-12.35,-3.15,3.15,12.35]) box(.23,3.85,.24,p.x+x,h+1.9,p.z-3.2,dark);
    for(const x of [-8,8]) {
      box(2.45,1.28,.16,p.x+x,h+2.32,p.z-3.37,dark);
      box(2.19,1.03,.068,p.x+x,h+2.32,p.z-3.25,warm,false);
      for(const dx of [-.54,0,.54]) box(.09,1.09,.12,p.x+x+dx,h+2.32,p.z-3.19,dark,false);
      box(2.24,.081,.12,p.x+x,h+2.32,p.z-3.18,dark,false);
      box(.23,.27,.24,p.x+x/3.1,h+2.86,p.z-3.02,warm,false);
    }
    const light=new T.PointLight(0xffb66b,0,19,1.8);
    light.position.set(p.x,h+2.6,p.z-1.8);scene.add(light);lights.push(light);
    if(i===0) {
      box(1.03,3,1.15,p.x-7,h+5.8,p.z-15,steel);
      box(1.25,.17,1.36,p.x-7,h+7.37,p.z-15,dark);
    }
    if(i===1) {
      const centerZ=p.z-12,tower=33;
      for(const x of [-1,1])for(const z of [-1,1]) beam([p.x+4*x,h,centerZ+4*z],[p.x+.8*x,h+tower,centerZ+.8*z],.24,steel);
      for(let k=1;k<=6;k++) {
        const low=(k-1)*5.4,high=k*5.4,bottom=4-low*.096,top=4-high*.096;
        for(const sign of [-1,1]) {
          beam([p.x-bottom,h+low,centerZ+sign*bottom],[p.x+top,h+high,centerZ+sign*top],.13,steel);
          beam([p.x+bottom,h+low,centerZ+sign*bottom],[p.x-top,h+high,centerZ+sign*top],.13,steel);
          beam([p.x+sign*bottom,h+low,centerZ-bottom],[p.x+sign*top,h+high,centerZ+top],.13,steel);
        }
      }
      const beacon=new T.MeshStandardMaterial({color:0xfb4e2c,emissive:0xfb3519,emissiveIntensity:3});
      box(.31,.38,.31,p.x,h+tower+.21,centerZ,beacon,false);light.userData.beacon=beacon;
      beam([p.x,h+tower,centerZ],[p.x,h+tower+5,centerZ],.091,steel);
    }
    if(i===2) {
      // The stranded bus and scarf mark the failed evacuation route.
      const yellow=new T.MeshStandardMaterial({color:0xe3a941,roughness:.66});
      const glass=new T.MeshStandardMaterial({color:0x31424a,metalness:.45,roughness:.27});
      box(2.5,2.15,7.6,p.x+16,h+1.6,p.z-10,yellow);
      for(let n=0;n<5;n++) box(2.53,.86,1.12,p.x+16,h+2.05,p.z-12.8+n*1.4,glass);
      for(const dx of [-1.1,1.1]) for(const dz of [-2.4,2.4]){
        const wheel=new T.Mesh(new T.CylinderGeometry(.53,.53,.32,12),dark);
        wheel.rotation.z=Math.PI/2;wheel.position.set(p.x+16+dx,h+.55,p.z-10+dz);scene.add(wheel);
      }
      box(.14,.84,.08,p.x+2,h+1.47,p.z-6.8,yellow,false);
    }
    if(i===3) {
      box(4.1,.86,9.5,p.x+54,h+.16,p.z+7,steel);
      box(3.25,1.65,4.6,p.x+54,h+1.31,p.z+8,dark);
      box(3.29,.52,3.8,p.x+54,h+1.68,p.z+8,warm,false);
      for(let j=0;j<102;j++) {
        const x=p.x+12+j*.51,z=p.z+1.8+Math.sin(j*.07)*1.2;
        box(.49,.19,2.67,x,height(x,z)+.32,z,slatColors[j%5],false);
        if(j%10===0) for(const side of [-1,1]) box(.22,1.23,.23,x,height(x,z)+.44,z+1.26*side,dark);
      }
    }
  });
  for(const {poses,material,shadow} of batches.values()){
    const batch=new T.InstancedMesh(unitBox,material,poses.length);
    poses.forEach((pose,i)=>{pose.updateMatrix();batch.setMatrixAt(i,pose.matrix);});
    batch.castShadow=shadow;batch.receiveShadow=true;scene.add(batch);
  }
  return {lights,roof};
}
function makeGrass(scene) {
  const verts=[],colors=[],index=[];
  const colorsAt=[new T.Color('#566344'),new T.Color('#939755')];
  for(let i=0;i<4;i++) {
    const start=verts.length/3,angle=i*2.43,d=Math.sin(angle)*.08,z=Math.cos(angle)*.08;
    const width=.035+i*.008,tall=.29+i*.087;
    verts.push(d-width,0,z,d+width,0,z,d+width*.54,tall*.53,z+.033,d-width*.41,tall*.60,z+.04,d+width*.72,tall,z+.13);
    for(let j=0;j<5;j++) {const c=colorsAt[j<2?0:1];colors.push(c.r,c.g,c.b);}
    index.push(start,start+1,start+2,start,start+2,start+3,start+3,start+2,start+4);
  }
  const geo=new T.BufferGeometry();geo.setIndex(index);geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const side=44,mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1}),side*side);
  mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.count=0;scene.add(mesh);
  const o=new T.Object3D(),color=new T.Color();
  let lastX,lastZ;
  function update(local,detail) {
    mesh.visible=detail!=='balanced';
    if(!mesh.visible) return;
    const cellX=Math.floor(local.x/5),cellZ=Math.floor(local.z/5);
    if(cellX===lastX&&cellZ===lastZ) return;
    lastX=cellX;lastZ=cellZ;
    let index=0;
    for(let i=-22;i<22;i++)for(let j=-22;j<22;j++) {
      const xCell=cellX*3+i,zCell=cellZ*3+j,random=seedRandom(Math.imul(xCell,397)^Math.imul(zCell,1447));
      const x=xCell*1.67+random()*1.63,z=zCell*1.67+random()*1.63;
      if(creek({x,z})||walls.some(w=>Math.abs(w.x-x)<w.w*.5+.35&&Math.abs(w.z-z)<w.d*.5+.35)||points.some(p=>Math.abs(p.x-x)<13&&z>p.z-21&&z<p.z+2)) continue;
      const road=trailDistance(x,z);
      if(road<4.6&&random()<.94) continue;
      const s=(.56+random()*1.16)*(1-T.MathUtils.smoothstep(Math.hypot(x-local.x,z-local.z),25,38));
      o.position.set(x,height(x,z)-.09,z);o.rotation.set(0,random()*6.28,0);o.scale.setScalar(s);o.updateMatrix();
      mesh.setMatrixAt(index,o.matrix);color.setHSL(.16+random()*.13,.24,.34+random()*.35);mesh.setColorAt(index++,color);
    }
    mesh.count=index;mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
  return update;
}
export function createEnvironment(scene,renderer) {
  const dome=makeSky();scene.add(dome);
  scene.fog=new T.FogExp2(fogDay,.00067);
  const sun=new T.DirectionalLight(0xffd8a4,3);scene.add(sun,sun.target);
  sun.shadow.camera.near=4;sun.shadow.camera.far=188;
  sun.shadow.camera.left=sun.shadow.camera.bottom=-76;sun.shadow.camera.right=sun.shadow.camera.top=76;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.065;sun.shadow.bias=-.00015;sun.shadow.radius=3;
  const fill=new T.HemisphereLight(0xd7e4f8,0x655b44,1.45);scene.add(fill);
  const moon=new T.DirectionalLight(0x6c9ede,.1);
  moon.position.set(-40,55,-45);scene.add(moon);
  makeRidges(scene);makeGround(scene,renderer);const pineWind=makeForest(scene);
  const box=new T.BoxGeometry(), stone=new T.MeshStandardMaterial({color:0x66686a,roughness:.86});
  const glazing=new T.MeshStandardMaterial({color:0x3e555a,metalness:.46,roughness:.32,emissive:0x161a1d});
  const blocks=new T.InstancedMesh(box,stone,buildings.length);
  const floors=new T.InstancedMesh(box,glazing,buildings.reduce((n,b)=>n+Math.floor((b.h-2)/4),0));
  const stamp=new T.Object3D();let floor=0;
  function place(mesh,index,b,y,w,h,d){
    stamp.position.set(b.x,y,b.z);stamp.scale.set(w,h,d);stamp.updateMatrix();mesh.setMatrixAt(index,stamp.matrix);
  }
  buildings.forEach((b,i)=>{
    place(blocks,i,b,b.y+b.h/2,b.w,b.h,b.d);
    for(let h=4;h<=b.h-2;h+=4) place(floors,floor++,b,b.y+h,b.w+.18,1.24,b.d+.18);
  });
  blocks.castShadow=blocks.receiveShadow=true;scene.add(blocks,floors);
  const water=makeWater(scene),{lights:lamps,roof}=addBuildings(scene),grass=makeGrass(scene);
  const duskSky=new T.Color(0x998ca5), daySky=fill.color.clone(), nightSky=new T.Color(0x718bc0);
  const seeds=Float32Array.from({length:480*3},()=>Math.random()*32);
  const field=new T.BufferGeometry();
  const particles=new T.BufferAttribute(seeds.slice(),3);field.setAttribute('position',particles);
  const flakes=new T.Points(field,new T.PointsMaterial({color:0xc4d5e2,size:.09,transparent:true,opacity:.72,depthWrite:false}));
  flakes.frustumCulled=false;scene.add(flakes);
  const pebbleGeo=new T.DodecahedronGeometry(1),pebbles=new T.InstancedMesh(pebbleGeo,
    new T.MeshStandardMaterial({color:0x696659,roughness:.42}),280);
  const random=seedRandom(104),pebble=new T.Object3D();
  for(let i=0;i<pebbles.count;i++){
    const z=246+random()*550,x=85+Math.sin(z/60)*9+(i%2?1:-1)*(8+random()*3);
    pebble.position.set(x,height(x,z)+.08,z);pebble.scale.set(.14+random()*.45,.09+random()*.14,.12+random()*.31);
    pebble.rotation.y=random()*6.28;pebble.updateMatrix();pebbles.setMatrixAt(i,pebble.matrix);
  }
  scene.add(pebbles);
  const bareRoof=roof.color.clone(),snowColor=new T.Color(0xe5edf3);
  let detail,lastShadow=0;
  function setQuality(value) {
    detail=value;
    const shadows=value!=='balanced';
    renderer.shadowMap.enabled=shadows;renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    sun.castShadow=shadows;
    const size=Math.min(renderer.capabilities.maxTextureSize,value==='ultra'?3072:1536);
    if(sun.shadow.mapSize.x!==size) {
      sun.shadow.mapSize.set(size,size);
      sun.shadow.map?.dispose();sun.shadow.map=null;
    }
    renderer.shadowMap.needsUpdate=shadows;
  }
  function update(camera,local,night,now,elapsed=0) {
    pineWind.value=now*.0009;
    dome.position.copy(camera.position);
    dome.material.uniforms.dark.value=night;dome.material.uniforms.time.value=now*.001;
    water.uniforms.dark.value=night;water.uniforms.time.value=now*.001;
    scene.fog.color.copy(fogDay).lerp(fogNight,night);
    scene.fog.density=.00078+night*.019;
    sunDirection.set(-.77,.32-night*.24,.56).normalize();sun.color.setHSL(.095-night*.045,.69,.80-night*.16);
    sun.intensity=3.2*(1-night);sun.castShadow=detail!=='balanced'&&night<.985;
    // Warm horizon light gives way to cool sky fill across the dusk transition.
    fill.color.copy(daySky).lerp(duskSky,Math.min(1,night*2)).lerp(nightSky,Math.max(0,night*2-1));
    fill.intensity=1.72*(1-night)+.19*night;
    moon.intensity=.27*night;
    if(sun.castShadow&&now-lastShadow>80) {
      lastShadow=now;
      sun.target.position.set(Math.round(local.x*2)*.5,0,Math.round(local.z*2)*.5);
      sun.position.copy(sun.target.position).addScaledVector(sunDirection,95);
      renderer.shadowMap.needsUpdate=true;
    }
    for(const lamp of lamps){
      lamp.intensity=lamp.position.distanceToSquared(camera.position)<65**2?8+54*night:0;
      if(lamp.userData.beacon) lamp.userData.beacon.emissiveIntensity=1+4*Math.pow(Math.max(0,Math.cos(now*.0028)),12);
    }
    const winter=elapsed>=125;
    flakes.visible=elapsed>=65;
    if(flakes.visible){
      flakes.position.copy(camera.position);
      field.setDrawRange(0,detail==='balanced'?200:480);
      for(let i=0;i<field.drawRange.count;i++){
        const k=i*3;
        particles.setXYZ(i,seeds[k]-16+(winter?Math.sin(now*.001+i)*.6:0),
          16-((now*.001*(winter?1.7:10)+seeds[k+1])%32),seeds[k+2]-16);
      }
      particles.needsUpdate=true;flakes.material.size=winter?.12:.055;
    }
    roof.color.copy(bareRoof).lerp(snowColor,Math.min(1,Math.max(0,(elapsed-125)/30)));
    if(!winter&&elapsed>=65&&elapsed%23<.2) fill.intensity+=1.7;
    grass(local,detail);
  }
  return {setQuality,update,sun,sunDirection};
}




