import * as T from '/three.js';

// The district retains its Three.js render passes. Read the native Babylon mesh,
// packed bone indices and absolute morph targets once, then bind a rig per actor.
const response=await fetch('/responder.babylon');
if(!response.ok) throw new Error('The responder model could not be loaded.');
const asset=await response.json();
const source=asset.meshes[0], geometry=new T.BufferGeometry();
geometry.setIndex(source.indices);
geometry.setAttribute('position',new T.Float32BufferAttribute(source.positions,3));
geometry.setAttribute('normal',new T.Float32BufferAttribute(source.normals,3));
geometry.setAttribute('color',new T.Float32BufferAttribute(source.colors,4));
geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(source.matricesIndices.flatMap(n=>[n&255,n>>>8&255,n>>>16&255,n>>>24]),4));
geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(source.matricesWeights,4));
geometry.morphAttributes.position=asset.morphTargetManagers[0].targets.map(t=>{
  const a=new T.Float32BufferAttribute(t.positions,3);a.name=t.name;return a;
});
const materials=[0xffffff,0xffe8c9,0xc8fff1,0xc5dfff,0xffcadd,0xeee5bc,0x8eac79].map(color=>
  new T.MeshStandardMaterial({color,vertexColors:true,roughness:.82}));
const gunmetal=new T.MeshStandardMaterial({color:0x33383a,metalness:.55,roughness:.52});
export function dressActor(group,p,limbs) {
  const mesh=new T.SkinnedMesh(geometry,materials[p.kind?6:p.index]??materials[0]);
  const bones=asset.skeletons[0].bones.map(def=>{
    const bone=new T.Bone();bone.name=def.name;
    new T.Matrix4().fromArray(def.matrix).decompose(bone.position,bone.quaternion,bone.scale);return bone;
  });
  asset.skeletons[0].bones.forEach((def,i)=>{
    (def.parentBoneIndex<0?mesh:bones[def.parentBoneIndex]).add(bones[i]);
    if(i>=1&&i<=4) limbs.push({joint:bones[i],arm:i%2===1,sign:i===1||i===4?-1:1,base:p.kind&&i%2===1?-.38:0});
  });
  let sidearm;
  if(!p.kind){
    sidearm=new T.Mesh(new T.BoxGeometry(.06,.09,.24),gunmetal);

    sidearm.position.set(0,-.56,-.085);bones[3].add(sidearm);
  }
  mesh.bind(new T.Skeleton(bones));mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  return (now,pose,stride)=>{
    if(sidearm) sidearm.visible=pose.slot===1;
    mesh.morphTargetInfluences[0]=Math.max(0,1-Math.abs((now+(p.index??3)*173)%3700-110)/110);
    mesh.morphTargetInfluences[1]=pose.attack||pose.state==='lunge'?1:stride*(.28+.21*Math.sin(now*.01));
  };
}
