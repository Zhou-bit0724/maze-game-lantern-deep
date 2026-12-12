// All drawing: the lantern-lit stone maze, its inhabitants, the darkness
// beyond the light, and the explored-map minimap with fog of war.

import { cellHash } from './rng.js';
import { keyOf } from './maze.js';

const PALETTE = {
  floorA: '#26506e', floorB: '#204763', floorEdge: 'rgba(8,20,34,.55)',
  wall: '#3a6f99', wallTop: '#5d9cc4', wallDark: '#1d425f', moss: 'rgba(90,180,130,.5)',
  gold: '#ffd166', gate: '#3fe08a', gateBright: '#b8ffd2',
  door: '#8a5a2b', doorIron: '#4a3421', trap: '#b0503c',
};

// Camera transform shared by drawing and mouse picking.
export function viewTransform(state, width, height) {
  const tile = Math.max(38, Math.min(54, width / 18.5));
  const mazeW = state.cols * tile, mazeH = state.rows * tile;
  let ox = width / 2 - state.cam.x * tile;
  let oy = height / 2 - state.cam.y * tile;
  ox = mazeW <= width ? (width - mazeW) / 2 : Math.min(0, Math.max(width - mazeW, ox));
  oy = mazeH <= height ? (height - mazeH) / 2 : Math.min(0, Math.max(height - mazeH, oy));
  return { tile, ox, oy };
}

export function cellAtPoint(state, width, height, px, py) {
  const { tile, ox, oy } = viewTransform(state, width, height);
  const x = Math.floor((px - ox) / tile), y = Math.floor((py - oy) / tile);
  if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return null;
  return { x, y };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFloor(ctx, state, view, width, height) {
  const { tile, ox, oy } = view;
  ctx.fillStyle = '#081627';
  ctx.fillRect(0, 0, width, height);
  const x0 = Math.max(0, Math.floor(-ox / tile)), x1 = Math.min(state.cols - 1, Math.ceil((width - ox) / tile));
  const y0 = Math.max(0, Math.floor(-oy / tile)), y1 = Math.min(state.rows - 1, Math.ceil((height - oy) / tile));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = ox + x * tile, py = oy + y * tile;
      ctx.fillStyle = (x + y) % 2 ? PALETTE.floorA : PALETTE.floorB;
      ctx.fillRect(px, py, tile, tile);
      const h = cellHash(x, y, state.levelIndex);
      if (h > 0.72) { // worn flagstone flecks
        ctx.fillStyle = 'rgba(160,205,230,.10)';
        ctx.beginPath();
        ctx.ellipse(px + tile * (0.25 + h * 0.5), py + tile * (0.3 + h * 0.4), tile * 0.14, tile * 0.07, h * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (h < 0.16) { // moss in the corners
        ctx.fillStyle = PALETTE.moss;
        ctx.beginPath();
        ctx.arc(px + tile * 0.16, py + tile * 0.84, tile * 0.09, 0, Math.PI * 2);
        ctx.arc(px + tile * 0.3, py + tile * 0.9, tile * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = PALETTE.floorEdge;
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
    }
  }
  return { x0, x1, y0, y1 };
}

function drawWallBlock(ctx, x, y, w, h, horizontal, seed) {
  const grad = horizontal
    ? ctx.createLinearGradient(x, y, x, y + h)
    : ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, PALETTE.wallTop);
  grad.addColorStop(0.35, PALETTE.wall);
  grad.addColorStop(1, PALETTE.wallDark);
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.32);
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,14,24,.75)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Brick joints along the block.
  ctx.strokeStyle = 'rgba(10,26,42,.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const joints = 2;
  for (let i = 1; i <= joints; i++) {
    const f = (i + seed * 0.5) / (joints + 1);
    if (horizontal) { ctx.moveTo(x + w * f, y + 2); ctx.lineTo(x + w * f, y + h - 2); }
    else { ctx.moveTo(x + 2, y + h * f); ctx.lineTo(x + w - 2, y + h * f); }
  }
  ctx.stroke();
  if (seed > 0.8) { // a tuft of moss on the stone
    ctx.fillStyle = PALETTE.moss;
    ctx.beginPath();
    ctx.arc(x + w * seed, y + h * (1 - seed), Math.min(w, h) * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWalls(ctx, state, view, range) {
  const { tile, ox, oy } = view;
  const t = tile * 0.24; // wall thickness
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const cell = state.cells[y][x];
      const px = ox + x * tile, py = oy + y * tile;
      if (cell.walls.n) drawWallBlock(ctx, px - t / 2, py - t / 2, tile + t, t, true, cellHash(x, y, 11));
      if (cell.walls.w) drawWallBlock(ctx, px - t / 2, py - t / 2, t, tile + t, false, cellHash(x, y, 23));
      if (x === state.cols - 1 && cell.walls.e) drawWallBlock(ctx, px + tile - t / 2, py - t / 2, t, tile + t, false, cellHash(x, y, 31));
      if (y === state.rows - 1 && cell.walls.s) drawWallBlock(ctx, px - t / 2, py + tile - t / 2, tile + t, t, true, cellHash(x, y, 41));
    }
  }
}

function glowDot(ctx, x, y, radius, color, alpha) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGate(ctx, cx, cy, tile, now) {
  const pulse = 0.85 + Math.sin(now / 320) * 0.15;
  glowDot(ctx, cx, cy, tile * 1.55 * pulse, 'rgba(63,224,138,.85)', 0.75);
  const w = tile * 0.62, h = tile * 0.86;
  // Stone arch with a bright doorway of light.
  ctx.fillStyle = '#0d3a28';
  roundRect(ctx, cx - w / 2 - 4, cy - h / 2 - 4, w + 8, h + 8, w * 0.5);
  ctx.fill();
  const grad = ctx.createLinearGradient(cx, cy - h / 2, cx, cy + h / 2);
  grad.addColorStop(0, '#eafff1');
  grad.addColorStop(0.45, PALETTE.gateBright);
  grad.addColorStop(1, PALETTE.gate);
  ctx.fillStyle = grad;
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, w * 0.5);
  ctx.fill();
  ctx.strokeStyle = '#ffe9a3';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Rising motes inside the doorway.
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 5; i++) {
    const phase = ((now / 1400) + i * 0.23) % 1;
    const mx = cx + Math.sin(i * 7.3 + now / 500) * w * 0.26;
    const my = cy + h / 2 - phase * h;
    ctx.globalAlpha = 1 - phase;
    ctx.beginPath();
    ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // EXIT label so the goal reads at a glance, even shrunk.
  ctx.font = `bold ${Math.max(11, tile * 0.27)}px Verdana, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(4,26,16,.85)';
  const label = 'EXIT';
  const tw = ctx.measureText(label).width + 12;
  roundRect(ctx, cx - tw / 2, cy - h / 2 - tile * 0.42, tw, tile * 0.36, 6);
  ctx.fill();
  ctx.fillStyle = '#8ff0b3';
  ctx.fillText(label, cx, cy - h / 2 - tile * 0.42 + tile * 0.27);
}

function drawKey(ctx, cx, cy, tile, now) {
  const bob = Math.sin(now / 380) * tile * 0.06;
  glowDot(ctx, cx, cy + bob, tile * 0.75, 'rgba(255,209,102,.8)', 0.65);
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(-0.6);
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = tile * 0.09;
  ctx.beginPath();
  ctx.arc(-tile * 0.14, 0, tile * 0.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(tile * 0.34, 0);
  ctx.moveTo(tile * 0.24, 0);
  ctx.lineTo(tile * 0.24, tile * 0.14);
  ctx.moveTo(tile * 0.34, 0);
  ctx.lineTo(tile * 0.34, tile * 0.18);
  ctx.stroke();
  ctx.restore();
}

function drawDoor(ctx, state, view, now) {
  const door = state.layout.door;
  if (!door) return;
  const { tile, ox, oy } = view;
  const ax = ox + (door.a.x + 0.5) * tile, ay = oy + (door.a.y + 0.5) * tile;
  const bx = ox + (door.b.x + 0.5) * tile, by = oy + (door.b.y + 0.5) * tile;
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const horizontal = door.a.y === door.b.y; // door slab spans the corridor
  const w = horizontal ? tile * 0.3 : tile * 0.94;
  const h = horizontal ? tile * 0.94 : tile * 0.3;
  ctx.save();
  if (door.open) ctx.globalAlpha = 0.35;
  const grad = ctx.createLinearGradient(mx - w / 2, my, mx + w / 2, my);
  grad.addColorStop(0, '#6e451f');
  grad.addColorStop(0.5, '#a06a30');
  grad.addColorStop(1, '#6e451f');
  ctx.fillStyle = grad;
  roundRect(ctx, mx - w / 2, my - h / 2, w, h, 5);
  ctx.fill();
  ctx.strokeStyle = PALETTE.doorIron;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = PALETTE.doorIron;
  const bands = 3;
  for (let i = 0; i < bands; i++) {
    const f = (i + 0.5) / bands;
    if (horizontal) ctx.fillRect(mx - w / 2, my - h / 2 + h * f - 2, w, 4);
    else ctx.fillRect(mx - w / 2 + w * f - 2, my - h / 2, 4, h);
  }
  if (!door.open) {
    // Brass lock plate, gently glinting.
    glowDot(ctx, mx, my, tile * 0.5, 'rgba(255,209,102,.7)', 0.4 + Math.sin(now / 400) * 0.12);
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.arc(mx, my, tile * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a3c10';
    ctx.beginPath();
    ctx.arc(mx, my - tile * 0.03, tile * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(mx - tile * 0.025, my - tile * 0.02, tile * 0.05, tile * 0.1);
  }
  ctx.restore();
}

function drawTrap(ctx, cx, cy, tile, sprung) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = sprung ? 'rgba(176,80,60,.45)' : PALETTE.trap;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  // A cracked flagstone: jagged lines from the centre.
  const spokes = [[0.34, 0.1], [0.2, -0.3], [-0.12, -0.36], [-0.36, -0.05], [-0.22, 0.3], [0.1, 0.36]];
  for (const [dx, dy] of spokes) {
    ctx.moveTo(0, 0);
    ctx.lineTo(dx * tile * 0.5, dy * tile * 0.5);
    ctx.lineTo(dx * tile, dy * tile);
  }
  ctx.stroke();
  ctx.fillStyle = sprung ? 'rgba(176,80,60,.3)' : 'rgba(176,80,60,.75)';
  ctx.beginPath();
  ctx.arc(0, 0, tile * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFirefly(ctx, cx, cy, tile, now, seed) {
  const fx = cx + Math.sin(now / 620 + seed * 9) * tile * 0.16;
  const fy = cy + Math.cos(now / 480 + seed * 7) * tile * 0.14;
  const pulse = 0.65 + Math.sin(now / 260 + seed * 12) * 0.35;
  glowDot(ctx, fx, fy, tile * 0.55, 'rgba(255,233,122,.9)', 0.55 * pulse);
  ctx.fillStyle = '#fff6c9';
  ctx.beginPath();
  ctx.arc(fx, fy, tile * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath();
  ctx.ellipse(fx - tile * 0.09, fy - tile * 0.07, tile * 0.09, tile * 0.045, -0.7, 0, Math.PI * 2);
  ctx.ellipse(fx + tile * 0.09, fy - tile * 0.07, tile * 0.09, tile * 0.045, 0.7, 0, Math.PI * 2);
  ctx.fill();
}

function drawWraith(ctx, cx, cy, tile, now, seed) {
  const bob = Math.sin(now / 420 + seed * 5) * tile * 0.07;
  glowDot(ctx, cx, cy + bob, tile * 0.95, 'rgba(160,140,235,.75)', 0.5);
  ctx.save();
  ctx.translate(cx, cy + bob);
  const w = tile * 0.34, h = tile * 0.44;
  const grad = ctx.createLinearGradient(0, -h, 0, h);
  grad.addColorStop(0, 'rgba(232,226,255,.96)');
  grad.addColorStop(1, 'rgba(150,130,220,.55)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-w, h * 0.7);
  ctx.quadraticCurveTo(-w, -h, 0, -h);
  ctx.quadraticCurveTo(w, -h, w, h * 0.7);
  for (let i = 0; i < 4; i++) { // tattered hem
    const x0 = w - (i * 2 * w) / 4;
    ctx.quadraticCurveTo(x0 - w / 4, h * (0.55 + 0.3 * Math.sin(now / 300 + i + seed)), x0 - w / 2, h * 0.7);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#241a4d';
  ctx.beginPath();
  ctx.ellipse(-w * 0.36, -h * 0.28, w * 0.17, h * 0.2, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.36, -h * 0.28, w * 0.17, h * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, h * 0.18, w * 0.2, h * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, cx, cy, tile, state, now) {
  const moving = state.moveAnim > 0 && state.moveAnim < 1;
  const bob = moving ? Math.abs(Math.sin(now / 85)) * tile * 0.05 : Math.sin(now / 700) * tile * 0.015;
  const face = state.facing; // -1 left, 1 right
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + tile * 0.36, tile * 0.26, tile * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(cx, cy - bob);
  // Cloak.
  const cloak = ctx.createLinearGradient(0, -tile * 0.4, 0, tile * 0.4);
  cloak.addColorStop(0, '#2f7d8c');
  cloak.addColorStop(1, '#17475c');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-tile * 0.27, tile * 0.38);
  ctx.quadraticCurveTo(-tile * 0.32, -tile * 0.18, 0, -tile * 0.34);
  ctx.quadraticCurveTo(tile * 0.32, -tile * 0.18, tile * 0.27, tile * 0.38);
  ctx.quadraticCurveTo(0, tile * 0.28, -tile * 0.27, tile * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(6,24,36,.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Hood and face.
  ctx.fillStyle = '#3a93a5';
  ctx.beginPath();
  ctx.arc(0, -tile * 0.3, tile * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9b0';
  ctx.beginPath();
  ctx.arc(face * tile * 0.03, -tile * 0.28, tile * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33241a';
  ctx.beginPath();
  ctx.arc(face * tile * 0.08 - tile * 0.055, -tile * 0.3, tile * 0.028, 0, Math.PI * 2);
  ctx.arc(face * tile * 0.08 + tile * 0.055, -tile * 0.3, tile * 0.028, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a86a4a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(face * tile * 0.08, -tile * 0.22, tile * 0.05, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Scarf.
  ctx.fillStyle = '#e8a33d';
  roundRect(ctx, -tile * 0.17, -tile * 0.13, tile * 0.34, tile * 0.11, tile * 0.05);
  ctx.fill();
  // The lantern, held out to one side, swinging as you walk.
  const swing = moving ? Math.sin(now / 130) * 0.16 : Math.sin(now / 800) * 0.05;
  const lx = face * tile * 0.4, ly = tile * 0.08 + Math.abs(swing) * tile * 0.2;
  ctx.strokeStyle = '#5a3c10';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(face * tile * 0.18, -tile * 0.02);
  ctx.lineTo(lx, ly - tile * 0.2);
  ctx.stroke();
  glowDot(ctx, lx, ly, tile * 0.85, 'rgba(255,190,80,.95)', 0.85);
  ctx.fillStyle = '#3a2a12';
  roundRect(ctx, lx - tile * 0.13, ly - tile * 0.2, tile * 0.26, tile * 0.07, 3);
  ctx.fill();
  roundRect(ctx, lx - tile * 0.13, ly + tile * 0.14, tile * 0.26, tile * 0.07, 3);
  ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly, 0, lx, ly, tile * 0.16);
  flame.addColorStop(0, '#fff8dc');
  flame.addColorStop(0.55, '#ffc95e');
  flame.addColorStop(1, 'rgba(255,140,58,.15)');
  ctx.fillStyle = flame;
  roundRect(ctx, lx - tile * 0.105, ly - tile * 0.14, tile * 0.21, tile * 0.29, tile * 0.08);
  ctx.fill();
  ctx.restore();
  if (state.hasKey) drawKey(ctx, cx - face * tile * 0.42, cy - tile * 0.42, tile * 0.72, now);
}

function drawDarkness(ctx, state, view, width, height, now) {
  const { tile, ox, oy } = view;
  const px = ox + state.player.px * tile, py = oy + state.player.py * tile;
  const flicker = 1 + Math.sin(now / 130) * 0.018 + Math.sin(now / 47) * 0.012;
  const radius = state.lanternRadius * tile * flicker;
  const grad = ctx.createRadialGradient(px, py, radius * 0.18, px, py, radius);
  grad.addColorStop(0, 'rgba(3,8,18,0)');
  grad.addColorStop(0.55, 'rgba(3,8,18,.07)');
  grad.addColorStop(0.82, 'rgba(3,8,18,.36)');
  grad.addColorStop(1, 'rgba(2,6,14,.58)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Warm wash inside the light.
  glowDot(ctx, px, py, radius * 0.95, 'rgba(255,176,72,.55)', 0.42);
  // Vignette.
  const vig = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.42, width / 2, height / 2, Math.max(width, height) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

export function drawMaze(ctx, state, width, height, now) {
  const view = viewTransform(state, width, height);
  const { tile, ox, oy } = view;
  const range = drawFloor(ctx, state, view, width, height);
  const centre = (c) => [ox + (c.x + 0.5) * tile, oy + (c.y + 0.5) * tile];

  // Compass spark trail, under everything else that glows.
  if (state.compassTrail && now < state.compassUntil) {
    const fade = Math.min(1, (state.compassUntil - now) / 600);
    ctx.save();
    ctx.globalAlpha = 0.9 * fade;
    ctx.strokeStyle = '#ffe97a';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([2, 11]);
    ctx.lineCap = 'round';
    ctx.shadowColor = '#ffb84d';
    ctx.shadowBlur = 9;
    ctx.beginPath();
    state.compassTrail.forEach((c, i) => {
      const [cx, cy] = centre(c);
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.restore();
  }

  for (const trap of state.traps) {
    const [cx, cy] = centre(trap);
    drawTrap(ctx, cx, cy, tile, trap.sprung);
  }
  drawWalls(ctx, state, view, range);
  drawDoor(ctx, state, view, now);

  // Start marker: a small carved rune where you entered.
  const [sx, sy] = centre(state.layout.start);
  ctx.fillStyle = 'rgba(159,198,216,.5)';
  ctx.font = `${tile * 0.4}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('⌂', sx, sy + tile * 0.15);

  const [ex, ey] = centre(state.layout.exit);
  drawGate(ctx, ex, ey, tile, now);
  if (state.layout.key && !state.hasKey && !state.doorOpen) {
    const [kx, ky] = centre(state.layout.key);
    drawKey(ctx, kx, ky, tile, now);
  }
  for (const fly of state.fireflies) {
    if (fly.taken) continue;
    const [fx, fy] = centre(fly);
    drawFirefly(ctx, fx, fy, tile, now, cellHash(fly.x, fly.y, 7));
  }
  for (const wraith of state.wraiths) {
    drawWraith(ctx, ox + wraith.px * tile, oy + wraith.py * tile, tile, now, wraith.seed);
  }

  drawDarkness(ctx, state, view, width, height, now);

  // Glows that pierce the dark: the gate always calls to you, faintly.
  glowDot(ctx, ex, ey, tile * 1.15, 'rgba(63,224,138,.8)', 0.5);
  for (const fly of state.fireflies) {
    if (fly.taken) continue;
    const [fx, fy] = centre(fly);
    glowDot(ctx, fx, fy, tile * 0.4, 'rgba(255,233,122,.9)', 0.4);
  }
  for (const wraith of state.wraiths) {
    glowDot(ctx, ox + wraith.px * tile, oy + wraith.py * tile, tile * 0.7, 'rgba(160,140,235,.8)', 0.35);
  }

  drawPlayer(ctx, ox + state.player.px * tile, oy + state.player.py * tile, tile, state, now);

  // Particles (firefly bursts, gate sparkles, trap dust).
  for (const p of state.particles) {
    const age = (now - p.born) / p.life;
    if (age >= 1) continue;
    ctx.save();
    ctx.globalAlpha = 1 - age;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(ox + p.x * tile, oy + p.y * tile, p.size * (1 - age * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Floating score text.
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const age = (now - f.born) / 1300;
    if (age >= 1) continue;
    ctx.save();
    ctx.globalAlpha = 1 - age * age;
    ctx.font = `bold ${Math.max(15, tile * 0.38)}px Verdana, sans-serif`;
    ctx.fillStyle = f.color;
    ctx.shadowColor = 'rgba(0,0,0,.8)';
    ctx.shadowBlur = 5;
    ctx.fillText(f.text, ox + f.x * tile, oy + (f.y - age * 0.9) * tile);
    ctx.restore();
  }
}

// The explored map: fog of war lifts cell by cell as the lantern passes.
export function drawMinimap(ctx, state, width, height, now) {
  ctx.fillStyle = '#071120';
  ctx.fillRect(0, 0, width, height);
  const pad = 14;
  const tile = Math.min((width - pad * 2) / state.cols, (height - pad * 2) / state.rows);
  const ox = (width - tile * state.cols) / 2, oy = (height - tile * state.rows) / 2;

  // Unexplored: deep water-dark with a whisper of texture.
  ctx.fillStyle = '#0a1c30';
  ctx.fillRect(ox, oy, tile * state.cols, tile * state.rows);

  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (!state.explored.has(keyOf(x, y))) continue;
      const px = ox + x * tile, py = oy + y * tile;
      ctx.fillStyle = (x + y) % 2 ? '#2a5878' : '#24506e';
      ctx.fillRect(px, py, tile, tile);
      const cell = state.cells[y][x];
      ctx.strokeStyle = '#9fd0e8';
      ctx.lineWidth = Math.max(1.6, tile * 0.13);
      ctx.beginPath();
      if (cell.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + tile, py); }
      if (cell.walls.s) { ctx.moveTo(px, py + tile); ctx.lineTo(px + tile, py + tile); }
      if (cell.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + tile); }
      if (cell.walls.e) { ctx.moveTo(px + tile, py); ctx.lineTo(px + tile, py + tile); }
      ctx.stroke();
    }
  }

  const dot = (c, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (c.x + 0.5) * tile, oy + (c.y + 0.5) * tile, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const fly of state.fireflies) {
    if (!fly.taken && state.explored.has(keyOf(fly.x, fly.y))) dot(fly, '#ffe97a', Math.max(2, tile * 0.14));
  }
  for (const trap of state.traps) {
    if (state.explored.has(keyOf(trap.x, trap.y))) dot(trap, '#e0705a', Math.max(2, tile * 0.15));
  }
  const door = state.layout.door;
  if (door && (state.explored.has(keyOf(door.a.x, door.a.y)) || state.explored.has(keyOf(door.b.x, door.b.y)))) {
    ctx.fillStyle = door.open ? 'rgba(232,163,61,.4)' : '#e8a33d';
    const mx = ox + ((door.a.x + door.b.x) / 2 + 0.5) * tile;
    const my = oy + ((door.a.y + door.b.y) / 2 + 0.5) * tile;
    ctx.fillRect(mx - tile * 0.3, my - tile * 0.3, tile * 0.6, tile * 0.6);
  }
  if (state.layout.key && !state.hasKey && !state.doorOpen && state.explored.has(keyOf(state.layout.key.x, state.layout.key.y))) {
    dot(state.layout.key, '#ffd166', Math.max(3, tile * 0.24));
  }
  // The gate shows once seen — or while a compass spark burns.
  const exitSeen = state.explored.has(keyOf(state.layout.exit.x, state.layout.exit.y));
  if (exitSeen || now < state.compassUntil) {
    const pulse = 1 + Math.sin(now / 300) * 0.25;
    dot(state.layout.exit, 'rgba(63,224,138,.35)', tile * 0.55 * pulse);
    dot(state.layout.exit, '#3fe08a', Math.max(3.4, tile * 0.3));
  }
  for (const wraith of state.wraiths) {
    if (state.explored.has(keyOf(Math.floor(wraith.px), Math.floor(wraith.py)))) {
      dot({ x: wraith.px - 0.5, y: wraith.py - 0.5 }, '#b9a7e8', Math.max(2.6, tile * 0.2));
    }
  }
  // Player: amber dot with a breathing halo.
  const px = ox + state.player.px * tile, py = oy + state.player.py * tile;
  ctx.fillStyle = 'rgba(255,209,102,.3)';
  ctx.beginPath();
  ctx.arc(px, py, tile * (0.55 + Math.sin(now / 350) * 0.1), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.strokeStyle = '#7c4f10';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3.6, tile * 0.3), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(120,170,205,.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox - 3, oy - 3, tile * state.cols + 6, tile * state.rows + 6);
}
