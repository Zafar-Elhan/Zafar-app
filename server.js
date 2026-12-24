const express=require('express'),http=require('http'),fs=require('fs'),crypto=require('crypto');
const app=express(),server=http.createServer(app),io=new (require('socket.io').Server)(server);
let db={users:{},messages:[],sessions:{}},mongo,timer;const memory=new Map();
const save=()=>{if(!mongo)return fs.writeFileSync('data.json',JSON.stringify(db));
 clearTimeout(timer);timer=setTimeout(()=>mongo.collection('state').replaceOne({_id:'main'},{users:db.users,sessions:db.sessions},{upsert:true}).catch(console.error),200)};
const add=m=>{db.messages.push(m);if(mongo)mongo.collection('messages').insertOne({...m}).catch(console.error);else save();
 io.to(m.from).to(m.to).emit('message',m);refresh(m.from);refresh(m.to)};
async function init(){const uri=process.env.MONGODB_URI;
 if(!uri){try{db=JSON.parse(fs.readFileSync('data.json'))}catch{}return}
 const {MongoClient}=require('mongodb');mongo=(await new MongoClient(uri).connect()).db('zafar');
 const st=await mongo.collection('state').findOne({_id:'main'});if(st){db.users=st.users;db.sessions=st.sessions}
 db.messages=await mongo.collection('messages').find({},{projection:{_id:0}}).sort({at:1}).toArray()}
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
app.use(express.json());app.use(express.static('public'));
function session(u){const t=crypto.randomBytes(24).toString('hex');db.sessions[t]=u;save();return{token:t,username:u}}
app.post('/register',(q,r)=>{const {email='',username='',password=''}=q.body,u=String(username).toLowerCase();
 if(!/^\S+@\S+\.\S+$/.test(email)||!/^[a-z0-9_]{3,20}$/.test(u)||String(password).length<8)
  return r.status(400).json({error:'Use a real email, a username of 3-20 letters or numbers, and 8+ password characters.'});
 if(Object.hasOwn(db.users,u)||Object.values(db.users).some(x=>x.email===email))return r.status(409).json({error:'Email or username already taken.'});
 const salt=crypto.randomBytes(16).toString('hex');
 db.users[u]={email,salt,pass:hash(String(password),salt),contacts:[]};r.json(session(u))});
app.post('/login',(q,r)=>{const {email,password=''}=q.body;
 const e=Object.entries(db.users).find(([,x])=>x.email===email);
 if(!e||hash(String(password),e[1].salt)!==e[1].pass)return r.status(401).json({error:'Wrong email or password.'});
 r.json(session(e[0]))});
app.post('/send',express.raw({type:()=>true,limit:'8mb'}),async(q,r)=>{
 const me=db.sessions[q.get('x-token')],to=String(q.query.to);
 if(!me||!db.users[me].contacts.includes(to)||!q.body?.length)return r.sendStatus(403);
 const id=crypto.randomBytes(24).toString('hex'),name=String(q.query.name||'file').slice(0,80),type=String(q.query.type||'');
 try{if(mongo)await mongo.collection('files').insertOne({_id:id,name,type,data:q.body});else memory.set(id,{name,type,data:q.body})}
 catch(e){console.error(e);return r.sendStatus(500)}
 add({from:me,to,text:name,at:Date.now(),file:{id,name,type}});r.sendStatus(200)});
app.get('/file/:id',async(q,r)=>{const f=mongo?await mongo.collection('files').findOne({_id:q.params.id}):memory.get(q.params.id);
 if(!f)return r.sendStatus(404);
 const safe=/^(image\/(jpeg|png|gif|webp)|video\/(mp4|webm|quicktime))$/.test(f.type);
 r.set({'Content-Type':safe?f.type:'application/octet-stream','X-Content-Type-Options':'nosniff','Content-Security-Policy':'sandbox'});
 if(!safe)r.attachment(f.name);
 r.send(Buffer.from(f.data.buffer&&mongo?f.data.buffer:f.data))});
io.use((s,next)=>{const u=db.sessions[s.handshake.auth.token];if(!u)return next(new Error('auth'));s.data.user=u;next()});
const online=u=>io.sockets.adapter.rooms.has(u);
const card=u=>{const x=db.users[u];return{name:u,display:x.display||u,about:x.about||'Available',photo:x.photo||''}};
const list=u=>db.users[u].contacts.map(c=>{const m=db.messages.findLast(m=>(m.from===u&&m.to===c)||(m.from===c&&m.to===u));
 return{...card(c),online:online(c),last:m?.text||'',at:m?.at||0}}).sort((a,b)=>b.at-a.at);
const refresh=u=>{io.to(u).emit('me',{...card(u),email:db.users[u].email});io.to(u).emit('contacts',list(u))};
io.on('connection',s=>{const me=s.data.user,friend=u=>db.users[me].contacts.includes(u);
 s.join(me);refresh(me);db.users[me].contacts.forEach(refresh);
 s.on('add',(name,cb)=>{const u=String(name).toLowerCase();
  if(u===me||!Object.hasOwn(db.users,u))return cb?.('No user with that username.');
  if(!friend(u)){db.users[me].contacts.push(u);db.users[u].contacts.push(me);save()}
  refresh(me);refresh(u);cb?.()});
 s.on('profile',(d,cb)=>{if(!d)return;const x=db.users[me],p=String(d.photo||'');
  if(p&&(p.length>100000||!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(p)))return cb?.('That photo could not be saved.');
  x.display=String(d.display||'').trim().slice(0,30);x.about=String(d.about||'').trim().slice(0,100);x.photo=p;save();
  refresh(me);x.contacts.forEach(refresh);cb?.()});
 s.on('account',(d,cb)=>{if(!d)return;const x=db.users[me],email=String(d.email||'').trim(),pw=String(d.password||'');
  if(hash(String(d.current||''),x.salt)!==x.pass)return cb?.('Your current password is wrong.');
  if(!/^\S+@\S+\.\S+$/.test(email)||Object.entries(db.users).some(([n,y])=>n!==me&&y.email===email))return cb?.('That email is not valid or is already used.');
  if(pw&&pw.length<8)return cb?.('The new password needs 8 or more characters.');
  x.email=email;if(pw){x.pass=hash(pw,x.salt);for(const [t,n] of Object.entries(db.sessions))if(n===me&&t!==s.handshake.auth.token)delete db.sessions[t]}
  save();refresh(me);cb?.()});
 s.on('history',(w,cb)=>cb?.(db.messages.filter(m=>(m.from===me&&m.to===w)||(m.from===w&&m.to===me)).slice(-100)));
 s.on('message',d=>{if(!d||!friend(d.to))return;const audio=String(d.audio||'');
  if(audio?(audio.length>700000||!/^data:audio\/(webm|mp4|ogg)[^,]*;base64,[A-Za-z0-9+\/=]+$/.test(audio)):!d.text)return;
  const m={from:me,to:d.to,text:audio?'Voice message':String(d.text).slice(0,2000),at:Date.now(),...(audio&&{audio})};
  add(m)});
 s.on('signal',d=>{if(d&&friend(d.to))io.to(d.to).emit('signal',{...d,from:me})});
 s.on('disconnect',()=>db.users[me].contacts.forEach(refresh));
});
init().then(()=>server.listen(process.env.PORT||3000,()=>console.log('Open http://localhost:'+(process.env.PORT||3000))));
