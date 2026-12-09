import R from './rapier.js';
import {Chamber,FixedClock,STEP} from './physics.js';
import {makeView} from './render.js';

const by=id=>document.getElementById(id);
async function start() {
  await R.init();
  const view=makeView(by('stage')),clock=new FixedClock();
  let sim=new Chamber(R,view.impact),last=performance.now(),displayed='';
  const quality=by('quality'),angle=by('angle'),power=by('power');
  quality.value=matchMedia('(pointer:coarse)').matches?'Medium':'High';
  quality.onchange=()=>view.setQuality(quality.value);quality.onchange();
  function aim() {
    by('degrees').textContent=angle.value+'°';by('speed').textContent=power.value+' m/s';
  }
  angle.oninput=power.oninput=aim;
  function reset() {
    sim.dispose();view.clear();sim=new Chamber(R,view.impact);
    clock.carry=0;displayed='';update();
  }
  function update() {
    if(displayed===sim.status)return;
    displayed=sim.status;
    const result={won:['Core received','Chamber cleared in '+sim.attempt+' of 3 launches.'],
      lost:['Receiver offline','Three cores missed. Restart to reset the gate.'],
      retry:['Core missed','The gate stays damaged for your next launch.']}[sim.status];
    by('result').hidden=!result;
    if(result){by('headline').textContent=result[0];by('summary').textContent=result[1];}
    by('launch').disabled=sim.status==='rolling';
    by('launch').textContent=sim.status==='retry'?'Load next core':sim.status==='won'||sim.status==='lost'?'Play again':'Launch core';
    by('attempt').textContent='CORE '+Math.min(3,sim.attempt+(sim.status==='ready'?1:0))+' / 3';
  }
  function act() {
    if(sim.status==='ready')sim.launch(+angle.value,+power.value);
    else if(sim.status==='retry')sim.rearm();
    else if(sim.status!=='rolling')reset();
    update();
  }
  by('launch').onclick=act;by('reset').onclick=reset;by('reset').disabled=false;update();
  addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.tagName==='SELECT')return;
    if(e.code==='Space'&&!['BUTTON','A'].includes(e.target.tagName)){e.preventDefault();if(!e.repeat)act();}
    else if(e.code==='KeyR'&&!e.repeat)reset();
    else if(['KeyA','KeyD','KeyW','KeyS'].includes(e.code)){
      const field=['KeyA','KeyD'].includes(e.code)?angle:power;
      field.value=Number(field.value)+(['KeyD','KeyW'].includes(e.code)?1:-1);aim();
    }
  });
  document.addEventListener('visibilitychange',()=>{clock.carry=0;last=performance.now();});
  function frame(now) {
    const dt=Math.max(0,Math.min(.1,(now-last)/1000));last=now;
    if(!document.hidden) {
      const alpha=clock.advance(dt,()=>{sim.step();view.effects(STEP);});
      update();view.draw(sim,sim.status==='rolling'?alpha:1,dt,+angle.value,+power.value);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
start().catch(error=>{
  console.error(error);by('headline').textContent='The chamber could not start';
  by('summary').textContent='Check WebGL 2 and WebAssembly support, then refresh.';
});
