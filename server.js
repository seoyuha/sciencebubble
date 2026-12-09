// © seoyuha. All rights reserved. 무단 복제·배포·수정 금지
// 보글보글 과학 단어 오락실 — 2인 자동 매칭 서버
'use strict';
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
// 환경변수가 없으면 아무도 로그인할 수 없도록 임의 값을 쓴다.
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || crypto.randomBytes(24).toString('hex');

const app = express();
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/healthz', (req, res) => res.send('ok'));
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000, maxHttpBufferSize: 5e6 });

const UNIT_NAMES = ['1. 물체와 물질', '2. 지구와 바다', '3. 소리의 성질', '4. 감염병과 건강한 생활'];
const settings = {
  unit: 0,          // 0~3 단원, -1 = 매 판 무작위
  aiWaitSec: 10,    // 짝꿍이 없을 때 AI가 들어오기까지 기다리는 시간
  aiLevel: 'normal',// easy | normal | hard
  open: true        // false면 새 매칭을 멈춘다
};
const INPUT_DELAY = 8; // 사람 2명 방의 입력 지연(틱)

const students = new Map();  // socket.id -> student
const rooms = new Map();     // roomId -> room
const spectateTokens = new Map(); // token -> expiresAt
const results = [];          // 최근 게임 결과

function safeEq(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
function rid() { return crypto.randomBytes(5).toString('hex'); }
function label(st) { return `${st.grade}학년 ${st.cls}반 ${st.num}번`; }
function classKey(st) { return `${st.grade}-${st.cls}`; }
function int(v, lo, hi) { v = parseInt(v, 10); return (Number.isFinite(v) && v >= lo && v <= hi) ? v : null; }
function pickUnit() { return settings.unit >= 0 ? settings.unit : Math.floor(Math.random() * UNIT_NAMES.length); }

function waitingIn(key) {
  return [...students.values()].filter(s => s.state === 'waiting' && classKey(s) === key)
    .sort((a, b) => a.waitSince - b.waitSince);
}

function tryMatch(key) {
  if (!settings.open) return;
  const q = waitingIn(key);
  while (q.length >= 2) {
    const a = q.shift(), b = q.shift();
    createRoom([a, b]);
  }
}

function createRoom(humans) {
  const id = rid();
  const ai = humans.length === 1;
  const room = {
    id, ai, unit: pickUnit(), seed: crypto.randomBytes(4).readUInt32LE(0),
    delay: ai ? 1 : INPUT_DELAY,
    slots: [
      { sid: humans[0].sid, label: label(humans[0]), human: true },
      ai ? { sid: null, label: 'AI 친구', human: false } : { sid: humans[1].sid, label: label(humans[1]), human: true }
    ],
    classKey: classKey(humans[0]),
    inputs: [[], []],  // 변경 기록 [tick, bits]
    upTo: [-1, -1],
    hashes: new Map(),
    spectators: new Set(),
    status: null,
    startedAt: Date.now(),
    ended: false
  };
  rooms.set(id, room);
  room.slots.forEach((sl, idx) => {
    if (!sl.human) return;
    const st = students.get(sl.sid);
    st.state = 'playing'; st.roomId = id; st.slot = idx;
    const s = io.sockets.sockets.get(sl.sid);
    if (s) {
      s.join('room:' + id);
      s.emit('match', {
        roomId: id, slot: idx, seed: room.seed, unit: room.unit, unitName: UNIT_NAMES[room.unit],
        delay: room.delay, ai: room.ai, aiLevel: settings.aiLevel,
        labels: room.slots.map(x => x.label)
      });
    }
  });
  pushTeacher();
  return room;
}

function hostSlot(room) {
  if (room.slots[0].human) return 0;
  if (room.slots[1].human) return 1;
  return -1;
}

function closeRoom(room, reason) {
  if (!rooms.has(room.id)) return;
  rooms.delete(room.id);
  for (const spec of room.spectators) {
    const s = io.sockets.sockets.get(spec);
    if (s) s.emit('specEnded', { roomId: room.id, reason });
  }
  pushTeacher();
}

function leaveRoom(st, why) {
  const room = rooms.get(st.roomId);
  st.roomId = null; st.slot = null;
  if (!room) return;
  const s = io.sockets.sockets.get(st.sid);
  if (s) s.leave('room:' + room.id);
  const mySlot = room.slots.findIndex(x => x.sid === st.sid);
  if (mySlot < 0) return;
  const other = room.slots[1 - mySlot];
  room.slots[mySlot] = { sid: null, label: 'AI 친구', human: false, leftAtTick: room.upTo[mySlot] };
  if (other.human && !room.ended) {
    // 남은 친구는 AI와 계속한다
    room.ai = true;
    const os = io.sockets.sockets.get(other.sid);
    if (os) os.emit('partnerLeft', { slot: mySlot, lastTick: room.upTo[mySlot], why });
    for (const spec of room.spectators) {
      const ss = io.sockets.sockets.get(spec);
      if (ss) ss.emit('specInfo', { roomId: room.id, labels: room.slots.map(x => x.label) });
    }
    pushTeacher();
  } else {
    closeRoom(room, 'left');
  }
}

// ---- 입력 중계 ----
function recordInputs(room, slot, msg) {
  const u = int(msg.u, -1, 1e8);
  if (u === null || u <= room.upTo[slot]) return false;
  const changes = Array.isArray(msg.c) ? msg.c.filter(c => Array.isArray(c) && c.length === 2 &&
    Number.isInteger(c[0]) && Number.isInteger(c[1]) && c[0] > room.upTo[slot] && c[0] <= u) : [];
  for (const c of changes) room.inputs[slot].push([c[0], c[1] & 255]);
  const prevUp = room.upTo[slot];
  room.upTo[slot] = u;
  return { s: slot, from: prevUp, u, c: changes };
}

function inputsSince(room, slot, tick) {
  // tick 시점의 상태(마지막 변경) + 그 뒤 변경
  const arr = room.inputs[slot];
  let base = 0;
  for (let i = arr.length - 1; i >= 0; i--) { if (arr[i][0] <= tick) { base = arr[i][1]; break; } }
  return { s: slot, base, c: arr.filter(c => c[0] > tick), u: room.upTo[slot] };
}

// ---- 교사 화면 ----
function teacherState() {
  const byClass = {};
  for (const st of students.values()) {
    const k = classKey(st);
    byClass[k] = byClass[k] || { waiting: 0, playing: 0, idle: 0 };
    byClass[k][st.state] = (byClass[k][st.state] || 0) + 1;
  }
  return {
    settings, unitNames: UNIT_NAMES, byClass,
    students: [...students.values()].map(s => ({ label: label(s), key: classKey(s), grade: s.grade, cls: s.cls, num: s.num, state: s.state, roomId: s.roomId }))
      .sort((a, b) => a.grade - b.grade || a.cls - b.cls || a.num - b.num),
    rooms: [...rooms.values()].map(r => ({
      id: r.id, ai: r.ai, unit: r.unit, unitName: UNIT_NAMES[r.unit], classKey: r.classKey,
      labels: r.slots.map(x => x.label), status: r.status, startedAt: r.startedAt, spectators: r.spectators.size
    })),
    results: results.slice(-40).reverse()
  };
}
let pushTimer = null;
function pushTeacher() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => { pushTimer = null; io.to('teachers').emit('tstate', teacherState()); }, 300);
}
setInterval(() => io.to('teachers').emit('tstate', teacherState()), 2000);

// ---- AI 짝꿍 배정 ----
setInterval(() => {
  if (!settings.open) return;
  const now = Date.now();
  for (const st of students.values()) {
    if (st.state !== 'waiting') continue;
    if (now - st.waitSince >= settings.aiWaitSec * 1000) {
      // 마지막으로 한 번 더 같은 반 친구를 찾아본다
      const q = waitingIn(classKey(st)).filter(x => x.sid !== st.sid);
      if (q.length) createRoom([st, q[0]]); else createRoom([st]);
    }
  }
}, 500);

setInterval(() => { // 오래된 관전 토큰 정리
  const now = Date.now();
  for (const [k, exp] of spectateTokens) if (exp < now) spectateTokens.delete(k);
}, 60000);

io.on('connection', (socket) => {
  // ----- 학생 -----
  socket.on('enter', (msg, ack) => {
    const grade = int(msg && msg.grade, 1, 6), cls = int(msg && msg.cls, 1, 20), num = int(msg && msg.num, 1, 40);
    if (!grade || !cls || !num) return ack && ack({ ok: false, msg: '학년, 반, 번호를 다시 골라 주세요.' });
    if (!settings.open) return ack && ack({ ok: false, msg: '선생님이 아직 게임을 열지 않았어요. 잠시 기다려 주세요.' });
    // 같은 번호로 이미 들어와 있으면 예전 연결을 내보낸다
    for (const other of [...students.values()]) {
      if (other.sid !== socket.id && other.grade === grade && other.cls === cls && other.num === num) {
        const os = io.sockets.sockets.get(other.sid);
        if (os) { os.emit('kicked', { msg: '다른 기기에서 같은 번호로 들어왔어요.' }); }
        if (other.roomId) leaveRoom(other, 'dup');
        students.delete(other.sid);
        if (os) os.disconnect(true);
      }
    }
    const prev = students.get(socket.id);
    if (prev && prev.roomId) leaveRoom(prev, 'reenter');
    const st = { sid: socket.id, grade, cls, num, state: 'waiting', waitSince: Date.now(), roomId: null, slot: null };
    students.set(socket.id, st);
    ack && ack({ ok: true, label: label(st), aiWaitSec: settings.aiWaitSec });
    tryMatch(classKey(st));
    pushTeacher();
  });

  socket.on('requeue', () => {
    const st = students.get(socket.id);
    if (!st) return;
    if (st.roomId) leaveRoom(st, 'requeue');
    st.state = 'waiting'; st.waitSince = Date.now();
    socket.emit('queued', { aiWaitSec: settings.aiWaitSec });
    tryMatch(classKey(st));
    pushTeacher();
  });

  socket.on('quit', () => {
    const st = students.get(socket.id);
    if (!st) return;
    if (st.roomId) leaveRoom(st, 'quit');
    st.state = 'idle';
    pushTeacher();
  });

  socket.on('in', (msg) => {
    if (!msg) return;
    const st = students.get(socket.id);
    if (!st || !st.roomId) return;
    const room = rooms.get(st.roomId);
    if (!room) return;
    let slot = st.slot;
    // AI 방에서는 사람이 AI 칸의 입력도 같이 보낸다
    if (msg.s === 1 - st.slot && !room.slots[msg.s].human) slot = msg.s;
    const rec = recordInputs(room, slot, msg);
    if (!rec) return;
    socket.to('room:' + room.id).emit('in', rec);
    for (const spec of room.spectators) {
      const ss = io.sockets.sockets.get(spec);
      if (ss) ss.emit('in', rec);
    }
  });

  socket.on('hash', (msg) => {
    const st = students.get(socket.id);
    if (!st || !st.roomId || !msg) return;
    const room = rooms.get(st.roomId);
    if (!room || room.ai) return;
    const t = int(msg.t, 0, 1e8);
    if (t === null) return;
    const rec = room.hashes.get(t) || {};
    rec[st.slot] = String(msg.h);
    room.hashes.set(t, rec);
    if (rec[0] !== undefined && rec[1] !== undefined) {
      room.hashes.delete(t);
      if (rec[0] !== rec[1]) {
        const hs = io.sockets.sockets.get(room.slots[0].sid);
        if (hs) hs.emit('snapReq', { to: 'partner' });
      }
    }
    if (room.hashes.size > 50) room.hashes.clear();
  });

  socket.on('snap', (msg) => {
    const st = students.get(socket.id);
    if (!st || !st.roomId || !msg || typeof msg.data !== 'string') return;
    const room = rooms.get(st.roomId);
    if (!room) return;
    const t = int(msg.t, 0, 1e8);
    if (msg.to === 'partner') {
      const other = room.slots[1 - st.slot];
      if (other.human) io.to(other.sid).emit('snap', { t, data: msg.data });
    } else if (typeof msg.to === 'string' && room.spectators.has(msg.to)) {
      io.to(msg.to).emit('specSnap', {
        roomId: room.id, t, data: msg.data, unit: room.unit, labels: room.slots.map(x => x.label),
        inputs: [inputsSince(room, 0, t - 1), inputsSince(room, 1, t - 1)]
      });
    }
  });

  socket.on('status', (msg) => {
    const st = students.get(socket.id);
    if (!st || !st.roomId || !msg) return;
    const room = rooms.get(st.roomId);
    if (!room || hostSlot(room) !== st.slot) return;
    room.status = {
      stage: int(msg.stage, 0, 999), total: int(msg.total, 0, 999), score: int(msg.score, 0, 1e9),
      phase: String(msg.phase || '').slice(0, 20), word: String(msg.word || '').slice(0, 20),
      got: String(msg.got || '').slice(0, 40), q: String(msg.q || '').slice(0, 80)
    };
  });

  socket.on('end', (msg) => {
    const st = students.get(socket.id);
    if (!st || !st.roomId) return;
    const room = rooms.get(st.roomId);
    if (room && !room.ended) {
      room.ended = true;
      results.push({
        at: Date.now(), unitName: UNIT_NAMES[room.unit], labels: room.slots.map(x => x.label),
        score: int(msg && msg.score, 0, 1e9) || 0, stage: int(msg && msg.stage, 0, 999) || 0,
        cleared: !!(msg && msg.cleared)
      });
      if (results.length > 300) results.shift();
    }
    st.state = 'idle';
    if (room) {
      st.roomId = null;
      socket.leave('room:' + room.id);
      const stillIn = room.slots.some(x => x.human && students.get(x.sid) && students.get(x.sid).roomId === room.id);
      if (!stillIn) closeRoom(room, 'ended');
    }
    pushTeacher();
  });

  // ----- 교사 -----
  socket.on('teacherLogin', (msg, ack) => {
    if (!msg || !safeEq(String(msg.pw || ''), TEACHER_PASSWORD)) {
      return setTimeout(() => ack && ack({ ok: false }), 600);
    }
    socket.data.teacher = true;
    socket.join('teachers');
    const token = crypto.randomBytes(16).toString('hex');
    spectateTokens.set(token, Date.now() + 8 * 3600 * 1000);
    ack && ack({ ok: true, token, state: teacherState() });
  });

  socket.on('setSettings', (msg, ack) => {
    if (!socket.data.teacher || !msg) return;
    if (msg.unit !== undefined) { const u = int(msg.unit, -1, UNIT_NAMES.length - 1); if (u !== null) settings.unit = u; }
    if (msg.aiWaitSec !== undefined) { const w = int(msg.aiWaitSec, 3, 120); if (w !== null) settings.aiWaitSec = w; }
    if (['easy', 'normal', 'hard'].includes(msg.aiLevel)) settings.aiLevel = msg.aiLevel;
    if (msg.open !== undefined) settings.open = !!msg.open;
    ack && ack({ ok: true, settings });
    if (settings.open) {
      const keys = new Set([...students.values()].filter(s => s.state === 'waiting').map(classKey));
      keys.forEach(tryMatch);
    }
    pushTeacher();
  });

  socket.on('teacherStopRoom', (msg) => {
    if (!socket.data.teacher || !msg) return;
    const room = rooms.get(msg.roomId);
    if (!room) return;
    room.slots.forEach(sl => {
      if (!sl.human) return;
      const st = students.get(sl.sid);
      if (st) { st.state = 'idle'; st.roomId = null; }
      io.to(sl.sid).emit('stopped', { msg: '선생님이 게임을 멈췄어요.' });
    });
    closeRoom(room, 'stopped');
  });

  // ----- 관전 (교사 화면 안의 작은 창) -----
  socket.on('spectate', (msg, ack) => {
    if (!msg) return;
    const okTok = socket.data.teacher || (typeof msg.token === 'string' && (spectateTokens.get(msg.token) || 0) > Date.now());
    if (!okTok) return ack && ack({ ok: false, msg: '교사 로그인이 필요해요.' });
    const room = rooms.get(msg.roomId);
    if (!room) return ack && ack({ ok: false, msg: '끝난 게임이에요.' });
    room.spectators.add(socket.id);
    socket.data.spectating = room.id;
    ack && ack({ ok: true, labels: room.slots.map(x => x.label), unit: room.unit });
    const h = hostSlot(room);
    if (h >= 0) io.to(room.slots[h].sid).emit('snapReq', { to: socket.id });
    pushTeacher();
  });

  socket.on('disconnect', () => {
    const st = students.get(socket.id);
    if (st) {
      if (st.roomId) leaveRoom(st, 'disconnect');
      students.delete(socket.id);
    }
    if (socket.data.spectating) {
      const room = rooms.get(socket.data.spectating);
      if (room) room.spectators.delete(socket.id);
    }
    pushTeacher();
  });
});

server.listen(PORT, () => console.log('보글보글 서버 시작: ' + PORT));
