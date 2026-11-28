const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false }, maxHttpBufferSize: 2e6 });
const PORT = process.env.PORT || 3000;
app.use(express.static('public'));

const rooms = new Map();
const MAX_PLAYERS = 25, MIN_PLAYERS = 4, START_DELAY = 10, DISCONNECT_GRACE_MS = 4 * 60_000, APP_VERSION = '3.2.2';
const CARD_TOKENS = ["AF25-b7yTu5IubInvXF7o", "AF25-Ko-onXPBUdwkvJS7", "AF25-GUYR_AnGGPRLR4nk", "AF25-85VQMP_ZZrRor_dT", "AF25-YDQXFEt_vqcERnyW", "AF25-P3m3H3aWChvfbBG_", "AF25-_6XWBMMgCDWCJxW7", "AF25-iuZuE3nkA1fNx1A2", "AF25-yR-KKiMd84mqLxVl", "AF25-NylZgwqkiR0Hlmw5", "AF25-FCwCNSclGvFzZjkT", "AF25-wNnsw44YtlB74hvM", "AF25-sQKVC-5j010iBdNN", "AF25-sA7UI8kuJE5clDc3", "AF25-K751bCImxxZ4-ATq", "AF25-F-pnn6O_lvEvgnwT", "AF25-4Unotgwi9PEF1gTO", "AF25-HpBO-HSgfqxWAuUm", "AF25-bRcULYtrmRgf1wDp", "AF25-n_WX8DgCbef6c1s0", "AF25-KVzQaKQgeFDyw3qa", "AF25-pc9meYYQtmqe6rAG", "AF25-ZDswzdPniVaNmBYf", "AF25-lV4q09xnTYhwTQf6", "AF25-7SI_GrLHrHG9hSMD"];
const CARD_NUMBER_BY_TOKEN = new Map(CARD_TOKENS.map((token,index)=>[token,index+1]));

const DEFAULT_CONFIG = Object.freeze({durationMinutes:60,impostorMode:'auto',impostorCount:1,debateMinutes:3,individualPerPlayer:3,missionTypes:{pair:true,individual:true,special:true}});

const MISSIONS = [
  { id:1, title:'Torre compartida', type:'pair', description:'Entre todos los participantes tendréis que construir una torre de seis vasos. La misión se completa cuando la torre se mantiene en pie.', materials:'6 vasos de plástico.' },
  { id:2, title:'Dibujo en equipo', type:'pair', description:'Un participante tendrá que describir una imagen sin enseñarla. El resto del grupo deberá dibujarla siguiendo sus indicaciones.', materials:'Papel, lápiz y una imagen de su móvil.' },
  { id:3, title:'Globo compartido', type:'pair', description:'Entre todos tendréis que mantener un globo en el aire y conseguir darle diez toques sin que caiga al suelo.', materials:'1 globo.' },
  { id:4, title:'Palabras encadenadas', type:'pair', description:'Tendréis que decir ocho palabras encadenadas. Cada palabra debe comenzar por la última letra de la palabra anterior.', materials:'Ninguno.' },
  { id:5, title:'Pasa la pelota', type:'pair', description:'Tendréis que pasaros una pelota entre los miembros del grupo utilizando únicamente los codos, sin sujetarla con las manos.', materials:'1 pelota.' },
  { id:6, title:'El combo perfecto', type:'pair', description:'Un participante realizará una secuencia de seis movimientos como si estuviera pulsando los botones de un mando de PlayStation. El resto del grupo tendrá que imitar exactamente la secuencia. Solo hay una ronda y no se intercambian los papeles.', materials:'Ninguno.' },
  { id:7, title:'Orden secreto', type:'pair', description:'Tendréis que ordenar cinco cartas de la baraja para conseguir la combinación correcta que aparecerá en la pantalla de la aplicación.', materials:'Una baraja de cartas.' },
  { id:8, title:'Adivina la canción', type:'pair', description:'Uno de los participantes pondrá una canción y el resto tendrá que adivinar cuál es. La prueba no se completa hasta que alguien la adivine.', materials:'Móvil.' },
  { id:9, title:'Construcción a ciegas', type:'pair', description:'Un participante tendrá que describir una figura sin enseñarla. El resto del grupo deberá intentar construirla con plastilina siguiendo las instrucciones.', materials:'Plastilina.' },
  { id:10, title:'Pelota al objetivo', type:'pair', description:'Por turnos, tendréis que lanzar una pelota e intentar conseguir tres aciertos en el objetivo.', materials:'Pelota y cubo o recipiente.' },
  { id:11, title:'Cuenta conjunta', type:'pair', description:'Tendréis que contar alternativamente desde el 1 hasta el 20. No podéis hablar a la vez ni equivocaros.', materials:'Ninguno.' },
  { id:13, title:'Puntería', type:'individual', description:'Tendrás que hacer tres bolas de papel e intentar encestarlas en una papelera.', materials:'Papel y papelera.' },
  { id:15, title:'Vasito loco', type:'individual', description:'Tendrás que elegir una bebida «sin alcohol» y tomar un vasito. También puedes escoger un refresco o agua.', materials:'Vasitos y bebida «sin alcohol».' },
  { id:16, title:'Invita al compañero', type:'individual', description:'Tendrás que preparar un vasito de una bebida «sin alcohol» y ofrecérselo a alguien. La otra persona puede aceptar o rechazarlo.', materials:'Vasos y bebida «sin alcohol».' },
  { id:17, title:'El show es tuyo', type:'individual', description:'Tendrás que elegir una canción y montar tu propio espectáculo. Debes cantar o bailar durante al menos 30 segundos.', materials:'Móvil y altavoz.' },
  { id:18, title:'Baile privado', type:'individual', description:'Tendrás que elegir a otro participante y dedicarle un baile de 30 segundos. La otra persona debe aceptar participar.', materials:'Móvil y altavoz.' },
  { id:19, title:'El tacón de Jason', type:'special', description:'«Jason tiene un problema gordo: ha perdido un tacón y necesita recuperarlo antes de que Lucía se entere. La última vez que estuvieron juntos acabaron tirándose a la piscina y Jason salió de allí sin el tacón. Tu misión es encontrarlo y salvarlo de una buena bronca. ¡Que Lucía no descubra lo ocurrido!» HAZLE UNA FOTO Y TENLA COMO PRUEBA', materials:'Un tacón o zapato.', assignment:'20 % del sorteo de misiones especiales.', preparation:'Los organizadores dejarán el tacón escondido en una zona accesible, fuera del agua.', photoRequired:true },
  { id:20, title:'El «cubata» secreto', type:'special', description:'«Has recibido un encargo especial. Debes preparar un «cubata» con una combinación de refrescos y algún toque especial, siempre «sin alcohol». Después tendrás que entregárselo a la persona que quieras.»', materials:'Vasos, refrescos e ingredientes «sin alcohol».', assignment:'20 % del sorteo de misiones especiales.' },
  { id:21, title:'Lucía se queda sin comer', type:'special', description:'«¡Lucía se ha quedado sin comida y necesita provisiones urgentemente! Coge el tenedor de plástico que encontrarás encima de un plato en la encimera. Busca a alguien que esté comiendo y representad una escena teatral de atraco al más puro estilo GTA VI. La otra persona debe aceptar participar y ofrecerte voluntariamente algo de comida».', materials:'Un tenedor de plástico y un plato.', assignment:'20 % del sorteo de misiones especiales.', preparation:'Dejar el tenedor encima del plato en la encimera. La escena será una actuación acordada y la comida se ofrecerá voluntariamente.' },
  { id:22, title:'El encargo de Paula', type:'special', description:'«Tienes un encargo exclusivo: preparar para Paula una bebida especial con Pepsi-Cola, al estilo de un combinado «sin alcohol». Debes preparársela y entregársela sin revelar que estás cumpliendo una misión».', materials:'Pepsi-Cola, vasos e hielo. La versión de esta misión incluida aquí es «sin alcohol».', assignment:'20 % del sorteo de misiones especiales.' },
  { id:23, title:'Que te quedas sin comeh', type:'special', description:'Debes conseguir que otra persona coma algo de lo que le ofrezcas. La prueba se completa cuando acepta y come voluntariamente. Aquí nadie se queda sin comeh.', materials:'Comida.', assignment:'20 % del sorteo de misiones especiales.' },
  { id:24, title:'Selfie Random', type:'special', description:'Hazte una fotografía en la que aparezcan claramente tu cara y el objeto sorpresa indicado. La fotografía será la prueba de la misión y aparecerá en los resultados finales.', materials:'Un móvil o cámara.', assignment:'Una persona recibe esta misión en cada partida.', photoRequired:true },
];
const BY_ID = new Map(MISSIONS.map(m => [m.id,m]));
const PAIR_IDS = [1,2,3,4,5,6,7,8,9,10,11];
const INDIVIDUAL_IDS = [13,15,16,17,18];
const SPECIAL_IDS = [19,20,21,22,23];
const SELFIE_OBJECTS = ['un peluche','un sombrero','una cuchara','unas gafas','un cojín','un objeto de cocina','un objeto de color rojo','un libro','una pelota','un objeto con forma redonda'];
const IMAGE_CARDS = [
  {emoji:'🐈 📦',caption:'Un gato sentado sobre una caja'}, {emoji:'🚀 🌙',caption:'Un cohete junto a la luna'},
  {emoji:'🏰 ⭐',caption:'Un castillo con una estrella'}, {emoji:'🚲 🌳',caption:'Una bicicleta junto a un árbol'},
  {emoji:'🐠 🌊',caption:'Un pez entre dos algas'}, {emoji:'☂️ 🌧️',caption:'Un paraguas bajo la lluvia'},
  {emoji:'🍎 📚',caption:'Una manzana encima de unos libros'}
];
const REPORT_WORDS = ['GALAXIA','COMETA','NEBULOSA','ASTEROIDE','SATURNO'];
const pick = a => a[crypto.randomInt(a.length)];
function shuffle(a) { const b=[...a]; for(let i=b.length-1;i>0;i--){const j=crypto.randomInt(i+1);[b[i],b[j]]=[b[j],b[i]];} return b; }
function roomCode(){const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return Array.from({length:4},()=>a[crypto.randomInt(a.length)]).join('');}
function cleanName(v){return String(v||'').trim().replace(/[<>]/g,'').slice(0,18);}
function living(room){return [...room.players.values()].filter(p=>p.alive);}
function connectedLiving(room){return living(room).filter(p=>p.connected);}
function mission(id){return BY_ID.get(id);}
function cleanMissionHistory(value){if(!Array.isArray(value))return [];return value.map(Number).filter(id=>BY_ID.has(id)).slice(0,60);}
function cleanConfig(input={},playerCount=MIN_PLAYERS){
  const c={...DEFAULT_CONFIG,...(input||{})};
  c.durationMinutes=[30,45,60].includes(Number(c.durationMinutes))?Number(c.durationMinutes):60;
  c.debateMinutes=[2,3,4].includes(Number(c.debateMinutes))?Number(c.debateMinutes):3;
  c.impostorMode=c.impostorMode==='custom'?'custom':'auto';
  c.impostorCount=Math.max(1,Math.min(Math.max(1,Math.floor((playerCount-1)/2)),5,Number(c.impostorCount)||1));
  // La distribución de misiones es fija para todos los jugadores.
  c.individualPerPlayer=3;
  c.missionTypes={pair:true,individual:true,special:true};
  return c;
}
function notifyRoom(room,title,message,type='info'){
  io.to(room.code).emit('app:notification',{title,message,type,at:Date.now()});
}
function remapPlayerReferences(room,oldId,newId){
  for(const inst of (room.taskInstances||new Map()).values()){
    inst.participants=(inst.participants||[]).map(id=>id===oldId?newId:id);
    if(inst.completedBy?.has(oldId)){inst.completedBy.delete(oldId);inst.completedBy.add(newId);}
    if(inst.describerId===oldId)inst.describerId=newId;
  }
  for(const player of room.players.values())for(const task of (player.assignedTasks||[])){if(task.partnerId===oldId)task.partnerId=newId;if(Array.isArray(task.partnerIds))task.partnerIds=task.partnerIds.map(id=>id===oldId?newId:id);}
  if(room.meeting){
    if(room.meeting.reporterId===oldId)room.meeting.reporterId=newId;
    if(room.meeting.bodyPlayerId===oldId)room.meeting.bodyPlayerId=newId;
    if(room.meeting.votes?.has(oldId)){const vote=room.meeting.votes.get(oldId);room.meeting.votes.delete(oldId);room.meeting.votes.set(newId,vote);}
  }
  for(const [number,id] of (room.cardAssignments||new Map()).entries())if(id===oldId)room.cardAssignments.set(number,newId);
  if(room.hostId===oldId)room.hostId=newId;
  for(const request of (room.eliminationRequests||new Map()).values()){
    if(request.killerId===oldId)request.killerId=newId;
    if(request.targetId===oldId)request.targetId=newId;
  }
}
function playerGameStats(room,player){
  const tasks=player.assignedTasks||[];
  return {id:player.id,name:player.name,role:player.role,alive:!!player.alive,ejected:!!player.ejected,
    missionsCompleted:tasks.filter(t=>t.completed).length,missionsTotal:tasks.length,
    eliminations:player.eliminations||0,votesCast:player.votesCast||0};
}
function buildGameStats(room,winner,reason){
  const now=Date.now(),durationSeconds=room.startedAt?Math.max(0,Math.floor((now-room.startedAt)/1000)):0;
  const playerStats=[...room.players.values()].map(p=>playerGameStats(room,p)).sort((a,b)=>b.missionsCompleted-a.missionsCompleted||b.eliminations-a.eliminations);
  return {gameNumber:(room.history?.length||0)+1,finishedAt:now,durationSeconds,winner,reason,
    totalMissions:room.totalTaskAssignments||0,completedMissions:room.completedTasks||0,
    jasonTrophy:room.jasonTrophy||null,selfieTrophy:room.selfieTrophy||null, meetings:room.meetingCount||0,totalVotes:room.totalVotes||0,
    ejections:playerStats.filter(p=>p.ejected).length,playerStats};
}
function fairMission(pool,players){
  const histories=players.map(p=>p.missionHistory||[]);
  const scores=pool.map(id=>({id,score:histories.reduce((sum,h)=>{const at=h.indexOf(id);return sum+(at<0?0:1/(at+1));},0)}));
  const best=Math.min(...scores.map(x=>x.score));
  return pick(scores.filter(x=>x.score===best).map(x=>x.id));
}
function fairMissions(pool,player,count){
  const available=[...pool],chosen=[];
  while(available.length&&chosen.length<count){const id=fairMission(available,[player]);chosen.push(id);available.splice(available.indexOf(id),1);}
  return chosen;
}
function taskRecords(room){
  const records=new Map();
  for(const p of room.players.values())for(const t of (p.assignedTasks||[]))if(!records.has(t.id)||t.completed)records.set(t.id,t);
  for(const t of (room.survivalTasks||[]))if(!records.has(t.id)||t.completed)records.set(t.id,t);
  return [...records.values()];
}
function completedCount(room){return taskRecords(room).filter(t=>t.completed).length;}
function rebalancePendingGroupTasks(room){
  const pendingIds=new Set();
  for(const player of room.players.values())for(const task of (player.assignedTasks||[]))if(task.type==='pair'&&!task.completed)pendingIds.add(task.id);
  if(!pendingIds.size)return;
  const records=[...pendingIds].map(id=>{
    const instance=room.taskInstances?.get(id);
    const task=[...room.players.values()].flatMap(p=>p.assignedTasks||[]).find(x=>x.id===id);
    return task?{id,missionId:instance?.missionId||task.missionId,instance,task}:null;
  }).filter(Boolean);
  const eligible=living(room).filter(player=>(player.assignedTasks||[]).some(task=>pendingIds.has(task.id)&&task.type==='pair'&&!task.completed));
  for(const player of room.players.values())player.assignedTasks=(player.assignedTasks||[]).filter(task=>!pendingIds.has(task.id));
  for(const id of pendingIds)room.taskInstances?.delete(id);
  if(eligible.length<2){
    if(eligible.length===1&&records.length){
      const source=records[0];
      if(!room.survivalTasks.some(task=>task.id===source.id))room.survivalTasks.push({...source.task,id:source.id,type:'survival',completed:false,waitingPartner:false,partnerId:null,partnerIds:[],sourcePlayerName:'el grupo'});
    }
    return;
  }
  const order=shuffle(eligible),groups=[];
  for(let i=0;i<order.length;){const size=order.length-i===3?3:2;groups.push(order.slice(i,i+size));i+=size;}
  const available=shuffle(records);
  groups.forEach((members,index)=>{
    const old=available[index];
    const id=old?.id||crypto.randomUUID();
    const missionId=old?.missionId||fairMission(PAIR_IDS,members);
    const instance=old?.instance||{id,missionId,completedBy:new Set()};
    instance.id=id;instance.missionId=missionId;instance.participants=members.map(member=>member.id);instance.completedBy=new Set();
    if(missionId===2&&!instance.participants.includes(instance.describerId))instance.describerId=pick(instance.participants);
    if(missionId===7&&!instance.combo)instance.combo=combo();
    room.taskInstances.set(id,instance);
    for(const member of members){
      const others=members.filter(other=>other.id!==member.id).map(other=>other.id);
      member.assignedTasks.push({id,missionId,type:'pair',completed:false,partnerIds:others,partnerId:others[0]||null,
        combo:instance.combo||null,isDescriber:instance.describerId===member.id,imageCard:instance.describerId===member.id?instance.imageCard:null});
    }
  });
  room.totalTaskAssignments=taskRecords(room).length;room.completedTasks=completedCount(room);
}
function transferPendingTasksToSurvival(room,player){
  room.survivalTasks=room.survivalTasks||[];
  for(const task of (player.assignedTasks||[]).filter(t=>!t.completed&&t.type!=='pair')){
    if(room.survivalTasks.some(x=>x.id===task.id))continue;
    room.survivalTasks.push({...task,type:'survival',completed:false,waitingPartner:false,partnerId:null,partnerIds:[],sourcePlayerName:player.name});
    for(const q of room.players.values())q.assignedTasks=(q.assignedTasks||[]).filter(x=>x.id!==task.id);
  }
  // Re-pair all unfinished group missions so every surviving participant keeps
  // exactly one group mission. This also replaces an impostor's eliminated partner.
  rebalancePendingGroupTasks(room);
  room.totalTaskAssignments=taskRecords(room).length;room.completedTasks=completedCount(room);
}
function serializeTask(room,player,t,shared=false){
  const m=mission(t.missionId),instance=room.taskInstances?.get(t.id);
  const partnerIds=shared?[]:(t.partnerIds||((t.partnerId)?[t.partnerId]:instance?.participants?.filter(id=>id!==player.id)||[]));
  const partners=partnerIds.map(id=>room.players.get(id)).filter(Boolean);
  const unavailable=partners.filter(partner=>!partner.alive||!partner.connected);
  return {
    id:t.id,missionId:t.missionId,title:m.title,description:m.description,materials:m.materials,type:shared?'survival':t.type,
    assignment:m.assignment||null,preparation:m.preparation||null,partnerName:partners.map(x=>x.name).join(', ')||'Compañero',partnerNames:partners.map(x=>x.name),
    partnerEliminated:!!(!shared&&t.type==='pair'&&unavailable.length),
    partnerDisconnected:!!(!shared&&t.type==='pair'&&unavailable.some(x=>x.alive&&!x.connected)),
    partnerOptions:!shared&&t.type==='pair'?living(room).filter(x=>x.id!==player.id&&!partnerIds.includes(x.id)&&x.connected).map(x=>({id:x.id,name:x.name})):[],
    sourcePlayerName:shared?(t.sourcePlayerName||'un jugador eliminado'):null,shared,
    completed:!!t.completed,waitingPartner:!!t.waitingPartner,photoRequired:!!m.photoRequired,photoProof:t.photoProof||null,selfieObject:t.selfieObject||null,
    combo:t.combo||instance?.combo||null,imageCard:instance?.describerId===player.id?instance.imageCard:null,
    imageHolderName:t.missionId===2?(room.players.get(instance?.describerId)?.name||'un superviviente'):null
  };
}
function publicRoom(room){return {
  code:room.code,status:room.status,pausedFromStatus:room.pausedFromStatus||null,version:APP_VERSION,config:room.config,
  players:[...room.players.values()].map(p=>({id:p.id,name:p.name,photo:p.photo||null,cardNumber:p.cardNumber,ready:p.ready,connected:p.connected,alive:!!p.alive,ejected:!!p.ejected,discovered:!!p.discovered,isHost:p.id===room.hostId})),
  maxPlayers:MAX_PLAYERS,minPlayers:MIN_PLAYERS,countdown:room.countdownAt||null,endsAt:room.endsAt||null,
  completedTasks:room.completedTasks||0,totalTaskAssignments:room.totalTaskAssignments||0,
  meeting:room.meeting?{reporterName:room.players.get(room.meeting.reporterId)?.name||'Jugador',foundPlayerName:room.players.get(room.meeting.bodyPlayerId)?.name||'Jugador',phase:room.meeting.phase,discussionEndsAt:room.meeting.discussionEndsAt,votesCast:room.meeting.votes.size,votesNeeded:connectedLiving(room).length}:null,
  lastMeetingResult:room.lastMeetingResult||null,winner:room.winner||null,finishReason:room.finishReason||null,
  stats:room.status==='finished'?(room.lastStats||null):null,powerEvent:room.powerEvent?{id:room.powerEvent.id,kind:room.powerEvent.kind||'lights',title:room.powerEvent.title,zone:room.powerEvent.zone,action:room.powerEvent.action,endsAt:room.powerEvent.endsAt,confirmed:room.powerEvent.confirmed?.size||0,scannedCards:room.powerEvent.scanned?Array.from(room.powerEvent.scanned):[],total:room.powerEvent.total}:null,history:(room.history||[]).slice(-10)
};}
function privateState(room,p){
  const pending=[...(room.eliminationRequests||new Map()).entries()].find(([,request])=>request.targetId===p.id&&request.expiresAt>Date.now());
  const s={room:publicRoom(room),me:{id:p.id,name:p.name,ready:p.ready,alive:p.alive,isHost:p.id===room.hostId},session:{code:room.code,token:p.sessionToken},pendingEliminationId:pending?.[0]||null};
  if(['playing','meeting','paused','finished'].includes(room.status)){
    const tasks=p.alive?(p.assignedTasks||[]).map(t=>serializeTask(room,p,t,false)):[];
    const survivalTasks=p.alive?(room.survivalTasks||[]).map(t=>serializeTask(room,p,t,true)):[];
    s.role=p.role;s.mission=p.role==='IMPOSTOR'?'Tienes misiones como el resto. Completa las pruebas sin revelar tu identidad.':'Completa tus misiones y ayuda a descubrir a los impostores.';
    s.game={endsAt:room.endsAt,tasks,survivalTasks,progress:tasks.filter(t=>t.completed).length,total:tasks.length,teamProgress:room.completedTasks||0,teamTotal:room.totalTaskAssignments||0,
      isAlive:p.alive,isHost:p.id===room.hostId,reportCode:p.alive?room.reportCode:null,
      players:[...room.players.values()].map(x=>({id:x.id,name:x.name,photo:x.photo||null,cardNumber:x.cardNumber})),
      eliminationTargets:p.role==='IMPOSTOR'&&p.alive&&room.status==='playing'?living(room).filter(x=>x.id!==p.id).map(x=>({id:x.id,name:x.name,photo:x.photo||null,cardNumber:x.cardNumber})):[],
      nextEliminationAt:p.nextEliminationAt||0,nextPowerAt:p.nextPowerAt||0,nextQrPowerAt:p.nextQrPowerAt||0,
      voteOptions:room.status==='meeting'&&room.meeting?.phase==='voting'&&p.alive?connectedLiving(room).map(x=>({id:x.id,name:x.name})):[],
      hasVoted:!!(room.meeting&&room.meeting.votes.has(p.id)),meetingResult:room.lastMeetingResult||null,
      paused:room.status==='paused',pausedFromStatus:room.pausedFromStatus||null,stats:room.lastStats||null,hostIssues:p.id===room.hostId?(room.issues||[]).filter(issue=>issue.status==='open'):[]
    };
  }
  return s;
}
function sendPrivate(room){for(const p of room.players.values())io.to(p.id).emit('player:state',privateState(room,p));}
function sendOne(room,p){io.to(p.id).emit('player:state',privateState(room,p));}
function broadcast(room){io.to(room.code).emit('room:update',publicRoom(room));}
function findRoom(id){for(const r of rooms.values())if(r.players.has(id))return r;return null;}
function cancelCountdown(r){if(r.countdownTimer)clearTimeout(r.countdownTimer);r.countdownTimer=null;r.countdownAt=null;if(r.status==='countdown')r.status='lobby';}
function clearDisconnectTimer(r,playerId){
  const timer=r.disconnectTimers?.get(playerId);
  if(timer)clearTimeout(timer);
  r.disconnectTimers?.delete(playerId);
}
function clearDisconnectTimers(r){
  if(!r.disconnectTimers)return;
  for(const timer of r.disconnectTimers.values())clearTimeout(timer);
  r.disconnectTimers.clear();
}
function maybeStart(r){if(!['lobby','countdown'].includes(r.status))return;const ps=[...r.players.values()].filter(p=>p.connected);const ready=ps.length>=MIN_PLAYERS&&ps.every(p=>p.ready);if(!ready){if(r.status==='countdown')cancelCountdown(r);broadcast(r);return;}if(r.status==='countdown')return;r.status='countdown';r.countdownAt=Date.now()+START_DELAY*1000;broadcast(r);r.countdownTimer=setTimeout(()=>startGame(r),START_DELAY*1000);}
function combo(){const suits=[['♥',true],['♦',true],['♣',false],['♠',false]],ranks=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];return shuffle(suits.flatMap(s=>ranks.map(v=>({rank:v,suit:s[0],red:s[1]})))).slice(0,5);}
function assignTasks(r,ps){
  r.taskInstances=new Map();r.survivalTasks=[];r.completedTasks=0;r.powerEvent=null;r.jasonTrophy=null;r.selfieTrophy=null;
  if(r.powerEventTimer)clearTimeout(r.powerEventTimer);r.powerEventTimer=null;r.totalTaskAssignments=0;
  const config=cleanConfig(r.config,ps.length);
  for(const p of ps){
    p.assignedTasks=[];p.nextEliminationAt=0;p.nextPowerAt=0;p.nextQrPowerAt=0;
    const individual=fairMissions(INDIVIDUAL_IDS,p,3);
    for(const missionId of individual)p.assignedTasks.push({id:crypto.randomUUID(),missionId,type:'individual',completed:false});
  }
  // Every player, impostors included, receives exactly one special mission.
  const selfiePlayer=pick(ps);
  const paulaPlayer=crypto.randomInt(100)===0?pick(ps.filter(p=>p!==selfiePlayer).length?ps.filter(p=>p!==selfiePlayer):ps):null;
  for(const p of ps){
    const specialId=p===selfiePlayer?24:paulaPlayer===p?22:pick(SPECIAL_IDS.filter(id=>id!==22));
    const record={id:crypto.randomUUID(),missionId:specialId,type:'special',completed:false};
    if(specialId===24)record.selfieObject=pick(SELFIE_OBJECTS);
    p.assignedTasks.push(record);
  }
  // Everyone receives one shared group mission. An odd final set is a group of three.
  const order=shuffle(ps);
  for(let i=0;i<order.length;){
    const size=(order.length-i===3)?3:2;
    const members=order.slice(i,i+size);i+=size;
    const missionId=fairMission(PAIR_IDS,members),taskId=crypto.randomUUID();
    const instance={id:taskId,missionId,participants:members.map(x=>x.id),completedBy:new Set()};
    if(missionId===7)instance.combo=combo();
    if(missionId===2){instance.imageCard=pick(IMAGE_CARDS);instance.describerId=pick(instance.participants);}
    r.taskInstances.set(taskId,instance);
    for(const member of members){
      const others=members.filter(x=>x.id!==member.id).map(x=>x.id);
      member.assignedTasks.push({id:taskId,missionId,type:'pair',completed:false,partnerIds:others,partnerId:others[0]||null,
        combo:instance.combo||null,isDescriber:instance.describerId===member.id,imageCard:instance.describerId===member.id?instance.imageCard:null});
    }
  }
  for(const player of ps){player.assignedTasks=shuffle(player.assignedTasks);player.eliminations=0;player.votesCast=0;player.ejected=false;player.discovered=false;player.alive=true;}
  r.totalTaskAssignments=taskRecords(r).length;r.completedTasks=completedCount(r);
}
function finishGame(r,winner,reason){
  if(r.status==='finished')return;
  clearDisconnectTimers(r);
  const stats=buildGameStats(r,winner,reason);
  r.status='finished';r.winner=winner;r.finishReason=reason;r.meeting=null;
  r.lastStats=stats;r.history=r.history||[];r.history.push(stats);r.history=r.history.slice(-10);
  if(r.meetingTimer)clearTimeout(r.meetingTimer);r.meetingTimer=null;
  if(r.endTimer)clearTimeout(r.endTimer);r.endTimer=null;
  if(r.eliminationRequests)r.eliminationRequests.clear();const endedPowerId=r.powerEvent?.id;if(r.powerEventTimer)clearTimeout(r.powerEventTimer);r.powerEventTimer=null;r.powerEvent=null;if(endedPowerId)io.to(r.code).emit('power:ended',{id:endedPowerId,message:'La partida ha finalizado.'});
  notifyRoom(r,winner==='TRIPULANTES'?'¡Victoria de los tripulantes!':winner==='IMPOSTORES'?'¡Victoria de los impostores!':'Partida finalizada',reason==='all_tasks_completed'?'Se han completado todas las misiones.':reason==='all_impostors_eliminated'?'Todos los impostores han sido expulsados o eliminados.':reason==='impostors_reached_parity'?'Los impostores han alcanzado la paridad.':'La partida ha terminado.','success');
}
function checkGameWinner(r){
  if(r.status==='finished')return true;
  if(r.totalTaskAssignments>0&&r.completedTasks>=r.totalTaskAssignments){finishGame(r,'TRIPULANTES','all_tasks_completed');return true;}
  const alive=living(r),impostors=alive.filter(p=>p.role==='IMPOSTOR').length,crew=alive.filter(p=>p.role!=='IMPOSTOR').length;
  if(impostors===0){finishGame(r,'TRIPULANTES','all_impostors_eliminated');return true;}
  if(impostors>=crew){finishGame(r,'IMPOSTORES','impostors_reached_parity');return true;}
  return false;
}
function startGame(r){
  const ps=[...r.players.values()].filter(p=>p.connected);
  if(ps.length<MIN_PLAYERS||!ps.every(p=>p.ready)){r.status='lobby';r.countdownAt=null;broadcast(r);return;}
  for(const [id,p] of r.players)if(!p.connected)r.players.delete(id);
  const roles=shuffle(ps),config=cleanConfig(r.config,ps.length),n=config.impostorMode==='custom'?Math.max(1,Math.min(Math.max(1,Math.floor((ps.length-1)/2)),config.impostorCount)):Math.max(1,Math.round(ps.length/6));
  r.config=config;roles.forEach((p,i)=>{p.role=i<n?'IMPOSTOR':'TRIPULANTE';p.alive=true;});
  assignTasks(r,ps);r.status='playing';r.startedAt=Date.now();r.endsAt=r.startedAt+config.durationMinutes*60*1000;r.countdownAt=null;r.reportCode=null;r.meeting=null;r.lastMeetingResult=null;r.winner=null;r.finishReason=null;r.lastStats=null;r.meetingCount=0;r.totalVotes=0;r.eliminationRequests=new Map();
  broadcast(r);sendPrivate(r);notifyRoom(r,'¡La partida ha comenzado!','Se han repartido los roles y las misiones.','success');
  r.endTimer=setTimeout(()=>{finishGame(r,null,'time_limit');broadcast(r);sendPrivate(r);},config.durationMinutes*60*1000);
}
function beginMeetingVoting(r){if(!r.meeting||r.meeting.phase!=='discussion'||r.status==='paused')return;if(r.meetingTimer)clearTimeout(r.meetingTimer);r.meetingTimer=null;r.meeting.phase='voting';broadcast(r);sendPrivate(r);notifyRoom(r,'¡Votación abierta!','El debate ha terminado. Ya podéis votar.','meeting');}
function resolveMeeting(r){
  if(r.status==='paused'||!r.meeting||r.meeting.phase!=='voting')return;
  if(r.meetingTimer)clearTimeout(r.meetingTimer);r.meetingTimer=null;
  const eligible=connectedLiving(r);if(!eligible.every(p=>r.meeting.votes.has(p.id)))return;
  const counts=new Map();for(const v of r.meeting.votes.values())counts.set(v,(counts.get(v)||0)+1);
  const sorted=[...counts.entries()].sort((a,b)=>b[1]-a[1]);
  if(!sorted.length||(sorted[1]&&sorted[0][1]===sorted[1][1])||sorted[0][0]==='SKIP')r.lastMeetingResult='La votación ha terminado en empate o sin expulsión. Nadie sale de la partida.';
  else{const target=r.players.get(sorted[0][0]);if(target&&target.alive){target.alive=false;target.ejected=true;transferPendingTasksToSurvival(r,target);r.lastMeetingResult=target.name+' ha sido expulsado. Sus misiones pendientes pasan a los supervivientes.';}else r.lastMeetingResult='No se ha podido determinar una expulsión.';}
  const ended=checkGameWinner(r);if(!ended){r.meeting=null;r.status='playing';notifyRoom(r,'Reunión finalizada',r.lastMeetingResult,'info');}
  r.completedTasks=completedCount(r);broadcast(r);sendPrivate(r);
}
function pauseGame(r){
  if(!['playing','meeting'].includes(r.status))return false;
  r.pausedFromStatus=r.status;r.pausedAt=Date.now();r.remainingGameMs=Math.max(0,(r.endsAt||Date.now())-Date.now());
  if(r.endTimer)clearTimeout(r.endTimer);r.endTimer=null;
  if(r.status==='meeting'&&r.meeting?.phase==='discussion'){
    r.remainingMeetingMs=Math.max(0,(r.meeting.discussionEndsAt||Date.now())-Date.now());
    if(r.meetingTimer)clearTimeout(r.meetingTimer);r.meetingTimer=null;
  }
  if(r.powerEventTimer)clearTimeout(r.powerEventTimer);r.powerEventTimer=null;if(r.powerEvent){io.to(r.code).emit('power:ended',{id:r.powerEvent.id,message:'Evento cancelado por pausa del anfitrión.'});r.powerEvent=null;}r.status='paused';notifyRoom(r,'Partida pausada','El anfitrión ha pausado la partida.','warning');return true;
}
function resumeGame(r){
  if(r.status!=='paused')return false;
  r.status=r.pausedFromStatus||'playing';r.pausedFromStatus=null;r.pausedAt=null;
  r.endsAt=Date.now()+(r.remainingGameMs||0);r.endTimer=setTimeout(()=>{finishGame(r,null,'time_limit');broadcast(r);sendPrivate(r);},Math.max(0,r.remainingGameMs||0));
  if(r.status==='meeting'&&r.meeting?.phase==='discussion'){
    r.meeting.discussionEndsAt=Date.now()+(r.remainingMeetingMs||0);
    r.meetingTimer=setTimeout(()=>beginMeetingVoting(r),Math.max(0,r.remainingMeetingMs||0));
  }
  r.remainingGameMs=null;r.remainingMeetingMs=null;notifyRoom(r,'Partida reanudada','El tiempo vuelve a correr.','success');if(r.status==='meeting'&&r.meeting?.phase==='voting'&&connectedLiving(r).every(p=>r.meeting.votes.has(p.id)))resolveMeeting(r);return true;
}
function resetForRematch(r){
  clearDisconnectTimers(r);
  if(r.countdownTimer)clearTimeout(r.countdownTimer);if(r.endTimer)clearTimeout(r.endTimer);if(r.meetingTimer)clearTimeout(r.meetingTimer);
  r.countdownTimer=null;r.endTimer=null;r.meetingTimer=null;r.countdownAt=null;r.endsAt=null;r.startedAt=null;
  r.status='lobby';r.meeting=null;r.lastMeetingResult=null;r.winner=null;r.finishReason=null;r.lastStats=null;
  r.taskInstances=new Map();r.survivalTasks=[];r.completedTasks=0;r.powerEvent=null;r.jasonTrophy=null;r.selfieTrophy=null;if(r.powerEventTimer)clearTimeout(r.powerEventTimer);r.powerEventTimer=null;r.totalTaskAssignments=0;r.eliminationRequests=new Map();r.reportCode=null;
  r.players.forEach(player=>{player.ready=false;player.role=null;player.alive=true;player.ejected=false;player.discovered=false;player.assignedTasks=[];player.nextEliminationAt=0;player.nextPowerAt=0;player.nextQrPowerAt=0;player.eliminations=0;player.votesCast=0;});
  r.pausedFromStatus=null;r.remainingGameMs=null;r.remainingMeetingMs=null;r.meetingCount=0;r.totalVotes=0;r.issues=[];
}
function cancelRequestsFor(r,pid){for(const [id,q] of r.eliminationRequests){if(q.targetId===pid||q.killerId===pid){r.eliminationRequests.delete(id);const other=q.targetId===pid?q.killerId:q.targetId;io.to(other).emit('elimination:result',{ok:false,message:'La solicitud se ha cancelado.'});}}}

io.on('connection',socket=>{
  socket.on('room:create',({name,missionHistory},cb=()=>{})=>{const n=cleanName(name);if(!n)return cb({error:'Escribe tu nombre.'});let code;do{code=roomCode();}while(rooms.has(code));const r={code,status:'lobby',players:new Map(),disconnectTimers:new Map(),hostId:socket.id,countdownTimer:null,endTimer:null,countdownAt:null,endsAt:null,taskInstances:new Map(),survivalTasks:[],completedTasks:0,totalTaskAssignments:0,eliminationRequests:new Map(),meeting:null,meetingTimer:null,lastMeetingResult:null,winner:null,finishReason:null,config:{...DEFAULT_CONFIG,missionTypes:{...DEFAULT_CONFIG.missionTypes}},history:[],meetingCount:0,totalVotes:0,issues:[],cardAssignments:new Map(),powerEvent:null,powerEventTimer:null,jasonTrophy:null,selfieTrophy:null};const p={id:socket.id,sessionToken:crypto.randomBytes(24).toString('hex'),name:n,photo:null,cardNumber:1,ready:false,connected:true,role:null,alive:true,assignedTasks:[],missionHistory:cleanMissionHistory(missionHistory),eliminations:0,votesCast:0,nextQrPowerAt:0};r.players.set(p.id,p);r.cardAssignments.set(1,p.id);rooms.set(code,r);socket.join(code);cb({state:privateState(r,p)});broadcast(r);});
  socket.on('room:join',({code:raw,name,missionHistory},cb=()=>{})=>{const code=String(raw||'').trim().toUpperCase(),r=rooms.get(code),n=cleanName(name);if(!r)return cb({error:'No existe esa sala.'});if(!n)return cb({error:'Escribe tu nombre.'});if(r.status!=='lobby')return cb({error:'La partida ya ha comenzado.'});if(r.players.size>=MAX_PLAYERS)return cb({error:'La sala está completa.'});if([...r.players.values()].some(p=>p.name.toLowerCase()===n.toLowerCase()))return cb({error:'Ese nombre ya está en la sala.'});const used=new Set([...r.players.values()].map(x=>x.cardNumber));let cardNumber=1;while(used.has(cardNumber)&&cardNumber<=MAX_PLAYERS)cardNumber++;const p={id:socket.id,sessionToken:crypto.randomBytes(24).toString('hex'),name:n,photo:null,cardNumber,ready:false,connected:true,role:null,alive:true,assignedTasks:[],missionHistory:cleanMissionHistory(missionHistory),eliminations:0,votesCast:0,nextQrPowerAt:0};r.players.set(p.id,p);r.cardAssignments.set(cardNumber,p.id);socket.join(code);cb({state:privateState(r,p)});broadcast(r);});
  socket.on('room:reconnect',({code:raw,token},cb=()=>{})=>{
    const code=String(raw||'').trim().toUpperCase(),room=rooms.get(code);
    if(!room||!token)return cb({error:'No se ha podido recuperar la partida. Vuelve a entrar con el código.'});
    const entry=[...room.players.entries()].find(([,player])=>player.sessionToken===token);
    if(!entry)return cb({error:'La sesión ya no existe. Vuelve a entrar con el código de sala.'});
    const [oldId,player]=entry;
    clearDisconnectTimer(room,oldId);
    if(oldId!==socket.id){room.players.delete(oldId);player.id=socket.id;room.players.set(socket.id,player);remapPlayerReferences(room,oldId,socket.id);const oldSocket=io.sockets.sockets.get(oldId);if(oldSocket&&oldSocket.connected)oldSocket.disconnect(true);}
    player.connected=true;socket.join(code);
    if(!room.players.has(room.hostId)||!room.players.get(room.hostId)?.connected)room.hostId=player.id;
    if(['lobby','countdown'].includes(room.status))maybeStart(room);
    cb({state:privateState(room,player)});broadcast(room);sendPrivate(room);notifyRoom(room,'Jugador reconectado',player.name+' ha vuelto a la partida.','info');
  });
  socket.on('player:profile',(payload,cb=()=>{})=>{const room=findRoom(socket.id),p=room?.players.get(socket.id);if(!room||!p)return cb({error:'No estás en una sala.'});const photo=payload?.photo;if(photo===null)p.photo=null;else if(typeof photo==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(photo)&&photo.length<=50000)p.photo=photo;else return cb({error:'La foto no es válida o pesa demasiado.'});broadcast(room);sendPrivate(room);cb({ok:true});});
  socket.on('host:finish-room',(_,cb=()=>{})=>{const room=findRoom(socket.id),host=room?.players.get(socket.id);if(!room||host?.id!==room.hostId)return cb({error:'Solo el anfitrión puede finalizar la sala.'});for(const t of [room.countdownTimer,room.endTimer,room.meetingTimer])if(t)clearTimeout(t);clearDisconnectTimers(room);notifyRoom(room,'Sala finalizada','El anfitrión ha cerrado la sala.','warning');for(const p of room.players.values())io.to(p.id).emit('room:closed',{message:'El anfitrión ha finalizado la sala.'});rooms.delete(room.code);cb({ok:true});});
  socket.on('host:assign-card',({playerId,cardNumber},cb=()=>{})=>{const room=findRoom(socket.id),host=room?.players.get(socket.id),target=room?.players.get(playerId),number=Number(cardNumber);if(!room||host?.id!==room.hostId||room.status!=='lobby')return cb({error:'Solo el anfitrión puede asignar fichas en la pre-sala.'});if(!target||!Number.isInteger(number)||number<1||number>room.players.size)return cb({error:'Ficha o jugador no válido.'});const occupied=room.cardAssignments.get(number);if(occupied&&occupied!==target.id)return cb({error:'Esa ficha ya está asignada a otro participante.'});for(const [n,id] of room.cardAssignments)if(id===target.id)room.cardAssignments.delete(n);target.cardNumber=number;room.cardAssignments.set(number,target.id);broadcast(room);sendPrivate(room);cb({ok:true});});
  socket.on('host:test-room',(_,cb=()=>{})=>{const room=findRoom(socket.id),host=room?.players.get(socket.id);if(!room||host?.id!==room.hostId||room.status!=='lobby')return cb({error:'Solo el anfitrión puede probar la sala antes de empezar.'});cb({ok:true,connected:[...room.players.values()].filter(p=>p.connected).length,total:room.players.size,assignedCards:room.cardAssignments.size,qrReady:CARD_TOKENS.length===25,photos:[...room.players.values()].filter(p=>p.photo).length});});
  socket.on('game:report-card',({token},cb=()=>{})=>{const room=findRoom(socket.id),reporter=room?.players.get(socket.id),number=CARD_NUMBER_BY_TOKEN.get(String(token||''));if(!room||room.status!=='playing'||!reporter?.alive)return cb({error:'Solo un jugador vivo puede reportar una ficha durante la partida.'});if(!number)return cb({error:'El código QR no es válido.'});const playerId=room.cardAssignments.get(number),found=playerId?room.players.get(playerId):null;if(!found||found.alive||found.discovered||found.ejected)return cb({error:'Esta ficha no corresponde a un jugador eliminado pendiente de reportar en esta sala.'});found.discovered=true;room.meeting={reporterId:reporter.id,bodyPlayerId:found.id,votes:new Map(),phase:'discussion',discussionEndsAt:Date.now()+room.config.debateMinutes*60000};room.status='meeting';room.meetingCount=(room.meetingCount||0)+1;room.lastMeetingResult=null;if(room.meetingTimer)clearTimeout(room.meetingTimer);room.meetingTimer=setTimeout(()=>beginMeetingVoting(room),room.config.debateMinutes*60000);broadcast(room);sendPrivate(room);notifyRoom(room,'¡Reunión de emergencia!','Se ha encontrado una ficha eliminada.','meeting');cb({ok:true,playerName:found.name,discussionEndsAt:room.meeting.discussionEndsAt});});
  socket.on('room:configure',(payload,cb=()=>{})=>{
    const room=findRoom(socket.id),player=room?.players.get(socket.id);
    if(!room||!player||player.id!==room.hostId)return cb({error:'Solo el anfitrión puede cambiar la configuración.'});
    if(room.status!=='lobby')return cb({error:'La configuración solo se puede cambiar antes de comenzar.'});
    try{room.config=cleanConfig(payload,room.players.size);broadcast(room);sendPrivate(room);cb({ok:true,config:room.config});}
    catch(error){cb({error:error.message||'Configuración no válida.'});}
  });
  socket.on('host:pause',(_,cb=()=>{})=>{const room=findRoom(socket.id),player=room?.players.get(socket.id);if(!room||player?.id!==room.hostId)return cb({error:'Solo el anfitrión puede pausar.'});if(!pauseGame(room))return cb({error:'La partida no se puede pausar ahora.'});broadcast(room);sendPrivate(room);cb({ok:true});});
  socket.on('host:resume',(_,cb=()=>{})=>{const room=findRoom(socket.id),player=room?.players.get(socket.id);if(!room||player?.id!==room.hostId)return cb({error:'Solo el anfitrión puede reanudar.'});if(!resumeGame(room))return cb({error:'La partida no está pausada.'});broadcast(room);sendPrivate(room);cb({ok:true});});
  socket.on('game:rematch',(_,cb=()=>{})=>{const room=findRoom(socket.id),player=room?.players.get(socket.id);if(!room||player?.id!==room.hostId)return cb({error:'Solo el anfitrión puede iniciar otra partida.'});if(room.status!=='finished')return cb({error:'La partida todavía no ha terminado.'});resetForRematch(room);broadcast(room);sendPrivate(room);notifyRoom(room,'Nueva ronda preparada','La sala se mantiene. Todos deben volver a marcarse como listos.','success');cb({ok:true});});
  socket.on('host:remove-player',({playerId},cb=()=>{})=>{const room=findRoom(socket.id),host=room?.players.get(socket.id);if(!room||host?.id!==room.hostId)return cb({error:'Solo el anfitrión puede gestionar la sala.'});if(room.status!=='lobby')return cb({error:'Solo se pueden retirar jugadores antes de comenzar.'});const target=room.players.get(playerId);if(!target||target.id===host.id)return cb({error:'No se puede retirar a ese jugador.'});room.players.delete(target.id);for(const [number,id] of room.cardAssignments)if(id===target.id)room.cardAssignments.delete(number);const targetSocket=io.sockets.sockets.get(target.id);if(targetSocket){targetSocket.emit('room:removed',{message:'El anfitrión te ha retirado de la sala.'});targetSocket.leave(room.code);}broadcast(room);sendPrivate(room);cb({ok:true});});
  socket.on('player:report-issue',({taskId,message},cb=()=>{})=>{
    const room=findRoom(socket.id),player=room?.players.get(socket.id);
    if(!room||room.status!=='playing'||!player?.alive)return cb({error:'Solo puedes reportar incidencias durante la partida y mientras sigas vivo.'});
    const task=[...(player.assignedTasks||[]),...(room.survivalTasks||[])].find(item=>item.id===taskId&&!item.completed);
    if(!task)return cb({error:'No se encuentra una misión pendiente para reportar.'});
    const text=String(message||'').trim().replace(/[<>]/g,'').slice(0,220);
    if(!text)return cb({error:'Escribe brevemente qué problema has encontrado.'});
    const issue={id:crypto.randomUUID(),playerId:player.id,playerName:player.name,taskId,missionTitle:mission(task.missionId).title,message:text,status:'open',createdAt:Date.now()};
    room.issues=room.issues||[];room.issues.push(issue);
    const host=room.players.get(room.hostId);if(host?.connected)io.to(host.id).emit('host:issue',issue);
    sendPrivate(room);cb({ok:true});
  });
  socket.on('host:resolve-issue',({issueId},cb=()=>{})=>{
    const room=findRoom(socket.id),host=room?.players.get(socket.id);
    if(!room||host?.id!==room.hostId)return cb({error:'Solo el anfitrión puede gestionar incidencias.'});
    const issue=(room.issues||[]).find(item=>item.id===issueId&&item.status==='open');
    if(!issue)return cb({error:'La incidencia ya no está pendiente.'});
    issue.status='resolved';issue.resolvedAt=Date.now();issue.resolvedBy=host.name;
    notifyRoom(room,'Incidencia atendida','El organizador ha revisado una incidencia de misión.','info');
    broadcast(room);sendPrivate(room);cb({ok:true});
  });
  socket.on('player:ready',({ready},cb=()=>{})=>{const r=findRoom(socket.id);if(!r||r.status!=='lobby')return cb({error:'No se puede cambiar ahora.'});r.players.get(socket.id).ready=!!ready;maybeStart(r);sendPrivate(r);cb({ok:true});});
  socket.on('game:task-complete',({taskId},cb=()=>{})=>{const r=findRoom(socket.id),p=r?.players.get(socket.id);if(!r||r.status!=='playing'||!p?.alive)return cb({error:'No puedes completar misiones ahora.'});if(r.powerEvent)return cb({error:'Evento de emergencia activo: las misiones están pausadas.'});const shared=(r.survivalTasks||[]).find(x=>x.id===taskId),t=shared||(p.assignedTasks||[]).find(x=>x.id===taskId);if(!t)return cb({error:'Esa misión no está asignada a tu jugador ni a los objetivos comunes.'});if(t.completed)return cb({ok:true,alreadyCompleted:true});if([19,24].includes(t.missionId))return cb({error:'Esta misión requiere subir una foto como prueba.'});if(shared)t.completed=true;else if(t.type==='pair'){const inst=r.taskInstances.get(t.id);if(!inst||!inst.participants.includes(p.id))return cb({error:'No se encuentra el grupo de esta misión.'});if(inst.participants.some(id=>!r.players.get(id)?.alive))return cb({error:'Falta un participante. El organizador debe reasignar el grupo.'});inst.completedBy.add(p.id);if(inst.participants.every(id=>inst.completedBy.has(id))){for(const id of inst.participants){const q=r.players.get(id),match=q?.assignedTasks?.find(x=>x.id===t.id);if(match){match.completed=true;match.waitingPartner=false;}}}else t.waitingPartner=true;}else t.completed=true;r.completedTasks=completedCount(r);r.totalTaskAssignments=taskRecords(r).length;const won=checkGameWinner(r);if(!won&&t.completed)notifyRoom(r,'Misión completada','Se ha actualizado el progreso general.','task');broadcast(r);sendPrivate(r);cb({ok:true,completed:t.completed,waitingPartner:!!t.waitingPartner,shared:!!shared});});
  socket.on('game:task-proof',({taskId,dataUrl},cb=()=>{})=>{const r=findRoom(socket.id),p=r?.players.get(socket.id);if(!r||r.status!=='playing'||!p?.alive)return cb({error:'No puedes subir una prueba ahora.'});if(r.powerEvent)return cb({error:'Evento de emergencia activo: las misiones están pausadas.'});const t=(r.survivalTasks||[]).find(x=>x.id===taskId&&[19,24].includes(x.missionId))||(p.assignedTasks||[]).find(x=>x.id===taskId&&[19,24].includes(x.missionId));if(!t)return cb({error:'La misión con fotografía no está asignada a tu jugador ni a los objetivos comunes.'});if(typeof dataUrl!=='string'||!/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl)||dataUrl.length>850000)return cb({error:'La imagen no es válida o pesa demasiado.'});t.photoProof=dataUrl;t.completed=true;if(t.missionId===19)r.jasonTrophy={playerId:p.id,playerName:p.name,photo:dataUrl,completedAt:Date.now()};if(t.missionId===24)r.selfieTrophy={playerId:p.id,playerName:p.name,object:t.selfieObject||'objeto sorpresa',photo:dataUrl,completedAt:Date.now()};r.completedTasks=completedCount(r);r.totalTaskAssignments=taskRecords(r).length;const won=checkGameWinner(r);if(!won)notifyRoom(r,'Misión completada','Se ha actualizado el progreso general.','task');broadcast(r);sendPrivate(r);cb({ok:true});});
  socket.on('game:change-partner',({taskId,newPartnerId},cb=()=>{})=>{
    const r=findRoom(socket.id),p=r?.players.get(socket.id),replacement=r?.players.get(newPartnerId);
    if(!r||r.status!=='playing'||!p?.alive)return cb({error:'No puedes cambiar de grupo ahora.'});
    const t=(p.assignedTasks||[]).find(x=>x.id===taskId&&x.type==='pair');
    const inst=r.taskInstances.get(taskId);
    if(!t||t.completed||!inst||!inst.participants.includes(p.id))return cb({error:'No se encuentra esa misión de grupo pendiente.'});
    const oldOthers=inst.participants.filter(id=>id!==p.id);
    if(oldOthers.every(id=>r.players.get(id)?.alive&&r.players.get(id)?.connected))return cb({error:'Solo puedes cambiar de grupo si alguien está eliminado o desconectado.'});
    if(!replacement?.alive||!replacement.connected||inst.participants.includes(replacement.id))return cb({error:'Elige a otro jugador vivo y conectado.'});
    const participants=[p.id,...oldOthers.filter(id=>r.players.get(id)?.alive&&r.players.get(id)?.connected),replacement.id];
    inst.participants=participants;inst.completedBy=new Set();
    if(inst.missionId===2&&!participants.includes(inst.describerId))inst.describerId=pick(participants);
    const template=t;
    for(const q of r.players.values())q.assignedTasks=(q.assignedTasks||[]).filter(x=>x.id!==taskId||participants.includes(q.id));
    for(const id of participants){
      const q=r.players.get(id);if(!q)continue;
      let record=q.assignedTasks.find(x=>x.id===taskId);
      if(!record){record={...template,completed:false,waitingPartner:false};q.assignedTasks.push(record);}
      const others=participants.filter(otherId=>otherId!==id);
      record.partnerIds=others;record.partnerId=others[0]||null;record.completed=false;record.waitingPartner=false;
      record.isDescriber=inst.describerId===id;record.imageCard=record.isDescriber?inst.imageCard:null;
    }
    r.totalTaskAssignments=taskRecords(r).length;r.completedTasks=completedCount(r);
    broadcast(r);sendPrivate(r);cb({ok:true});
  });
  socket.on('game:partner-alert',({taskId},cb=()=>{})=>{const r=findRoom(socket.id),p=r?.players.get(socket.id);if(!r||r.status!=='playing'||!p?.alive)return cb({error:'No puedes enviar avisos ahora.'});const t=(p.assignedTasks||[]).find(x=>x.id===taskId&&x.type==='pair');const instance=r.taskInstances.get(taskId);if(!t||!instance)return cb({error:'Esta no es una misión de grupo.'});if(t.lastAlertAt&&Date.now()-t.lastAlertAt<15000)return cb({error:'Espera unos segundos antes de volver a avisar.'});t.lastAlertAt=Date.now();const partners=instance.participants.filter(id=>id!==p.id).map(id=>r.players.get(id)).filter(x=>x?.alive&&x.connected);if(!partners.length)return cb({error:'No hay compañeros conectados en este grupo.'});for(const partner of partners)io.to(partner.id).emit('partner:alert',{from:p.name,title:mission(t.missionId).title});cb({ok:true});});
  socket.on('game:elimination-request',({targetId},cb=()=>{})=>{const r=findRoom(socket.id),killer=r?.players.get(socket.id),target=r?.players.get(targetId);if(!r||r.status!=='playing'||!killer?.alive||killer.role!=='IMPOSTOR')return cb({error:'Solo un impostor activo puede solicitar una eliminación secreta.'});if(!target||!target.alive||target.id===killer.id)return cb({error:'Ese jugador no está disponible.'});if(Date.now()<(killer.nextEliminationAt||0))return cb({error:'Eliminación en recarga: espera '+Math.ceil((killer.nextEliminationAt-Date.now())/1000)+' segundos.'});for(const [id,q] of r.eliminationRequests)if(q.expiresAt<Date.now())r.eliminationRequests.delete(id);if([...r.eliminationRequests.values()].some(q=>q.killerId===killer.id||q.targetId===target.id))return cb({error:'Ya hay una solicitud pendiente para ti o para ese jugador.'});const id=crypto.randomUUID();r.eliminationRequests.set(id,{killerId:killer.id,targetId:target.id,expiresAt:Date.now()+90000});killer.nextEliminationAt=Date.now()+15000;sendOne(r,killer);io.to(target.id).emit('elimination:pending',{requestId:id});cb({ok:true,message:'Solicitud privada enviada. Esperando confirmación del jugador.'});});
  socket.on('game:power-lights',(_,cb=()=>{})=>{
    const r=findRoom(socket.id),p=r?.players.get(socket.id),now=Date.now();
    if(!r||r.status!=='playing'||!p?.alive||p.role!=='IMPOSTOR')return cb({error:'Solo un impostor activo puede activar este poder.'});
    if(r.powerEvent)return cb({error:'Ya hay un evento de emergencia activo.'});
    if(now<(p.nextPowerAt||0))return cb({error:'Poder en recarga: espera '+Math.ceil((p.nextPowerAt-now)/1000)+' segundos.'});
    const zones=[{name:'Salón',weight:35},{name:'Cocina',weight:25},{name:'Pasillo',weight:20},{name:'Entrada',weight:10},{name:'Zona común',weight:10}];
    let roll=crypto.randomInt(100),zone=zones.find(z=>(roll-=z.weight)<0)?.name||'Salón';
    const id=crypto.randomUUID();
    // Safety: this is a light-on check in a shared, accessible area; never order lights off or require entering dark rooms.
    if(connectedLiving(r).length<2)return cb({error:'Se necesitan dos participantes conectados para confirmar el evento.'});
    r.powerEvent={id,kind:'lights',title:'¡ALERTA DE ENERGÍA!',zone,action:'ENCENDER LA LUZ',endsAt:now+60000,confirmed:new Set(),total:2};
    p.nextPowerAt=now+120000;sendOne(r,p);
    io.to(r.code).emit('power:event',{id,title:r.powerEvent.title,zone,action:r.powerEvent.action,endsAt:r.powerEvent.endsAt,total:2});
    broadcast(r);sendPrivate(r);
    r.powerEventTimer=setTimeout(()=>{if(!r.powerEvent||r.powerEvent.id!==id)return;r.powerEvent=null;r.powerEventTimer=null;io.to(r.code).emit('power:ended',{id,message:'Se ha agotado el minuto. Las misiones vuelven a estar disponibles.'});broadcast(r);sendPrivate(r);},60000);
    cb({ok:true,endsAt:r.powerEvent.endsAt});
  });
  socket.on('game:power-qr',(_,cb=()=>{})=>{
    const r=findRoom(socket.id),p=r?.players.get(socket.id),now=Date.now();
    if(!r||r.status!=='playing'||!p?.alive||p.role!=='IMPOSTOR')return cb({error:'Solo un impostor activo puede activar este sabotaje.'});
    if(r.powerEvent)return cb({error:'Ya hay una ventaja activa.'});
    if(now<(p.nextQrPowerAt||0))return cb({error:'Ventaja QR en recarga: espera '+Math.ceil((p.nextQrPowerAt-now)/1000)+' segundos.'});
    const id=crypto.randomUUID();
    r.powerEvent={id,kind:'qr',title:'¡SABOTAJE DE FICHAS!',zone:'FICHAS 24 Y 25',action:'ESCANEA LOS DOS CÓDIGOS QR',endsAt:now+60000,scanned:new Set(),total:2};
    p.nextQrPowerAt=now+180000;sendOne(r,p);
    io.to(r.code).emit('power:event',{id,kind:'qr',title:r.powerEvent.title,zone:r.powerEvent.zone,action:r.powerEvent.action,endsAt:r.powerEvent.endsAt,total:2,scannedCards:[]});
    broadcast(r);sendPrivate(r);
    r.powerEventTimer=setTimeout(()=>{if(!r.powerEvent||r.powerEvent.id!==id)return;r.powerEvent=null;r.powerEventTimer=null;io.to(r.code).emit('power:ended',{id,kind:'qr',message:'Se ha agotado el minuto. Las misiones vuelven a estar disponibles.'});broadcast(r);sendPrivate(r);},60000);
    cb({ok:true,endsAt:r.powerEvent.endsAt});
  });
  socket.on('game:power-scan',({token},cb=()=>{})=>{
    const r=findRoom(socket.id),p=r?.players.get(socket.id),ev=r?.powerEvent;
    if(!r||r.status!=='playing'||!p?.alive)return cb({error:'Solo un participante vivo puede escanear estas fichas.'});
    if(!ev||ev.kind!=='qr')return cb({error:'No hay un sabotaje QR activo ahora mismo.'});
    const number=CARD_NUMBER_BY_TOKEN.get(String(token||'').trim());
    if(![24,25].includes(number))return cb({error:'Este sabotaje solo acepta las fichas 24 y 25.'});
    if(ev.scanned.has(number))return cb({ok:true,alreadyScanned:true,scanned:Array.from(ev.scanned),total:2});
    ev.scanned.add(number);
    io.to(r.code).emit('power:progress',{id:ev.id,kind:'qr',scanned:ev.scanned.size,scannedCards:Array.from(ev.scanned),total:2});
    if(ev.scanned.size>=2){
      if(r.powerEventTimer)clearTimeout(r.powerEventTimer);r.powerEventTimer=null;r.powerEvent=null;
      io.to(r.code).emit('power:ended',{id:ev.id,kind:'qr',message:'¡Fichas 24 y 25 escaneadas! El sabotaje ha terminado.'});broadcast(r);sendPrivate(r);
    }else{broadcast(r);sendPrivate(r);}
    cb({ok:true,scanned:Array.from(ev.scanned),total:2});
  });
  socket.on('game:power-confirm',({eventId},cb=()=>{})=>{
    const r=findRoom(socket.id),p=r?.players.get(socket.id),ev=r?.powerEvent;
    if(!r||r.status!=='playing'||!p?.alive||!ev||ev.kind==='qr'||ev.id!==eventId)return cb({error:'El evento ya no está activo.'});
    if(ev.confirmed.has(p.id))return cb({ok:true,alreadyConfirmed:true,confirmed:ev.confirmed.size});
    ev.confirmed.add(p.id);io.to(r.code).emit('power:progress',{id:ev.id,kind:'lights',confirmed:ev.confirmed.size,total:2});
    if(ev.confirmed.size>=2){if(r.powerEventTimer)clearTimeout(r.powerEventTimer);r.powerEventTimer=null;r.powerEvent=null;io.to(r.code).emit('power:ended',{id:ev.id,message:'Dos participantes han confirmado. La alerta de energía ha terminado.'});broadcast(r);sendPrivate(r);}
    else broadcast(r);
    cb({ok:true,confirmed:ev.confirmed.size});
  });
  socket.on('game:elimination-response',({requestId,confirm},cb=()=>{})=>{const r=findRoom(socket.id),p=r?.players.get(socket.id),q=r?.eliminationRequests.get(requestId);if(!r||!p||!q||q.targetId!==p.id)return cb({error:'La solicitud ya no está disponible.'});r.eliminationRequests.delete(requestId);if(q.expiresAt<Date.now()){io.to(q.killerId).emit('elimination:result',{ok:false,message:'La solicitud ha caducado.'});return cb({error:'La solicitud ha caducado.'});}if(confirm&&p.alive&&r.status==='playing'){p.alive=false;const killer=r.players.get(q.killerId);if(killer)killer.eliminations=(killer.eliminations||0)+1;transferPendingTasksToSurvival(r,p);cancelRequestsFor(r,p.id);checkGameWinner(r);broadcast(r);sendPrivate(r);io.to(q.killerId).emit('elimination:result',{ok:true,message:'El jugador ha confirmado la eliminación.'});cb({ok:true,eliminated:true});}else{io.to(q.killerId).emit('elimination:result',{ok:false,message:'La otra persona no ha confirmado la solicitud.'});cb({ok:true,eliminated:false});}});
  socket.on('game:report-discovery',({playerId},cb=()=>{})=>{const r=findRoom(socket.id),reporter=r?.players.get(socket.id),found=r?.players.get(playerId);if(!r||r.status!=='playing'||!reporter?.alive)return cb({error:'No puedes convocar una reunión ahora.'});if(!found||found.alive||found.discovered||found.ejected)return cb({error:'No se ha encontrado a ese jugador o ya se ha reportado.'});found.discovered=true;r.meeting={reporterId:reporter.id,bodyPlayerId:found.id,votes:new Map(),phase:'discussion',discussionEndsAt:Date.now()+r.config.debateMinutes*60000};r.status='meeting';r.meetingCount=(r.meetingCount||0)+1;r.lastMeetingResult=null;if(r.meetingTimer)clearTimeout(r.meetingTimer);r.meetingTimer=setTimeout(()=>beginMeetingVoting(r),r.config.debateMinutes*60000);broadcast(r);sendPrivate(r);notifyRoom(r,'¡Reunión de emergencia!','Se ha reportado un jugador eliminado.','meeting');cb({ok:true,discussionEndsAt:r.meeting.discussionEndsAt});});
  socket.on('game:vote',({targetId},cb=()=>{})=>{const r=findRoom(socket.id),p=r?.players.get(socket.id);if(!r||r.status!=='meeting'||!r.meeting||r.meeting.phase!=='voting'||!p?.alive)return cb({error:r?.meeting?.phase==='discussion'?'El debate sigue abierto. La votación comenzará al terminar los tres minutos.':'No puedes votar en esta reunión.'});if(r.meeting.votes.has(p.id))return cb({error:'Ya has votado.'});const choice=targetId==='SKIP'?'SKIP':String(targetId||'');if(choice!=='SKIP'&&(!r.players.get(choice)?.alive||!r.players.get(choice)?.connected))return cb({error:'Ese jugador no está disponible para votar.'});r.meeting.votes.set(p.id,choice);p.votesCast=(p.votesCast||0)+1;r.totalVotes=(r.totalVotes||0)+1;if(connectedLiving(r).every(q=>r.meeting.votes.has(q.id)))resolveMeeting(r);else{broadcast(r);sendPrivate(r);}cb({ok:true});});
  socket.on('disconnect',()=>{
    for(const r of rooms.values()){
      const p=r.players.get(socket.id);
      if(!p)continue;
      p.connected=false;
      if(r.hostId===socket.id){
        const next=[...r.players.values()].find(x=>x.connected);
        r.hostId=next?.id||null;
      }
      if(['playing','meeting','paused'].includes(r.status)&&p.alive){
        clearDisconnectTimer(r,p.id);
        const playerId=p.id;
        const timer=setTimeout(()=>{
          const current=r.players.get(playerId);
          if(current!==p||p.connected||!p.alive){
            clearDisconnectTimer(r,playerId);
            return;
          }
          clearDisconnectTimer(r,playerId);
          p.alive=false;
          transferPendingTasksToSurvival(r,p);
          cancelRequestsFor(r,playerId);
          const ended=checkGameWinner(r);
          if(!ended&&r.meeting?.phase==='voting'&&connectedLiving(r).every(q=>r.meeting.votes.has(q.id))){
            resolveMeeting(r);
          }
          if(r.status!=='finished'){
            notifyRoom(r,'Jugador desconectado','Ha terminado el tiempo de reconexión. Sus misiones pendientes pasan a los supervivientes.','warning');
          }
          broadcast(r);
          sendPrivate(r);
        },DISCONNECT_GRACE_MS);
        r.disconnectTimers.set(playerId,timer);
      }
      if(r.status==='countdown')maybeStart(r);
      if(r.meeting&&r.meeting.phase==='voting')resolveMeeting(r);
      broadcast(r);
      sendPrivate(r);
      break;
    }
  });
});
server.listen(PORT,()=>console.log('Among Fest escuchando en http://localhost:'+PORT));