import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 3000);
const ROOT = new URL('./public/', import.meta.url).pathname;
const rooms = new Map();
const clients = new Map();
const queue = [];
let nextId = 1;

function code(){ let s=''; const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; do { s=Array.from({length:6},()=>chars[Math.floor(Math.random()*chars.length)]).join(''); } while(rooms.has(s)); return s; }
function send(ws, data){ if(ws.readyState===1) ws.send(JSON.stringify(data)); }
function roomInfo(r){ return {code:r.code,mode:r.mode,players:[...r.players.values()].map(p=>({id:p.id,name:p.name,color:p.color,host:p.id===r.hostId})),max:6,started:r.started,secondsLeft:r.mode==='public'&&!r.started?Math.max(0,Math.ceil((r.deadline-Date.now())/1000)):null}; }
function updateRoom(r){ const info=roomInfo(r); for(const p of r.players.values()) send(p.ws,{type:'lobby',...info}); }
function removeFromQueue(ws){ const i=queue.findIndex(x=>x.ws===ws); if(i>=0)queue.splice(i,1); }
function leaveRoom(ws){ const c=clients.get(ws); if(!c?.room)return; const r=c.room; for(const p of r.players.values())if(p.id!==c.id)send(p.ws,{type:'playerLeft',id:c.id}); r.players.delete(c.id); c.room=null; if(r.players.size===0){clearTimeout(r.timer);clearInterval(r.ticker);rooms.delete(r.code);return;} if(r.hostId===c.id)r.hostId=r.players.keys().next().value; updateRoom(r); }
function createRoom(mode,host){ const r={code:code(),mode,hostId:host.id,players:new Map(),started:false,deadline:0,timer:null};rooms.set(r.code,r);joinRoom(r,host);return r; }
function joinRoom(r,c){ if(r.started||r.players.size>=6)return false; leaveRoom(c.ws); c.room=r;r.players.set(c.id,{...c,ws:c.ws,state:null});updateRoom(r);return true; }
function startRoom(r){ if(!r||r.started||r.players.size===0)return;r.started=true;clearTimeout(r.timer);clearInterval(r.ticker);for(const p of r.players.values())send(p.ws,{type:'gameStart',room:roomInfo(r),spawnCount:r.players.size});updateRoom(r); }
function makePublicRoom(first){ const r=createRoom('public',first);r.deadline=Date.now()+30000;r.timer=setTimeout(()=>startRoom(r),30000);r.ticker=setInterval(()=>updateRoom(r),1000); }
function matchmake(c){ removeFromQueue(c.ws);let r=[...rooms.values()].find(x=>x.mode==='public'&&!x.started&&x.players.size<6);if(!r){makePublicRoom(c);return;}joinRoom(r,c);if(r.players.size>=4)startRoom(r); }
function broadcast(r,from,data){ for(const p of r.players.values())if(p.id!==from.id)send(p.ws,data); }

const server=http.createServer(async(req,res)=>{
 try{let path=decodeURIComponent((req.url||'/').split('?')[0]);if(path==='/')path='/index.html';const file=normalize(join(ROOT,path));if(!file.startsWith(ROOT))throw new Error('bad path');const data=await readFile(file);const type=extname(file)==='.html'?'text/html; charset=utf-8':'application/octet-stream';res.writeHead(200,{'content-type':type,'cache-control':'no-store'});res.end(data);}catch{res.writeHead(404);res.end('Not found');}
});
const wss=new WebSocketServer({server});
wss.on('connection',ws=>{
 const c={id:`p${nextId++}`,ws,name:'Player',color:0x7457ff,room:null};clients.set(ws,c);
 send(ws,{type:'hello',id:c.id});
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw.toString())}catch{return;}if(!m||typeof m.type!=='string')return;
  if(m.type==='createPrivate'){c.name=String(m.name||'Player').slice(0,16);c.color=Number(m.color)||0x7457ff;const r=createRoom('private',c);send(ws,{type:'created',code:r.code});}
  else if(m.type==='join'){c.name=String(m.name||'Player').slice(0,16);c.color=Number(m.color)||0x7457ff;const r=rooms.get(String(m.code||'').toUpperCase());if(!r){send(ws,{type:'error',message:'Codice stanza non trovato.'});return;}if(!joinRoom(r,c)){send(ws,{type:'error',message:r.started?'La partita è già iniziata.':'Stanza piena (massimo 6).'});return;}}
  else if(m.type==='quickMatch'){c.name=String(m.name||'Player').slice(0,16);c.color=Number(m.color)||0x7457ff;matchmake(c);}
  else if(m.type==='start'){const r=c.room;if(!r||r.mode!=='private'||r.hostId!==c.id){send(ws,{type:'error',message:'Solo il proprietario può avviare la stanza.'});return;}if(r.players.size<2){send(ws,{type:'error',message:'Servono almeno 2 giocatori per iniziare.'});return;}startRoom(r);}
  else if(m.type==='state'){const r=c.room;if(!r||!r.started)return;const state={type:'state',id:c.id,x:Number(m.x)||0,y:Number(m.y)||0,z:Number(m.z)||0,rot:Number(m.rot)||0,color:c.color,power:String(m.power||'none').slice(0,12),alive:m.alive!==false};const p=r.players.get(c.id);if(p)p.state=state;broadcast(r,c,state);}
  else if(m.type==='action'){const r=c.room;if(!r||!r.started)return;const action={type:'action',id:c.id,action:String(m.action||'').slice(0,12),targetId:String(m.targetId||'').slice(0,32),power:String(m.power||'none').slice(0,12),x:Number(m.x)||0,y:Number(m.y)||0,z:Number(m.z)||0,rot:Number(m.rot)||0};if(action.targetId&&!r.players.has(action.targetId))return;broadcast(r,c,action);}
  else if(m.type==='leave'){removeFromQueue(ws);leaveRoom(ws);send(ws,{type:'left'});}
 });
 ws.on('close',()=>{removeFromQueue(ws);leaveRoom(ws);clients.delete(ws);});
});
server.listen(PORT,()=>console.log(`Chaos Arena server running on http://localhost:${PORT}`));
