// world-and-levels.js — the five hedges of LUMEN and everything placed inside
// them: the Dawn Gate (exit), three Sun Seeds that unlock it, bramble traps in
// dead ends, and the Thorn Warden who hunts you from level 2 on.
'use strict';

const LEVELS = [
  { name: 'The First Hedge', cols: 15, rows: 12, par: 75, braid: 0.35, wardenSpeed: 0, brambles: 0 },
  { name: 'Warden Wakes', cols: 19, rows: 15, par: 110, braid: 0.30, wardenSpeed: 1.55, brambles: 0 },
  { name: 'Bramble Rows', cols: 21, rows: 16, par: 140, braid: 0.26, wardenSpeed: 1.85, brambles: 5 },
  { name: 'The Long Dark', cols: 25, rows: 19, par: 180, braid: 0.22, wardenSpeed: 2.15, brambles: 8 },
  { name: 'Heart of the Hedge', cols: 27, rows: 21, par: 230, braid: 0.18, wardenSpeed: 2.45, brambles: 11 },
];

const SEEDS_TO_UNLOCK = 3;

// Build one run: maze, start corner, farthest cell as the Dawn Gate, Sun Seeds
// spread over far dead ends (worth the detour), brambles in the rest.
function buildLevel(levelIndex, seed) {
  const def = LEVELS[levelIndex];
  const maze = generateMaze(def.cols, def.rows, seed * 7919 + levelIndex * 104729, def.braid);
  const start = { x: 0, y: def.rows - 1 };
  const { dist, key } = bfsFrom(maze, start.x, start.y);

  let exit = start, far = -1;
  for (let y = 0; y < def.rows; y++) {
    for (let x = 0; x < def.cols; x++) {
      const d = dist.get(key(x, y)) || 0;
      if (d > far) { far = d; exit = { x, y }; }
    }
  }

  const rng = makeSeededRng(seed * 31 + levelIndex * 7 + 5);
  const ends = deadEnds(maze)
    .filter((c) => !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y))
    .sort((a, b) => (dist.get(key(b.x, b.y)) || 0) - (dist.get(key(a.x, a.y)) || 0));

  // Seeds: far apart, not just far — greedily maximise distance to chosen ones.
  const seeds = [];
  const pool = ends.slice(0, Math.max(10, ends.length >> 1));
  while (seeds.length < SEEDS_TO_UNLOCK && pool.length) {
    let best = null, bestScore = -1;
    for (const c of pool) {
      let nearest = 1e9;
      for (const s of seeds) nearest = Math.min(nearest, Math.abs(s.x - c.x) + Math.abs(s.y - c.y));
      if (!seeds.length) nearest = dist.get(key(c.x, c.y)) || 0;
      const score = nearest + rng() * 2;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    seeds.push({ x: best.x, y: best.y, taken: false });
    pool.splice(pool.indexOf(best), 1);
  }

  const seedKeys = new Set(seeds.map((s) => key(s.x, s.y)));
  const brambles = ends
    .filter((c) => !seedKeys.has(key(c.x, c.y)))
    .slice(0, def.brambles)
    .map((c) => ({ x: c.x, y: c.y, sprung: false }));

  // Warden spawns near the gate: guarding the way out, hunting from there.
  let wardenHome = null;
  if (def.wardenSpeed > 0) {
    const fromExit = bfsFrom(maze, exit.x, exit.y);
    let bestD = 1e9;
    for (let y = 0; y < def.rows; y++) {
      for (let x = 0; x < def.cols; x++) {
        const d = fromExit.dist.get(key(x, y)) || 0;
        if (d >= 4 && d < bestD) { bestD = d; wardenHome = { x, y }; }
      }
    }
  }

  return { def, maze, start, exit, seeds, brambles, wardenHome, exitDistance: far };
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// Score rewards the brave route: seeds, map filled, time under par, hearts kept.
function scoreRun(state) {
  const exploredPct = Math.round(100 * state.explored.size / (state.world.maze.cols * state.world.maze.rows));
  const timeBonus = Math.max(0, Math.round((state.world.def.par - state.time) * 4));
  return {
    exploredPct,
    total: state.seedsHeld * 250 + exploredPct * 6 + timeBonus + state.hearts * 150 - state.penaltySeconds * 5,
  };
}

function starsFor(state) {
  if (state.time <= state.world.def.par && state.hearts === 3) return 3;
  if (state.time <= state.world.def.par * 1.6) return 2;
  return 1;
}
