// Lantern Deep — game state and rules. Carry a lantern through five dark
// stone mazes: gather fireflies to keep the oil burning, find the brass
// key, dodge wraiths and cracked tiles, and reach the glowing gate.

import { LEVELS } from './levels.js';
import { mulberry32 } from './rng.js';
import { generateMaze, layoutLevel, openNeighbours, pathBetween, keyOf, edgeKeyOf } from './maze.js';
import { drawMaze, drawMinimap, cellAtPoint } from './render.js';
import { attachInput } from './input.js';
import { SoundBank } from './audio.js';

const $ = (id) => document.getElementById(id);
const mazeCanvas = $('mazeCanvas');
const minimapCanvas = $('minimapCanvas');
const sound = new SoundBank();

const STEP_MS = 128;          // one cell of walking
const WRAITH_STEP_MS = 640;   // wraiths drift slower than you walk
const TRAP_PENALTY_S = 5;     // a wrong turn costs time
const WRAITH_PENALTY_S = 10;

const state = {
  mode: 'menu',
  levelIndex: 0,
  level: LEVELS[0],
  cols: 0, rows: 0, cells: [], layout: null,
  player: { x: 0, y: 0, px: 0.5, py: 0.5 },
  facing: 1,
  move: null, moveAnim: 0,
  queuedDir: null, autoPath: [],
  cam: { x: 0.5, y: 0.5 },
  explored: new Set(),
  fireflies: [], traps: [], wraiths: [],
  hasKey: false, doorOpen: false,
  steps: 0, fliesTaken: 0, penalties: 0,
  elapsedBase: 0, runStartedAt: 0,
  oil: 1, lanternRadius: 5,
  compassLeft: 3, compassTrail: null, compassUntil: 0,
  particles: [], floaters: [],
  invulnerableUntil: 0, lastLockedToast: 0,
  finishedStats: null,
};

let input = null;
let toastTimer = 0;

function toast(message, ms = 2400) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function burst(x, y, color, count = 16, speed = 1.6) {
  const now = performance.now();
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random() * 0.9) * speed;
    state.particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.5,
      born: now, life: 550 + Math.random() * 550,
      size: 2 + Math.random() * 3.4, color,
    });
  }
}

function floater(x, y, text, color = '#ffe97a') {
  state.floaters.push({ x, y, text, color, born: performance.now() });
}

function elapsedSeconds(now = performance.now()) {
  const running = state.mode === 'playing' ? (now - state.runStartedAt) / 1000 : 0;
  return state.elapsedBase + running;
}

function liveScore() {
  const exploredShare = state.explored.size / (state.cols * state.rows);
  return Math.max(0, Math.round(
    state.fliesTaken * 150 + exploredShare * 300 - state.penalties * 12,
  ));
}

function exploreAround(cx, cy) {
  const radius = Math.max(2.1, state.level.lantern * 0.62);
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) continue;
      if (Math.hypot(x - cx, y - cy) <= radius) state.explored.add(keyOf(x, y));
    }
  }
}

function blockedEdges() {
  const door = state.layout.door;
  if (!door || door.open || state.hasKey) return null;
  return new Set([door.edge]);
}

function updateObjective() {
  const el = $('objective');
  const door = state.layout.door;
  if (door && !door.open && !state.hasKey) {
    el.innerHTML = 'A <span class="keyWord">locked brass door</span> bars the way. Find the <span class="keyWord">brass key 🔑</span> down a side passage.';
  } else if (door && !door.open && state.hasKey) {
    el.innerHTML = 'You hold the <span class="keyWord">brass key 🔑</span>. Walk into the locked door to open it, then reach the <b>glowing gate</b>.';
  } else if (state.oil < 0.22) {
    el.innerHTML = 'Your lantern is <span class="keyWord">guttering</span> — gather <b>fireflies ✨</b> to refill the oil!';
  } else {
    el.innerHTML = 'Find the <b>glowing gate</b> 🚪 — gather fireflies, mind cracked tiles and wraiths.';
  }
}

function startLevel(index, { keepMenu = false } = {}) {
  const level = LEVELS[index];
  const rng = mulberry32(level.seed);
  state.levelIndex = index;
  state.level = level;
  state.cols = level.cols;
  state.rows = level.rows;
  state.cells = generateMaze(level.cols, level.rows, rng);
  state.layout = layoutLevel(state.cells, level, rng);
  const { start } = state.layout;
  state.player = { x: start.x, y: start.y, px: start.x + 0.5, py: start.y + 0.5 };
  state.cam = { x: state.player.px, y: state.player.py };
  state.facing = 1;
  state.move = null;
  state.moveAnim = 0;
  state.queuedDir = null;
  state.autoPath = [];
  state.explored = new Set();
  state.fireflies = state.layout.fireflies.map((f) => ({ ...f, taken: false }));
  state.traps = state.layout.traps.map((t) => ({ ...t, sprung: false }));
  state.wraiths = state.layout.wraithStarts.map((w, i) => ({
    x: w.x, y: w.y, px: w.x + 0.5, py: w.y + 0.5,
    fromX: w.x + 0.5, fromY: w.y + 0.5, toX: w.x + 0.5, toY: w.y + 0.5,
    moveStartedAt: performance.now() + i * 260, seed: i * 1.7 + 0.4, lastCell: null,
  }));
  state.hasKey = false;
  state.doorOpen = false;
  state.steps = 0;
  state.fliesTaken = 0;
  state.penalties = 0;
  state.elapsedBase = 0;
  state.runStartedAt = performance.now();
  state.oil = 1;
  state.lanternRadius = level.lantern;
  state.compassLeft = level.compass;
  state.compassTrail = null;
  state.compassUntil = 0;
  state.particles = [];
  state.floaters = [];
  state.invulnerableUntil = 0;
  state.finishedStats = null;
  exploreAround(start.x, start.y);
  $('levelName').textContent = `Level ${index + 1} · ${level.name}`;
  $('hudFlies').innerHTML = `0<small> / ${level.fireflies}</small>`;
  updateCompassButton();
  updateObjective();
  markSelectedLevel();
  state.mode = keepMenu ? 'menu' : 'playing';
  $('startOverlay').classList.toggle('open', keepMenu);
  $('finishOverlay').classList.remove('open');
  $('pauseOverlay').classList.remove('open');
}

function updateCompassButton() {
  const btn = $('compassBtn');
  btn.textContent = `🧭 Compass ×${state.compassLeft}`;
  btn.disabled = state.compassLeft <= 0;
}

function markSelectedLevel() {
  document.querySelectorAll('#levelPick button').forEach((btn, i) => {
    btn.classList.toggle('sel', i === state.levelIndex);
  });
}

function tryStep(dir, now) {
  if (state.mode !== 'playing' || state.move) return false;
  const { x, y } = state.player;
  if (dir.dx) state.facing = dir.dx;
  const nx = x + dir.dx, ny = y + dir.dy;
  const wall = dir.dy < 0 ? 'n' : dir.dy > 0 ? 's' : dir.dx > 0 ? 'e' : 'w';
  if (state.cells[y][x].walls[wall]) {
    sound.bump();
    return false;
  }
  const door = state.layout.door;
  if (door && !door.open && edgeKeyOf(x, y, nx, ny) === door.edge) {
    if (!state.hasKey) {
      sound.locked();
      if (now - state.lastLockedToast > 1600) {
        state.lastLockedToast = now;
        toast('🔒 Locked. The brass key is somewhere behind you…');
      }
      state.autoPath = [];
      return false;
    }
    door.open = true;
    state.doorOpen = true;
    sound.doorOpen();
    toast('🔓 The brass door grinds open!');
    burst((x + nx) / 2 + 0.5, (y + ny) / 2 + 0.5, '#ffd166', 22, 1.8);
    updateObjective();
  }
  state.move = {
    fromX: x + 0.5, fromY: y + 0.5, toX: nx + 0.5, toY: ny + 0.5,
    toCellX: nx, toCellY: ny, startedAt: now,
  };
  return true;
}

function onArrive(now) {
  const { x, y } = state.player;
  state.steps++;
  sound.step();
  exploreAround(x, y);

  for (const fly of state.fireflies) {
    if (!fly.taken && fly.x === x && fly.y === y) {
      fly.taken = true;
      state.fliesTaken++;
      state.oil = Math.min(1, state.oil + 0.2);
      sound.firefly();
      burst(x + 0.5, y + 0.5, '#ffe97a', 18, 1.5);
      floater(x + 0.5, y + 0.1, '+150 ✨ oil');
      $('hudFlies').innerHTML = `${state.fliesTaken}<small> / ${state.level.fireflies}</small>`;
    }
  }

  const keyCell = state.layout.key;
  if (keyCell && !state.hasKey && !state.doorOpen && keyCell.x === x && keyCell.y === y) {
    state.hasKey = true;
    sound.keyPickup();
    burst(x + 0.5, y + 0.5, '#ffd166', 24, 1.9);
    floater(x + 0.5, y + 0.1, '🔑 Brass key!', '#ffd166');
    toast('🔑 You found the brass key! Now the locked door.');
    updateObjective();
  }

  for (const trap of state.traps) {
    if (!trap.sprung && trap.x === x && trap.y === y) {
      trap.sprung = true;
      state.penalties += TRAP_PENALTY_S;
      state.elapsedBase += TRAP_PENALTY_S;
      state.oil = Math.max(0, state.oil - 0.06);
      sound.trap();
      burst(x + 0.5, y + 0.5, '#e0705a', 20, 2);
      floater(x + 0.5, y + 0.1, `💥 cracked tile +${TRAP_PENALTY_S}s`, '#ff9d85');
      toast(`💥 The flagstone cracks! +${TRAP_PENALTY_S} seconds.`);
    }
  }

  const { exit } = state.layout;
  if (x === exit.x && y === exit.y) finishLevel(now);
}

function finishLevel(now) {
  const seconds = elapsedSeconds(now);
  const par = state.level.parSeconds;
  const timeBonus = Math.max(0, Math.round((par * 1.8 - seconds) * 6));
  const stepBonus = Math.max(0, Math.round((state.layout.parSteps * 1.9 - state.steps) * 4));
  const score = 1000 + timeBonus + stepBonus + state.fliesTaken * 150;
  let stars = 1;
  if (seconds <= par * 1.35 && state.steps <= state.layout.parSteps * 1.7) stars = 2;
  if (seconds <= par && state.steps <= state.layout.parSteps * 1.3) stars = 3;
  state.finishedStats = { seconds, steps: state.steps, flies: state.fliesTaken, score, stars };
  state.mode = 'finished';
  state.autoPath = [];
  state.move = null;
  sound.win();
  const { exit } = state.layout;
  burst(exit.x + 0.5, exit.y + 0.5, '#8ff0b3', 46, 2.6);
  burst(exit.x + 0.5, exit.y + 0.5, '#ffd166', 34, 2);
  $('finishTitle').textContent = state.levelIndex === LEVELS.length - 1
    ? 'You reached the Heart of the Deep! 🏆'
    : `Level ${state.levelIndex + 1} clear — the gate swings open!`;
  $('stars').innerHTML = '★★★'.split('').map((s, i) =>
    i < stars ? s : `<span class="dim">${s}</span>`).join('');
  $('finTime').textContent = formatTime(seconds, false);
  $('finSteps').textContent = String(state.steps);
  $('finFlies').textContent = `${state.fliesTaken} / ${state.level.fireflies}`;
  $('finScore').textContent = String(score);
  $('finishNote').textContent =
    `Par ${formatTime(par, false)} in ~${state.layout.parSteps} steps · time bonus ${timeBonus} · step bonus ${stepBonus}` +
    (state.penalties ? ` · penalties +${state.penalties}s` : ' · a clean run, no penalties!');
  $('nextBtn').textContent = state.levelIndex === LEVELS.length - 1 ? '↺ Play again' : 'Next level ▶';
  setTimeout(() => $('finishOverlay').classList.add('open'), 650);
}

function wraithCatch(now) {
  state.penalties += WRAITH_PENALTY_S;
  state.elapsedBase += WRAITH_PENALTY_S;
  state.invulnerableUntil = now + 2500;
  sound.wraith();
  burst(state.player.px, state.player.py, '#b9a7e8', 30, 2.2);
  floater(state.player.px, state.player.py - 0.4, `👻 wraith! +${WRAITH_PENALTY_S}s`, '#cfc2ff');
  toast(`👻 The wraith hurls you back to the entrance! +${WRAITH_PENALTY_S}s`);
  const { start } = state.layout;
  state.player = { x: start.x, y: start.y, px: start.x + 0.5, py: start.y + 0.5 };
  state.move = null;
  state.autoPath = [];
  state.queuedDir = null;
  exploreAround(start.x, start.y);
}

function updateWraiths(now) {
  for (const wraith of state.wraiths) {
    const t = Math.min(1, Math.max(0, (now - wraith.moveStartedAt) / WRAITH_STEP_MS));
    const ease = t * t * (3 - 2 * t);
    wraith.px = wraith.fromX + (wraith.toX - wraith.fromX) * ease;
    wraith.py = wraith.fromY + (wraith.toY - wraith.fromY) * ease;
    if (t >= 1 && state.mode === 'playing') {
      wraith.x = Math.floor(wraith.toX);
      wraith.y = Math.floor(wraith.toY);
      // Wraiths never slip through a door that is still shut, key or no key.
      const door = state.layout.door;
      const wraithBlocked = door && !door.open ? new Set([door.edge]) : null;
      const options = openNeighbours(state.cells, wraith.x, wraith.y, wraithBlocked)
        .filter((n) => !(wraith.lastCell && n.x === wraith.lastCell.x && n.y === wraith.lastCell.y));
      const pool = options.length ? options : openNeighbours(state.cells, wraith.x, wraith.y, wraithBlocked);
      if (pool.length) {
        // Drift toward the player when close, wander otherwise: a patrol
        // you can read and dodge, not a homing missile.
        const distToPlayer = Math.hypot(wraith.x - state.player.x, wraith.y - state.player.y);
        let next;
        if (distToPlayer <= 5 && Math.random() < 0.62) {
          next = pool.reduce((best, n) =>
            Math.hypot(n.x - state.player.x, n.y - state.player.y) <
            Math.hypot(best.x - state.player.x, best.y - state.player.y) ? n : best);
        } else {
          next = pool[Math.floor(Math.random() * pool.length)];
        }
        wraith.lastCell = { x: wraith.x, y: wraith.y };
        wraith.fromX = wraith.px; wraith.fromY = wraith.py;
        wraith.toX = next.x + 0.5; wraith.toY = next.y + 0.5;
        wraith.moveStartedAt = now;
      }
    }
    if (state.mode === 'playing' && now > state.invulnerableUntil) {
      const d = Math.hypot(wraith.px - state.player.px, wraith.py - state.player.py);
      if (d < 0.52) wraithCatch(now);
    }
  }
}

function useCompass(now) {
  if (state.mode !== 'playing') return;
  if (state.compassLeft <= 0) { toast('🧭 No compass sparks left. Trust the map!'); sound.locked(); return; }
  const door = state.layout.door;
  const target = door && !door.open && !state.hasKey ? state.layout.key : state.layout.exit;
  const path = pathBetween(state.cells, state.player, target, blockedEdges());
  if (!path) { toast('🧭 The spark fizzles — no open way there yet.'); return; }
  state.compassLeft--;
  state.compassTrail = path;
  state.compassUntil = now + 2600;
  sound.compass();
  updateCompassButton();
  toast(target === state.layout.key ? '🧭 The spark traces the way to the key…' : '🧭 The spark traces the way to the gate…', 1800);
}

function formatTime(seconds, tenths = true) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  const sec = tenths ? s.toFixed(1).padStart(4, '0') : String(Math.floor(s)).padStart(2, '0');
  return `${m}:${sec}`;
}

let lastHudSecond = -1;
function updateHud(now) {
  const seconds = elapsedSeconds(now);
  $('hudTime').textContent = formatTime(seconds);
  $('hudSteps').textContent = String(state.steps);
  $('hudScore').textContent = String(state.finishedStats ? state.finishedStats.score : liveScore());
  const oilPct = Math.round(state.oil * 100);
  $('oilBar').style.width = `${oilPct}%`;
  $('oilBar').style.filter = state.oil < 0.22 ? 'hue-rotate(-32deg) saturate(1.4)' : '';
  if (Math.floor(seconds) !== lastHudSecond) {
    lastHudSecond = Math.floor(seconds);
    if (state.mode === 'playing') updateObjective();
  }
}

function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(50, Math.round(rect.width));
  const h = Math.max(50, Math.round(rect.height));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

let lastFrameAt = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
  lastFrameAt = now;

  if (state.mode === 'playing') {
    // Lantern oil drains; fireflies are the refill.
    state.oil = Math.max(0, state.oil - dt / state.level.oilSeconds);
    if (state.oil <= 0 && Math.floor(now / 4000) !== Math.floor((now - dt * 1000) / 4000)) {
      toast('🏮 The lantern gutters… find a firefly, quickly!');
    }
    state.lanternRadius = Math.max(1.7, state.level.lantern * (0.42 + 0.58 * state.oil));

    // Movement: finish the current step, then take the next intent —
    // a queued tap, a held key, or the next cell of a clicked route.
    if (state.move) {
      const t = Math.min(1, (now - state.move.startedAt) / STEP_MS);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      state.moveAnim = t;
      state.player.px = state.move.fromX + (state.move.toX - state.move.fromX) * ease;
      state.player.py = state.move.fromY + (state.move.toY - state.move.fromY) * ease;
      if (t >= 1) {
        state.player.x = state.move.toCellX;
        state.player.y = state.move.toCellY;
        state.player.px = state.move.toX;
        state.player.py = state.move.toY;
        state.move = null;
        state.moveAnim = 0;
        onArrive(now);
      }
    }
    if (state.mode === 'playing' && !state.move) {
      let dir = state.queuedDir;
      state.queuedDir = null;
      if (!dir && input) dir = input.heldDirection();
      if (!dir && state.autoPath.length) {
        const next = state.autoPath[0];
        if (next.x === state.player.x && next.y === state.player.y) state.autoPath.shift();
        else dir = { dx: Math.sign(next.x - state.player.x), dy: Math.sign(next.y - state.player.y) };
      }
      if (dir) {
        const moved = tryStep(dir, now);
        if (moved && state.autoPath.length &&
            state.autoPath[0].x === state.player.x + dir.dx &&
            state.autoPath[0].y === state.player.y + dir.dy) {
          state.autoPath.shift();
        }
        if (!moved) state.autoPath = [];
      }
    }
    updateWraiths(now);
  } else {
    state.lanternRadius = state.level.lantern * (0.42 + 0.58 * state.oil);
    if (state.mode === 'menu' || state.mode === 'finished') updateWraiths(now);
  }

  // Camera glides after the player.
  const glide = 1 - Math.pow(0.0018, dt);
  state.cam.x += (state.player.px - state.cam.x) * glide;
  state.cam.y += (state.player.py - state.cam.y) * glide;

  // Particles drift and fade.
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy -= 0.7 * dt;
  }
  state.particles = state.particles.filter((p) => now - p.born < p.life);
  state.floaters = state.floaters.filter((f) => now - f.born < 1300);

  const main = fitCanvas(mazeCanvas);
  drawMaze(main.ctx, state, main.w, main.h, now);
  const mini = fitCanvas(minimapCanvas);
  drawMinimap(mini.ctx, state, mini.w, mini.h, now);
  updateHud(now);
  requestAnimationFrame(frame);
}

function setPaused(paused) {
  if (paused && state.mode === 'playing') {
    state.elapsedBase = elapsedSeconds();
    state.mode = 'paused';
    $('pauseOverlay').classList.add('open');
  } else if (!paused && state.mode === 'paused') {
    state.runStartedAt = performance.now();
    state.mode = 'playing';
    $('pauseOverlay').classList.remove('open');
  }
}

function beginRun(index) {
  sound.ensure();
  sound.startAmbient();
  sound.click();
  startLevel(index);
  toast(`🏮 Level ${index + 1} — ${LEVELS[index].name}. ${LEVELS[index].blurb}`, 3200);
}

// Level picker on the start card.
LEVELS.forEach((level, i) => {
  const btn = document.createElement('button');
  btn.className = 'ghost';
  btn.textContent = `${i + 1}. ${level.name}`;
  btn.addEventListener('click', () => { sound.ensure(); sound.click(); startLevel(i, { keepMenu: true }); });
  $('levelPick').appendChild(btn);
});

$('startBtn').addEventListener('click', () => beginRun(state.levelIndex));
$('nextBtn').addEventListener('click', () =>
  beginRun(state.levelIndex === LEVELS.length - 1 ? 0 : state.levelIndex + 1));
$('replayBtn').addEventListener('click', () => beginRun(state.levelIndex));
$('resumeBtn').addEventListener('click', () => setPaused(false));
$('pauseBtn').addEventListener('click', () => setPaused(state.mode === 'playing'));
$('restartBtn').addEventListener('click', () => beginRun(state.levelIndex));
$('menuBtn').addEventListener('click', () => startLevel(state.levelIndex, { keepMenu: true }));
$('compassBtn').addEventListener('click', () => useCompass(performance.now()));
$('soundBtn').addEventListener('click', (event) => {
  sound.setMuted(!sound.muted);
  event.currentTarget.textContent = sound.muted ? '🔇 Muted' : '🔊 Sound';
});

input = attachInput(mazeCanvas, {
  onDirection(dir) {
    if (state.mode === 'playing') {
      state.autoPath = [];
      state.queuedDir = dir;
    }
  },
  onCanvasPoint(px, py, width, height) {
    sound.ensure();
    if (state.mode !== 'playing') return;
    const cell = cellAtPoint(state, width, height, px, py);
    if (!cell) return;
    if (cell.x === state.player.x && cell.y === state.player.y) return;
    // Click-to-walk: route through explored or not — the lantern-bearer
    // picks the shortest open way, but a locked door still stops you.
    const path = pathBetween(state.cells, state.player, cell, blockedEdges());
    if (!path || path.length < 2) {
      toast('🚧 No open way there — a wall or locked door bars it.', 1600);
      sound.bump();
      return;
    }
    state.autoPath = path.slice(1);
    state.queuedDir = null;
    burst(cell.x + 0.5, cell.y + 0.5, '#ffe97a', 8, 0.9);
  },
  onCompass: () => useCompass(performance.now()),
  onPauseToggle: () => setPaused(state.mode === 'playing'),
  onRestart: () => { if (state.mode !== 'menu') beginRun(state.levelIndex); },
  onMuteToggle: () => $('soundBtn').click(),
  onConfirm: () => {
    if (state.mode === 'menu') beginRun(state.levelIndex);
    else if (state.mode === 'finished') $('nextBtn').click();
    else if (state.mode === 'paused') setPaused(false);
  },
});

// ---- Screenshot staging -------------------------------------------------
// ?shot=cover|start|door|finish places the game in a representative state
// (mid-run, start card, locked-door moment, finish card) so the entry's
// screenshots are real renders of real gameplay states. Harmless in play.
function stageShot(name) {
  const now = performance.now();
  if (name === 'start') {
    startLevel(0, { keepMenu: true });
    return;
  }
  if (name === 'door') {
    startLevel(3);
    const door = state.layout.door;
    // Stand a few steps before the locked door, key in hand.
    const approach = pathBetween(state.cells, state.layout.start, door.a, new Set([door.edge]));
    const at = approach[Math.max(0, approach.length - 2)];
    placePlayer(at, approach);
    state.hasKey = true;
    state.steps = approach.length + 9;
    state.elapsedBase = 96.4;
    state.runStartedAt = now;
    state.oil = 0.72;
    takeSomeFireflies(6);
    state.invulnerableUntil = now + 60000;
    for (const wraith of state.wraiths) wraith.moveStartedAt = now + 60000;
    updateObjective();
    toast('🔑 Brass key in hand — the locked door awaits…', 60000);
    return;
  }
  if (name === 'finish') {
    startLevel(0);
    const solution = state.layout.solution;
    placePlayer(state.layout.exit, solution);
    state.steps = solution.length + 6;
    state.elapsedBase = 38.4;
    state.runStartedAt = now;
    takeSomeFireflies(5);
    state.oil = 0.66;
    finishLevel(now);
    $('finishOverlay').classList.add('open');
    return;
  }
  // cover: deep in The Brass Door, door already opened behind you, the
  // glowing gate in sight ahead, map well filled, lantern burning bright.
  startLevel(1);
  const solution = state.layout.solution;
  const at = solution[Math.max(0, solution.length - 9)];
  placePlayer(at, solution.slice(0, solution.length - 8));
  if (state.layout.door) { state.layout.door.open = true; state.doorOpen = true; }
  state.hasKey = true;
  state.steps = solution.length + 11;
  state.elapsedBase = 68.7;
  state.runStartedAt = now;
  state.oil = 0.86;
  takeSomeFireflies(6);
  state.compassLeft = 2;
  updateCompassButton();
  updateObjective();
  toast('✨ Firefly gathered — the gate glows ahead!', 60000);
}

function placePlayer(cell, exploredPath) {
  state.player = { x: cell.x, y: cell.y, px: cell.x + 0.5, py: cell.y + 0.5 };
  state.cam = { x: state.player.px, y: state.player.py };
  state.explored = new Set();
  for (const c of exploredPath) exploreAround(c.x, c.y);
  exploreAround(cell.x, cell.y);
  // Face along the route so the lantern points the way onward.
  const next = state.layout.solution[state.layout.solution.findIndex((c) => c.x === cell.x && c.y === cell.y) + 1];
  if (next && next.x !== cell.x) state.facing = Math.sign(next.x - cell.x);
}

function takeSomeFireflies(count) {
  let taken = 0;
  for (const fly of state.fireflies) {
    if (taken >= count) break;
    if (state.explored.has(keyOf(fly.x, fly.y))) {
      fly.taken = true;
      taken++;
    }
  }
  state.fliesTaken = taken;
  $('hudFlies').innerHTML = `${taken}<small> / ${state.level.fireflies}</small>`;
}

const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) stageShot(shot);
else startLevel(0, { keepMenu: true });

window.__lanternDeep = { state, startLevel, LEVELS };
requestAnimationFrame(frame);
