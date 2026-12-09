export const SIZE = 1600;
export const points = [
  {name:'Central Dispatch',x:0,z:0},
  {name:'Radio Exchange',x:-285,z:-250},
  {name:'Freight Works',x:305,z:-280},
  {name:'Ferry Terminal',x:25,z:365}
];
export const lootTypes = ['9mm Pistol','Silenced 9mm','Tactical Flashlight','Thermal Scanner','Flare Gun','Tripwire Alarm','Bandage','Red Flare','9mm Ammo'];
export const loot = points.flatMap((p,i)=>lootTypes.map((kind,j)=>({id:i*9+j,kind,x:p.x-8+j*2,z:p.z+8})));
export const creek = p => Math.abs(p.x-85-Math.sin(p.z/60)*9)<10 && p.z>245;
export const height = (x,z) => Math.sin(x/46)*Math.cos(z/48)*1.2+Math.sin(z/19)*.47;
export const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const eye = p => height(p.x,p.z)+(p.jumpHeight??0)+(p.status==='down'?.55:p.crouch?1.05:1.65);
const trailSegments=points.slice(1).flatMap(p=>{
  const middle={x:p.x*.47+(p.z>0?42:-25),z:p.z*.46};
  return [[points[0],middle],[middle,p]];
});
export function trailDistance(x,z) {
  let distance=Infinity;
  for(const [a,b] of trailSegments) {
    const dx=b.x-a.x,dz=b.z-a.z;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)));
    distance=Math.min(distance,Math.hypot(x-a.x-t*dx,z-a.z-t*dz));
  }
  return distance;
}
export function surfaceAt(p) {
  if(points.some(site=>Math.abs(p.x-site.x)<12.7&&p.z>site.z-3.65&&p.z<site.z+1.35)) return 'wood';
  if(creek(p)) return 'water';
  if(points.some(site=>Math.abs(p.x-site.x)<12.5&&p.z>site.z-19.5&&p.z<site.z-3.65)) return 'concrete';
  return trailDistance(p.x,p.z)<5?'gravel':'grass';
}
export const aim = (yaw,pitch) => ({x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)});
// Walls share their footprint and elevation between rendering, movement and sight tests.
export const walls = points.flatMap(p=>[
  [0,-20,26,1],[13,-12,1,16],[-13,-12,1,16],[-8,-4,10,1],[8,-4,10,1]
].map(([dx,dz,w,d])=>({x:p.x+dx,z:p.z+dz,w,d,y:height(p.x+dx,p.z+dz)})));
// Deterministic lots share the grid with collision queries on both peers.
export const buildings=[];
const lots=new Map();
for(let i=-12;i<12;i++) for(let j=-12;j<12;j++){
  const x=i*64+32,z=j*64+32,seed=Math.abs(i*137+j*273+i*j*19);
  if(seed%9===0||trailDistance(x,z)<46||points.some(p=>dist(p,{x,z})<85)||creek({x,z})) continue;
  const b={x,z,w:24+seed%13,d:23+seed%15,h:10+4*(seed%9),y:height(x,z)-1.6};
  buildings.push(b);lots.set(i+','+j,b);
}
export function wallRange(origin,dir,limit) {
  const endX=origin.x+limit*dir.x,endZ=origin.z+limit*dir.z;
  const nearby=walls.slice();
  for(let i=Math.max(-12,Math.floor(Math.min(origin.x,endX)/64));i<=Math.min(11,Math.floor(Math.max(origin.x,endX)/64));i++)
    for(let j=Math.max(-12,Math.floor(Math.min(origin.z,endZ)/64));j<=Math.min(11,Math.floor(Math.max(origin.z,endZ)/64));j++){
      const lot=lots.get(i+','+j);if(lot) nearby.push(lot);
    }
  for(const b of nearby) {
    if(Math.abs(b.x-origin.x)>limit*Math.abs(dir.x)+b.w/2||Math.abs(b.z-origin.z)>limit*Math.abs(dir.z)+b.d/2) continue;
    let near=0,far=limit;
    for(const [axis,min,max] of [['x',b.x-b.w/2,b.x+b.w/2],['z',b.z-b.d/2,b.z+b.d/2],['y',b.y,b.y+(b.h??4)]]) {
      const speed=dir[axis], pos=origin[axis];
      if(Math.abs(speed)<1e-8) { if(pos<min||pos>max) far=-1; continue; }
      const a=(min-pos)/speed,c=(max-pos)/speed;
      near=Math.max(near,Math.min(a,c)); far=Math.min(far,Math.max(a,c));
    }
    if(near<=far) limit=near;
  }
  return limit;
}
export function visible(a,b) {
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  return length<.01 || wallRange({x:a.x,z:a.z,y:height(a.x,a.z)+1.4},{x:dx/length,z:dz/length,y:(height(b.x,b.z)-height(a.x,a.z))/length},length)>=length;
}
export function move(p,dx,dz,r=.4) {
  const lotFree=(x,z)=>{const b=lots.get(Math.floor(x/64)+','+Math.floor(z/64));return !b||Math.abs(x-b.x)>=b.w/2+r||Math.abs(z-b.z)>=b.d/2+r;};
  const free=(x,z)=>lotFree(x,z)&&Math.abs(x)<800-r&&Math.abs(z)<800-r&&walls.every(b=>Math.abs(x-b.x)>=b.w/2+r||Math.abs(z-b.z)>=b.d/2+r);
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.65));
  for(let i=0;i<steps;i++){
    if(free(p.x+dx/steps,p.z)) p.x+=dx/steps;
    if(free(p.x,p.z+dz/steps)) p.z+=dz/steps;
  }
}
export const active = p => p.status==='up';

