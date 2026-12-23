
const $=id=>document.getElementById(id);
const invite=new URLSearchParams(location.search).get('add');
let socket,me,peer,pc,stream,callWith,offer,queue=[];
$('auth').onsubmit=async e=>{e.preventDefault();
 const r=await fetch('/'+e.submitter.value,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email:$('email').value,username:$('username').value,password:$('password').value})});
 const d=await r.json();if(!r.ok)return $('err').textContent=d.error;
 localStorage.session=JSON.stringify(d);start(d)};
function start({token,username}){me=username;$('auth').hidden=true;$('app').hidden=false;$('who').textContent='@'+me;
 socket=io({auth:{token}});
 socket.on('connect_error',e=>{if(e.message==='auth')logout()});
 socket.once('connect',()=>{if(invite&&invite!==me)add(invite)});
 socket.on('contacts',c=>$('contacts').replaceChildren(...c.map(x=>{const b=document.createElement('button');
  b.textContent=x.name+(x.online?' (online)':'');b.onclick=()=>open(x.name);return b})));
 socket.on('message',m=>{if(m.from===peer||m.to===peer)show(m);else alert('New message from '+m.from)});
 socket.on('signal',signal)}
function logout(){localStorage.removeItem('session');location.reload()}
$('logout').onclick=logout;
const add=n=>socket.emit('add',n,err=>err&&alert(err));
$('add').onsubmit=e=>{e.preventDefault();add($('friend').value.trim());$('friend').value=''};
$('share').onclick=async()=>{const url=location.origin+'/?add='+me;
 if(navigator.share)navigator.share({url}).catch(()=>{});else prompt('Copy your invite link',url)};
function open(n){peer=n;$('peer').textContent=n;socket.emit('history',n,h=>{$('msgs').replaceChildren();h.forEach(show)})}
function show(m){const d=document.createElement('div');d.className='m'+(m.from===me?' me':'');d.textContent=m.text;$('msgs').append(d);d.scrollIntoView()}
$('send').onclick=()=>{const t=$('text').value.trim();if(t&&peer){socket.emit('message',{to:peer,text:t});$('text').value=''}};
$('text').onkeydown=e=>{if(e.key==='Enter')$('send').click()};
const send=d=>socket.emit('signal',{to:callWith,...d});
async function media(video){stream=await navigator.mediaDevices.getUserMedia({audio:true,video});$('local').srcObject=stream;
 pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
 stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.onicecandidate=e=>e.candidate&&send({ice:e.candidate});
 pc.ontrack=e=>{$('remote').srcObject=e.streams[0];$('status').textContent='In call with '+callWith}}
function screen(text,incoming){$('call').hidden=false;$('status').textContent=text;$('accept').hidden=!incoming}
async function call(video){if(!peer||callWith)return;callWith=peer;screen('Calling '+peer+'…');
 try{await media(video);await pc.setLocalDescription();send({sdp:pc.localDescription,video})}
 catch{alert('Could not use your microphone or camera.');end()}}
$('voice').onclick=()=>call(false);$('video').onclick=()=>call(true);
$('accept').onclick=async()=>{$('accept').hidden=true;
 try{await media(offer.video);await pc.setRemoteDescription(offer.sdp);await flush();
  await pc.setLocalDescription();send({sdp:pc.localDescription})}catch{alert('Could not answer the call.');end()}};
async function flush(){for(const c of queue.splice(0))await pc.addIceCandidate(c)}
async function signal(d){
 if(d.sdp?.type==='offer'){if(callWith)return socket.emit('signal',{to:d.from,busy:true});
  callWith=d.from;offer=d;return screen((d.video?'Video':'Voice')+' call from '+d.from,true)}
 if(d.from!==callWith)return;
 if(d.bye||d.busy)return end(false);
 if(d.sdp){await pc.setRemoteDescription(d.sdp);await flush()}
 if(d.ice){if(pc?.remoteDescription)await pc.addIceCandidate(d.ice);else queue.push(d.ice)}}
function end(tell=true){if(tell&&callWith)send({bye:true});pc?.close();stream?.getTracks().forEach(t=>t.stop());
 pc=stream=callWith=offer=null;queue=[];$('remote').srcObject=$('local').srcObject=null;$('call').hidden=true}
$('end').onclick=()=>end();
if(localStorage.session)start(JSON.parse(localStorage.session));
