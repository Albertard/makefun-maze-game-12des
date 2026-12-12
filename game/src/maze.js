// maze.js — seeded maze generation, pathfinding and placement helpers.
// Pure logic, no DOM: the same module drives play, screenshots and tests.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DIRS = [
  { x: 0, y: -1, wall: 'n', opp: 's' },
  { x: 1, y: 0, wall: 'e', opp: 'w' },
  { x: 0, y: 1, wall: 's', opp: 'n' },
  { x: -1, y: 0, wall: 'w', opp: 'e' },
];

// Recursive-backtracker maze with braiding: a share of dead ends is opened
// into loops, so a chase can be escaped and no single corridor is mandatory.
export function generateMaze(cols, rows, rng, braid = 0.22) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : cells[y * cols + x]);
  const stack = [at(0, 0)];
  stack[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, next: at(cur.x + d.x, cur.y + d.y) }))
      .filter((o) => o.next && !o.next.seen);
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = options[Math.floor(rng() * options.length)];
    cur.walls[d.wall] = false;
    next.walls[d.opp] = false;
    next.seen = true;
    stack.push(next);
  }
  for (const cell of cells) {
    const open = DIRS.filter((d) => !cell.walls[d.wall]);
    if (open.length !== 1 || rng() > braid) continue;
    const closed = DIRS.filter((d) => {
      const n = at(cell.x + d.x, cell.y + d.y);
      return n && cell.walls[d.wall];
    });
    if (!closed.length) continue;
    const d = closed[Math.floor(rng() * closed.length)];
    cell.walls[d.wall] = false;
    at(cell.x + d.x, cell.y + d.y).walls[d.opp] = false;
  }
  for (const cell of cells) delete cell.seen;
  return { cols, rows, cells, at };
}

export function neighbours(maze, cell) {
  const out = [];
  for (const d of DIRS) {
    if (cell.walls[d.wall]) continue;
    const n = maze.at(cell.x + d.x, cell.y + d.y);
    if (n) out.push(n);
  }
  return out;
}

// Breadth-first distances from one cell to every reachable cell.
export function distances(maze, from) {
  const dist = new Map([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const n of neighbours(maze, cur)) {
      if (dist.has(n)) continue;
      dist.set(n, dist.get(cur) + 1);
      queue.push(n);
    }
  }
  return dist;
}

// A* over maze cells. Returns the cell list from `from` (exclusive) to `to`.
export function findPath(maze, from, to) {
  if (from === to) return [];
  const open = [{ cell: from, g: 0, f: 0, parent: null }];
  const best = new Map([[from, open[0]]]);
  const closed = new Set();
  const h = (c) => Math.abs(c.x - to.x) + Math.abs(c.y - to.y);
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur.cell === to) {
      const path = [];
      for (let n = cur; n.parent; n = n.parent) path.unshift(n.cell);
      return path;
    }
    closed.add(cur.cell);
    for (const n of neighbours(maze, cur.cell)) {
      if (closed.has(n)) continue;
      const g = cur.g + 1;
      const prev = best.get(n);
      if (prev && prev.g <= g) continue;
      const node = { cell: n, g, f: g + h(n), parent: cur };
      best.set(n, node);
      open.push(node);
    }
  }
  return null;
}

// Pick well-spread cells far from `start`: sorted by distance, then sampled
// with a minimum separation so pickups reward exploring different corners.
export function spreadCells(maze, start, count, rng, minDist, avoid = []) {
  const dist = distances(maze, start);
  const taken = new Set(avoid);
  const pool = maze.cells
    .filter((c) => c !== start && !taken.has(c) && (dist.get(c) ?? 0) >= minDist)
    .sort((a, b) => (dist.get(b) - dist.get(a)) || (rng() - 0.5));
  const picked = [];
  for (const cell of pool) {
    if (picked.length >= count) break;
    if (picked.some((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) < 5)) continue;
    picked.push(cell);
  }
  for (const cell of pool) {
    if (picked.length >= count) break;
    if (!picked.includes(cell)) picked.push(cell);
  }
  return picked;
}

export function farthestCell(maze, start) {
  const dist = distances(maze, start);
  let best = start;
  for (const [cell, d] of dist) if (d > (dist.get(best) ?? 0)) best = cell;
  return best;
}
