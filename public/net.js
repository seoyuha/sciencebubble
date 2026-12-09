// © seoyuha. All rights reserved. 무단 복제·배포·수정 금지
// 보글보글 과학 — 2인 자동 매칭 / AI 짝꿍 / 관전 연결 모듈
// 두 기기가 같은 시드와 같은 입력으로 같은 게임을 동시에 진행한다(락스텝).
(function () {
  'use strict';
  const nativeRandom = window.__rnd0 || Math.random;
  const QS = new URLSearchParams(location.search);
  const SPECTATE_ROOM = QS.get('spectate');
  if (SPECTATE_ROOM) document.documentElement.classList.add('net-spec');
  const SPECTATE_TOKEN = QS.get('token');
  const TICK_MS = 1000 / 60;
  const HASH_EVERY = 120;
  const KEEP_TICKS = 1500;

  const NET = window.NET = {
    active: false, mode: null, slot: 0, delay: 8, tick: 0, rng: 1,
    inp: [new Map(), new Map()], up: [-1, -1], last: [0, 0],
    botSlots: [], labels: ['', ''], unit: 0, roomId: null,
    inUpdate: false, curBits: [0, 0], acc: 0, lastFrame: 0, lastExec: 0,
    sendQueue: [[], []], sendUp: [-1, -1], framesSinceSend: 0, loopId: null,
    aiLevel: 'normal', ended: false
  };

  // ---------- 결정적 난수 ----------
  function seededRandom() {
    let t = (NET.rng = (NET.rng + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function withSeed(fn) {
    const prev = Math.random;
    Math.random = seededRandom;
    try { return fn(); } finally { Math.random = prev; }
  }

  // ---------- 게임 상태 저장/불러오기 ----------
  function getState() {
    return {
      stageNum, stageProblems, problemIndexInStage, currentProblem, targetChars, collectedMask,
      leftSlotChars, rightSlotChars, celebrateBubbles, lastClearPlayer, flyingLetterBubbles,
      stageGrid, stageTheme, prevStageGrid, prevStageTheme, transitionOffset, transitionTotalTicks,
      pendingAfterModalPhase, pendingStartStage, openModalAfterIntroBubble, storyVortexBubbles,
      storyIntroStars, storyHeroPos, phase, phaseTimer, stageTick, sharedAttackCooldown,
      angerElapsedTicks, initialEnemyCount, hurryWarningTimer, hurryUpTriggered, skelSpawned,
      totalScore, nextFeverScore, feverTimer, hasMagicWand, secretDoor, bonusTimer, secretGemCount,
      secretTotalGems, secretResultTimer, secretPerfectBonus, secretRoomPortals, portalCooldownByPlayer,
      giantFruit, screenFlashTimer, endingCutsceneTick, clearedWordSummary, endingDissolveGrid,
      endingDissolveTheme, unitWordScrollTick, unitWordScrollStartTick, unitWordScrollSpeed,
      unitWordScrollRows, unitClearTitleLabel, umbrellaSpawnedThisStage, wandSpawnedThisStage,
      specialItemSpawnedThisStage, crossBombSpawnedThisStage, stageSpecialElement,
      stageSpecialIntervalTicks, specialBubbleCountThisStage, stageFoodCategory, players, enemies,
      defeatedEnemies, bubbles, projectiles, items, popups, particles, skelTrail,
      lastClearConvertEmptyBubbles, consecutiveSafeStages, stageHitOccurred, masterWordList,
      stagePlan, totalStages, umbrellaStages, crossBombStages, selectedChapterIndex, isTwoPlayer
    };
  }
  function setState(s) {
    stageNum = s.stageNum; stageProblems = s.stageProblems; problemIndexInStage = s.problemIndexInStage;
    currentProblem = s.currentProblem; targetChars = s.targetChars; collectedMask = s.collectedMask;
    leftSlotChars = s.leftSlotChars; rightSlotChars = s.rightSlotChars; celebrateBubbles = s.celebrateBubbles;
    lastClearPlayer = s.lastClearPlayer; flyingLetterBubbles = s.flyingLetterBubbles;
    stageGrid = s.stageGrid; stageTheme = s.stageTheme; prevStageGrid = s.prevStageGrid;
    prevStageTheme = s.prevStageTheme; transitionOffset = s.transitionOffset;
    transitionTotalTicks = s.transitionTotalTicks; pendingAfterModalPhase = s.pendingAfterModalPhase;
    pendingStartStage = s.pendingStartStage; openModalAfterIntroBubble = s.openModalAfterIntroBubble;
    storyVortexBubbles = s.storyVortexBubbles; storyIntroStars = s.storyIntroStars; storyHeroPos = s.storyHeroPos;
    phase = s.phase; phaseTimer = s.phaseTimer; stageTick = s.stageTick; sharedAttackCooldown = s.sharedAttackCooldown;
    angerElapsedTicks = s.angerElapsedTicks; initialEnemyCount = s.initialEnemyCount;
    hurryWarningTimer = s.hurryWarningTimer; hurryUpTriggered = s.hurryUpTriggered; skelSpawned = s.skelSpawned;
    totalScore = s.totalScore; nextFeverScore = s.nextFeverScore; feverTimer = s.feverTimer;
    hasMagicWand = s.hasMagicWand; secretDoor = s.secretDoor; bonusTimer = s.bonusTimer;
    secretGemCount = s.secretGemCount; secretTotalGems = s.secretTotalGems; secretResultTimer = s.secretResultTimer;
    secretPerfectBonus = s.secretPerfectBonus; secretRoomPortals = s.secretRoomPortals;
    portalCooldownByPlayer = s.portalCooldownByPlayer; giantFruit = s.giantFruit; screenFlashTimer = s.screenFlashTimer;
    endingCutsceneTick = s.endingCutsceneTick; clearedWordSummary = s.clearedWordSummary;
    endingDissolveGrid = s.endingDissolveGrid; endingDissolveTheme = s.endingDissolveTheme;
    unitWordScrollTick = s.unitWordScrollTick; unitWordScrollStartTick = s.unitWordScrollStartTick;
    unitWordScrollSpeed = s.unitWordScrollSpeed; unitWordScrollRows = s.unitWordScrollRows;
    unitClearTitleLabel = s.unitClearTitleLabel; umbrellaSpawnedThisStage = s.umbrellaSpawnedThisStage;
    wandSpawnedThisStage = s.wandSpawnedThisStage; specialItemSpawnedThisStage = s.specialItemSpawnedThisStage;
    crossBombSpawnedThisStage = s.crossBombSpawnedThisStage; stageSpecialElement = s.stageSpecialElement;
    stageSpecialIntervalTicks = s.stageSpecialIntervalTicks; specialBubbleCountThisStage = s.specialBubbleCountThisStage;
    stageFoodCategory = s.stageFoodCategory; players = s.players; enemies = s.enemies;
    defeatedEnemies = s.defeatedEnemies; bubbles = s.bubbles; projectiles = s.projectiles; items = s.items;
    popups = s.popups; particles = s.particles; skelTrail = s.skelTrail;
    lastClearConvertEmptyBubbles = s.lastClearConvertEmptyBubbles; consecutiveSafeStages = s.consecutiveSafeStages;
    stageHitOccurred = s.stageHitOccurred; masterWordList = s.masterWordList; stagePlan = s.stagePlan;
    totalStages = s.totalStages; umbrellaStages = s.umbrellaStages; crossBombStages = s.crossBombStages;
    selectedChapterIndex = s.selectedChapterIndex; isTwoPlayer = s.isTwoPlayer;
    // 날아가는 글자의 도착 동작(함수)은 저장되지 않으므로 다시 붙인다
    flyingLetterBubbles.forEach(fl => {
      fl.onArrive = () => {
        const arr = fl.playerNum === 2 ? rightSlotChars : leftSlotChars;
        if (typeof fl.slotIdx === 'number') arr[fl.slotIdx] = { char: fl.letter, colorIdx: fl.colorIdx };
        renderWordHud();
      };
    });
  }
  function replacer(k, v) {
    if (v instanceof Set) return { __set: [...v] };
    if (typeof v === 'number' && !Number.isFinite(v)) return { __num: String(v) };
    if (typeof v === 'function') return undefined;
    return v;
  }
  function reviver(k, v) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (Array.isArray(v.__set) && Object.keys(v).length === 1) return new Set(v.__set);
      if (typeof v.__num === 'string' && Object.keys(v).length === 1) return Number(v.__num);
    }
    return v;
  }
  function makeSnapshot() {
    return JSON.stringify({ tick: NET.tick, rng: NET.rng, state: getState() }, replacer);
  }
  function applySnapshot(str) {
    const o = JSON.parse(str, reviver);
    setState(o.state);
    NET.tick = o.tick; NET.rng = o.rng >>> 0;
    refreshDomAfterSnapshot();
  }
  function refreshDomAfterSnapshot() {
    const topBar = document.getElementById('gameTopHudBar');
    const wallBtns = document.getElementById('wallCornerButtons');
    const story = phase === 'story_intro';
    if (topBar) topBar.classList.toggle('invisible', story);
    if (topBar) topBar.classList.toggle('pointer-events-none', story);
    if (wallBtns) wallBtns.classList.toggle('hidden', story);
    if (phase === 'question_modal' && phaseTimer > 26) showQuestionIntroModal();
    else {
      hideQuestionIntroModal();
      const q = document.getElementById('hudQuestionText');
      if (q && phase !== 'intro_bubble' && phase !== 'transition') q.style.opacity = '1';
    }
    document.getElementById('arcadeFrame').classList.toggle('fever-active', feverTimer > 0);
    try { renderWordHud(); updateAllHud(); } catch (e) { /* ignore */ }
  }
  function r2(v) { return typeof v === 'number' ? Math.round(v * 100) : 0; }
  function stateHash() {
    const parts = [stageNum, phase, phaseTimer, stageTick, totalScore, feverTimer, NET.rng,
      collectedMask.map(Boolean).join('')];
    players.forEach(p => parts.push(r2(p.x), r2(p.y), r2(p.vx), r2(p.vy), p.score, p.hitPhase));
    parts.push(enemies.length);
    enemies.forEach(e => parts.push(r2(e.x), r2(e.y)));
    parts.push(bubbles.length);
    bubbles.forEach(b => parts.push(b.kind, r2(b.x), r2(b.y)));
    parts.push(items.length, projectiles.length);
    const str = parts.join('|');
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  // ---------- 입력 ----------
  const BIT = { left: 1, right: 2, shoot: 4, jump: 8 };
  function localBits() {
    let b = 0;
    const groups = [keyBindings.solo, keyBindings.coop1, keyBindings.coop2];
    for (const act of ['left', 'right', 'shoot', 'jump']) {
      let on = touchState[1][act] || touchState[2][act];
      for (const g of groups) if (g && heldCodes.has(g[act])) on = true;
      if (act === 'left' && heldCodes.has('ArrowLeft')) on = true;
      if (act === 'right' && heldCodes.has('ArrowRight')) on = true;
      if (on) b |= BIT[act];
    }
    return b;
  }
  function bitsToInput(bits, inp) {
    inp.left = !!(bits & 1); inp.right = !!(bits & 2); inp.shoot = !!(bits & 4); inp.jump = !!(bits & 8);
  }
  function resetInputs(delay) {
    for (let s = 0; s < 2; s++) {
      NET.inp[s] = new Map(); NET.last[s] = 0; NET.sendQueue[s] = [];
      for (let t = 0; t < delay; t++) NET.inp[s].set(t, 0);
      NET.up[s] = delay - 1; NET.sendUp[s] = delay - 1;
    }
  }
  function receiveInputs(rec) {
    const s = rec.s;
    if (s !== 0 && s !== 1) return;
    if (NET.mode === 'play' && (s === NET.slot || NET.botSlots.includes(s))) return;
    if (rec.u <= NET.up[s]) return;
    const changes = (rec.c || []).filter(c => c[0] > NET.up[s]).sort((a, b) => a[0] - b[0]);
    let ci = 0;
    for (let t = NET.up[s] + 1; t <= rec.u; t++) {
      while (ci < changes.length && changes[ci][0] === t) { NET.last[s] = changes[ci][1]; ci++; }
      NET.inp[s].set(t, NET.last[s]);
    }
    NET.up[s] = rec.u;
  }
  function pushOwn(s, t, bits) {
    const changed = bits !== NET.last[s];
    NET.last[s] = bits;
    NET.inp[s].set(t, bits);
    NET.up[s] = t;
    if (changed) NET.sendQueue[s].push([t, bits]);
    return changed;
  }
  function flushSend(force) {
    if (!socket || NET.mode !== 'play') return;
    if (!force && NET.framesSinceSend < 2 && !NET.sendQueue[0].length && !NET.sendQueue[1].length) return;
    let sent = false;
    for (let s = 0; s < 2; s++) {
      if (s !== NET.slot && !NET.botSlots.includes(s)) continue;
      if (NET.up[s] <= NET.sendUp[s]) continue;
      socket.emit('in', { s, u: NET.up[s], c: NET.sendQueue[s] });
      NET.sendQueue[s] = []; NET.sendUp[s] = NET.up[s];
      sent = true;
    }
    if (sent) NET.framesSinceSend = 0;
  }
  function prune() {
    const lim = NET.tick - KEEP_TICKS;
    if (lim <= 0 || NET.tick % 300 !== 0) return;
    for (let s = 0; s < 2; s++) for (const k of NET.inp[s].keys()) { if (k < lim) NET.inp[s].delete(k); else break; }
  }

  // ---------- AI 짝꿍 ----------
  const bot = { decideEvery: 6, nextAt: 0, bits: 0, target: null, jumpHold: 0, shootHold: 0, wander: 1 };
  function botBits(slotIdx) {
    const p = players[slotIdx];
    if (!p || !p.active) return 0;
    const lvl = NET.aiLevel;
    bot.decideEvery = lvl === 'easy' ? 14 : lvl === 'hard' ? 4 : 8;
    if (NET.tick < bot.nextAt) {
      // 점프·발사는 짧게 눌렀다 뗀다
      let b = bot.bits;
      if (bot.jumpHold > 0) bot.jumpHold--; else b &= ~8;
      if (bot.shootHold > 0) bot.shootHold--; else b &= ~4;
      bot.bits = b;
      return b;
    }
    bot.nextAt = NET.tick + bot.decideEvery + Math.floor(nativeRandom() * 4);
    if (phase !== 'playing' && phase !== 'secret_room' && phase !== 'stage_clear_wait') { bot.bits = 0; return 0; }
    const px = p.x + p.w / 2, py = p.y + p.h / 2;
    const miss = lvl === 'easy' ? 0.45 : lvl === 'hard' ? 0.08 : 0.25;
    let b = 0;
    // 1) 필요한 글자가 든 거품을 먼저 터뜨린다
    const need = new Set(targetChars.filter((ch, i) => !collectedMask[i]));
    let best = null, bestD = 1e9;
    bubbles.forEach(bb => {
      if (bb.kind !== 'letter_trapped' && bb.kind !== 'ejected_letter') return;
      if (!need.has(bb.letter)) return;
      const d = Math.abs(bb.x - px) + Math.abs(bb.y - py) * 1.4;
      if (d < bestD) { bestD = d; best = { x: bb.x, y: bb.y, kind: 'pop' }; }
    });
    // 아이템(과일)도 가까우면 줍는다
    if (!best) items.forEach(it => {
      const ix = (it.x || 0) + (it.w || 16) / 2, iy = (it.y || 0) + (it.h || 16) / 2;
      const d = Math.abs(ix - px) + Math.abs(iy - py) * 1.4;
      if (d < 160 && d < bestD) { bestD = d; best = { x: ix, y: iy, kind: 'item' }; }
    });
    // 2) 없으면 적을 거품에 가둔다
    let foe = null, foeD = 1e9;
    enemies.forEach(e => {
      if (e.isSkel) return;
      const ex = e.x + 13, ey = e.y + 13;
      const d = Math.abs(ex - px) + Math.abs(ey - py) * 1.6;
      if (d < foeD) { foeD = d; foe = { x: ex, y: ey, e }; }
    });
    if (!best && foe) best = { x: foe.x, y: foe.y, kind: 'foe' };
    if (!best) {
      if (nativeRandom() < 0.1) bot.wander *= -1;
      best = { x: px + bot.wander * 80, y: py, kind: 'wander' };
    }
    const dx = best.x - px, dy = best.y - py;
    if (best.kind === 'foe') {
      const sameRow = Math.abs(dy) < 18;
      const dist = Math.abs(dx);
      if (sameRow && dist < 210 && dist > 30) {
        // 적 쪽을 바라보고 발사
        const facing = dx > 0 ? 1 : -1;
        if (p.dir !== facing) b |= facing > 0 ? 2 : 1;
        else if (nativeRandom() > miss) { b |= 4; bot.shootHold = 2; }
      } else if (dist <= 30 && sameRow) {
        b |= dx > 0 ? 1 : 2; // 너무 가까우면 살짝 피한다
      } else {
        if (Math.abs(dx) > 12) b |= dx > 0 ? 2 : 1;
        if (dy < -24 && p.onGround && nativeRandom() > miss * 0.5) { b |= 8; bot.jumpHold = 10; }
      }
    } else {
      if (Math.abs(dx) > 8) b |= dx > 0 ? 2 : 1;
      if (dy < -20 && p.onGround && Math.abs(dx) < 90 && nativeRandom() > miss * 0.5) { b |= 8; bot.jumpHold = 12; }
      if (best.kind === 'wander' && nativeRandom() < 0.15) { b |= 4; bot.shootHold = 2; }
    }
    if (nativeRandom() < miss * 0.3) b = 0; // 가끔 머뭇거림
    bot.bits = b;
    return b;
  }

  // ---------- 진행 루프 ----------
  function haveInputs(t) { return NET.inp[0].has(t) && NET.inp[1].has(t); }
  function execTick() {
    const t = NET.tick;
    if (NET.mode === 'play' && NET.up[NET.slot] < t + NET.delay) {
      const b = localBits();
      for (let x = NET.up[NET.slot] + 1; x <= t + NET.delay; x++) pushOwn(NET.slot, x, b);
    }
    // AI 칸 입력은 실행할 때 정한다
    for (const s of NET.botSlots) {
      if (!NET.inp[s].has(t)) pushOwn(s, t, botBits(s));
    }
    if (!haveInputs(t)) return false;
    NET.curBits = [NET.inp[0].get(t), NET.inp[1].get(t)];
    NET.inUpdate = true;
    try { withSeed(() => updateGame()); }
    catch (err) { console.warn('tick error', err); }
    finally { NET.inUpdate = false; }
    NET.tick = t + 1;
    NET.lastExec = performance.now();
    if (NET.mode === 'play') {
      if (!NET.ai && NET.tick % HASH_EVERY === 0) socket.emit('hash', { t: NET.tick, h: stateHash() });
      if (NET.tick % 60 === 0 && isHost()) sendStatus();
    }
    prune();
    return true;
  }
  function isHost() {
    if (NET.botSlots.length) return true;
    return NET.slot === 0;
  }
  function frame(now) {
    if (!NET.active) return;
    NET.loopId = requestAnimationFrame(frame);
    if (!NET.lastFrame) NET.lastFrame = now;
    let dt = now - NET.lastFrame; NET.lastFrame = now;
    if (dt > 250) dt = 250;
    NET.acc += dt;
    NET.framesSinceSend++;
    if (NET.mode === 'play') {
      // 내 입력을 delay 틱 뒤 몫으로 예약
      const target = NET.tick + NET.delay;
      const bits = localBits();
      let changed = false;
      for (let t = NET.up[NET.slot] + 1; t <= target; t++) changed = pushOwn(NET.slot, t, bits) || changed;
      flushSend(changed);
    }
    // 상대(또는 관전 대상)보다 많이 늦었으면 빨리 따라잡는다
    let remoteUp = Infinity;
    for (let s = 0; s < 2; s++) {
      if (NET.mode === 'play' && (s === NET.slot || NET.botSlots.includes(s))) continue;
      remoteUp = Math.min(remoteUp, NET.up[s]);
    }
    const behind = remoteUp === Infinity ? 0 : remoteUp - NET.tick;
    const catchUp = behind > NET.delay + 8;
    const maxSteps = catchUp ? 30 : 4;
    let steps = 0;
    while (steps < maxSteps && (NET.acc >= TICK_MS || catchUp)) {
      if (!execTick()) { NET.acc = Math.min(NET.acc, TICK_MS * 3); break; }
      NET.acc = Math.max(0, NET.acc - TICK_MS);
      steps++;
      if (!NET.active) return;
    }
    if (NET.mode === 'play') flushSend(false);
    try { drawGame(); drawNameTags(); } catch (e) { console.warn('draw', e); }
    const stalled = performance.now() - NET.lastExec > 1200 && NET.tick > 0;
    setStall(stalled);
  }
  function startLoop() {
    if (NET.loopId) cancelAnimationFrame(NET.loopId);
    NET.lastFrame = 0; NET.acc = 0; NET.lastExec = performance.now();
    NET.loopId = requestAnimationFrame(frame);
  }
  function stopLoop() {
    NET.active = false;
    if (NET.loopId) cancelAnimationFrame(NET.loopId);
    NET.loopId = null;
    gameRunning = false;
    setStall(false);
  }

  function sendStatus() {
    try {
      socket.emit('status', {
        stage: stageNum, total: totalStages, score: totalScore, phase,
        word: currentProblem ? currentProblem.word : '',
        got: targetChars.map((c, i) => collectedMask[i] ? c : '_').join(''),
        q: currentProblem ? currentProblem.question : ''
      });
    } catch (e) { /* ignore */ }
  }

  function drawNameTags() {
    if (!['playing', 'stage_clear_wait', 'secret_room', 'word_celebrate', 'intro_bubble'].includes(phase)) return;
    const ctx = gCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = 'bold 9px "Inter", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    players.forEach((p, idx) => {
      if (!p.active) return;
      let text;
      if (NET.mode === 'play' && idx === NET.slot) text = '나';
      else text = shortLabel(NET.labels[idx]);
      const x = p.x + p.w / 2, y = p.y - 3;
      const w = ctx.measureText(text).width + 8;
      ctx.fillStyle = 'rgba(2,6,23,0.72)';
      ctx.fillRect(Math.round(x - w / 2), y - 11, Math.round(w), 11);
      ctx.fillStyle = (NET.mode === 'play' && idx === NET.slot) ? '#ffe030' : (idx === 0 ? '#86efac' : '#7dd3fc');
      ctx.fillText(text, x, y);
    });
    ctx.restore();
  }
  function shortLabel(l) {
    if (!l) return '';
    if (l.startsWith('AI')) return 'AI';
    const m = l.match(/(\d+)반 (\d+)번/);
    return m ? `${m[1]}반 ${m[2]}번` : l;
  }

  // ---------- 원래 게임 함수 덮어쓰기 ----------
  const orig = {
    syncPlayerInputs: window.syncPlayerInputs, mainGameLoop: window.mainGameLoop,
    returnToTitle: window.returnToTitle, toggleGamePause: window.toggleGamePause,
    activateSecondPlayerDropIn: window.activateSecondPlayerDropIn, syncTouchPadLayout: window.syncTouchPadLayout,
    saveGameProgressToLocal: window.saveGameProgressToLocal, clearSavedGameProgress: window.clearSavedGameProgress,
    markCurrentChapterCleared: window.markCurrentChapterCleared
  };
  window.syncPlayerInputs = function () {
    if (!NET.active) return orig.syncPlayerInputs();
    bitsToInput(NET.curBits[0], players[0].input);
    bitsToInput(NET.curBits[1], players[1].input);
  };
  window.mainGameLoop = function () {
    if (!NET.active) return orig.mainGameLoop();
    startLoop();
  };
  window.toggleGamePause = function () {
    if (!NET.active) return orig.toggleGamePause();
    showToast('짝꿍과 같이 하는 게임은 멈출 수 없어요.');
  };
  window.activateSecondPlayerDropIn = function () {
    if (!NET.active) return orig.activateSecondPlayerDropIn();
  };
  window.syncTouchPadLayout = function () {
    if (!NET.active) return orig.syncTouchPadLayout();
    const keep = isTwoPlayer;
    isTwoPlayer = false;
    try { orig.syncTouchPadLayout(); } finally { isTwoPlayer = keep; }
    if (NET.mode === 'spectate') document.getElementById('touchPadLayer').classList.add('hidden');
  };
  window.saveGameProgressToLocal = function () { if (!NET.active) return orig.saveGameProgressToLocal.apply(null, arguments); };
  window.clearSavedGameProgress = function () { if (!NET.active) return orig.clearSavedGameProgress.apply(null, arguments); };
  window.markCurrentChapterCleared = function () { if (!NET.active) return orig.markCurrentChapterCleared.apply(null, arguments); };
  // 마지막 스테이지 뒤: 기기마다 다른 '클리어한 단원' 기록 대신 같은 흐름(단어 복습 스크롤 → 결과)으로 간다
  orig.areAllChaptersCleared = window.areAllChaptersCleared;
  orig.openUnitClearGuideModal = window.openUnitClearGuideModal;
  window.areAllChaptersCleared = function () { return NET.active ? false : orig.areAllChaptersCleared(); };
  window.openUnitClearGuideModal = function () {
    if (!NET.active) return orig.openUnitClearGuideModal();
    startUnitWordScrollPhase();
  };
  window.returnToTitle = function (keep) {
    if (!NET.active) return orig.returnToTitle(keep);
    if (NET.inUpdate) { // 게임이 끝까지 진행됨
      finishGame(true);
      return;
    }
    if (NET.mode === 'spectate') return;
    if (!confirm('게임을 그만두고 나갈까요?\n짝꿍은 AI 친구와 계속해요.')) return;
    socket.emit('quit');
    leaveToPanel('나왔어요', '게임에서 나왔어요. 다시 하려면 아래 버튼을 눌러요.', false);
  };

  // ---------- 화면(입장/대기/결과) ----------
  const $ = (id) => document.getElementById(id);
  let socket = null;
  let me = { grade: 3, cls: null, num: null, label: '' };
  let waitTimer = null, countdownTimer = null;

  function show(panelId) {
    ['netEntry', 'netWait', 'netMatch', 'netResult'].forEach(id => $(id).classList.toggle('hidden', id !== panelId));
    const ov = $('netOverlay');
    ov.classList.toggle('hidden', !panelId);
    ov.classList.toggle('bg-wait', panelId === 'netWait');
    ov.classList.toggle('bg-result', panelId === 'netResult');
  }
  function setStall(on) {
    const el = $('netStall');
    if (el) el.classList.toggle('hidden', !on);
  }
  function hideTitle() {
    try { stopTitleBackground(); } catch (e) { /* ignore */ }
    $('titleScreen').classList.add('hidden');
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  function selBtn(kind, cls, key, n, label) {
    return `<button class="net-sel ${cls}" data-${key}="${n}" data-kind="${kind}" data-file="${pad2(n)}"><img src="ui/sel/${kind}/normal/${pad2(n)}.png" alt="${label}"></button>`;
  }
  function setSelImg(btn, state) {
    const img = btn.querySelector('img');
    const src = `ui/sel/${btn.dataset.kind}/${state}/${btn.dataset.file}.png`;
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  }
  function buildEntry() {
    $('netGradeRow').innerHTML = [3, 4, 5, 6].map(g => selBtn('grade', 'net-grade', 'g', g, g + '학년')).join('');
    $('netClassRow').innerHTML = Array.from({ length: 10 }, (_, i) => selBtn('class', 'net-cls', 'c', i + 1, (i + 1) + '반')).join('');
    $('netNumGrid').innerHTML = Array.from({ length: 30 }, (_, i) => selBtn('number', 'net-num', 'n', i + 1, (i + 1) + '번')).join('');
    const saved = JSON.parse(localStorage.getItem('bb_net_me') || 'null');
    if (saved && saved.grade) me.grade = saved.grade;
    if (saved && saved.cls) me.cls = saved.cls;
    const pop = () => { try { SoundEngine.sfxPop && SoundEngine.sfxPop(1); } catch (e) { /* ignore */ } };
    document.querySelectorAll('.net-grade').forEach(b => b.onclick = () => { me.grade = +b.dataset.g; me.num = null; renderEntry(); pop(); });
    document.querySelectorAll('.net-cls').forEach(b => b.onclick = () => { me.cls = +b.dataset.c; me.num = null; renderEntry(); pop(); });
    document.querySelectorAll('.net-num').forEach(b => b.onclick = () => { me.num = +b.dataset.n; renderEntry(); pop(); });
    document.querySelectorAll('.net-sel').forEach(b => {
      b.addEventListener('pointerdown', () => { if (!b.classList.contains('on')) setSelImg(b, 'pressed'); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => renderEntry()));
    });
    $('netGoBtn').onclick = enter;
    renderEntry();
  }
  function renderEntry() {
    document.querySelectorAll('.net-grade').forEach(b => { const on = +b.dataset.g === me.grade; b.classList.toggle('on', on); setSelImg(b, on ? 'selected' : 'normal'); });
    document.querySelectorAll('.net-cls').forEach(b => { const on = +b.dataset.c === me.cls; b.classList.toggle('on', on); setSelImg(b, on ? 'selected' : 'normal'); });
    document.querySelectorAll('.net-num').forEach(b => { const on = +b.dataset.n === me.num; b.classList.toggle('on', on); setSelImg(b, !me.cls ? 'disabled' : on ? 'selected' : 'normal'); });
    const ready = me.grade && me.cls && me.num;
    $('netGoBtn').disabled = !ready;
    $('netWho').textContent = ready ? `${me.grade}학년 ${me.cls}반 ${me.num}번` : (me.cls ? '번호를 눌러요' : '반을 눌러요');
    $('netStepNum').classList.toggle('dim', !me.cls);
  }
  function enter() {
    if (!(me.grade && me.cls && me.num)) return;
    try { SoundEngine.unlockWithSilence(); } catch (e) { /* ignore */ }
    localStorage.setItem('bb_net_me', JSON.stringify({ grade: me.grade, cls: me.cls }));
    $('netGoBtn').disabled = true;
    socket.emit('enter', { grade: me.grade, cls: me.cls, num: me.num }, (res) => {
      $('netGoBtn').disabled = false;
      if (!res || !res.ok) { showToast((res && res.msg) || '들어갈 수 없어요.'); return; }
      me.label = res.label;
      showWaiting(res.aiWaitSec);
    });
  }
  function showWaiting(aiWaitSec) {
    show('netWait');
    $('netWaitWho').textContent = me.label;
    let left = aiWaitSec;
    clearInterval(waitTimer);
    const tick = () => {
      $('netWaitAi').textContent = left > 0
        ? `${left}초 안에 짝꿍이 없으면 AI 친구가 짝꿍이 돼요`
        : 'AI 친구를 부르는 중…';
      left--;
    };
    tick();
    waitTimer = setInterval(tick, 1000);
  }

  function onMatch(info) {
    clearInterval(waitTimer); clearInterval(countdownTimer);
    NET.roomId = info.roomId; NET.slot = info.slot; NET.delay = info.delay; NET.ai = info.ai;
    NET.labels = info.labels; NET.unit = info.unit; NET.aiLevel = info.aiLevel || 'normal';
    NET.botSlots = info.ai ? [1 - info.slot] : [];
    NET.ended = false;
    show('netMatch');
    const mine = info.slot === 0 ? '초록 공룡 (1P)' : '파란 공룡 (2P)';
    const partner = info.labels[1 - info.slot];
    $('netMatchPartner').textContent = info.ai ? '🤖 AI 친구' : partner;
    $('netMatchMine').textContent = `나는 ${mine}`;
    $('netMatchMeIcon').src = info.slot === 0 ? 'ui/status/1p.png' : 'ui/status/2p.png';
    $('netMatchUnit').textContent = info.unitName;
    $('netMatchUnitImg').src = `ui/unit/unit_${Math.min(4, Math.max(1, info.unit + 1))}.png`;
    document.body.classList.toggle('net-blue', info.slot === 1);
    let n = 3;
    const setCount = (name) => { const el = $('netMatchCount'); el.src = `ui/count/${name.replace('count', '')}.png`; el.alt = name; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; };
    setCount('count3');
    countdownTimer = setInterval(() => {
      n--;
      if (n > 0) { setCount('count' + n); return; }
      if (n === 0) { setCount('go'); return; }
      clearInterval(countdownTimer);
      startOnlineGame(info.seed);
    }, 800);
  }
  function startOnlineGame(seed) {
    show(null);
    hideTitle();
    NET.mode = 'play';
    NET.active = true;
    NET.tick = 0; NET.rng = seed >>> 0;
    resetInputs(NET.delay);
    bot.nextAt = 0; bot.bits = 0;
    selectedChapterIndex = Math.max(0, Math.min(BUILTIN_CHAPTERS.length - 1, NET.unit));
    resetAllHeldInputs();
    withSeed(() => {
      initWordAndStagePlan();
      startGameFromTitle(2, 1);
    });
  }
  function finishGame(cleared) {
    if (NET.ended) return;
    NET.ended = true;
    const score = totalScore, st = stageNum;
    stopLoop();
    try { SoundEngine.stopBgm(); } catch (e) { /* ignore */ }
    if (NET.mode === 'play') socket.emit('end', { score, stage: st, cleared });
    leaveToPanel(cleared ? '단원을 모두 풀었어요!' : '게임 끝',
      `${NET.labels[0]} · ${NET.labels[1]}\n점수 ${score.toLocaleString()}점`, true);
  }
  function leaveToPanel(title, body, auto) {
    if (NET.active) stopLoop();
    NET.mode = null;
    hideQuestionIntroModal();
    show('netResult');
    $('netResultTitle').textContent = title;
    $('netResultBody').textContent = body;
    $('netResultBanner').src = auto ? 'ui/banner/unit_clear.png' : 'ui/banner/well_done.png';
    clearInterval(countdownTimer);
    let n = 15;
    const lbl = $('netAgainCount');
    const upd = () => { lbl.textContent = auto ? String(n) : ''; };
    upd();
    if (auto) countdownTimer = setInterval(() => { n--; upd(); if (n <= 0) { clearInterval(countdownTimer); requeue(); } }, 1000);
  }
  function requeue() {
    clearInterval(countdownTimer);
    $('gameScreen').classList.add('hidden');
    socket.emit('requeue');
  }

  function onPartnerLeft(msg) {
    if (NET.mode !== 'play') return;
    const s = msg.slot;
    // 친구가 마지막으로 보낸 입력까지는 그대로, 그 뒤로는 AI가 대신한다
    for (const k of [...NET.inp[s].keys()]) if (k > msg.lastTick) NET.inp[s].delete(k);
    NET.up[s] = Math.max(msg.lastTick, NET.tick - 1);
    NET.sendUp[s] = NET.up[s];
    NET.last[s] = NET.inp[s].get(NET.up[s]) || 0;
    NET.botSlots = [s];
    NET.ai = true;
    NET.labels[s] = 'AI 친구';
    showToast('짝꿍이 나가서 AI 친구가 대신 들어왔어요!');
  }

  // ---------- 관전 ----------
  function startSpectate() {
    NET.mode = 'spectate';
    hideTitle();
    show(null);
    $('netSpecBadge').classList.remove('hidden');
    SoundEngine.muted = true;
    socket.emit('spectate', { roomId: SPECTATE_ROOM, token: SPECTATE_TOKEN }, (res) => {
      if (!res || !res.ok) { specMessage((res && res.msg) || '관전할 수 없어요.'); return; }
      NET.labels = res.labels;
      $('netSpecBadge').textContent = '👀 관전 중 · ' + res.labels.join(' + ');
    });
  }
  function onSpecSnap(msg) {
    if (msg.roomId !== SPECTATE_ROOM) return;
    NET.labels = msg.labels; NET.unit = msg.unit;
    $('netSpecBadge').textContent = '👀 관전 중 · ' + msg.labels.join(' + ');
    NET.botSlots = [];
    NET.active = true;
    NET.delay = 8;
    selectedChapterIndex = msg.unit;
    // 화면을 게임 모드로 바꾼 뒤 받은 상태를 덮어쓴다
    const keepMute = SoundEngine.muted;
    withSeed(() => { initWordAndStagePlan(); startGameFromTitle(2, 1); });
    SoundEngine.muted = keepMute;
    applySnapshot(msg.data);
    for (let s = 0; s < 2; s++) {
      const r = msg.inputs[s];
      NET.inp[s] = new Map(); NET.up[s] = msg.t - 1; NET.last[s] = r.base;
      receiveInputs({ s, u: r.u, c: r.c });
    }
    startLoop();
  }
  function specMessage(text) {
    show('netResult');
    $('netResultTitle').textContent = '관전';
    $('netResultBody').textContent = text;
    $('netAgainBtn').classList.add('hidden');
    $('netQuitBtn').classList.add('hidden');
    $('netResultBanner').classList.add('hidden');
  }

  // ---------- 연결 ----------
  function connect() {
    socket = io({ transports: ['websocket', 'polling'] });
    socket.on('connect', () => { $('netConn').classList.add('hidden'); if (NET.mode === 'spectate' && !NET.active) startSpectate(); });
    socket.on('disconnect', () => { $('netConn').classList.remove('hidden'); });
    socket.on('match', onMatch);
    socket.on('queued', (m) => showWaiting(m.aiWaitSec));
    socket.on('in', (rec) => { if (NET.active) receiveInputs(rec); });
    socket.on('partnerLeft', onPartnerLeft);
    socket.on('snapReq', (m) => {
      if (!NET.active || NET.mode !== 'play') return;
      socket.emit('snap', { to: m.to, t: NET.tick, data: makeSnapshot() });
    });
    socket.on('snap', (m) => { if (NET.active && NET.mode === 'play') { NET.resyncs = (NET.resyncs || 0) + 1; applySnapshot(m.data); } });
    socket.on('specSnap', onSpecSnap);
    socket.on('specInfo', (m) => { NET.labels = m.labels; $('netSpecBadge').textContent = '👀 관전 중 · ' + m.labels.join(' + '); });
    socket.on('specEnded', () => { stopLoop(); specMessage('이 게임은 끝났어요.'); });
    socket.on('kicked', (m) => { stopLoop(); NET.mode = null; show('netEntry'); showToast(m.msg); });
    socket.on('stopped', (m) => { stopLoop(); leaveToPanel('게임 멈춤', m.msg, false); });
  }

  function init() {
    hideTitle();
    document.body.classList.add('net-on');
    if (SPECTATE_ROOM) {
      NET.mode = 'spectate';
      connect();
      return;
    }
    buildEntry();
    $('netAgainBtn').onclick = requeue;
    $('netQuitBtn').onclick = () => { clearInterval(countdownTimer); socket.emit('quit'); $('gameScreen').classList.add('hidden'); show('netEntry'); };
    $('netCancelWait').onclick = () => { clearInterval(waitTimer); socket.emit('quit'); show('netEntry'); };
    show('netEntry');
    connect();
  }
  // 원래 게임 초기화(initGameApp)가 끝난 뒤 시작
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', () => setTimeout(init, 0));
  else setTimeout(init, 0);

  // 테스트용
  NET._t = { makeSnapshot, applySnapshot, stateHash, withSeed, botBits };
})();
