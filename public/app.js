const $=id=>document.getElementById(id);
const invite=new URLSearchParams(location.search).get('add');
const ICE_SERVERS=window.ICE_SERVERS||[{urls:'stun:stun.l.google.com:19302'}];
let socket,me,peer,pc,stream,callWith,offer,queue=[],people=[],mine,photo,unread={},answering=false;
$('auth').onsubmit=async e=>{e.preventDefault();
 const r=await fetch('/'+e.submitter.value,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email:$('email').value,username:$('username').value,password:$('password').value})});
 const d=await r.json();if(!r.ok)return $('err').textContent=d.error;
 localStorage.session=JSON.stringify(d);start(d)};
function start({token,username}){me=username;$('auth').hidden=true;$('app').hidden=false;$('who').textContent='@'+me;
 socket=io({auth:{token}});
 socket.on('connect_error',e=>{if(e.message==='auth')logout()});
 socket.once('connect',()=>{if(invite&&invite!==me)add(invite)});
 socket.on('me',p=>{mine=p;paint($('myphoto'),p)});
 socket.on('contacts',c=>{people=c;render()});
 socket.on('message',m=>{if(m.from!==me)beep(880,.15);if(m.from===peer||m.to===peer)show(m);else{unread[m.from]=(unread[m.from]||0)+1;render()}});
 socket.on('signal',signal)}
function logout(){localStorage.removeItem('session');location.reload()}
$('logout').onclick=logout;
const add=n=>socket.emit('add',n,err=>err&&alert(err));
$('add').onsubmit=e=>{e.preventDefault();add($('friend').value.trim());$('friend').value=''};
$('share').onclick=async()=>{const url=location.origin+'/?add='+me;
 if(navigator.share)navigator.share({url}).catch(()=>{});else prompt('Copy your invite link',url)};
const el=(tag,cls,text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e};
const time=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
function paint(e,p){const label=(p?.display||p?.name||'?')[0].toUpperCase();e.textContent=p?.photo?'':label;e.style.backgroundImage=p?.photo?`url(${p.photo})`:''}
function render(){const q=$('search').value.toLowerCase();
 $('contacts').replaceChildren(...people.filter(p=>(p.name+' '+p.display.toLowerCase()).includes(q)).map(p=>{
  const b=el('button','row'),pic=el('span','av'),mid=el('span','mid'),end=el('span','end',p.at?time(p.at):'');paint(pic,p);
  mid.append(el('b','',p.display||p.name),el('small','',p.last||p.about||''));if(unread[p.name])end.append(el('i','',unread[p.name]));
  b.append(pic,mid,end);b.onclick=()=>open(p.name);return b}));
 if(!people.length)$('contacts').append(el('p','empty','No contacts yet. Add a username or share your invite link.'));
 const p=people.find(x=>x.name===peer);if(p){$('peer').textContent=p.display||p.name;$('status2').textContent=p.online?'online':p.about;paint($('peerphoto'),p)}}
$('search').oninput=render;
function open(n){peer=n;delete unread[n];document.body.classList.add('chatting');render();
 socket.emit('history',n,h=>{$('msgs').replaceChildren();h.forEach(show)})}
$('back').onclick=()=>{peer=null;document.body.classList.remove('chatting')};
function show(m){const d=el('div','m'+(m.from===me?' me':''),m.audio||m.file?'':m.text);if(m.file){const f=m.file,u='/file/'+f.id;let x;
 if(/^image\/(jpeg|png|gif|webp)$/.test(f.type)){x=el('img','');x.src=u;x.alt=f.name}else if(/^video\/(mp4|webm|quicktime)$/.test(f.type)){x=el('video','');x.controls=true;x.playsInline=true;x.src=u}else{x=el('a','','📄 '+f.name);x.href=u;x.download=f.name}d.append(x)}if(m.audio){const a=el('audio','');a.controls=true;a.src=m.audio;d.append(a)}d.append(el('time','',time(m.at)));$('msgs').append(d);d.scrollIntoView()}
$('myphoto').onclick=()=>{photo=mine.photo;$('dname').value=mine.display;$('about').value=mine.about;paint($('preview'),mine);$('uname').textContent='Username: @'+me;$('myemail').value=mine.email;$('newpass').value=$('curpass').value='';$('profile').showModal()};
$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;
 try{const img=await createImageBitmap(f),c=document.createElement('canvas'),n=Math.min(img.width,img.height);c.width=c.height=192;
  c.getContext('2d').drawImage(img,(img.width-n)/2,(img.height-n)/2,n,n,0,0,192,192);
  photo=c.toDataURL('image/jpeg',.8);paint($('preview'),{photo,display:mine.display})}catch{alert('Choose a different photo.')}};
$('saveprofile').onclick=()=>socket.emit('profile',{display:$('dname').value,about:$('about').value,photo},err=>err?alert(err):$('profile').close());
$('saveaccount').onclick=()=>socket.emit('account',{email:$('myemail').value,password:$('newpass').value,current:$('curpass').value},
 err=>{alert(err||'Account saved.');if(!err)$('newpass').value=$('curpass').value=''});
let rec;
$('mic').onclick=async()=>{if(rec)return rec.stop();if(!peer)return;const to=peer;
 try{const s=await navigator.mediaDevices.getUserMedia({audio:true}),parts=[];
  rec=new MediaRecorder(s,{audioBitsPerSecond:24000});rec.ondataavailable=e=>parts.push(e.data);
  const limit=setTimeout(()=>rec?.stop(),60000);
  rec.onstop=()=>{clearTimeout(limit);s.getTracks().forEach(t=>t.stop());const r=new FileReader();
   r.onload=()=>socket.emit('message',{to,audio:r.result});r.readAsDataURL(new Blob(parts,{type:rec.mimeType}));rec=null;$('mic').textContent='🎤'};
  rec.start();$('mic').textContent='Stop & send'}catch(e){alert('Could not record. '+e.name)}};
let facing='user';
$('mute').onclick=()=>{const t=stream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;$('mute').textContent=t.enabled?'Mute':'Unmute'}};
$('flip').onclick=async()=>{const old=stream?.getVideoTracks()[0],sender=pc?.getSenders().find(x=>x.track?.kind==='video');if(!old||!sender)return;
 const next=facing==='user'?'environment':'user';old.stop();
 let t;try{t=(await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:next}}})).getVideoTracks()[0];facing=next}
 catch{alert('Could not switch camera.');t=(await navigator.mediaDevices.getUserMedia({video:{facingMode:facing}})).getVideoTracks()[0]}
 if(!stream)return t.stop();
 await sender.replaceTrack(t);stream.removeTrack(old);stream.addTrack(t);$('local').srcObject=stream};
$('cancel').onclick=()=>$('profile').close();
$('send').onclick=()=>{const t=$('text').value.trim();if(t&&peer){socket.emit('message',{to:peer,text:t});$('text').value=''}};
$('text').onkeydown=e=>{if(e.key==='Enter')$('send').click()};
const send=d=>socket.emit('signal',{to:callWith,...d});
function explainMediaError(e){
 if(e.name==='NotAllowedError')return 'Camera/mic permission was blocked by the browser or container. Open in Chrome/Safari (not an in-app browser) and allow Camera & Mic in Site Settings.';
 if(e.name==='NotReadableError')return 'Camera or mic is already in use by another app.';
 return `${e.name}: ${e.message}`}
async function media(video){
 if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera/microphone API is unavailable in this browser.');
 const constraints={audio:true,video:video?{facingMode:'user'}:false};
 try{stream=await navigator.mediaDevices.getUserMedia(constraints)}
 catch(err){
  if(video&&(err.name==='NotAllowedError'||err.name==='NotFoundError'||err.name==='NotReadableError')){
   stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
   $('call').className='voice'
  }else throw err}
 facing='user';$('mute').textContent='Mute';
 $('local').playsInline=true;$('local').muted=true;$('local').srcObject=stream;
 $('remote').playsInline=true;$('remote').autoplay=true;
 pc=new RTCPeerConnection({iceServers:ICE_SERVERS});
 stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.onicecandidate=e=>e.candidate&&send({ice:e.candidate});
 pc.oniceconnectionstatechange=()=>{
  console.log('ICE state:',pc.iceConnectionState,'PC state:',pc.connectionState);
  if(pc.iceConnectionState==='failed'){$('status').textContent='Connection failed (TURN/network blocked)';end()}
 };
 pc.ontrack=e=>{
  quiet();
  const rem=$('remote');
  rem.playsInline=true;rem.autoplay=true;rem.srcObject=e.streams[0];
  rem.play().catch(()=>{});
  $('status').textContent='In call with '+callWith
 }}
function screen(text,incoming){ring(incoming);$('call').hidden=false;$('status').textContent=text;$('accept').hidden=!incoming}
async function call(video){if(!peer||callWith)return;callWith=peer;$('call').className=video?'video':'voice';screen('Calling '+peer+'…');
 try{await media(video);await pc.setLocalDescription();send({sdp:pc.localDescription,video})}
 catch(e){alert('Could not use your microphone or camera. '+explainMediaError(e));end()}}
$('voice').onclick=()=>call(false);$('video').onclick=()=>call(true);
$('accept').onclick=async()=>{
 if(!offer||answering)return;answering=true;$('accept').disabled=true;$('accept').hidden=true;quiet();
 try{await media(!!offer.video);await pc.setRemoteDescription(offer.sdp);await flush();
  await pc.setLocalDescription();send({sdp:pc.localDescription});offer=null}
 catch(e){alert('Could not answer the call. '+explainMediaError(e));end()}
 finally{answering=false;$('accept').disabled=false}};
async function flush(){for(const c of queue.splice(0))await pc.addIceCandidate(c)}
async function signal(d){
 try{
  if(d.sdp?.type==='offer'){if(callWith)return socket.emit('signal',{to:d.from,busy:true});
   callWith=d.from;offer=d;$('call').className=d.video?'video':'voice';return screen((d.video?'Video':'Voice')+' call from '+d.from,true)}
  if(d.from!==callWith)return;
  if(d.bye||d.busy)return end(false);
  if(d.sdp){await pc?.setRemoteDescription(d.sdp);await flush()}
  if(d.ice){if(pc?.remoteDescription)await pc.addIceCandidate(d.ice);else queue.push(d.ice)}
 }catch(e){console.error('Signal error:',e)}}
function end(tell=true){quiet();if(tell&&callWith)send({bye:true});pc?.close();stream?.getTracks().forEach(t=>t.stop());
 pc=stream=callWith=offer=null;answering=false;$('accept').disabled=false;queue=[];$('remote').srcObject=$('local').srcObject=null;$('call').hidden=true}
$('end').onclick=()=>end();
if(localStorage.session){try{start(JSON.parse(localStorage.session))}catch{logout()}}
let audioCtx,ringer;
addEventListener('pointerdown',()=>{audioCtx||=new AudioContext();audioCtx.resume()});
function beep(freq,len,delay=0){if(!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain(),t=audioCtx.currentTime+delay;
 o.frequency.value=freq;g.gain.value=.15;o.connect(g).connect(audioCtx.destination);o.start(t);o.stop(t+len)}
function quiet(){clearInterval(ringer)}
function ring(incoming){quiet();const play=()=>{if(incoming){[0,.25,.5].forEach((d,i)=>beep(660+i*170,.2,d));navigator.vibrate?.(400)}else beep(440,.8)};play();ringer=setInterval(play,2500)}
$('attach').onclick=()=>{if(peer)$('pick').click()};
$('pick').onchange=async()=>{const f=$('pick').files[0],to=peer;$('pick').value='';if(!f||!to)return;
 if(f.size>8e6)return alert('Choose a file smaller than 8 MB.');$('attach').textContent='⏳';
 try{const tok=JSON.parse(localStorage.session||'{}').token||'';
  const r=await fetch('/send?'+new URLSearchParams({to,name:f.name,type:f.type}),{method:'POST',body:f,
   headers:{'Content-Type':'application/octet-stream','x-token':tok}});if(!r.ok)throw 0}
 catch{alert('Could not send the file.')}$('attach').textContent='📎'};
function theme(){const w=localStorage.wall||'',m=localStorage.mode||'',r=document.documentElement;
 w?r.style.setProperty('--wall',w):r.style.removeProperty('--wall');m?r.dataset.theme=m:delete r.dataset.theme;$('wall').value=w;$('mode').value=m}
$('wall').onchange=()=>{localStorage.wall=$('wall').value;theme()};
$('mode').onchange=()=>{localStorage.mode=$('mode').value;theme()};
theme();
