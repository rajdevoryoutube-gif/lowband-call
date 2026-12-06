const express = require('express'), http = require('http'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { MongoClient, ObjectId } = require('mongodb');
const webpush = require('web-push');
const C = require('./config');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public')));
let db, vapidKeys;

// ---------- auth helpers (no extra dependencies) ----------
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const mac = s => crypto.createHmac('sha256', C.JWT_SECRET).update(s).digest('base64url');
const sign = p => { const b = b64(p); return b + '.' + mac(b); };
const verify = t => {
  try {
    const [b, s] = String(t).split('.'), e = mac(b);
    if (!s || s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null;
    return JSON.parse(Buffer.from(b, 'base64url'));
  } catch { return null; }
};
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const norm = n => String(n || '').replace(/[^\d+]/g, '');
const validNum = n => /^\+?\d{4,15}$/.test(n);
const pub = u => ({ number: u.number, name: u.name, settings: u.settings });
const auth = (req, res, next) => {
  const p = verify((req.headers.authorization || '').replace('Bearer ', ''));
  if (!p) return res.status(401).json({ error: 'Please sign in again' });
  req.num = p.n; next();
};
const wrap = f => (req, res) => f(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error' }); });

// ---------- REST API ----------
app.get('/health', (q, r) => r.send('ok'));
app.get('/config', (q, r) => r.json({ iceServers: C.ICE_SERVERS, ringTimeout: C.RING_TIMEOUT_SEC, vapid: vapidKeys && vapidKeys.publicKey }));

app.post('/api/register', wrap(async (req, res) => {
  const number = norm(req.body.number), name = String(req.body.name || '').trim().slice(0, 40), pw = String(req.body.password || '');
  if (!name) return res.status(400).json({ error: 'Enter your name' });
  if (!validNum(number)) return res.status(400).json({ error: 'Number must be 4 to 15 digits' });
  if (pw.length < 4) return res.status(400).json({ error: 'Password must be at least 4 characters' });
  if (await db.collection('users').findOne({ number })) return res.status(409).json({ error: 'This number is already registered' });
  const salt = crypto.randomBytes(16).toString('hex');
  const u = { number, name, salt, hash: hash(pw, salt), settings: { dnd: false, blocked: [], ringtone: 'classic', vibrate: true }, createdAt: new Date() };
  await db.collection('users').insertOne(u);
  res.json({ token: sign({ n: number }), me: pub(u) });
}));

app.post('/api/login', wrap(async (req, res) => {
  const number = norm(req.body.number), u = await db.collection('users').findOne({ number });
  if (!u || hash(String(req.body.password || ''), u.salt) !== u.hash) return res.status(401).json({ error: 'Wrong number or password' });
  res.json({ token: sign({ n: number }), me: pub(u) });
}));

app.get('/api/data', auth, wrap(async (req, res) => {
  const u = await db.collection('users').findOne({ number: req.num });
  if (!u) return res.status(401).json({ error: 'Please sign in again' });
  const contacts = await db.collection('contacts').find({ owner: req.num }).toArray();
  const calls = await db.collection('calls').find({ owner: req.num }).sort({ startedAt: -1 }).limit(500).toArray();
  res.json({ me: pub(u), contacts, calls });
}));

app.get('/api/user/:number', auth, wrap(async (req, res) => {
  const u = await db.collection('users').findOne({ number: norm(req.params.number) });
  res.json(u ? { exists: true, name: u.name } : { exists: false });
}));

app.post('/api/contacts', auth, wrap(async (req, res) => {
  const number = norm(req.body.number), name = String(req.body.name || '').trim().slice(0, 40);
  if (!name || !number) return res.status(400).json({ error: 'Name and number are required' });
  await db.collection('contacts').updateOne({ owner: req.num, number }, { $set: { name, fav: !!req.body.fav } }, { upsert: true });
  res.json({ ok: true });
}));
app.delete('/api/contacts/:number', auth, wrap(async (req, res) => {
  await db.collection('contacts').deleteOne({ owner: req.num, number: norm(req.params.number) });
  res.json({ ok: true });
}));

app.post('/api/settings', auth, wrap(async (req, res) => {
  const set = {}, b = req.body || {}, s = b.settings || {};
  if (typeof b.name === 'string' && b.name.trim()) set.name = b.name.trim().slice(0, 40);
  if ('dnd' in s) set['settings.dnd'] = !!s.dnd;
  if ('vibrate' in s) set['settings.vibrate'] = !!s.vibrate;
  if (['classic', 'chime', 'digital'].includes(s.ringtone)) set['settings.ringtone'] = s.ringtone;
  if (Array.isArray(s.blocked)) set['settings.blocked'] = s.blocked.map(norm).filter(Boolean).slice(0, 500);
  if (Object.keys(set).length) await db.collection('users').updateOne({ number: req.num }, { $set: set });
  res.json({ ok: true });
}));

app.post('/api/push', auth, wrap(async (req, res) => {
  const sub = req.body.subscription;
  if (!sub || !sub.endpoint || !sub.keys) return res.status(400).json({ error: 'Bad subscription' });
  await db.collection('users').updateOne({ number: req.num }, { $pull: { push: { endpoint: sub.endpoint } } });
  await db.collection('users').updateOne({ number: req.num }, { $push: { push: { $each: [sub], $slice: -5 } } });
  res.json({ ok: true });
}));
app.post('/api/decline', wrap(async (req, res) => {   // "Decline" button on the call notification (no app needed)
  const p = verify(req.body.dk), c = p && calls.get(p.c);
  if (c && c.to === p.n && c.state === 'ringing') endCall(c, 'declined');
  res.json({ ok: true });
}));
app.delete('/api/calls', auth, wrap(async (req, res) => {
  const q = { owner: req.num };
  if (req.query.peer) q.peer = norm(req.query.peer);
  await db.collection('calls').deleteMany(q);
  res.json({ ok: true });
}));
app.delete('/api/calls/:id', auth, wrap(async (req, res) => {
  try { await db.collection('calls').deleteOne({ owner: req.num, _id: new ObjectId(req.params.id) }); } catch {}
  res.json({ ok: true });
}));

// ---------- Signaling + call state ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const online = new Map();   // number -> { ws, sid }
const calls = new Map();    // callId -> { id, from, to, state: 'ringing' | 'active', since, timer, startedAt }

const send = (n, o) => { const x = online.get(n); if (x && x.ws.readyState === 1) x.ws.send(JSON.stringify(o)); };
const busy = n => [...calls.values()].some(c => c.from === n || c.to === n);
const other = (c, me) => (c.from === me ? c.to : c.from);

async function pushTo(number, payload, ttl = 60) {
  if (!vapidKeys) return;
  const u = await db.collection('users').findOne({ number }, { projection: { push: 1 } });
  for (const sub of (u && u.push) || []) {
    try { await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: ttl, urgency: 'high' }); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await db.collection('users').updateOne({ number }, { $pull: { push: { endpoint: sub.endpoint } } }); }
  }
}

async function endCall(c, reason) {
  if (!calls.has(c.id)) return;
  calls.delete(c.id); clearTimeout(c.timer);
  const dur = c.state === 'active' ? Math.round((Date.now() - c.since) / 1000) : 0;
  const map = {   // reason -> [caller status, callee status]
    hangup: ['completed', 'completed'], cancelled: ['cancelled', 'missed'], declined: ['declined', 'declined'],
    noanswer: ['noanswer', 'missed'], busy: ['busy', 'missed'], offline: ['unreachable', 'missed'],
    dnd: ['declined', 'missed'], blocked: ['declined', null]
  };
  const [sa, sb] = map[reason] || map.hangup;
  const users = await db.collection('users').find({ number: { $in: [c.from, c.to] } }).toArray();
  const nm = n => (users.find(u => u.number === n) || {}).name || '';
  const rows = [{ owner: c.from, peer: c.to, peerName: nm(c.to), dir: 'out', status: sa }];
  if (sb) rows.push({ owner: c.to, peer: c.from, peerName: nm(c.from), dir: 'in', status: sb });
  await db.collection('calls').insertMany(rows.map(r => ({ ...r, startedAt: c.startedAt, duration: dur })));
  for (const n of [c.from, c.to]) send(n, { type: 'ended', callId: c.id, reason });
  if (sb === 'missed') pushTo(c.to, { missed: true, from: c.from, name: nm(c.from) || c.from }, 3600).catch(() => {});
}

wss.on('connection', ws => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', async (raw, isBinary) => {
    if (isBinary) {   // audio frames for weak-network relay mode: forward to the other person
      ws.alive = true; const me = ws.num; if (!me) return;
      for (const c of calls.values()) if (c.state === 'active' && (c.from === me || c.to === me)) {
        const x = online.get(other(c, me));
        if (x && x.ws.readyState === 1 && x.ws.bufferedAmount < 60000) x.ws.send(raw, { binary: true });
        break;
      }
      return;
    }
    ws.alive = true;
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.type === 'ping') return ws.send('{"type":"pong"}');

    if (m.type === 'auth') {
      const p = verify(m.token);
      if (!p) return ws.send('{"type":"auth-fail"}');
      const old = online.get(p.n);
      if (old && old.ws !== ws) { try { old.ws.close(4000, 'replaced'); } catch {} }
      ws.num = p.n; online.set(p.n, { ws, sid: String(m.sid || '') });
      send(p.n, { type: 'auth-ok' });
      for (const c of calls.values()) {            // restore any call this user was in (network drop, page reload)
        if (c.from !== p.n && c.to !== p.n) continue;
        const o = other(c, p.n);
        if (c.state === 'active') {
          send(p.n, { type: 'resume', callId: c.id, peer: o, elapsed: Date.now() - c.since });
          const ox = online.get(o);
          if (ox) { send(p.n, { type: 'peer-here', callId: c.id, sid: ox.sid }); send(o, { type: 'peer-here', callId: c.id, sid: m.sid }); }
        } else if (c.to === p.n) send(p.n, { type: 'incoming', callId: c.id, from: { number: c.from, name: c.fromName } });
        else send(p.n, { type: 'ringing', callId: c.id });
      }
      return;
    }
    const me = ws.num; if (!me) return;

    // relay (kept before any await so ordering is preserved)
    if (['description', 'candidate', 'dtmf', 'hold', 'relay'].includes(m.type)) {
      const c = calls.get(m.callId);
      if (c && c.state === 'active' && (c.from === me || c.to === me)) send(other(c, me), m);
      return;
    }

    try {
      if (m.type === 'call') {
        const to = norm(m.to), id = String(m.callId || '');
        if (!id || calls.has(id) || to === me || busy(me)) return;
        const callee = await db.collection('users').findOne({ number: to });
        const caller = await db.collection('users').findOne({ number: me });
        const c = { id, from: me, to, fromName: caller ? caller.name : '', state: 'ringing', startedAt: new Date() };
        if (!callee) return send(me, { type: 'ended', callId: id, reason: 'notfound' });
        calls.set(id, c);
        if ((callee.settings.blocked || []).includes(me)) return endCall(c, 'blocked');
        if ([...calls.values()].some(x => x.id !== id && (x.from === to || x.to === to))) return endCall(c, 'busy');
        if (!online.has(to) && !(callee.push && callee.push.length)) return endCall(c, 'offline');
        if (callee.settings.dnd) return endCall(c, 'dnd');
        send(to, { type: 'incoming', callId: id, from: { number: me, name: c.fromName } });
        pushTo(to, { callId: id, from: me, name: c.fromName || me, dk: sign({ c: id, n: to }) }).catch(() => {});
        send(me, { type: 'ringing', callId: id });
        if (C.RING_TIMEOUT_SEC > 0) c.timer = setTimeout(() => endCall(c, 'noanswer'), C.RING_TIMEOUT_SEC * 1000);
        return;
      }
      const c = calls.get(m.callId);
      if (!c || (c.from !== me && c.to !== me)) return;
      if (m.type === 'accept' && c.state === 'ringing' && c.to === me) {
        clearTimeout(c.timer); c.state = 'active'; c.since = Date.now();
        send(c.from, { type: 'accepted', callId: c.id, elapsed: 0 });
        send(c.to, { type: 'accepted', callId: c.id, elapsed: 0 });
        send(c.from, { type: 'peer-here', callId: c.id, sid: (online.get(c.to) || {}).sid });
        send(c.to, { type: 'peer-here', callId: c.id, sid: (online.get(c.from) || {}).sid });
      } else if (m.type === 'end') {
        if (c.state === 'active') endCall(c, 'hangup');
        else endCall(c, c.from === me ? 'cancelled' : 'declined');
      }
    } catch (e) { console.error(e); }
  });

  ws.on('close', () => {
    const n = ws.num;
    if (!n) return;
    const x = online.get(n);
    if (x && x.ws === ws) {
      online.delete(n);
      // caller vanished while still ringing: cancel unless they come back quickly
      for (const c of calls.values()) if (c.state === 'ringing' && c.from === n) setTimeout(() => { if (calls.has(c.id) && !online.has(n)) endCall(c, 'cancelled'); }, 8000);
    }
    // active calls are NEVER ended by a dropped connection: they wait for the person to come back or hang up
  });
});

setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; try { ws.ping(); } catch {} }), 25000);
process.on('uncaughtException', e => console.error('uncaught', e));
process.on('unhandledRejection', e => console.error('unhandled', e));

(async () => {
  const client = await MongoClient.connect(C.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  db = client.db(C.DB_NAME);
  const meta = db.collection('meta'); let v = await meta.findOne({ _id: 'vapid' });
  if (!v) { v = { _id: 'vapid', ...webpush.generateVAPIDKeys() }; await meta.insertOne(v); }
  vapidKeys = v; webpush.setVapidDetails('mailto:admin@example.com', v.publicKey, v.privateKey);
  await db.collection('users').createIndex({ number: 1 }, { unique: true });
  await db.collection('contacts').createIndex({ owner: 1, number: 1 }, { unique: true });
  await db.collection('calls').createIndex({ owner: 1, startedAt: -1 });
  server.listen(C.PORT, () => console.log('Call app running on port ' + C.PORT));
})().catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
