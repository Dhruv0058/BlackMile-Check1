import {SIZE,aim,height,creek,points,walls,buildings} from '/shared/world.js';

const half=SIZE/2;
const terrain=document.createElement('canvas');
terrain.width=terrain.height=768;
const base=terrain.getContext('2d');
const bitmap=base.createImageData(terrain.width,terrain.height);
for(let row=0;row<terrain.height;row++) for(let col=0;col<terrain.width;col++) {
  const x=col/terrain.width*SIZE-half,z=row/terrain.height*SIZE-half,elev=height(x,z);
  const slope=(height(x-6,z-3)-elev)*34;
  const forest=Math.sin(x*.048+z*.055)*Math.cos(z*.071)+Math.sin(x*.23+z*.67)*.32;
  const contour=Math.abs(elev*4-Math.round(elev*4))<.047?9:0;
  const k=4*(Math.sin(x*989+z*117)*.5+.5)+Math.round(forest*5+slope+elev*6-contour);
  const i=(row*terrain.width+col)*4;
  const color=creek({x,z})?[45,88,95]:[37+k,57+k,44+k];
  bitmap.data.set([...color,255],i);
}
base.putImageData(bitmap,0,0);
const mapAt=v=>(v+half)*terrain.width/SIZE;
base.lineJoin='round';base.lineCap='round';
for(const p of points.slice(1)) {
  const bend={x:p.x*.47+(p.z>0?42:-25),z:p.z*.46};
  for(const [width,color] of [[4.2,'#3a392b'],[2.3,'#9b8b64']]) {
    base.strokeStyle=color;base.lineWidth=width;
    base.beginPath();base.moveTo(mapAt(0),mapAt(0));base.lineTo(mapAt(bend.x),mapAt(bend.z));base.lineTo(mapAt(p.x),mapAt(p.z));base.stroke();
  }
}
base.fillStyle='#dfc385';
for(const w of [...walls,...buildings]) base.fillRect(mapAt(w.x-w.w/2),mapAt(w.z-w.d/2),Math.max(1,w.w*.48),Math.max(1,w.d*.48));

const main=document.getElementById('full-map'),mini=document.getElementById('map'),overlay=document.getElementById('map-overlay');
const coords=document.getElementById('map-coords'),zoneState=document.getElementById('map-zone');
const context=canvas=>canvas.getContext('2d');
const TAU=Math.PI*2;
let cameraX=0,cameraZ=0,zoom=1,drag=null,waypoint=null,projection;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const polar=(ctx,x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,TAU);};
function draw(canvas,s,player,yaw,ticks,now,full) {
  const ctx=context(canvas),w=canvas.width,h=canvas.height,scale=full?Math.min(w,h)*zoom/SIZE:w/225;
  const cx=full?cameraX:player.x,cz=full?cameraZ:player.z;
  const screen=p=>({x:w/2+(p.x-cx)*scale,y:h/2+(p.z-cz)*scale});
  if(full) projection={scale,cx,cz,w,h};
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#101917';ctx.fillRect(0,0,w,h);
  const origin=screen({x:-half,z:-half});
  ctx.globalAlpha=full?1:.86;
  ctx.drawImage(terrain,origin.x,origin.y,SIZE*scale,SIZE*scale);ctx.globalAlpha=1;
  ctx.strokeStyle='#c6e3b933';ctx.lineWidth=1;
  for(let n=-800;n<=800;n+=full?200:50) {
    const a=screen({x:n,z:-800}),b=screen({x:n,z:800}),c=screen({x:-800,z:n}),d=screen({x:800,z:n});
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.moveTo(c.x,c.y);ctx.lineTo(d.x,d.y);ctx.stroke();
  }
  if(s.story?.alternate){
    const gate=screen(s.story.alternate);ctx.strokeStyle='#82e0c0';ctx.lineWidth=2;ctx.strokeRect(gate.x-4,gate.y-4,8,8);
  }
  if(s.story?.goal) {
    const marker=screen(s.story.goal);
    polar(ctx,marker.x,marker.y,5);ctx.fillStyle='#ffcf76';ctx.fill();
  }
  if(s.zone) {
    const at=screen(s.zone),r=s.zone.radius*scale;
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.arc(at.x,at.y,r,0,TAU,true);
    ctx.fillStyle=full?'#22182ca4':'#2b182bab';ctx.fill('evenodd');
    polar(ctx,at.x,at.y,r);ctx.strokeStyle='#d7f3bd';ctx.lineWidth=full?2.5:1.5;ctx.stroke();
    if(s.zone.next) {
      const n=screen(s.zone.next);
      polar(ctx,n.x,n.y,s.zone.next.radius*scale);ctx.setLineDash([5,5]);ctx.strokeStyle='#f8bb74';
      ctx.stroke();ctx.setLineDash([]);
    }
  }
  ctx.font=full?'bold 16px system-ui':'bold 10px system-ui';
  for(const [i,p] of points.entries()) {
    const q=screen(p);
    if(q.x<0||q.y<0||q.x>w||q.y>h) continue;
    const color=i?(s.relays[i-1]?'#c1ff92':'#edc27c'):'#a8e8ff';
    ctx.fillStyle=color;ctx.fillRect(q.x-3,q.y-3,6,6);
    ctx.strokeStyle='#111917';ctx.lineWidth=3;
    const title=full?p.name:['LODGE','TOWER','MILL','CREEK'][i];
    ctx.strokeText(title,q.x+8,q.y+5);ctx.fillText(title,q.x+8,q.y+5);
  }
  if(s.mode==='coop') {
    for(const ally of s.players.filter(p=>p.id!==player.id&&p.status!=='lost')) {
      const a=screen(ally);polar(ctx,a.x,a.y,full?5:3);ctx.fillStyle=ally.status==='up'?'#8de6eb':'#ff876f';ctx.fill();
    }
  }
  if(s.self.scan) for(const e of s.enemies.filter(e=>e.state!=='dead')) {
    const q=screen(e);polar(ctx,q.x,q.y,3);ctx.fillStyle='#fc8e71';ctx.fill();
  }
  for(const event of ticks.filter(e=>e.kind==='step'||e.kind==='shot')) {
    const a=screen(event),life=clamp((event.until-now)/1400,0,1);
    if(a.x<0||a.x>w||a.y<0||a.y>h) {
      if(full) continue;
      const angle=Math.atan2(a.y-h/2,a.x-w/2);
      const edge=Math.min((w/2-7)/Math.max(.01,Math.abs(Math.cos(angle))),(h/2-7)/Math.max(.01,Math.abs(Math.sin(angle))));
      a.x=w/2+Math.cos(angle)*edge;a.y=h/2+Math.sin(angle)*edge;
    }
    ctx.globalAlpha=life;polar(ctx,a.x,a.y,3+(1-life)*13);
    ctx.strokeStyle=event.kind==='shot'?'#ffad62':'#d5faee';ctx.lineWidth=2;ctx.stroke();ctx.globalAlpha=1;
  }
  if(waypoint) {
    const wp=screen(waypoint);
    ctx.fillStyle='#fbd77f';ctx.fillRect(wp.x-2,wp.y-7,4,14);ctx.fillRect(wp.x-7,wp.y-2,14,4);
  }
  const me=screen(player),direction=aim(yaw,0),angle=Math.atan2(direction.x,-direction.z);
  ctx.save();ctx.translate(me.x,me.y);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(5,5);ctx.lineTo(0,2);ctx.lineTo(-5,5);ctx.closePath();
  ctx.fillStyle='#fff8e7';ctx.strokeStyle='#11231d';ctx.lineWidth=2;ctx.stroke();ctx.fill();ctx.restore();
  ctx.font='bold 12px system-ui';ctx.fillStyle='#ffffff';ctx.fillText('N',w-20,18);
  const length=full?200:50;
  ctx.strokeStyle='#f2f4dd';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(9,h-10);ctx.lineTo(9+length*scale,h-10);ctx.stroke();
  ctx.fillText(length+' m',9,h-15);
}

function resize() {
  const r=main.getBoundingClientRect(),ratio=Math.min(devicePixelRatio,1.5);
  const w=Math.max(120,Math.round(r.width*ratio)),h=Math.max(120,Math.round(r.height*ratio));
  if(main.width!==w) main.width=w;
  if(main.height!==h) main.height=h;
}
function zoomBy(factor) {zoom=clamp(zoom*factor,1,5);}
main.addEventListener('wheel',event=>{event.preventDefault();zoomBy(event.deltaY<0?1.16:1/1.16);},{passive:false});
main.addEventListener('pointerdown',event=>{
  if(event.button!==0||!projection) return;
  main.setPointerCapture(event.pointerId);drag={x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,moved:false};
});
main.addEventListener('pointermove',event=>{
  if(!drag) return;
  if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>4) drag.moved=true;
  if(!drag.moved) return;
  const ratio=main.width/main.getBoundingClientRect().width/Math.max(.01,projection.scale);
  cameraX=clamp(cameraX-(event.clientX-drag.x)*ratio,-half,half);
  cameraZ=clamp(cameraZ-(event.clientY-drag.y)*ratio,-half,half);
  drag.x=event.clientX;drag.y=event.clientY;
});
main.addEventListener('pointerup',event=>{
  if(drag&&!drag.moved) {
    const rect=main.getBoundingClientRect(),p=projection;
    const x=p.cx+((event.clientX-rect.left)*main.width/rect.width-p.w/2)/p.scale;
    const z=p.cz+((event.clientY-rect.top)*main.height/rect.height-p.h/2)/p.scale;
    waypoint={x:clamp(x,-half,half),z:clamp(z,-half,half)};
  }
  drag=null;
});
main.addEventListener('pointercancel',()=>{drag=null;});
document.getElementById('map-zoom-in').onclick=()=>zoomBy(1.28);
document.getElementById('map-zoom-out').onclick=()=>zoomBy(1/1.28);
document.getElementById('map-center').onclick=()=>{cameraX=cameraZ=0;zoom=1;};
document.getElementById('map-clear').onclick=()=>{waypoint=null;};
let last=0;
export function drawTacticalMaps(s,p,yaw,ticks,now) {
  if(now-last<32) return;
  last=now;draw(mini,s,p,yaw,ticks,now,false);
  if(overlay.hidden) return;
  resize();draw(main,s,p,yaw,ticks,now,true);
  coords.textContent='X '+Math.round(p.x)+' m   Z '+Math.round(p.z)+' m';
  zoneState.textContent=s.zone?
    (s.zone.radius===0?'DARKNESS HAS CLOSED':s.zone.shrinking?'DARKNESS ADVANCING':'NEXT SHRINK IN '+Math.ceil(s.zone.nextIn)+'s'):
    s.story?'STORY OBJECTIVE':'CO-OP EXTRACTION';
}
export function resetTacticalMap() {waypoint=null;cameraX=cameraZ=0;zoom=1;drag=null;}

