// Maze generation and route-finding. A maze is a grid of cells, each with
// four walls; generation carves a spanning tree (recursive backtracker) and
// then braids a few loops in, so there is more than one way home.

import { shuffled } from './rng.js';

export const DIRS = [
  { name: 'n', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'e', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 's', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'w', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export const keyOf = (x, y) => `${x},${y}`;
export const edgeKeyOf = (ax, ay, bx, by) =>
  ax < bx || (ax === bx && ay < by) ? `${ax},${ay}|${bx},${by}` : `${bx},${by}|${ax},${ay}`;

export function generateMaze(cols, rows, rng) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      row.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
    cells.push(row);
  }
  const stack = [cells[0][0]];
  cells[0][0].visited = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !cells[ny][nx].visited;
    });
    if (!options.length) { stack.pop(); continue; }
    const dir = options[Math.floor(rng() * options.length)];
    const next = cells[cur.y + dir.dy][cur.x + dir.dx];
    cur.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }
  // Braid: knock through a few extra walls so dead ends can become loops
  // and a wraith can be dodged instead of merely endured.
  const braidCount = Math.floor(cols * rows * 0.07);
  for (let i = 0; i < braidCount; i++) {
    const x = Math.floor(rng() * cols), y = Math.floor(rng() * rows);
    const dir = DIRS[Math.floor(rng() * 4)];
    const nx = x + dir.dx, ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    cells[y][x].walls[dir.wall] = false;
    cells[ny][nx].walls[dir.opposite] = false;
  }
  return cells;
}

// Open neighbours of a cell, honouring an optional blocked-edge set (doors).
export function openNeighbours(cells, x, y, blockedEdges = null) {
  const out = [];
  for (const d of DIRS) {
    if (cells[y][x].walls[d.wall]) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (blockedEdges && blockedEdges.has(edgeKeyOf(x, y, nx, ny))) continue;
    out.push({ x: nx, y: ny, dir: d });
  }
  return out;
}

// Breadth-first distances from a cell; also yields the parent map for paths.
export function bfsFrom(cells, sx, sy, blockedEdges = null) {
  const dist = new Map([[keyOf(sx, sy), 0]]);
  const parent = new Map();
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const nb of openNeighbours(cells, cur.x, cur.y, blockedEdges)) {
      const k = keyOf(nb.x, nb.y);
      if (dist.has(k)) continue;
      dist.set(k, dist.get(keyOf(cur.x, cur.y)) + 1);
      parent.set(k, cur);
      queue.push(nb);
    }
  }
  return { dist, parent };
}

export function pathBetween(cells, from, to, blockedEdges = null) {
  const { dist, parent } = bfsFrom(cells, from.x, from.y, blockedEdges);
  if (!dist.has(keyOf(to.x, to.y))) return null;
  const path = [{ x: to.x, y: to.y }];
  let cur = to;
  while (!(cur.x === from.x && cur.y === from.y)) {
    cur = parent.get(keyOf(cur.x, cur.y));
    path.push({ x: cur.x, y: cur.y });
  }
  return path.reverse();
}

// Lay out one level: start in a corner, the gate at the far end of the
// longest route, the key down a side branch, the locked door across the
// solution path, and fireflies / cracked tiles scattered off the path.
export function layoutLevel(cells, level, rng) {
  const rows = cells.length, cols = cells[0].length;
  const start = { x: 0, y: rows - 1 };
  const { dist } = bfsFrom(cells, start.x, start.y);
  let exit = start, best = -1;
  for (const [k, d] of dist) {
    if (d > best) { best = d; const [x, y] = k.split(',').map(Number); exit = { x, y }; }
  }
  const solution = pathBetween(cells, start, exit);
  const onSolution = new Set(solution.map((c) => keyOf(c.x, c.y)));

  let door = null, key = null;
  if (level.keys > 0) {
    const at = Math.floor(solution.length * 0.55);
    const a = solution[at], b = solution[at + 1];
    door = { a, b, edge: edgeKeyOf(a.x, a.y, b.x, b.y), open: false };
    // The key must be reachable without passing the door, and worth a detour:
    // pick a far cell on the start side, preferring dead ends off the path.
    const blocked = new Set([door.edge]);
    const reach = bfsFrom(cells, start.x, start.y, blocked).dist;
    const candidates = [];
    for (const [k, d] of reach) {
      const [x, y] = k.split(',').map(Number);
      if ((x === start.x && y === start.y) || d < 6) continue;
      const degree = openNeighbours(cells, x, y).length;
      candidates.push({ x, y, score: d + (degree === 1 ? 14 : 0) + (onSolution.has(k) ? -18 : 6) });
    }
    candidates.sort((p, q) => q.score - p.score);
    key = candidates.length ? { x: candidates[0].x, y: candidates[0].y } : { x: start.x, y: start.y };
  }

  const taken = new Set([keyOf(start.x, start.y), keyOf(exit.x, exit.y)]);
  if (key) taken.add(keyOf(key.x, key.y));
  const scatter = (count, preferOffPath) => {
    const pool = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (taken.has(keyOf(x, y))) continue;
      const d = dist.get(keyOf(x, y)) ?? 0;
      if (d < 3) continue;
      pool.push({ x, y, w: (preferOffPath && !onSolution.has(keyOf(x, y)) ? 3 : 1) + rng() * 2 });
    }
    pool.sort((p, q) => q.w - p.w);
    const picked = [];
    for (const c of pool) {
      if (picked.length >= count) break;
      if (picked.some((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < 3)) continue;
      picked.push({ x: c.x, y: c.y });
      taken.add(keyOf(c.x, c.y));
    }
    return picked;
  };
  const fireflies = scatter(level.fireflies, true);
  const traps = scatter(level.traps, false);

  // Wraiths start far from the player, on or near the solution path so the
  // patrol actually crosses your route.
  const wraithStarts = shuffled(
    solution.filter((c, i) => i > solution.length * 0.45 && !(c.x === exit.x && c.y === exit.y)),
    rng,
  ).slice(0, level.wraiths);

  return { start, exit, solution, door, key, fireflies, traps, wraithStarts, parSteps: solution.length - 1 };
}
