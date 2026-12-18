import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import session from 'express-session';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: false } });
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data.json');
const defaultDB = { users: [], requests: [], friendships: [], messages: [], posts: [], likes: [] };
let db = defaultDB;
try { if (fs.existsSync(DB_PATH)) db = { ...defaultDB, ...JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) }; } catch { console.warn('Could not read data.json; starting a fresh local database.'); }
let saveQueue = Promise.resolve();
function saveDB() {
  saveQueue = saveQueue.then(() => fs.promises.writeFile(DB_PATH + '.tmp', JSON.stringify(db, null, 2)).then(() => fs.promises.rename(DB_PATH + '.tmp', DB_PATH)));
  return saveQueue;
}
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 1000 * 60 * 60 * 24 * 14 }
});
app.use(express.json({ limit: '3mb' }));
app.use(sessionMiddleware);
app.use(express.static(path.join(__dirname, 'public')));
io.engine.use(sessionMiddleware);

const clean = v => String(v ?? '').trim();
const publicUser = u => ({ id: u.id, username: u.username, name: u.name, bio: u.bio || '', avatar: u.avatar || '', createdAt: u.createdAt });
const me = req => db.users.find(u => u.id === req.session.userId);
const auth = (req, res, next) => { if (!me(req)) return res.status(401).json({ error: 'Please sign in to continue.' }); next(); };
const pair = (a,b) => [a,b].sort().join(':');
const areFriends = (a,b) => db.friendships.some(f => f.pair === pair(a,b));

app.get('/api/me', (req,res) => res.json({ user: me(req) ? publicUser(me(req)) : null }));
app.post('/api/register', async (req,res) => {
  const name = clean(req.body.name), username = clean(req.body.username).toLowerCase().replace(/[^a-z0-9_.]/g,'').slice(0,20), password = String(req.body.password || '');
  if (name.length < 2 || username.length < 3 || password.length < 8) return res.status(400).json({ error: 'Enter your name, a username (at least 3 characters) and a password (at least 8 characters).' });
  if (db.users.some(u => u.username === username)) return res.status(409).json({ error: 'That username is already taken.' });
  const user = { id: crypto.randomUUID(), name: name.slice(0,40), username, password: await bcrypt.hash(password, 12), bio: 'A little about me…', avatar: '', createdAt: new Date().toISOString() };
  db.users.push(user); req.session.userId = user.id; await saveDB(); res.json({ user: publicUser(user) });
});
app.post('/api/login', async (req,res) => {
  const username = clean(req.body.username).toLowerCase(), password = String(req.body.password || '');
  const user = db.users.find(u => u.username === username);
  if (!user || !(await bcrypt.compare(password, user.password))) return res.status(401).json({ error: 'That username and password do not match.' });
  req.session.userId = user.id; res.json({ user: publicUser(user) });
});
app.post('/api/logout', auth, (req,res) => req.session.destroy(() => res.json({ ok:true })));
app.patch('/api/profile', auth, async (req,res) => {
  const u = me(req); u.name = clean(req.body.name).slice(0,40) || u.name; u.bio = clean(req.body.bio).slice(0,140); u.avatar = clean(req.body.avatar).slice(0,500); await saveDB(); res.json({ user: publicUser(u) });
});
app.get('/api/users/search', auth, (req,res) => {
  const q = clean(req.query.q).toLowerCase().replace(/^@/,''); if (q.length < 2) return res.json({ users: [] });
  res.json({ users: db.users.filter(u => u.id !== me(req).id && (u.username.includes(q) || u.name.toLowerCase().includes(q))).slice(0,12).map(publicUser) });
});
app.post('/api/friends/request/:id', auth, async (req,res) => {
  const sender = me(req), receiver = db.users.find(u => u.id === req.params.id);
  if (!receiver || receiver.id === sender.id) return res.status(404).json({ error:'User not found.' });
  if (areFriends(sender.id, receiver.id)) return res.status(409).json({ error:'You are already friends.' });
  const exists = db.requests.find(r => r.status === 'pending' && ((r.from === sender.id && r.to === receiver.id) || (r.from === receiver.id && r.to === sender.id)));
  if (exists) return res.status(409).json({ error:'A friend request already exists.' });
  const request = { id: crypto.randomUUID(), from:sender.id, to:receiver.id, status:'pending', createdAt:new Date().toISOString() }; db.requests.push(request); await saveDB();
  io.to(`user:${receiver.id}`).emit('friend:request', { request: { ...request, from: publicUser(sender) } }); res.json({ ok:true });
});
app.get('/api/friends', auth, (req,res) => {
  const id = me(req).id;
  const friends = db.friendships.filter(f => f.a === id || f.b === id).map(f => publicUser(db.users.find(u => u.id === (f.a === id ? f.b : f.a)))).filter(Boolean);
  const incoming = db.requests.filter(r => r.to === id && r.status === 'pending').map(r => ({ id:r.id, from:publicUser(db.users.find(u => u.id === r.from)), createdAt:r.createdAt }));
  const outgoing = db.requests.filter(r => r.from === id && r.status === 'pending').map(r => r.to);
  res.json({ friends, incoming, outgoing });
});
app.post('/api/friends/request/:id/accept', auth, async (req,res) => {
  const r = db.requests.find(x => x.id === req.params.id && x.to === me(req).id && x.status === 'pending');
  if (!r) return res.status(404).json({ error:'Request not found.' });
  r.status = 'accepted'; db.friendships.push({ a:r.from, b:r.to, pair:pair(r.from,r.to), createdAt:new Date().toISOString() }); await saveDB();
  io.to(`user:${r.from}`).emit('friend:accepted', { user:publicUser(me(req)) }); res.json({ ok:true });
});
app.post('/api/friends/request/:id/decline', auth, async (req,res) => { const r=db.requests.find(x=>x.id===req.params.id && x.to===me(req).id && x.status==='pending'); if(!r)return res.status(404).json({error:'Request not found.'}); r.status='declined'; await saveDB(); res.json({ok:true}); });
app.get('/api/messages/:friendId', auth, (req,res) => {
  if (!areFriends(me(req).id, req.params.friendId)) return res.status(403).json({error:'Add this person as a friend before messaging.'});
  const messages = db.messages.filter(m => pair(m.from,m.to) === pair(me(req).id,req.params.friendId)).slice(-100).map(m => ({...m, mine:m.from===me(req).id})); res.json({messages});
});
app.post('/api/posts', auth, async (req,res) => {
  const text=clean(req.body.text).slice(0,1200), image=clean(req.body.image).slice(0,1_000_000);
  if(!text && !image)return res.status(400).json({error:'Write something or add a photo.'});
  const post={id:crypto.randomUUID(),userId:me(req).id,text,image,createdAt:new Date().toISOString()}; db.posts.unshift(post); await saveDB(); io.emit('post:new',{post:{...post,user:publicUser(me(req)),likes:0}}); res.json({post:{...post,user:publicUser(me(req)),likes:0}});
});
app.get('/api/posts', auth, (req,res) => {
  const posts=db.posts.slice(0,100).map(p=>({...p,user:publicUser(db.users.find(u=>u.id===p.userId)),likes:db.likes.filter(l=>l.postId===p.id).length,liked:db.likes.some(l=>l.postId===p.id&&l.userId===me(req).id)})).filter(p=>p.user); res.json({posts});
});
app.post('/api/posts/:id/like', auth, async (req,res) => {
  const post=db.posts.find(p=>p.id===req.params.id); if(!post)return res.status(404).json({error:'Post not found.'});
  const i=db.likes.findIndex(l=>l.postId===post.id&&l.userId===me(req).id); if(i>=0)db.likes.splice(i,1); else db.likes.push({postId:post.id,userId:me(req).id}); await saveDB(); io.emit('post:like',{postId:post.id,likes:db.likes.filter(l=>l.postId===post.id).length}); res.json({liked:i<0,likes:db.likes.filter(l=>l.postId===post.id).length});
});
app.get('/api/music/search', async (req,res) => {
  const term=clean(req.query.q).slice(0,120); if(!term)return res.json({tracks:[]});
  try { const r=await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=8&country=in`); const j=await r.json(); res.json({tracks:(j.results||[]).map(t=>({id:t.trackId,title:t.trackName,artist:t.artistName,album:t.collectionName,art:t.artworkUrl100,preview:t.previewUrl,link:t.trackViewUrl}))}); }
  catch { res.json({tracks:[]}); }
});
app.post('/api/chat', auth, async (req,res) => {
  try {
    const history=Array.isArray(req.body.messages)?req.body.messages.slice(-16):[];
    const system=`You are DIAUMI 16, a thoughtful AI companion created by Aum Hitesh Kannad. Speak naturally, respectfully and clearly. Support English, Hindi, Gujarati and Hinglish; match the user's language. Be concise for simple questions and detailed for technical questions. Never pretend to be Aum. Creator's public profile: Aum is a FY BCA student at Veerayatan Institute in Mandvi, Kutch, Gujarat, interested in AI, web development, programming, photography, editing and digital creativity. Projects: Beauty of Mandvi Kutch and ShopSiteBuilder. Portfolio: https://aumx27.netlify.app/. Do not disclose his exact date of birth or private information unless explicitly authorized. Be honest; never claim live trends without verification.`;
    // Ollama exposes an OpenAI-compatible endpoint locally. A key is optional for Ollama.
    const base=(process.env.AI_BASE_URL||'http://127.0.0.1:11434/v1').replace(/\/$/,'');
    const headers={'Content-Type':'application/json'};
    if(process.env.AI_API_KEY) headers.Authorization=`Bearer ${process.env.AI_API_KEY}`;
    const r=await fetch(`${base}/chat/completions`,{method:'POST',headers,body:JSON.stringify({model:process.env.AI_MODEL||'llama3.2',messages:[{role:'system',content:system},...history.map(m=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content||'').slice(0,8000)}))],temperature:.7})});
    const data=await r.json(); if(!r.ok)return res.status(r.status).json({error:data?.error?.message||'AI provider error.'}); res.json({reply:data.choices?.[0]?.message?.content||'I could not form a reply.'});
  } catch(e){res.status(503).json({error:'DIAUMI AI is not available. Start Ollama and run “ollama pull llama3.2”, then restart this app — or configure a compatible provider in .env.'});}
});

io.use((socket,next)=>sessionMiddleware(socket.request,{},next));
io.use((socket,next)=>{const userId=socket.request.session?.userId;if(!userId)return next(new Error('Sign in required'));socket.userId=userId;next();});
io.on('connection',socket=>{
  socket.join(`user:${socket.userId}`);
  socket.on('message:send',async payload=>{
    const to=clean(payload?.to), text=clean(payload?.text).slice(0,4000);
    if(!to||!text||!areFriends(socket.userId,to))return;
    const message={id:crypto.randomUUID(),from:socket.userId,to,text,createdAt:new Date().toISOString()}; db.messages.push(message); await saveDB();
    const outgoing={...message,mine:true}; io.to(`user:${to}`).emit('message:new',{...message,mine:false,user:publicUser(db.users.find(u=>u.id===socket.userId))}); socket.emit('message:sent',outgoing);
  });
});

app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
httpServer.listen(PORT,()=>console.log(`DIAUMI 16 is running at http://localhost:${PORT}`));
