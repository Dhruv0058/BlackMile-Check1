import * as T from '/three.js';

function complexion() {
  const size=1024,canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size);
  let seed=101;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const blush=Math.sin(x*.023+y*.010)*Math.cos(y*.019-x*.003);
    const dirt=Math.max(0,Math.sin(x*.012+y*.019)*Math.cos(x*.021-y*.013)-.27);
    const pores=random()<.24?25+random()*23:random()*9,patch=243+blush*8-dirt*46-pores;
    const i=(y*size+x)*4;
    image.data[i]=patch;image.data[i+1]=patch-3-blush*3;image.data[i+2]=patch-7;image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=8;return texture;
}
function studioReflection() {
  // A compact HDR lighting probe provides small moving eye highlights.
  const w=64,h=32,data=new Float32Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const glint=Math.exp(-((x-28)**2+(y-8)**2)*.17)*4.7;
    const sky=.09+.56*Math.max(0,1-y/19),i=(y*w+x)*4;
    data[i]=sky+glint;data[i+1]=sky*1.06+glint;data[i+2]=sky*1.18+glint*.9;data[i+3]=1;
  }
  const probe=new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType);
  probe.mapping=T.EquirectangularReflectionMapping;probe.needsUpdate=true;return probe;
}

export function createFaces() {
  const grain=complexion(),light=studioReflection();
  const skinMaterials=new Map();
  function skin(tone) {
    if(!skinMaterials.has(tone)) {
      const material=new T.MeshPhysicalMaterial({color:tone,map:grain,bumpMap:grain,bumpScale:.021,
        roughness:.57,clearcoat:.19,clearcoatRoughness:.42,envMap:light,envMapIntensity:.24});
      // Approximate shallow skin scattering with a warmed grazing-angle contribution.
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float scattered=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),2.4);
          outgoingLight+=diffuseColor.rgb*vec3(.21,.059,.029)*scattered;
          #include <opaque_fragment>
        `);
      };
      skinMaterials.set(tone,material);
    }
    return skinMaterials.get(tone);
  }
  const jawMaterials=[new T.MeshStandardMaterial({color:0x875e50}),new T.MeshStandardMaterial({color:0x4a4139})];
  const mouthMat=new T.MeshStandardMaterial({color:0x362720});
  const browsMat=[new T.MeshStandardMaterial({color:0x4d3a2b,roughness:1}),new T.MeshStandardMaterial({color:0x616653,roughness:1})];
  const irisMat=new T.MeshPhysicalMaterial({color:0x4f5841,roughness:.29,clearcoat:1,envMap:light,envMapIntensity:.72});
  const sclera=new T.MeshPhysicalMaterial({color:0xc9c3af,roughness:.36,clearcoat:.82,envMap:light,envMapIntensity:.43});
  const pupilMat=new T.MeshPhysicalMaterial({color:0x111817,roughness:.18,clearcoat:1,envMap:light,envMapIntensity:1.2});
  function head(group,hollow,index) {
    const face=new T.Group();face.position.y=1.68;group.add(face);
    const tone=hollow?0x8e967a:[0,0xb59477,0x987758,0xc29e88,0x80624d,0xc4a28b][index];
    const epidermis=skin(tone);
    function orb(parent,w,h,d,x,y,z,material,detail=18) {
      const mesh=new T.Mesh(new T.SphereGeometry(1,detail,Math.max(8,detail-6)),material);
      mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.castShadow=true;mesh.receiveShadow=true;
      parent.add(mesh);return mesh;
    }
    const skull=orb(face,.165,.216,.152,0,.041,.013,epidermis,52),vertices=skull.geometry.attributes.position;
    for(let i=0;i<vertices.count;i++) {
      const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
      const front=Math.max(0,-z),bridge=Math.exp(-((x/.22)**2+((y+.04)/.45)**2))*front;
      const sockets=Math.exp(-(((Math.abs(x)-.39)/.29)**2+((y-.15)/.24)**2))*front;
      vertices.setXYZ(i,x*(.90+.13*Math.sin((y+1)*2.2)),y,z-bridge*.22+sockets*.11);
    }
    skull.geometry.computeVertexNormals();
    orb(face,.054,.103,.053,0,-.025,-.152,epidermis);
    orb(face,.035,.028,.038,0,-.064,-.184,epidermis);
    const jaw=new T.Group();jaw.position.set(0,-.099,-.020);face.add(jaw);
    orb(jaw,.114,.059,.094,0,-.014,-.035,epidermis);
    orb(jaw,.068,.014,.015,0,.024,-.127,jawMaterials[+hollow]);
    const mouth=orb(face,.061,.015,.013,0,-.103,-.149,mouthMat);
    const brows=[],eyes=[];
    const browMat=browsMat[+hollow];
    for(const x of [-1,1]) {
      orb(face,.025,.054,.022,x*.159,-.011,.01,epidermis);
      orb(face,.068,.043,.040,x*.084,-.033,-.103,epidermis);
      const eye=new T.Group();eye.position.set(x*.067,.045,-.122);face.add(eye);eyes.push(eye);
      orb(eye,.037,.019,.024,0,0,0,sclera);
      orb(eye,.016,.016,.009,0,0,-.022,irisMat);
      orb(eye,.008,.008,.005,0,0,-.030,pupilMat);
      const brow=orb(face,.036,.009,.011,x*.061,.077,-.146,browMat);brow.rotation.z=x*.07;brows.push(brow);
    }
    function expression(now,p,movement) {
      const attack=['ambush','lunge','feral'].includes(p.state)||p.attack;
      const stress=attack?1:p.locomotion==='limp'?.65:movement*.42;
      jaw.rotation.x=stress*.22+Math.sin(now*.007+(index??0))*stress*.093;
      mouth.scale.y=.015+stress*.014;
      const blink=Math.abs(Math.sin(now*.0012+index*.77));
      for(const eye of eyes) eye.scale.y=blink<.045?.13:1;
      brows[0].rotation.z=.05+stress*.44;brows[1].rotation.z=-.05-stress*.44;
      face.rotation.z=(p.locomotion==='limp'?.09:0)+Math.sin(now*.008)*movement*.02;
    }
    return expression;
  }
  return {head};
}


