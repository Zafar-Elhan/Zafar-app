const express=require('express'),http=require('http'),fs=require('fs'),crypto=require('crypto');
const app=express(),server=http.createServer(app),io=new (require('socket.io').Server)(server);
let db={users:{},messages:[],sessions:{}};
try{db=JSON.parse(fs.readFileSync('data.json'))}catch{}
const save=()=>fs.writeFileSync('data.json',JSON.stringify(db));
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
io.use((s,next)=>{const u=db.sessions[s.handshake.auth.token];if(!u)return next(new Error('auth'));s.data.user=u;next()});
const online=u=>io.sockets.adapter.rooms.has(u);
const list=u=>db.users[u].contacts.map(c=>({name:c,online:online(c)}));
const refresh=u=>io.to(u).emit('contacts',list(u));
io.on('connection',s=>{const me=s.data.user,friend=u=>db.users[me].contacts.includes(u);
 s.join(me);refresh(me);db.users[me].contacts.forEach(refresh);
 s.on('add',(name,cb)=>{const u=String(name).toLowerCase();
  if(u===me||!Object.hasOwn(db.users,u))return cb?.('No user with that username.');
  if(!friend(u)){db.users[me].contacts.push(u);db.users[u].contacts.push(me);save()}
  refresh(me);refresh(u);cb?.()});
 s.on('history',(w,cb)=>cb?.(db.messages.filter(m=>(m.from===me&&m.to===w)||(m.from===w&&m.to===me)).slice(-100)));
 s.on('message',d=>{if(!d||!friend(d.to)||!d.text)return;const m={from:me,to:d.to,text:String(d.text).slice(0,2000),at:Date.now()};
  db.messages.push(m);save();io.to(me).to(d.to).emit('message',m)});
 s.on('signal',d=>{if(d&&friend(d.to))io.to(d.to).emit('signal',{...d,from:me})});
 s.on('disconnect',()=>db.users[me].contacts.forEach(refresh));
});
server.listen(process.env.PORT||3000,()=>console.log('Open http://localhost:'+(process.env.PORT||3000)));
