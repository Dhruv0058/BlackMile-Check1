import {createScene} from './scene.js';
import {by,renderHud,guideStep} from './ui.js';
import {dist,points} from '/shared/world.js';
import {MODES} from '/shared/survival.js';
import {chapters,readRanks} from '/shared/campaign.js';
import {drawTacticalMaps,resetTacticalMap} from './tacticalMap.js';
import {createHorrorAudio} from './horrorAudio.js';
import {MIN_PLAYERS,MAX_PLAYERS,normalizeRoomCode,validRoomCode} from '/shared/lobby.js';
const socket=window.io(window.__BLACKOUT_SERVER_URL__||location.origin,{reconnectionDelay:650,reconnectionDelayMax:5000});
function connectionStatus(){
  const badge=by('connection');
  if(!socket.connected){badge.textContent='Reconnecting to relay…';return;}
  const start=performance.now();
  socket.timeout(3500).emit('latency-probe',(err)=>{
    if(socket.connected) badge.textContent=err?'Relay delayed':'Connected · '+Math.round(performance.now()-start)+' ms';
  });
}
socket.on('connect',connectionStatus);socket.on('disconnect',connectionStatus);
setInterval(()=>{if(!document.hidden&&!by('overlay').hidden) connectionStatus();},8000);
const view=by('view'),ui=by('overlay'),launch=by('launch'),status=by('status');
const scene=createScene(view);
const keys=new Set();
let touchMove={x:0,z:0},touchSprint=false,touchRevive=false;
const touchMode=matchMedia('(pointer: coarse)');
let lastThunder=null,touchCrouch=false,focus=false,injuryFilter;
let state,me,yaw=0,pitch=-.035,recoil=0,scareUntil=0,frameAt=performance.now(),notice='',noticeUntil=0,ticks=[],started=false;
let freeLook=false,dragging=false,requested=false,mouseX=0,mouseY=0;
const inPlay=()=>freeLook||document.pointerLockElement===view;
let local={x:34,z:41,status:'up'};
yaw=.93;
const audioState={next:0};
let audio,horror,master,noiseBuffer,snapshotAt=0,mapOpen=false,resumeAfterMap=false,lastLobbyFrame=0;
let guideVisible=true,lastHudAt=0,lastRenderAt=0;
by('hide-guide').onclick=()=>{guideVisible=false;overlay();};
by('show-guide').onclick=()=>{guideVisible=!guideVisible;overlay();};
const volume=by('volume'),sensitivity=by('sensitivity');
for(const control of [volume,sensitivity]) {
  const key='blackout-'+control.id;
  try {const saved=localStorage.getItem(key);if(saved!==null) control.value=saved;} catch {}
  control.oninput=()=>{
    if(master) master.gain.value=Number(volume.value)/100;
    try {localStorage.setItem(key,control.value);} catch {}
  };
}
addEventListener('blackout-touch',({detail:d})=>{
  if(d.type==='move') touchMove={x:d.x,z:d.z};
  if(d.type==='hold') {
    if(d.action==='sprint') touchSprint=d.pressed;
    if(d.action==='interact') touchRevive=d.pressed;
  }
  if(d.type!=='action') return;
  if(d.action==='crouch') touchCrouch=!touchCrouch;
  else if(d.action==='map') openMap();
  else if(d.action==='pause') {releaseInput();freeLook=false;overlay();}
  else if(d.action==='equipment'&&state?.self) action(state.self.slot%5+1);
  else action(d.action);
});
const sample=()=>audio&&audio.state==='running';
function noise(duration,gain,frequency,pan=0,delay=0,type='lowpass') {
  if(!sample()) return;
  const source=audio.createBufferSource(),time=audio.currentTime+delay;
  source.buffer=noiseBuffer;
  const filter=audio.createBiquadFilter();filter.type=type;filter.frequency.value=frequency;
  const amplitude=audio.createGain();
  amplitude.gain.setValueAtTime(gain,time);
  amplitude.gain.linearRampToValueAtTime(0,time+duration);
  const position=audio.createStereoPanner();position.pan.value=pan;
  source.connect(filter).connect(amplitude).connect(position).connect(master);
  source.start(time,Math.random()*.6,duration);
}
function tone(hz,to,length,volume,pan=0,type='sine') {
  if(!sample()) return;
  const o=audio.createOscillator(),g=audio.createGain(),p=audio.createStereoPanner(),t=audio.currentTime;
  o.type=type;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(to,t+length);
  g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.001,t+length);
  p.pan.value=pan;o.connect(g).connect(p).connect(master);o.start();o.stop(t+length);
}
function enableAudio() {
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio) return;
  if(!audio) {
    audio=new Audio();
    master=audio.createGain();master.gain.value=Number(volume.value)/100;
    injuryFilter=audio.createBiquadFilter();injuryFilter.type='lowpass';injuryFilter.frequency.value=18000;
    const limiter=audio.createDynamicsCompressor();
    master.connect(injuryFilter).connect(limiter).connect(audio.destination);
    const reverb=audio.createConvolver(),wet=audio.createGain(),length=Math.floor(audio.sampleRate*.72);
    const impulse=audio.createBuffer(2,length,audio.sampleRate);
    for(let ch=0;ch<2;ch++){const data=impulse.getChannelData(ch);
      for(let i=0;i<length;i++) data[i]=(Math.random()*2-1)*Math.pow(1-i/length,3);}
    reverb.buffer=impulse;wet.gain.value=.13;
    master.connect(reverb).connect(wet).connect(injuryFilter);
    noiseBuffer=audio.createBuffer(1,audio.sampleRate*3,audio.sampleRate);
    const samples=noiseBuffer.getChannelData(0);
    for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
    horror=createHorrorAudio(audio,master);
  }
  void audio.resume().catch(()=>{});
}
function unlock() {
  enableAudio();
  if(touchMode.matches) {freeLook=true;overlay();return;}
  requested=true;
  const fallback=()=>{
    if(!requested||mapOpen||document.pointerLockElement===view) return;
    freeLook=true;
    overlay();
  };
  try {view.requestPointerLock()?.catch(fallback);} catch {fallback();}
  setTimeout(fallback,350);
}
function show(text,ms=2200) {notice=text;noticeUntil=performance.now()+ms;}
let screen='home',roomCode='',pending=false,menuError='';
const invitedCode=normalizeRoomCode(new URLSearchParams(location.search).get('room'));
let rosterKey='';
let overviewKey='';
const hostButton=by('host-game'),joinButton=by('join-game'),leaveButton=by('leave'),codeInput=by('join-code');
let ranks=readRanks(null),savedResult='',sentPause=null;
try {ranks=readRanks(localStorage.getItem('blackout-story-v1'));} catch {}
const chapterSelect=by('chapter');
function chooseChapter(index) {
  chapterSelect.replaceChildren(...chapters.map((chapter,i)=>{
    const option=new Option((i+1)+'. '+chapter.title+(ranks[i]?' · '+ranks[i]+'/3 stars':''),String(i));
    option.disabled=i>0&&!ranks[i-1];return option;
  }));
  chapterSelect.value=String(index);
  by('chapter-place').textContent=chapters[index].region;
  by('chapter-intro').textContent=chapters[index].intro;
}
chapterSelect.onchange=()=>{chooseChapter(Number(chapterSelect.value));overlay();};
by('mode').onchange=overlay;
for(const tab of document.querySelectorAll('[data-mode]')) tab.onclick=()=>{
  by('mode').value=tab.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===tab)));
  overlay();
};
const updateRecord=()=>by('record').textContent='v1.0 · '+ranks.reduce((sum,n)=>sum+n,0)+'/9 ★';
updateRecord();
document.addEventListener('pointerover',e=>{if(e.target.closest('button,summary,a')&&!e.target.contains(e.relatedTarget)) noise(.026,.017,2400);});
document.addEventListener('click',e=>{if(e.target.closest('button,summary,a')) noise(.035,.028,1500);});
by('story-mode').onclick=()=>{
  const next=ranks.findIndex(n=>!n);
  chooseChapter(next<0?0:next);screen='story';menuError='';overlay();
};
by('story-back').onclick=()=>{screen='home';overlay();};
by('begin-chapter').onclick=()=>{enableAudio();request('story-start',[Number(chapterSelect.value)],enterRoom);};
if(validRoomCode(invitedCode)) {screen='join';codeInput.value=invitedCode;}
function overlay() {
  const phase=state?.phase;
  const waiting=!!roomCode&&(!phase||phase==='lobby');
  const live=!!phase&&phase!=='lobby'&&phase!=='ended';
  const chapterIndex=state?.story?.index??Number(chapterSelect.value);
  const overviewMode=screen==='story'||state?.story?'story':state?.mode??by('mode').value;
  const key=overviewMode+chapterIndex;
  if(key!==overviewKey) {
    overviewKey=key;
    const overview=document.querySelector('.operation'),level=chapters[chapterIndex];
    const story=overviewMode==='story',survival=overviewMode==='survival';
    overview.querySelector('.eyebrow').textContent=story?'SOLO CAMPAIGN':survival?'LAST SURVIVOR':'CO-OP EXTRACTION';
    overview.querySelector('h2').textContent=story?level.title:survival?'Final circle':'Central Dispatch';
    overview.querySelector('p').textContent=story?level.intro:survival?'Keep ahead of the darkness and outlast the other operators.':'Restore three relays. Make it back before the dark closes in.';
    overview.querySelector('.operation-detail').textContent=story?'1 OPERATOR · 3 CHAPTERS':survival?'2–5 OPERATORS':'2–5 OPERATORS · 08:00 MATCH';
  }
  by('chapters').hidden=!!roomCode||screen!=='story';
  by('begin-chapter').disabled=pending||!socket.connected;
  if(state?.story&&live) {
    const paused=!inPlay()||mapOpen||document.hidden;
    if(sentPause!==paused) {sentPause=paused;socket.emit('story-pause',paused);}
  }
  const coop=live&&state.mode==='coop';
  const leader=state?.host===socket.id;
  const count=state?.players.length??0;
  ui.hidden=mapOpen||live&&inPlay();
  by('touch-controls').hidden=!touchMode.matches||!live||!inPlay()||mapOpen;
  by('field-guide').hidden=!coop||!guideVisible||!inPlay()||mapOpen;
  by('show-guide').hidden=!coop;
  by('show-guide').textContent=guideVisible?'Hide co-op guide':'Show co-op guide';
  by('mode-picker').hidden=!!roomCode||screen!=='home';
  by('lobby-mode').textContent=MODES[state?.mode]??'';
  status.classList.toggle('win',phase==='ended'&&state.winner===socket.id);
  ui.classList.toggle('in-match',!!phase&&phase!=='lobby');
  by('entry').hidden=!!roomCode||screen!=='home';
  by('join-form').hidden=!!roomCode||screen!=='join';
  by('lobby').hidden=!waiting;
  by('room-actions').hidden=!roomCode;
  hostButton.disabled=pending||!socket.connected;
  by('show-join').disabled=pending;
  joinButton.disabled=pending||!socket.connected;
  codeInput.readOnly=pending;
  leaveButton.disabled=pending;
  launch.disabled=pending;
  launch.hidden=!(waiting&&leader&&count>=MIN_PLAYERS)&&!live;
  launch.textContent=waiting?'Start Match':'Enter the Mile';
  leaveButton.textContent=state?.story?'Level select':phase==='ended'?'Main Menu':'Leave Room';
  if(state?.story&&live) launch.textContent=state.elapsed>0?'Resume chapter':'Enter chapter';
  by('room-code').value=roomCode;
  by('menu-error').hidden=!menuError;
  if(by('menu-error').textContent!==menuError) by('menu-error').textContent=menuError;
  let message='Host a room or join with a code.';
  if(!socket.connected) message='Connecting to the game server…';
  else if(waiting) {
    message=count+' / '+MAX_PLAYERS+' players · '+(count<MIN_PLAYERS?'Waiting for a second player.':leader?'Your squad can start.':'Waiting for the host to start.');
    const key=JSON.stringify(state?.players.map(p=>[p.id,p.index,state.host===p.id])??[]);
    if(key!==rosterKey) {
      rosterKey=key;
      by('roster').replaceChildren(...(state?.players??[]).map(p=>{
        const row=document.createElement('li'),name=document.createElement('span'),role=document.createElement('small');
        name.textContent='Operator '+String(p.index).padStart(2,'0')+(p.id===socket.id?' (you)':'');
        role.textContent=state.host===p.id?'HOST':'JOINED';
        row.append(name,role);return row;
      }));
    }
  } else if(phase==='ended') {
    if(document.pointerLockElement===view) document.exitPointerLock();
    message=state.mode==='survival'?(state.winner===socket.id?'VICTORY · LAST SURVIVOR':state.winner?'ELIMINATED · Another operator survived.':'NO SURVIVORS'):
      state.won?'Extraction confirmed. Your squad held the lodge.':'Extraction failed. The mile went dark.';
    if(state.story) {
      const {index,stars,step}=state.story;
      const level=chapters[index];
      message=state.won?(state.story.outcome??level.outro)+'  '+stars+'/3 stars · '+Math.ceil(state.elapsed)+'s':
        'Signal lost · '+step+'/'+level.objectives.length+' objectives completed. Retry from level select.';
    }
  } else if(live) message=state.story?chapters[state.story.index].intro:'Match in progress. Enter to take control.';
  else if(screen==='story') message='One star for finishing, one for speed, one for finishing with at least 65 health.';
  else if(screen==='join') message='Enter the code shared by your host.';
  if(status.textContent!==message) status.textContent=message;
}
function resetSession() {
  savedResult='';sentPause=null;
  roomCode='';state=me=undefined;started=false;pending=false;screen='home';guideVisible=true;
  recoil=scareUntil=noticeUntil=0;ticks=[];releaseInput();
  freeLook=requested=dragging=false;
  if(document.pointerLockElement===view) document.exitPointerLock();
  by('hud').hidden=true;
  by('map-overlay').hidden=true;mapOpen=resumeAfterMap=false;resetTacticalMap();horror?.stop();
  by('danger-vignette').className='';
  by('blackout-fx').className='';
  local={x:34,z:41,status:'up'};
  yaw=.93;pitch=-.035;
}
function request(event,args,success) {
  if(pending||!socket.connected) return;
  pending=true;menuError='';overlay();
  socket.timeout(3500).emit(event,...args,(error,result)=>{
    pending=false;
    if(error) menuError='The server did not respond. Try again.';
    else if(result?.error) menuError=result.error;
    else if(result?.ok) success(result);
    if(event==='start'&&menuError) {
      requested=freeLook=false;
      if(document.pointerLockElement===view) document.exitPointerLock();
    }
    overlay();
  });
}
function enterRoom(result) {roomCode=result.code;}
hostButton.onclick=()=>{enableAudio();request('host-game',[by('mode').value],enterRoom);};
by('show-join').onclick=()=>{screen='join';menuError='';overlay();codeInput.focus();};
by('back').onclick=()=>{screen='home';menuError='';overlay();hostButton.focus();};
codeInput.oninput=()=>{codeInput.value=codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g,'');};
by('join-form').onsubmit=event=>{
  event.preventDefault();
  const code=normalizeRoomCode(codeInput.value);
  if(!validRoomCode(code)) {menuError='Enter a valid six-character room code.';overlay();return;}
  enableAudio();request('join-game',[code],enterRoom);
};
by('copy-room').onclick=async()=>{
  const button=by('copy-room');
  try {
    if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(roomCode);
    else {
      // LAN HTTP pages can lack the async clipboard API.
      const selection=window.getSelection(),range=document.createRange();
      range.selectNodeContents(by('room-code'));
      selection.removeAllRanges();selection.addRange(range);
      const copied=document.execCommand('copy');
      if(copied) selection.removeAllRanges();
      button.textContent=copied?'Copied':'Code selected';
    }
    if(button.textContent!=='Code selected') button.textContent='Copied';
  } catch {button.textContent='Select the code';}
  setTimeout(()=>{button.textContent='Copy code';},1700);
};
by('copy-invite').onclick=async()=>{
  const link=new URL(location.origin);
  link.searchParams.set('room',roomCode);
  const button=by('copy-invite');
  try {
    await navigator.clipboard.writeText(link.href);
    button.textContent='Invite link copied to clipboard';
    setTimeout(()=>{button.textContent='Copy invite';},1700);
  } catch {
    const field=by('invite-url');
    field.hidden=false;field.value=link.href;field.select();
  }
};
launch.onclick=()=>{
  if(state?.phase==='lobby') {
    if(state.host!==socket.id||state.players.length<MIN_PLAYERS) return;
    request('start',[],()=>{});
    // Pointer lock and audio must be requested within this click.
    unlock();
  } else unlock();
};
leaveButton.onclick=()=>{
  const story=state?.story,next=story?Math.min(chapters.length-1,story.index+(state.won?1:0)):0;
  request('leave-game',[],()=>{resetSession();if(story){screen='story';chooseChapter(next);}overlay();});
};
document.addEventListener('pointerlockchange',()=>{
  releaseInput();
  if(document.pointerLockElement===view){freeLook=false;requested=false;}
  overlay();
});
function releaseInput() {
  keys.clear();focus=touchCrouch=false;touchMove={x:0,z:0};touchSprint=touchRevive=dragging=false;
}
addEventListener('blur',releaseInput);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) {
    releaseInput();requested=freeLook=false;
    if(document.pointerLockElement===view) document.exitPointerLock();
  }
  overlay();
});
socket.on('connect',()=>{menuError='';overlay();});
socket.on('connect_error',()=>{menuError='Could not reach the game server. Retrying…';overlay();});
socket.on('disconnect',()=>{
  resetSession();menuError='Connection lost. You can host or join again once reconnected.';overlay();
});
socket.on('snapshot',value=>{
  if(value.code!==roomCode) return;
  if(injuryFilter) injuryFilter.frequency.setTargetAtTime(value.self.hp<30?1150:18000,audio.currentTime,.15);
  state=value;snapshotAt=performance.now();me=value.players.find(p=>p.id===socket.id);
  if(!me) return;
  if(value.story&&value.won&&savedResult!==roomCode) {
    savedResult=roomCode;
    const {index,stars}=value.story;
    ranks[index]=Math.max(ranks[index],stars);updateRecord();
    try {localStorage.setItem('blackout-story-v1',JSON.stringify(ranks));} catch {}
  }
  if(!started&&value.phase!=='lobby') {
    started=true;yaw=me.yaw;pitch=me.pitch;local={...me};
  }
  if(value.phase==='ended'&&mapOpen) closeMap(false);
  by('hud').hidden=value.phase==='lobby';
  overlay();
});
const graphics=by('graphics');
graphics.value=touchMode.matches?'balanced':'high';
try {const saved=localStorage.getItem('blackout-graphics');if(['ultra','high','medium','balanced'].includes(saved)) graphics.value=saved;} catch {}
graphics.onchange=()=>{
  scene.setQuality(graphics.value);
  try {localStorage.setItem('blackout-graphics',graphics.value);} catch {}
};
scene.setQuality(graphics.value);
overlay();
function closeMap(restore=true) {
  if(!mapOpen) return;
  mapOpen=false;by('map-overlay').hidden=true;
  if(restore&&resumeAfterMap) {freeLook=true;unlock();}
  resumeAfterMap=false;overlay();
}
function openMap() {
  resumeAfterMap=inPlay();mapOpen=true;
  releaseInput();requested=freeLook=dragging=false;
  if(document.pointerLockElement===view) document.exitPointerLock();
  by('map-overlay').hidden=false;by('map-close').focus();overlay();
}
by('map-close').onclick=()=>closeMap();
function action(value) {
  if(started&&!mapOpen&&inPlay()&&socket.connected) socket.emit('action',value);
}
const perspective=by('perspective');
try{const saved=localStorage.getItem('blackout-camera');if(['first','third'].includes(saved)) perspective.value=saved;}catch{}
perspective.onchange=()=>{try{localStorage.setItem('blackout-camera',perspective.value);}catch{}};
addEventListener('keydown',e=>{
  if(e.code==='F5'&&started&&inPlay()&&!mapOpen){
    e.preventDefault();
    if(!e.repeat){perspective.value=perspective.value==='first'?'third':'first';perspective.onchange();}
    return;
  }
  if(e.code==='KeyM'&&!e.repeat&&started&&state?.phase!=='ended') {e.preventDefault();if(mapOpen)closeMap();else openMap();return;}
  if(e.code==='Escape'&&mapOpen) {e.preventDefault();closeMap();return;}
  if(mapOpen||!inPlay()) return;
  if(e.code.startsWith('Arrow'))e.preventDefault();
  if(e.code==='Space') e.preventDefault();
  if(e.code==='Escape'&&freeLook){freeLook=false;requested=false;keys.clear();overlay();return;}
  keys.add(e.code);
  if(e.repeat) return;
  if(e.code==='Space') action('jump');
  if(e.code==='KeyR') action('reload');
  if(/^Digit[1-5]$/.test(e.code)) action(+e.code.at(-1));
  if(e.code==='KeyE') action('interact');
  if(e.code==='KeyF') action('filter');
  if(e.code==='KeyQ') action('supply');
  if(e.code==='KeyV') action('knife');
  if(e.code==='KeyG') action('flare');
  if(e.code==='KeyB') action('med:bandage');
  if(e.code==='KeyH') action('med:firstAid');
  if(e.code==='KeyJ') action('med:adrenaline');
});
addEventListener('keyup',e=>keys.delete(e.code));
view.addEventListener('contextmenu',e=>e.preventDefault());
let lookPointer;
view.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'&&inPlay()&&!mapOpen&&lookPointer==null) {
    lookPointer=e.pointerId;
    mouseX=e.clientX;mouseY=e.clientY;
    view.setPointerCapture(e.pointerId);
  } else if(e.pointerType==='mouse'&&e.button===0) action('use');
  else if(e.button===2&&document.pointerLockElement===view) focus=true;
  else if(e.pointerType==='mouse'&&e.button===2&&freeLook) {dragging=true;mouseX=e.clientX;mouseY=e.clientY;}
});
view.addEventListener('lostpointercapture',e=>{if(e.pointerId===lookPointer) lookPointer=null;});
addEventListener('mouseup',e=>{dragging=false;if(e.button===2) focus=false;});
addEventListener('pointermove',e=>{
  if(mapOpen||!inPlay()) return;
  const locked=document.pointerLockElement===view;
  if(!locked&&!(e.pointerType==='mouse'&&dragging)&&e.pointerId!==lookPointer) return;
  const dx=locked?e.movementX:e.clientX-mouseX,dy=locked?e.movementY:e.clientY-mouseY;
  mouseX=e.clientX;mouseY=e.clientY;
  const scale=(e.pointerType==='touch'?.004:.0022)*Number(sensitivity.value)/100;
  yaw=(yaw-dx*scale)%(Math.PI*2);
  pitch=Math.max(-1.5,Math.min(1.5,pitch-dy*scale));
});
setInterval(()=>{
  if(!started||!socket.connected||state?.phase==='ended'||state?.story?.paused) return;
  socket.volatile.emit('input',{yaw,pitch,x:touchMove.x||(+keys.has('KeyD')-keys.has('KeyA')),z:touchMove.z||(+keys.has('KeyS')-keys.has('KeyW')),
    crouch:touchCrouch||keys.has('KeyC'),sprint:touchSprint||keys.has('ShiftLeft')||keys.has('ShiftRight'),revive:touchRevive||keys.has('KeyE')});
},25);
socket.on('cue',e=>{
  if(!me) return;
  const distance=e.x===undefined?0:dist(me,e);
  const panning=Math.sin(Math.atan2(e.x-me.x,me.z-e.z)+yaw);
  const pan=Number.isFinite(panning)?panning:0;
  const own=e.id===me.id;
  if(['step','shot','alarm','radio','scare','bear-scare'].includes(e.kind)&&!own&&(!e.radius||distance<e.radius)) ticks.push({...e,until:performance.now()+1400});
  if(e.kind==='step'||e.kind==='land') {
    const landed=e.kind==='land';
    const intensity=(landed?1.7:e.pace==='sprint'?1.25:e.pace==='crouch'?.53:1)/(1+distance*.065);
    const surface=e.surface??'grass';
    const texture={grass:[860,.12],wood:[440,.09],concrete:[1780,.08],gravel:[2280,.14],water:[3080,.18]}[surface];
    noise(texture[1],.073*intensity,texture[0],pan,0,surface==='gravel'?'bandpass':'lowpass');
    if(landed||surface==='wood') tone(landed?105:182,51,.13,.061*intensity,pan);
  }
  if(e.kind==='reload-start'||e.kind==='reload-finish') {
    const level=.11/(1+distance*.23);
    noise(.045,level,2650,pan,0,'bandpass');
    noise(.064,level*.76,3840,pan,.11,'bandpass');
  }
  if(e.kind==='shot') {
    scene.shot(e);
    const level=(e.quiet?.14:.39)/(1+distance*.04);
    noise(.095,level,e.quiet?980:3700,pan);
    tone(141,47,.14,level*.33,pan);
    noise(.48,level*.17,830,pan,.11);
    noise(.075,level*.24,4350,pan,.19,'bandpass');
    if(own||distance<18) horror?.duck();
    if(own) recoil=.047*(1-(state?.self.boost??0)*.0038);
  }
  if(e.kind==='scare'&&distance<32) {
    noise(.39,.36/(1+distance*.09),4300,pan);tone(147,54,.34,.19,pan,'sawtooth');
    if(own) ticks.push({...e,until:performance.now()+1200});
    if(own) {scareUntil=performance.now()+250;show('HOLLOW');}
  }
  if(e.kind==='deer-scare'&&own){noise(.26,.32,1350);scareUntil=performance.now()+210;show('Startled deer',850);}
  if(e.kind==='bear-scare'&&distance<40) {
    if(own) ticks.push({...e,until:performance.now()+1400});
    horror?.bear(e,me,yaw,own);
    if(own) {scareUntil=performance.now()+460;show('APEX STALKER',1700);}
  }
  if(e.kind==='radio') {
    show('RADIO · '+['“Over here… by the door.”','“I found the relay… come in.”','“I’m outside… follow my voice.”'][e.line]);
    noise(.85,.20,1900,pan);
    // Device speech voices vary. Static and captions carry the cue on silent devices.
    if(sample()&&'speechSynthesis' in window) {
      const voice=new SpeechSynthesisUtterance(['Over here, by the door','I found the relay, come in','I am outside, follow my voice'][e.line]);
      const available=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith('en'));
      if(available) {voice.voice=available;voice.pitch=.55;voice.rate=.85;voice.volume=.36;speechSynthesis.speak(voice);}
    }
  }
  if(e.kind==='relay') show(points[e.relay].name+' relay online');
  if(e.kind==='loot'&&own) show('Picked up '+e.item);
  if(e.kind==='revived'&&own) show('Revived · cross the boathouse creek to wash your trail');
  if(e.kind==='extraction') show('EXTRACTION ACTIVE · return to Central Dispatch',4500);
  if(e.kind==='alarm') {show('TRIPWIRE TRIGGERED');noise(.19,.12,1650,pan);}
});
function frame(now) {
  requestAnimationFrame(frame);
  const dt=Math.min(.06,Math.max(0,(now-frameAt)/1000));frameAt=now;
  recoil*=Math.exp(-dt*11);
  yaw=(yaw+dt*1.5*(+keys.has('ArrowLeft')-keys.has('ArrowRight')))%(Math.PI*2);
  pitch=Math.max(-1.5,Math.min(1.5,pitch+dt*(+keys.has('ArrowUp')-keys.has('ArrowDown'))));
  if(me&&started) {
    const blend=1-Math.exp(-dt*23);
    local={...me,x:local.x+(me.x-local.x)*blend,z:local.z+(me.z-local.z)*blend};
    ticks=ticks.filter(e=>e.until>now);
    if(state.phase!=='ended'&&!state.story?.paused&&local.status!=='lost') {
      horror?.update(local,yaw,Math.max(state.self.danger,local.status==='down'?.78:0),state.night);
      if(state.night<.95&&now>audioState.next&&sample()) {
        audioState.next=now+1500+Math.random()*1600;
        noise(1.2,.022*(1-state.night),330);
      }
    } else horror?.stop();
    by('danger-vignette').classList.toggle('scared',now<scareUntil);
    by('danger-vignette').classList.toggle('outside',state.phase!=='ended'&&state.self.outside&&local.status==='up');
    const sinceSnapshot=(now-snapshotAt)/1000;
    by('blackout-fx').classList.toggle('fade-out',state.self.blackout>sinceSnapshot&&state.phase!=='ended');
    by('danger-vignette').classList.toggle('hit',state.self.hit>sinceSnapshot);
    if(now-lastHudAt>=65) {
      lastHudAt=now;
      const castRemaining=Math.max(0,(state.self.cast?.remaining??0)-sinceSnapshot);
      renderHud(state,local,yaw,ticks,now<noticeUntil?notice:'',castRemaining);
      if(!by('field-guide').hidden) {
        const step=guideStep(state,touchMode.matches);
        if(by('guide-step').textContent!==step) by('guide-step').textContent=step;
      }
    }
    drawTacticalMaps(state,local,yaw,ticks,now);
  }
  if(mapOpen) return;
  if(document.hidden) return;
  if(!started) {
    if(now-lastLobbyFrame<48) return;
    lastLobbyFrame=now;
  }
  if(graphics.value==='balanced'&&now-lastRenderAt<29) return;
  const renderDt=Math.min(.08,(now-(lastRenderAt||frameAt))/1000);
  lastRenderAt=now;
  const elapsed=state?.elapsed??0;
  const strike=elapsed>=65&&elapsed<125?Math.floor(elapsed/23):null;
  if(strike!==null&&strike!==lastThunder&&elapsed%23>=1&&elapsed%23<2){noise(2,.38,170);lastThunder=strike;}
  if(strike===null) lastThunder=null;
  scene.draw(state,local,yaw,pitch,recoil,now<scareUntil?.035:0,renderDt,now,by('perspective').value==='first',focus&&inPlay());
}
requestAnimationFrame(frame);







