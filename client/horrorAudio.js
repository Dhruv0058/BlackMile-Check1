import {dist} from '/shared/world.js';

export function createHorrorAudio(audio,destination=audio.destination) {
  const output=audio.createGain(),compress=audio.createDynamicsCompressor();
  compress.threshold.value=-17;compress.ratio.value=9;
  output.gain.value=.60;output.connect(compress).connect(destination);
  const wind=audio.createBuffer(1,audio.sampleRate*4,audio.sampleRate);
  const samples=wind.getChannelData(0);
  for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
  let beatAt=0,cueAt=0,event=0,active=false,windSource,windGain,duckUntil=0;
  function spatial(x,z,listener,yaw) {
    return Math.sin(Math.atan2(x-listener.x,listener.z-z)+yaw);
  }
  function voice(hz,length,volume,pan,shape='sine',peak=1,delay=0) {
    const now=audio.currentTime+delay,osc=audio.createOscillator(),amp=audio.createGain(),panner=audio.createStereoPanner();
    osc.type=shape;osc.frequency.setValueAtTime(hz,now);
    osc.frequency.exponentialRampToValueAtTime(hz*peak,now+length*.46);
    osc.frequency.exponentialRampToValueAtTime(hz*.65,now+length);
    amp.gain.setValueAtTime(.001,now);amp.gain.exponentialRampToValueAtTime(volume,now+length*.14);
    amp.gain.exponentialRampToValueAtTime(.001,now+length);panner.pan.value=pan;
    osc.connect(amp).connect(panner).connect(output);osc.start();osc.stop(now+length+.01);
  }
  function start() {
    if(active) return;
    active=true;beatAt=0;cueAt=audio.currentTime+7;event=0;
    windSource=audio.createBufferSource();windSource.buffer=wind;windSource.loop=true;
    const filter=audio.createBiquadFilter();
    filter.type='bandpass';filter.frequency.value=290;filter.Q.value=.61;
    windGain=audio.createGain();windGain.gain.value=.12;
    windSource.connect(filter).connect(windGain).connect(output);windSource.start();
  }
  function stop() {
    if(!active) return;
    active=false;windSource.stop();windSource.disconnect();
  }
  function update(listener,yaw,danger,night) {
    if(audio.state!=='running') return;
    start();
    const time=audio.currentTime;
    const windLevel=.085+.055*Math.sin(time*.58)+night*.10;
    windGain.gain.setTargetAtTime(windLevel*(time<duckUntil?.28:1),time,.12);
    if(danger>.28&&time>=beatAt) {
      const pace=1.23-danger*.76,volume=.072+danger*.124;
      voice(61,.18,volume,0);voice(57,.16,volume*.46,0,'sine',.85,.14);
      beatAt=time+pace;
    }
    if(time<cueAt) return;
    const angle=Math.random()*Math.PI*2,range=35+Math.random()*72;
    const pan=spatial(listener.x+Math.cos(angle)*range,listener.z+Math.sin(angle)*range,listener,yaw);
    const amplitude=.17/(1+range*.018);
    if(event%3===0) {
      voice(390,1.35,amplitude,pan,'triangle',1.65);
    } else if(event%3===1) {
      voice(176,2.35,amplitude*.81,pan,'sine',1.44);
    } else {
      for(const hz of [118,163,237]) voice(hz,.78,amplitude*.38,pan,'sawtooth',1.19);
    }
    event++;cueAt=time+8+Math.random()*8;
  }
  function bear(source,listener,yaw,own) {
    const d=dist(source,listener);
    if(d>40) return;
    const pan=spatial(source.x,source.z,listener,yaw),level=(own?.45:.27)/(1+d*.032);
    for(const [hz,length,volume] of [[49,.91,1],[87,.64,.53],[147,.46,.36]])
      voice(hz,length,level*volume,pan,'sawtooth',1.24);
  }
  return {update,stop,bear,duck(){duckUntil=audio.currentTime+.5;}};
}


