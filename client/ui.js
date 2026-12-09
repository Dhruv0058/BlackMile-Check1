import {creek,dist,loot,points} from '/shared/world.js';
import {MEDICINE} from '/shared/survival.js';

export const by=id=>document.getElementById(id);
const slots=by('slots');
const slotNodes=Array.from({length:5},(_,i)=>{
  const el=document.createElement('div');el.className='slot';
  const key=document.createElement('b');key.textContent=i+1;el.append(key);
  const label=document.createElement('span');el.append(label);slots.append(el);return {el,label};
});
const medNodes=Object.entries(MEDICINE).map(([id,medical],index)=>{
  const el=document.createElement('div');el.className='med-item';
  const icon=document.createElement('span');icon.textContent=['▤','✚','◈'][index];icon.setAttribute('aria-hidden','true');
  const label=document.createElement('span'),count=document.createElement('b'),key=document.createElement('kbd');
  label.textContent=medical.label;key.textContent=medical.key;
  el.append(icon,label,count,key);by('medical').append(el);return {id,el,count};
});
const format=t=>[Math.floor(Math.ceil(t)/60),Math.ceil(t)%60].map(n=>String(n).padStart(2,'0')).join(':');
export function guideStep(s,touch) {
  if(s.extraction) return 'Hold within 22 m of Central Dispatch until the timer reaches zero. One standing operator secures extraction.';
  if(s.relays.every(Boolean)) return 'All relays are online. Return to Central Dispatch and defend it. Extraction begins with one minute left.';
  const pending=points.slice(1).filter((_,i)=>!s.relays[i]);
  const time=s.elapsed<120?'Night begins at 06:00 remaining.':'It is dark. Use the flashlight and watch your teammates.';
  return (touch?'Open Map':'Press M')+' to find '+pending.map(p=>p.name).join(', ')+'. '+
    (touch?'Tap Interact':'Press E')+' at each relay. '+time;
}
const sector=(source,p,yaw)=>Math.round((((Math.atan2(-(source.x-p.x),-(source.z-p.z))-yaw)*-180/Math.PI)%360+360)%360/45)%8;
const compass=['↑','↗','→','↘','↓','↙','←','↖'];
export function renderHud(s,p,yaw,ticks,notice,castRemaining) {
  const coOp=s.mode==='coop',m=s.self,completed=s.relays.filter(Boolean).length;
  by('clock').textContent=format(s.remaining);
  by('clock').classList.toggle('urgent',s.remaining<=60);
  by('clock').classList.toggle('extracting',!!s.extraction);
  const degrees=((360-yaw*180/Math.PI)%360+360)%360;
  by('heading').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(degrees/45)%8]+'  '+String(Math.round(degrees)%360).padStart(3,'0')+'°';
  const threat=ticks.at(-1),arc=by('threat-arc');arc.hidden=!threat;
  if(threat)arc.style.transform='translate(-50%,-50%) rotate('+sector(threat,p,yaw)*45+'deg)';
  by('phase').textContent={golden:'GOLDEN HOUR',blackout:'BLACKOUT',extraction:'EXTRACTION',collapse:'FINAL CIRCLE',ended:'MATCH COMPLETE'}[s.phase];
  by('relays').textContent=s.story?'OBJECTIVES '+s.story.step+' / 3':coOp?'POWER RELAYS '+completed+' / 3':
    s.zone.radius===0?'DARKNESS HAS CLOSED':s.zone.shrinking?'DARKNESS ADVANCING':'NEXT SHRINK · '+Math.ceil(s.zone.nextIn)+'s';
  by('objective').textContent=coOp?(s.extraction?'Hold the Central Dispatch perimeter':completed===3?'Return to Central Dispatch':'Activate the three power relays'):
    m.outside?'Get inside the safe zone':'Be the last survivor';
  by('squad').textContent=coOp?'SQUAD '+s.alive+' / '+s.lobbyCount+' UP':s.alive+' SURVIVORS';
  if(s.story) {
    const goal=s.story.goal;
    by('phase').textContent='STORY · CHAPTER '+(s.story.index+1);
    by('squad').textContent='SOLO';
    by('objective').textContent=goal?goal.label+' · '+Math.round(dist(p,goal))+' m'+(s.story.alternate?' · Or use east service override ('+Math.round(dist(p,s.story.alternate))+' m)':''):'Mission complete';
  }
  by('health').value=m.hp;by('stamina').value=m.stamina;by('boost').value=m.boost;
  by('boost-value').textContent=m.boost>0?Math.ceil(m.boost)+'% · ACTIVE':'0%';
  slotNodes[0].el.style.setProperty('--rounds',Math.max(0,Math.min(100,m.magazine/12*100))+'%');
  by('cast').style.setProperty('--cast',m.cast?(1-castRemaining/m.cast.duration)*360+'deg':'0deg');
  [p.reloading!=null?'Reloading…':m.pistol+' · '+m.magazine+' / '+m.ammo,['Light off','White beam','Red filter'][p.beam],
    m.tool?m.tool+' · '+m.charges:'Tool slot empty',
    MEDICINE[m.selectedMed].label+' · '+m.medicine[m.selectedMed], 'Combat Knife'
  ].forEach((label,i)=>{slotNodes[i].label.textContent=label;slotNodes[i].el.classList.toggle('selected',m.slot===i+1);});
  medNodes.forEach(({id,count,el})=>{
    count.textContent=m.medicine[id];el.classList.toggle('depleted',m.medicine[id]===0);
  });
  by('cast').hidden=!m.cast;
  if(m.cast) {
    by('cast-name').textContent=MEDICINE[m.cast.kind].label+' · '+castRemaining.toFixed(1)+'s';
    by('cast-progress').value=1-castRemaining/m.cast.duration;
  }
  const down=coOp&&s.players.find(q=>q.status==='down'&&q.id!==p.id&&dist(q,p)<2.7);
  const relay=coOp&&points.find((q,i)=>i>0&&!s.relays[i-1]&&dist(q,p)<4);
  const item=loot.filter(q=>!s.taken.includes(q.id)&&dist(q,p)<3).sort((a,b)=>dist(a,p)-dist(b,p))[0];
  const input=matchMedia('(pointer: coarse)').matches?'Interact':'E';
  by('prompt').textContent=p.status==='down'?'BLEEDOUT '+Math.ceil(m.bleed)+'s · REVIVE '+m.revive.toFixed(1)+' / 5s':
    p.status==='lost'?'Eliminated · view the tactical map':down?'Hold '+input+' to revive Operator '+down.index:
      relay?input+' · Activate '+relay.name:item?input+' · Pick up '+item.kind:'';
  by('vitals').classList.toggle('wounded',m.wound>0);
  const goal=s.story?.goal;
  if(goal&&dist(p,goal)<=(goal.seconds?5:3.5))
    by('prompt').textContent=goal.seconds?'Hold position · '+Math.ceil(goal.seconds-s.story.hold)+'s':input+' · '+goal.label;
  by('hp').textContent=Math.ceil(m.hp)+(m.wound>0?' · BLEEDING':creek(p)?' · IN CREEK':'');
  by('notice').textContent=notice;
  by('scan').textContent=m.scan?'THERMAL SWEEP  '+s.enemies.filter(e=>e.state!=='dead'&&dist(e,p)<110).map(e=>compass[sector(e,p,yaw)]+' '+Math.round(dist(e,p))+'m').join('   '):'';
  by('bearing').textContent=ticks.slice(-4).map(e=>compass[sector(e,p,yaw)]+' '+({step:'STEP',shot:'SHOT',alarm:'WIRE',radio:'RADIO',scare:'HOLLOW','bear-scare':'APEX'}[e.kind])).join('   ');
}


