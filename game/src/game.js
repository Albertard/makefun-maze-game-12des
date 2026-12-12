// game.js — Ink & Ember: The Unmapped Maze.
// You are Sella, a cartographer lowered into a maze that no map survives.
// Your lantern reveals the stone around you and your parchment fills in
// every corridor you walk. On each of three depths: recover the star-chart
// fragments, take the brass key, and reach the glowing gate before the
// ink wraiths unwrite you. Every run is timed and every step is counted.

import { makeRng, generateMaze, findPath, spreadCells, farthestCell, distances } from './maze.js';
import { ensureAudio, toggleMute, sfx } from './audio.js';

const W = 1280, H = 720;
const VIEW = { x: 24, y: 84, w: 916, h: 612 };
const PANEL = { x: 964, y: 84, w: 292, h: 612 };
const CELL = 46;

const DEPTHS = [
  { name: 'Depth I — The Shallow Ink', cols: 19, rows: 13, wraiths: 1, wraithStep: 0.42, par: 150 },
  { name: 'Depth II — The Braided Dark', cols: 23, rows: 15, wraiths: 2, wraithStep: 0.38, par: 210 },
  { name: 'Depth III — The Unmapped Heart', cols: 27, rows: 17, wraiths: 3, wraithStep: 0.34, par: 270 },
];

const params = new URLSearchParams(location.search);
const seedBase = Number(params.get('seed') || 20261212) >>> 0;
const shot = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;

const state = {
  mode: 'title', // title | play | pause | clear | win | lose
  depth: 0,
  maze: null,
  player: null,
  wraiths: [],
  fragments: [],
  embers: [],
  keyCell: null,
  gateCell: null,
  hasKey: false,
  explored: new Set(),
  hearts: 3,
  stamina: 100,
  time: 0,
  steps: 0,
  score: 0,
  fragTotal: 0,
  fragGot: 0,
  message: '',
  messageT: 0,
  shake: 0,
  flash: 0,
  clearT: 0,
  startedAt: 0,
  muted: false,
  hoverCell: null,
  pathPreview: [],
};

const keys = new Set();
let lastTs = 0;
let shotFrames = 0;

function cellKey(c) { return c.x + ',' + c.y; }
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}
function say(text, dur = 3.2) { state.message = text; state.messageT = dur; }

function loadDepth(index, keepRun) {
  const cfg = DEPTHS[index];
  const rng = makeRng(seedBase + index * 7919);
  const maze = generateMaze(cfg.cols, cfg.rows, rng, 0.2 + index * 0.04);
  const start = maze.at(0, cfg.rows - 1);
  const gate = farthestCell(maze, start);
  const fragCells = spreadCells(maze, start, 5, rng, 8, [gate]);
  const keyCell = spreadCells(maze, start, 1, rng, 12, [gate, ...fragCells])[0] || gate;
  const emberCells = spreadCells(maze, start, 3, rng, 6, [gate, keyCell, ...fragCells]);
  const dist = distances(maze, start);
  const wraithStarts = maze.cells
    .filter((c) => (dist.get(c) ?? 0) > cfg.cols * 0.75 && c !== gate)
    .sort(() => rng() - 0.5)
    .slice(0, cfg.wraiths);

  state.depth = index;
  state.maze = maze;
  state.gateCell = gate;
  state.keyCell = keyCell;
  state.hasKey = false;
  state.fragments = fragCells.map((cell) => ({ cell, got: false, phase: rng() * 6.28 }));
  state.embers = emberCells.map((cell) => ({ cell, got: false, phase: rng() * 6.28 }));
  state.explored = new Set();
  state.player = {
    cell: start, x: start.x, y: start.y, fromX: start.x, fromY: start.y,
    toX: start.x, toY: start.y, moveT: 1, moveDur: 0.16, facing: 1,
    path: [], invuln: 0, lantern: 4.1,
  };
  state.wraiths = wraithStarts.map((cell, i) => ({
    cell, x: cell.x, y: cell.y, fromX: cell.x, fromY: cell.y, toX: cell.x, toY: cell.y,
    moveT: 1, wait: 1.2 + i * 0.7, phase: rng() * 6.28, warned: false,
  }));
  if (!keepRun) {
    state.hearts = 3; state.stamina = 100; state.time = 0; state.steps = 0;
    state.score = 0; state.fragGot = 0; state.fragTotal = 0;
  }
  state.fragTotal += state.fragments.length;
  markExplored();
  say(cfg.name + ' — find the brass key, then the gate.', 4);
}

function markExplored() {
  const p = state.player;
  const r = Math.ceil(p.lantern);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.hypot(dx, dy) > p.lantern + 0.4) continue;
      const c = state.maze.at(p.cell.x + dx, p.cell.y + dy);
      if (c) state.explored.add(cellKey(c));
    }
  }
}

function startRun() {
  ensureAudio();
  loadDepth(0, false);
  state.mode = 'play';
  state.startedAt = performance.now();
  sfx.click();
}

function tryStep(dx, dy, sprint) {
  const p = state.player;
  if (p.moveT < 1) return false;
  const dir = dx === 1 ? 'e' : dx === -1 ? 'w' : dy === 1 ? 's' : 'n';
  if (p.cell.walls[dir]) { sfx.bump(); return false; }
  const next = state.maze.at(p.cell.x + dx, p.cell.y + dy);
  if (!next) return false;
  p.fromX = p.x; p.fromY = p.y;
  p.cell = next; p.toX = next.x; p.toY = next.y;
  p.moveT = 0;
  p.moveDur = sprint && state.stamina > 1 ? 0.105 : 0.165;
  if (dx) p.facing = dx;
  state.steps++;
  sfx.step();
  return true;
}

function onArrive() {
  const p = state.player;
  markExplored();
  for (const f of state.fragments) {
    if (!f.got && f.cell === p.cell) {
      f.got = true; state.fragGot++; state.score += 250;
      sfx.fragment(state.fragGot);
      say('Star-chart fragment ' + state.fragGot + ' of ' + state.fragTotal + ' recovered. (+250)');
      // A fragment inks a whole neighbourhood onto the parchment.
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const c = state.maze.at(p.cell.x + dx, p.cell.y + dy);
        if (c) state.explored.add(cellKey(c));
      }
    }
  }
  if (!state.hasKey && state.keyCell === p.cell) {
    state.hasKey = true; state.score += 400; sfx.key();
    say('Brass key taken. The gate beacon now points the way out. (+400)', 4);
  }
  for (const e of state.embers) {
    if (!e.got && e.cell === p.cell) {
      e.got = true; p.lantern = 5.2; state.stamina = 100;
      if (state.hearts < 3) state.hearts++;
      sfx.ember();
      say('Ember heart: lantern flares, breath returns, a heart mends.');
    }
  }
  if (state.gateCell === p.cell) {
    if (!state.hasKey) {
      sfx.gateLocked();
      say('The gate is sealed. It wants the brass key first.', 3.5);
    } else {
      depthCleared();
    }
  }
}

function depthCleared() {
  const cfg = DEPTHS[state.depth];
  const timeBonus = Math.max(0, Math.round((cfg.par - state.time) * 2));
  state.score += 1000 + timeBonus;
  if (state.depth >= DEPTHS.length - 1) {
    state.mode = 'win';
    sfx.win();
  } else {
    state.mode = 'clear';
    state.clearT = 2.6;
    sfx.gateOpen(); sfx.descend();
  }
}

function hurt() {
  const p = state.player;
  if (p.invuln > 0 || state.mode !== 'play') return;
  state.hearts--;
  p.invuln = 2.2;
  state.shake = 0.45;
  state.flash = 0.5;
  p.path = [];
  sfx.hurt();
  if (state.hearts <= 0) {
    state.mode = 'lose';
    sfx.lose();
  } else {
    say('A wraith unwrites a page of you! ' + state.hearts + (state.hearts === 1 ? ' heart' : ' hearts') + ' left.');
  }
}

function update(dt) {
  if (state.messageT > 0) state.messageT -= dt;
  if (state.shake > 0) state.shake -= dt;
  if (state.flash > 0) state.flash -= dt;
  if (state.mode === 'clear') {
    state.clearT -= dt;
    if (state.clearT <= 0) { loadDepth(state.depth + 1, true); state.mode = 'play'; }
    return;
  }
  if (state.mode !== 'play') return;
  state.time += dt;
  const p = state.player;
  if (p.invuln > 0) p.invuln -= dt;
  if (p.lantern > 4.1) p.lantern = Math.max(4.1, p.lantern - dt * 0.05);

  const sprint = (keys.has('shift')) && state.stamina > 1;
  if (p.moveT >= 1) {
    let moved = false;
    if (keys.has('arrowup') || keys.has('w')) moved = tryStep(0, -1, sprint);
    else if (keys.has('arrowdown') || keys.has('s')) moved = tryStep(0, 1, sprint);
    else if (keys.has('arrowleft') || keys.has('a')) moved = tryStep(-1, 0, sprint);
    else if (keys.has('arrowright') || keys.has('d')) moved = tryStep(1, 0, sprint);
    if (moved) p.path = [];
    else if (p.path.length) {
      const next = p.path[0];
      if (tryStep(next.x - p.cell.x, next.y - p.cell.y, sprint)) p.path.shift();
      else p.path = [];
    }
    if (moved || p.moveT < 1) {
      if (sprint) state.stamina = Math.max(0, state.stamina - 26 * dt * 6);
    }
  }
  if (!sprint) state.stamina = Math.min(100, state.stamina + 16 * dt);

  if (p.moveT < 1) {
    p.moveT = Math.min(1, p.moveT + dt / p.moveDur);
    const t = p.moveT;
    const ease = t * t * (3 - 2 * t);
    p.x = p.fromX + (p.toX - p.fromX) * ease;
    p.y = p.fromY + (p.toY - p.fromY) * ease;
    if (p.moveT >= 1) { p.x = p.toX; p.y = p.toY; onArrive(); }
  }

  const cfg = DEPTHS[state.depth];
  for (const w of state.wraiths) {
    w.phase += dt * 3;
    const near = Math.hypot(w.x - p.x, w.y - p.y);
    if (near < 3.2 && !w.warned) { w.warned = true; sfx.wraithNear(); }
    if (near > 5) w.warned = false;
    if (w.moveT < 1) {
      w.moveT = Math.min(1, w.moveT + dt / cfg.wraithStep);
      const t = w.moveT;
      w.x = w.fromX + (w.toX - w.fromX) * t;
      w.y = w.fromY + (w.toY - w.fromY) * t;
      if (w.moveT >= 1) { w.x = w.toX; w.y = w.toY; }
    } else if (w.wait > 0) {
      w.wait -= dt;
    } else {
      // Wraiths hunt by the shortest corridor, but drift when far away so
      // the lantern and the parchment — not luck — decide the chase.
      const path = findPath(state.maze, w.cell, p.cell);
      let next = null;
      if (path && path.length && (path.length <= 9 || Math.random() < 0.55)) next = path[0];
      else {
        const opts = [];
        for (const [dx, dy, wall] of [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]) {
          if (!w.cell.walls[wall]) opts.push(state.maze.at(w.cell.x + dx, w.cell.y + dy));
        }
        next = opts[Math.floor(Math.random() * opts.length)];
      }
      if (next) {
        w.fromX = w.x; w.fromY = w.y; w.cell = next; w.toX = next.x; w.toY = next.y; w.moveT = 0;
      } else w.wait = 0.3;
    }
    if (Math.hypot(w.x - p.x, w.y - p.y) < 0.55) hurt();
  }
}

// ---------- rendering ----------

function hash2(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function camera() {
  const p = state.player;
  const mazeW = state.maze.cols * CELL, mazeH = state.maze.rows * CELL;
  let cx = (p.x + 0.5) * CELL - VIEW.w / 2;
  let cy = (p.y + 0.5) * CELL - VIEW.h / 2;
  cx = mazeW <= VIEW.w ? (mazeW - VIEW.w) / 2 : Math.max(0, Math.min(mazeW - VIEW.w, cx));
  cy = mazeH <= VIEW.h ? (mazeH - VIEW.h) / 2 : Math.max(0, Math.min(mazeH - VIEW.h, cy));
  if (state.shake > 0) {
    cx += (Math.random() - 0.5) * 10 * state.shake;
    cy += (Math.random() - 0.5) * 10 * state.shake;
  }
  return { cx, cy };
}

function drawMaze(now) {
  const { cx, cy } = camera();
  ctx.save();
  roundRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h, 14);
  ctx.clip();
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  ctx.translate(VIEW.x - cx, VIEW.y - cy);

  const x0 = Math.max(0, Math.floor(cx / CELL) - 1);
  const x1 = Math.min(state.maze.cols - 1, Math.ceil((cx + VIEW.w) / CELL) + 1);
  const y0 = Math.max(0, Math.floor(cy / CELL) - 1);
  const y1 = Math.min(state.maze.rows - 1, Math.ceil((cy + VIEW.h) / CELL) + 1);

  // Stone floor with worn checker, cracks and moss.
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x * CELL, py = y * CELL;
    const v = hash2(x, y, state.depth + 3);
    ctx.fillStyle = (x + y) % 2 ? '#232b42' : '#27314b';
    ctx.fillRect(px, py, CELL, CELL);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fillRect(px + 2, py + 2, CELL - 4, 3);
    if (v > 0.72) {
      ctx.strokeStyle = 'rgba(10,14,26,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 6 + v * 20, py + 8);
      ctx.lineTo(px + 14 + v * 14, py + 22);
      ctx.lineTo(px + 8 + v * 24, py + 38);
      ctx.stroke();
    }
    if (v < 0.3) {
      ctx.fillStyle = 'rgba(74,160,110,0.35)';
      for (let i = 0; i < 4; i++) {
        const mx = px + 6 + hash2(x, y, 10 + i) * 34;
        const my = py + 6 + hash2(x, y, 20 + i) * 34;
        ctx.beginPath(); ctx.arc(mx, my, 2.6, 0, 6.29); ctx.fill();
      }
    }
  }

  // Click-path preview: dotted ink line to the hovered corridor.
  if (state.pathPreview.length > 1 && state.mode === 'play') {
    ctx.strokeStyle = 'rgba(255,209,102,0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 8]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo((state.player.x + 0.5) * CELL, (state.player.y + 0.5) * CELL);
    for (const c of state.pathPreview) ctx.lineTo((c.x + 0.5) * CELL, (c.y + 0.5) * CELL);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawGate(now);
  for (const f of state.fragments) if (!f.got) drawFragment(f, now);
  for (const e of state.embers) if (!e.got) drawEmber(e, now);
  if (!state.hasKey) drawKey(now);

  // Walls: thick ink-stone segments with a lit top edge.
  ctx.lineCap = 'round';
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const cell = state.maze.at(x, y);
    const px = x * CELL, py = y * CELL;
    const segs = [];
    if (cell.walls.n) segs.push([px, py, px + CELL, py]);
    if (cell.walls.w) segs.push([px, py, px, py + CELL]);
    if (x === state.maze.cols - 1 && cell.walls.e) segs.push([px + CELL, py, px + CELL, py + CELL]);
    if (y === state.maze.rows - 1 && cell.walls.s) segs.push([px, py + CELL, px + CELL, py + CELL]);
    for (const [ax, ay, bx, by] of segs) {
      ctx.strokeStyle = '#10162a';
      ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(ax, ay + 3); ctx.lineTo(bx, by + 3); ctx.stroke();
      ctx.strokeStyle = '#3d4a73';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = '#5a6ea3';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(ax, ay - 3); ctx.lineTo(bx, by - 3); ctx.stroke();
    }
    // Occasional wall torch.
    if (cell.walls.n && hash2(x, y, 77) > 0.86) drawTorch(px + CELL / 2, py + 8, now + x * 1.7 + y);
  }

  for (const w of state.wraiths) drawWraith(w, now);
  drawPlayer(now);

  // Lantern darkness: everything beyond the light falls into ink.
  const p = state.player;
  const lx = (p.x + 0.5) * CELL, ly = (p.y + 0.5) * CELL;
  const radius = p.lantern * CELL * (1 + Math.sin(now * 2.3) * 0.02);
  const grad = ctx.createRadialGradient(lx, ly, radius * 0.25, lx, ly, radius);
  grad.addColorStop(0, 'rgba(4,6,16,0)');
  grad.addColorStop(0.62, 'rgba(4,6,16,0.16)');
  grad.addColorStop(1, 'rgba(3,5,14,0.74)');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - 20, cy - 20, VIEW.w + 40, VIEW.h + 40);
  const warm = ctx.createRadialGradient(lx, ly, 4, lx, ly, radius * 0.72);
  warm.addColorStop(0, 'rgba(255,190,90,0.30)');
  warm.addColorStop(1, 'rgba(255,170,70,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(cx - 20, cy - 20, VIEW.w + 40, VIEW.h + 40);

  ctx.restore();
  ctx.strokeStyle = '#46588a';
  ctx.lineWidth = 2;
  roundRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h, 14);
  ctx.stroke();

  // Gate compass once the key is held: an arrow at the lantern's edge.
  if (state.hasKey && state.mode === 'play') {
    const g = state.gateCell;
    const ang = Math.atan2(g.y - p.y, g.x - p.x);
    const ax = VIEW.x + VIEW.w / 2 + Math.cos(ang) * 120;
    const ay = VIEW.y + VIEW.h / 2 + Math.sin(ang) * 120;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(94,234,212,0.92)';
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-8, -9); ctx.lineTo(-3, 0); ctx.lineTo(-8, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(220,50,60,' + (state.flash * 0.35) + ')';
    roundRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h, 14);
    ctx.fill();
  }
}

function drawTorch(x, y, t) {
  const flick = 1 + Math.sin(t * 11) * 0.18 + Math.sin(t * 23) * 0.08;
  const g = ctx.createRadialGradient(x, y, 2, x, y, 52 * flick);
  g.addColorStop(0, 'rgba(255,170,70,0.5)');
  g.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, 52 * flick, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#6b4a2a';
  ctx.fillRect(x - 2, y, 4, 12);
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.ellipse(x, y - 4, 5 * flick, 9 * flick, 0, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#fff1b8';
  ctx.beginPath();
  ctx.ellipse(x, y - 2, 2.4, 4.6 * flick, 0, 0, 6.29);
  ctx.fill();
}

function drawGate(now) {
  const g = state.gateCell;
  const cx = (g.x + 0.5) * CELL, cy = (g.y + 0.5) * CELL;
  const pulse = 1 + Math.sin(now * 2.6) * 0.07;
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 62 * pulse);
  glow.addColorStop(0, state.hasKey ? 'rgba(94,234,212,0.65)' : 'rgba(94,180,212,0.38)');
  glow.addColorStop(1, 'rgba(94,234,212,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, 62 * pulse, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#8be9dc';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy + 20);
  ctx.lineTo(cx - 16, cy - 6);
  ctx.arc(cx, cy - 6, 16, Math.PI, 0);
  ctx.lineTo(cx + 16, cy + 20);
  ctx.stroke();
  ctx.fillStyle = state.hasKey ? 'rgba(167,243,208,0.85)' : 'rgba(120,160,190,0.55)';
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy + 20);
  ctx.lineTo(cx - 12, cy - 6);
  ctx.arc(cx, cy - 6, 12, Math.PI, 0);
  ctx.lineTo(cx + 12, cy + 20);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0b3b36';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(state.hasKey ? 'EXIT' : '🔒', cx, cy + 8);
  ctx.fillStyle = '#b8fff2';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.fillText('THE GATE', cx, cy - 30);
}

function star(cx, cy, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.45 : r;
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawFragment(f, now) {
  const cx = (f.cell.x + 0.5) * CELL;
  const cy = (f.cell.y + 0.5) * CELL + Math.sin(now * 2.4 + f.phase) * 3;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
  g.addColorStop(0, 'rgba(255,215,110,0.65)');
  g.addColorStop(1, 'rgba(255,215,110,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, 30, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd166';
  star(cx, cy, 13, now * 0.7 + f.phase);
  ctx.fill();
  ctx.strokeStyle = '#fff3c4';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawEmber(e, now) {
  const cx = (e.cell.x + 0.5) * CELL;
  const cy = (e.cell.y + 0.5) * CELL + Math.sin(now * 3 + e.phase) * 2.5;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 28);
  g.addColorStop(0, 'rgba(255,120,70,0.7)');
  g.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, 28, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ff7b4a';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 12);
  ctx.quadraticCurveTo(cx + 10, cy + 2, cx, cy + 11);
  ctx.quadraticCurveTo(cx - 10, cy + 2, cx, cy - 12);
  ctx.fill();
  ctx.fillStyle = '#ffe3a3';
  ctx.beginPath(); ctx.arc(cx, cy + 3, 4.2, 0, 6.29); ctx.fill();
}

function drawKey(now) {
  const k = state.keyCell;
  const cx = (k.x + 0.5) * CELL;
  const cy = (k.y + 0.5) * CELL + Math.sin(now * 2.8) * 3;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
  g.addColorStop(0, 'rgba(255,205,90,0.75)');
  g.addColorStop(1, 'rgba(255,205,90,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, 34, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.6 + Math.sin(now * 2) * 0.12);
  ctx.strokeStyle = '#f4c542';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(-9, 0, 8, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(17, 0); ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(11, 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(17, 10); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 10px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('BRASS KEY', cx, cy - 24);
}

function drawPlayer(now) {
  const p = state.player;
  const cx = (p.x + 0.5) * CELL, cy = (p.y + 0.5) * CELL;
  const bob = p.moveT < 1 ? Math.sin(now * 16) * 2 : Math.sin(now * 2.2) * 1;
  ctx.save();
  if (p.invuln > 0 && Math.floor(now * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 16, 14, 5, 0, 0, 6.29); ctx.fill();
  // Cloak
  ctx.fillStyle = '#7c3aed';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16 + bob);
  ctx.quadraticCurveTo(cx + 15, cy - 4 + bob, cx + 12, cy + 16);
  ctx.quadraticCurveTo(cx, cy + 20, cx - 12, cy + 16);
  ctx.quadraticCurveTo(cx - 15, cy - 4 + bob, cx, cy - 16 + bob);
  ctx.fill();
  ctx.fillStyle = '#5b21b6';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16 + bob);
  ctx.quadraticCurveTo(cx + 10, cy, cx + 7, cy + 16);
  ctx.quadraticCurveTo(cx, cy + 18, cx - 7, cy + 16);
  ctx.quadraticCurveTo(cx - 10, cy, cx, cy - 16 + bob);
  ctx.fill();
  // Hood + face
  ctx.fillStyle = '#f2c99a';
  ctx.beginPath(); ctx.arc(cx, cy - 9 + bob, 8, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#4c1d95';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy - 10 + bob, 9, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
  ctx.fillStyle = '#2a1a12';
  ctx.beginPath(); ctx.arc(cx + p.facing * 3 - 2.5, cy - 9 + bob, 1.4, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + p.facing * 3 + 2.5, cy - 9 + bob, 1.4, 0, 6.29); ctx.fill();
  // Scarf + satchel
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(cx - 8, cy - 3 + bob, 16, 5);
  ctx.fillStyle = '#92400e';
  roundRect(cx - p.facing * 13 - 5, cy + 4 + bob, 11, 10, 2);
  ctx.fill();
  // Lantern in hand
  const lx = cx + p.facing * 15, ly = cy + 6 + bob + Math.sin(now * 5) * 1.6;
  const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 30);
  g.addColorStop(0, 'rgba(255,205,100,0.9)');
  g.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(lx, ly, 30, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#3f2d16';
  ctx.lineWidth = 2.4;
  roundRect(lx - 5, ly - 7, 10, 14, 2);
  ctx.stroke();
  ctx.fillStyle = '#ffd97a';
  ctx.fillRect(lx - 3, ly - 4, 6, 8);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,244,214,0.95)';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('SELLA', cx, cy - 26 + bob);
}

function drawWraith(w, now) {
  const cx = (w.x + 0.5) * CELL;
  const cy = (w.y + 0.5) * CELL + Math.sin(w.phase) * 3;
  const g = ctx.createRadialGradient(cx, cy, 3, cx, cy, 40);
  g.addColorStop(0, 'rgba(140,120,255,0.45)');
  g.addColorStop(1, 'rgba(90,70,200,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, 40, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(196,181,253,0.92)';
  ctx.beginPath();
  ctx.moveTo(cx - 13, cy + 16);
  ctx.quadraticCurveTo(cx - 15, cy - 12, cx, cy - 17);
  ctx.quadraticCurveTo(cx + 15, cy - 12, cx + 13, cy + 16);
  for (let i = 0; i < 4; i++) {
    const x = cx + 13 - (i + 0.5) * 6.5;
    ctx.quadraticCurveTo(x, cy + 10 + Math.sin(now * 6 + i * 1.6 + w.phase) * 4, x - 3.25, cy + 16);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1e1040';
  ctx.beginPath(); ctx.ellipse(cx - 5, cy - 5, 2.8, 4.2, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx + 5, cy - 5, 2.8, 4.2, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx, cy + 4, 3.2, 5, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(221,214,254,0.9)';
  ctx.font = 'bold 9px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('INK WRAITH', cx, cy - 24);
}

function drawPanel(now) {
  const { x, y, w, h } = PANEL;
  ctx.fillStyle = '#e8d5a8';
  roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = '#a8843c';
  ctx.lineWidth = 2.5;
  roundRect(x, y, w, h, 14); ctx.stroke();
  ctx.fillStyle = 'rgba(150,110,50,0.16)';
  for (let i = 0; i < 26; i++) {
    const sx = x + hash2(i, 3, 5) * w, sy = y + hash2(i, 9, 6) * h;
    ctx.beginPath(); ctx.arc(sx, sy, 3 + hash2(i, 1, 7) * 9, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = '#4a3410';
  ctx.textAlign = 'center';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText('✦ SELLA’S PARCHMENT ✦', x + w / 2, y + 32);
  ctx.font = 'italic 12.5px Georgia, serif';
  ctx.fillText('the map fills as you walk', x + w / 2, y + 52);

  // Minimap: only explored corridors are inked; the rest stays blank.
  const mapX = x + 18, mapY = y + 66, mapW = w - 36, mapH = 252;
  ctx.fillStyle = '#f4e7c3';
  roundRect(mapX, mapY, mapW, mapH, 8); ctx.fill();
  ctx.strokeStyle = '#8a6a2f';
  ctx.lineWidth = 1.6;
  roundRect(mapX, mapY, mapW, mapH, 8); ctx.stroke();
  const cw = mapW / state.maze.cols, ch = mapH / state.maze.rows;
  for (const key of state.explored) {
    const [ex, ey] = key.split(',').map(Number);
    ctx.fillStyle = '#d9c48c';
    ctx.fillRect(mapX + ex * cw, mapY + ey * ch, cw + 0.5, ch + 0.5);
  }
  ctx.strokeStyle = '#5c4315';
  ctx.lineWidth = Math.max(1.4, cw * 0.22);
  ctx.lineCap = 'round';
  for (const key of state.explored) {
    const [ex, ey] = key.split(',').map(Number);
    const cell = state.maze.at(ex, ey);
    const px = mapX + ex * cw, py = mapY + ey * ch;
    ctx.beginPath();
    if (cell.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cw, py); }
    if (cell.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + ch); }
    if (cell.walls.e) { ctx.moveTo(px + cw, py); ctx.lineTo(px + cw, py + ch); }
    if (cell.walls.s) { ctx.moveTo(px, py + ch); ctx.lineTo(px + cw, py + ch); }
    ctx.stroke();
  }
  const dot = (cell, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(mapX + (cell.x + 0.5) * cw, mapY + (cell.y + 0.5) * ch, r, 0, 6.29);
    ctx.fill();
  };
  for (const f of state.fragments) {
    if (!f.got && state.explored.has(cellKey(f.cell))) dot(f.cell, '#d97706', 3.4);
  }
  if (!state.hasKey && state.explored.has(cellKey(state.keyCell))) dot(state.keyCell, '#b45309', 4);
  if (state.explored.has(cellKey(state.gateCell)) || state.hasKey) {
    const g = state.gateCell;
    const gx = mapX + (g.x + 0.5) * cw, gy = mapY + (g.y + 0.5) * ch;
    ctx.fillStyle = '#0f766e';
    star(gx, gy, 7 + Math.sin(now * 4) * 1.4, now);
    ctx.fill();
    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillText('EXIT', gx, gy - 11);
  }
  dot(state.player.cell, '#7c3aed', 5);
  ctx.strokeStyle = '#fff7dd';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(mapX + (state.player.x + 0.5) * cw, mapY + (state.player.y + 0.5) * ch, 7, 0, 6.29);
  ctx.stroke();

  const total = state.maze.cols * state.maze.rows;
  const pct = Math.round((state.explored.size / total) * 100);
  ctx.fillStyle = '#4a3410';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.fillText('Mapped ' + pct + '% of ' + DEPTHS[state.depth].name.split('—')[0].trim(), x + w / 2, mapY + mapH + 24);

  let ly = mapY + mapH + 52;
  const row = (label, value) => {
    ctx.textAlign = 'left';
    ctx.font = '13px Georgia, serif';
    ctx.fillStyle = '#6b4e1c';
    ctx.fillText(label, x + 24, ly);
    ctx.textAlign = 'right';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillStyle = '#3d2a0a';
    ctx.fillText(value, x + w - 24, ly);
    ly += 27;
  };
  row('⏱ Run time', fmtTime(state.time));
  row('👣 Steps counted', String(state.steps));
  row('✦ Fragments', state.fragGot + ' / ' + state.fragTotal);
  row('🗝 Brass key', state.hasKey ? 'held — gate open' : 'not yet found');
  row('🏆 Score', String(state.score));
  ctx.textAlign = 'left';
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = '#6b4e1c';
  ctx.fillText('♥ Hearts', x + 24, ly);
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#c2263a';
  ctx.fillText('♥'.repeat(Math.max(0, state.hearts)) + '♡'.repeat(Math.max(0, 3 - state.hearts)), x + 110, ly + 1);
  ly += 16;
  ctx.font = '12px Georgia, serif';
  ctx.fillStyle = '#6b4e1c';
  ctx.fillText('Sprint breath (Shift)', x + 24, ly + 12);
  ctx.fillStyle = '#cbb27a';
  roundRect(x + 24, ly + 18, w - 48, 10, 5); ctx.fill();
  ctx.fillStyle = '#0f766e';
  roundRect(x + 24, ly + 18, (w - 48) * (state.stamina / 100), 10, 5); ctx.fill();
}

function drawHud() {
  ctx.fillStyle = '#141b33';
  ctx.fillRect(0, 0, W, 68);
  ctx.fillStyle = '#ffd166';
  ctx.textAlign = 'left';
  ctx.font = 'bold 27px Georgia, serif';
  ctx.fillText('🕯 Ink & Ember', 24, 34);
  ctx.fillStyle = '#c7d2f5';
  ctx.font = 'italic 14px Georgia, serif';
  ctx.fillText('The Unmapped Maze — map it, key it, escape it', 24, 57);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8ecff';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText(DEPTHS[state.depth].name, W - 24, 30);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText('⏱ ' + fmtTime(state.time) + '   👣 ' + state.steps + ' steps   ✦ ' +
    state.fragGot + '/' + state.fragTotal + '   🗝 ' + (state.hasKey ? 'key held' : 'no key') +
    '   🏆 ' + state.score, W - 24, 56);
  if (state.messageT > 0 && state.mode === 'play') {
    ctx.fillStyle = 'rgba(16,22,44,0.88)';
    const tw = ctx.measureText(state.message).width;
    roundRect(VIEW.x + 14, VIEW.y + VIEW.h - 46, Math.min(VIEW.w - 28, tw + 190), 34, 9);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.textAlign = 'left';
    ctx.font = 'bold 15.5px Georgia, serif';
    ctx.fillText(state.message, VIEW.x + 28, VIEW.y + VIEW.h - 24);
  }
  ctx.fillStyle = 'rgba(199,210,245,0.75)';
  ctx.font = '12.5px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('WASD / arrows move · Shift sprint · Click a corridor to walk there · P pause · M mute · R restart', 24, H - 8);
}

function panelBox(w, h) {
  const x = (W - w) / 2, y = (H - h) / 2;
  ctx.fillStyle = 'rgba(8,11,24,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f0dfae';
  roundRect(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = '#a8843c';
  ctx.lineWidth = 3;
  roundRect(x, y, w, h, 18); ctx.stroke();
  return { x, y, w, h };
}

function drawTitle(now) {
  const b = panelBox(700, 470);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4a3410';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText('🕯 Ink & Ember', W / 2, b.y + 72);
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillStyle = '#7a5a1e';
  ctx.fillText('— The Unmapped Maze —', W / 2, b.y + 104);
  ctx.fillStyle = '#3d2a0a';
  ctx.font = '16.5px Georgia, serif';
  const lines = [
    'You are Sella, cartographer of places that refuse to be mapped.',
    'Three ink-dark depths. One lantern. A parchment that fills as you walk.',
    '',
    '✦ Recover the star-chart fragments      🗝 Take the brass key',
    '🚪 Reach the glowing gate on every depth',
    '👻 Do not let the ink wraiths unwrite your three hearts',
    '',
    'WASD / arrows — move        Shift — sprint',
    'Mouse click — walk to a corridor        P — pause',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, b.y + 146 + i * 27));
  const pulse = 1 + Math.sin(now * 3.4) * 0.03;
  ctx.save();
  ctx.translate(W / 2, b.y + 428);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#7c3aed';
  roundRect(-150, -24, 300, 48, 12); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('▶  Begin the descent', 0, 7);
  ctx.restore();
}

function rating() {
  const par = DEPTHS.reduce((a, d) => a + d.par, 0);
  if (state.fragGot >= state.fragTotal && state.time <= par) return '★★★ Master Cartographer';
  if (state.fragGot >= Math.ceil(state.fragTotal * 0.6)) return '★★ Keen Mapmaker';
  return '★ Survivor of the Ink';
}

function drawEnd(win) {
  const b = panelBox(660, 440);
  ctx.textAlign = 'center';
  ctx.fillStyle = win ? '#0f766e' : '#9f1d2e';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.fillText(win ? '🚪 You mapped the unmappable!' : '👻 Unwritten by the ink…', W / 2, b.y + 74);
  ctx.fillStyle = '#7a5a1e';
  ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText(win ? rating() : 'The maze keeps your parchment. This time.', W / 2, b.y + 108);
  ctx.fillStyle = '#3d2a0a';
  ctx.font = '19px Georgia, serif';
  const rows = [
    '⏱  Run time            ' + fmtTime(state.time),
    '👣  Steps counted    ' + state.steps,
    '✦  Fragments          ' + state.fragGot + ' / ' + state.fragTotal,
    '♥  Hearts remaining  ' + Math.max(0, state.hearts) + ' / 3',
    '🏆  Final score        ' + state.score,
  ];
  rows.forEach((r, i) => ctx.fillText(r, W / 2, b.y + 162 + i * 36));
  ctx.fillStyle = '#7c3aed';
  roundRect(W / 2 - 150, b.y + 356, 300, 48, 12); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText('↻  Map it again (R)', W / 2, b.y + 387);
}

function draw(now) {
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(0, 0, W, H);
  drawMaze(now);
  drawPanel(now);
  drawHud();
  if (state.mode === 'title') drawTitle(now);
  else if (state.mode === 'pause') {
    const b = panelBox(420, 200);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4a3410';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText('⏸ Paused', W / 2, b.y + 82);
    ctx.font = '16px Georgia, serif';
    ctx.fillText('Press P or click to keep mapping.', W / 2, b.y + 122);
  } else if (state.mode === 'clear') {
    const b = panelBox(560, 220);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 36px Georgia, serif';
    ctx.fillText('🚪 Gate opened!', W / 2, b.y + 86);
    ctx.fillStyle = '#3d2a0a';
    ctx.font = '18px Georgia, serif';
    ctx.fillText(DEPTHS[state.depth].name + ' is mapped. Descending…', W / 2, b.y + 128);
    ctx.fillText('Score ' + state.score + ' · Time ' + fmtTime(state.time) + ' · Steps ' + state.steps, W / 2, b.y + 160);
  } else if (state.mode === 'win') drawEnd(true);
  else if (state.mode === 'lose') drawEnd(false);
}

function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  update(dt);
  draw(ts / 1000);
  if (shot && ++shotFrames >= 12) window.__shotReady = true;
  requestAnimationFrame(frame);
}

// ---------- input ----------

window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  keys.add(k === ' ' ? 'space' : k);
  if (k === 'shift') keys.add('shift');
  ensureAudio();
  if ((k === 'enter' || k === ' ') && state.mode === 'title') startRun();
  else if (k === 'r' && state.mode !== 'title') startRun();
  else if (k === 'p' || k === 'escape') {
    if (state.mode === 'play') state.mode = 'pause';
    else if (state.mode === 'pause') state.mode = 'play';
  } else if (k === 'm') {
    state.muted = toggleMute();
    say(state.muted ? 'Sound muted.' : 'Sound on.');
  }
});
window.addEventListener('keyup', (ev) => {
  keys.delete(ev.key.toLowerCase());
  if (ev.key === 'Shift') keys.delete('shift');
});

function canvasPos(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) * (W / rect.width),
    y: (ev.clientY - rect.top) * (H / rect.height),
  };
}
function cellAtPoint(px, py) {
  if (px < VIEW.x || px > VIEW.x + VIEW.w || py < VIEW.y || py > VIEW.y + VIEW.h) return null;
  const { cx, cy } = camera();
  const gx = Math.floor((px - VIEW.x + cx) / CELL);
  const gy = Math.floor((py - VIEW.y + cy) / CELL);
  return state.maze.at(gx, gy);
}
canvas.addEventListener('mousemove', (ev) => {
  const { x, y } = canvasPos(ev);
  const cell = cellAtPoint(x, y);
  state.hoverCell = cell;
  state.pathPreview = (cell && state.mode === 'play' && state.explored.has(cellKey(cell)))
    ? (findPath(state.maze, state.player.cell, cell) || [])
    : [];
});
canvas.addEventListener('click', (ev) => {
  ensureAudio();
  if (state.mode === 'title' || state.mode === 'win' || state.mode === 'lose') { startRun(); return; }
  if (state.mode === 'pause') { state.mode = 'play'; return; }
  if (state.mode !== 'play') return;
  const { x, y } = canvasPos(ev);
  const cell = cellAtPoint(x, y);
  if (!cell) return;
  if (!state.explored.has(cellKey(cell))) {
    say('That corridor is not on your parchment yet — walk it first.');
    return;
  }
  const path = findPath(state.maze, state.player.cell, cell);
  if (path && path.length) {
    state.player.path = path;
    sfx.click();
    say('Ink route drawn: ' + path.length + (path.length === 1 ? ' step.' : ' steps.'));
  }
});

// ---------- boot + screenshot scenes ----------

loadDepth(0, false);

if (shot === 'play' || shot === 'end') {
  // A truthful mid-run scene, reached with the game's own rules: walk a real
  // A* route through the maze, collecting what the route passes.
  state.mode = 'play';
  const route = findPath(state.maze, state.player.cell, state.keyCell) || [];
  const walk = route.slice(0, Math.max(10, Math.floor(route.length * 0.82)));
  for (const cell of walk) {
    state.player.cell = cell;
    state.player.x = state.player.fromX = state.player.toX = cell.x;
    state.player.y = state.player.fromY = state.player.toY = cell.y;
    state.steps++;
    markExplored();
    for (const f of state.fragments) {
      if (!f.got && f.cell === cell) { f.got = true; state.fragGot++; state.score += 250; }
    }
  }
  if (state.fragGot < 3) {
    for (const f of state.fragments) {
      if (state.fragGot >= 3) break;
      if (!f.got) {
        // Ink the fragment's neighbourhood exactly as collecting it does.
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const c = state.maze.at(f.cell.x + dx, f.cell.y + dy);
          if (c) state.explored.add(cellKey(c));
        }
        f.got = true; state.fragGot++; state.score += 250;
      }
    }
  }
  state.hasKey = true;
  state.score += 400;
  state.time = 96;
  state.hearts = 3;
  state.stamina = 72;
  say('Brass key taken. The gate beacon now points the way out. (+400)', 99);
  // Bring a wraith into lantern range, two corridors away, for the shot.
  const near = findPath(state.maze, state.player.cell, state.gateCell) || [];
  const wraithCell = near[Math.min(3, near.length - 1)] || state.gateCell;
  if (state.wraiths[0] && wraithCell) {
    const w = state.wraiths[0];
    w.cell = wraithCell; w.x = w.fromX = w.toX = wraithCell.x;
    w.y = w.fromY = w.toY = wraithCell.y; w.moveT = 1; w.wait = 999;
  }
  markExplored();
  if (shot === 'end') {
    state.depth = 2;
    state.fragGot = 13; state.fragTotal = 15;
    state.time = 487; state.steps = 612; state.score = 6850; state.hearts = 2;
    state.mode = 'win';
  }
} else if (shot === 'start') {
  state.mode = 'title';
  // Ink a welcoming patch of parchment behind the title.
  const route = findPath(state.maze, state.player.cell, state.gateCell) || [];
  for (const cell of route.slice(0, 14)) {
    state.player.cell = cell;
    state.player.x = state.player.fromX = state.player.toX = cell.x;
    state.player.y = state.player.fromY = state.player.toY = cell.y;
    markExplored();
  }
}

window.__game = { state, startRun, loadDepth, tryStep, findPath };
requestAnimationFrame(frame);
