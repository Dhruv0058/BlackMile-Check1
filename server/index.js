import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomInt} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {Server} from 'socket.io';
import {CODE_ALPHABET,CODE_LENGTH,MIN_PLAYERS,MAX_PLAYERS,normalizeRoomCode,validRoomCode} from '../shared/lobby.js';
import {createRoom} from './MatchRoom.js';
import {makePlayer} from './PlayerCombatAndTools.js';
import {chapters} from '../shared/campaign.js';

// Keep server-only scripts outside the public file surface.
import {files} from './publicFiles.js';
function generateCode(rooms) {
  let code;
  do code=Array.from({length:CODE_LENGTH},()=>CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  while(rooms.has(code));
  return code;
}

export function createHost() {
  const http=createServer(async (req,res)=>{
    if((req.url||'').split('?')[0]==='/healthz') {res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({ok:true,service:'blackout-mile'}));return;}
    if(req.url?.split('?')[0]==='/runtime-config.js'){
      res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});
      res.end('window.__BLACKOUT_CUTSCENES__='+String(process.env.BLACKOUT_CUTSCENES!=='false')+';');
      return;
    }
    const file=files[(req.url||'').split('?')[0]];
    if(!Array.isArray(file)) {res.writeHead(404).end();return;}
    try {
      const body=await readFile(new URL('../'+file[0],import.meta.url));
      res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8'}).end(body);
    } catch {res.writeHead(500).end('Run npm ci first.');}
  });
  const allowed=new Set((process.env.PUBLIC_ORIGIN??'').split(',').map(v=>v.trim()).filter(Boolean));
  function allowedRequest(req) {
    if(!req.headers.origin) return true;
    try {
      const origin=new URL(req.headers.origin);
      return origin.host===req.headers.host||allowed.has(origin.origin)||
        (origin.protocol==='https:'&&origin.hostname.endsWith('.vercel.app'));
    } catch {return false;}
  }
  const io=new Server(http,{maxHttpBufferSize:8192,
    cors:(req,callback)=>callback(null,{origin:allowedRequest(req),methods:['GET','POST']}),
    allowRequest:(req,callback)=>callback(null,allowedRequest(req))});
  const rooms=new Map();
  const current=socket=>rooms.get(socket.data.code);
  const reply=(ack,result)=>{if(typeof ack==='function') ack(result);};
  function leave(socket) {
    const room=current(socket);
    if(!room) return;
    delete socket.data.code;
    socket.leave(room.channel);
    room.players.delete(socket.id);
    if(!room.players.size) rooms.delete(room.code);
    else if(room.host===socket.id) room.host=room.players.keys().next().value;
  }
  function enter(socket,room,ack) {
    const occupied=new Set([...room.players.values()].map(p=>p.index));
    let index=1;
    while(occupied.has(index)) index++;
    socket.data.code=room.code;
    socket.join(room.channel);
    const player=makePlayer(socket.id,index,room.match.mode);
    if(room.match.mode==='story') [player.x,player.z]=room.match.chapter.spawn;
    room.players.set(socket.id,player);
    room.host??=socket.id;
    reply(ack,{ok:true,code:room.code});
    room.snapshot();
  }
  io.on('connection',socket=>{
    socket.on('latency-probe',ack=>reply(ack,{ok:true}));
    socket.on('story-start',(chapter,ack)=>{
      if(current(socket)||!Number.isInteger(chapter)||!chapters[chapter]) return reply(ack,{error:'Choose an available chapter.'});
      const room=createRoom(io,generateCode(rooms),'story',chapter);
      rooms.set(room.code,room);
      enter(socket,room,ack);
    });
    socket.on('story-pause',paused=>{
      const room=current(socket);
      if(room?.match.mode==='story'&&typeof paused==='boolean') room.match.paused=paused;
    });
    socket.on('host-game',(mode,ack)=>{
      if(typeof mode==='function') {ack=mode;mode='coop';}
      if(mode!=='coop'&&mode!=='survival') return reply(ack,{error:'Select a valid match mode.'});
      if(current(socket)) return reply(ack,{error:'Leave your current room first.'});
      const room=createRoom(io,generateCode(rooms),mode);
      rooms.set(room.code,room);
      enter(socket,room,ack);
    });
    socket.on('join-game',(value,ack)=>{
      if(current(socket)) return reply(ack,{error:'Leave your current room first.'});
      const code=normalizeRoomCode(value);
      if(!validRoomCode(code)) return reply(ack,{error:'Enter a valid six-character room code.'});
      const room=rooms.get(code);
      if(!room) return reply(ack,{error:'Room not found. Check the code and server address.'});
      if(room.match.phase!=='lobby') return reply(ack,{error:'This match has already started.'});
      if(room.players.size>=MAX_PLAYERS) return reply(ack,{error:'This room is full.'});
      enter(socket,room,ack);
    });
    socket.on('leave-game',ack=>{leave(socket);reply(ack,{ok:true});});
    socket.on('start',ack=>{
      const room=current(socket);
      if(!room||room.host!==socket.id) return reply(ack,{error:'Only the room host can start.'});
      if(room.players.size<MIN_PLAYERS) return reply(ack,{error:'At least two players must be in the room.'});
      if(!room.match.start(performance.now())) return reply(ack,{error:'This match has already started.'});
      reply(ack,{ok:true});
      room.snapshot();
    });
    socket.on('input',data=>{
      const room=current(socket),player=room?.players.get(socket.id);
      if(player) room.combat.input(player,data,room.now);
    });
    socket.on('action',action=>{
      const room=current(socket),player=room?.players.get(socket.id);
      if(!player||room.now-(player.lastAction??-1)<.075) return;
      if(room.match.paused||room.match.phase==='ended') return;
      player.lastAction=room.now;
      if(action==='interact'&&room.match.mode==='story'&&room.match.interact(player)) return;
      room.combat.action(player,action);
    });
    socket.on('disconnect',()=>leave(socket));
  });
  let previous=performance.now();
  const timer=setInterval(()=>{
    const now=performance.now(),dt=Math.min(.1,(now-previous)/1000);
    previous=now;

    for(const room of rooms.values()) {
      room.tick(now,dt);
      const interval=room.match.phase==='lobby'||room.match.phase==='ended'?500:50;
      if(now>=(room.nextSnapshotAt??0)){
        room.snapshot();
        room.nextSnapshotAt=now+interval-(now-(room.nextSnapshotAt??now))%interval;
      }
    }
  },25);
  http.on('close',()=>clearInterval(timer));
  return {http,io,rooms,close:()=>{clearInterval(timer);return io.close();}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {http}=createHost();
  const port=Number(process.env.PORT||3000);
  http.listen(port,process.env.BIND||'0.0.0.0',()=>console.log('Blackout Mile • http://localhost:'+port));
}


