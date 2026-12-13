// maze-generator.js — seeded RNG, maze carving (recursive backtracker + braiding),
// and BFS pathfinding. Pure logic, no drawing: the same seed always grows the same hedge.
'use strict';

function makeSeededRng(seed) {
  let s = (seed >>> 0) || 1;
  return function nextRandom() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Deterministic per-cell hash in [0,1): leaf speckles and flowers never flicker.
function cellHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + (salt || 0) * 974634211) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

// Carve a perfect maze, then braid: knock out extra walls at dead ends so a
// wrong turn loops back instead of always ending in a cul-de-sac.
function generateMaze(cols, rows, seed, braidChance) {
  const rng = makeSeededRng(seed);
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
    const d = options[Math.floor(rng() * options.length)];
    const nxt = cells[cur.y + d.dy][cur.x + d.dx];
    cur.walls[d.wall] = false;
    nxt.walls[d.opposite] = false;
    nxt.visited = true;
    stack.push(nxt);
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const c = cells[y][x];
      const degree = DIRS.filter((d) => !c.walls[d.wall]).length;
      if (degree === 1 && rng() < braidChance) {
        const closed = DIRS.filter((d) => {
          const nx = x + d.dx, ny = y + d.dy;
          return c.walls[d.wall] && nx >= 0 && ny >= 0 && nx < cols && ny < rows;
        });
        if (closed.length) {
          const d = closed[Math.floor(rng() * closed.length)];
          c.walls[d.wall] = false;
          cells[y + d.dy][x + d.dx].walls[d.opposite] = false;
        }
      }
    }
  }
  return { cols, rows, cells };
}

function openNeighbours(maze, x, y) {
  const c = maze.cells[y][x];
  const out = [];
  for (const d of DIRS) {
    if (!c.walls[d.wall]) out.push({ x: x + d.dx, y: y + d.dy, dx: d.dx, dy: d.dy });
  }
  return out;
}

// Breadth-first distances + parent map from one cell: used for exit/seed
// placement, click-to-move, and the Warden's hunt.
function bfsFrom(maze, sx, sy) {
  const dist = new Map(), parent = new Map();
  const key = (x, y) => x + ',' + y;
  const queue = [{ x: sx, y: sy }];
  dist.set(key(sx, sy), 0);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const n of openNeighbours(maze, cur.x, cur.y)) {
      if (!dist.has(key(n.x, n.y))) {
        dist.set(key(n.x, n.y), dist.get(key(cur.x, cur.y)) + 1);
        parent.set(key(n.x, n.y), cur);
        queue.push(n);
      }
    }
  }
  return { dist, parent, key };
}

function bfsPath(maze, sx, sy, tx, ty) {
  const { dist, parent, key } = bfsFrom(maze, sx, sy);
  if (!dist.has(key(tx, ty))) return null;
  const path = [];
  let cur = { x: tx, y: ty };
  while (!(cur.x === sx && cur.y === sy)) {
    path.push(cur);
    cur = parent.get(key(cur.x, cur.y));
  }
  path.push({ x: sx, y: sy });
  return path.reverse();
}

function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (openNeighbours(maze, x, y).length === 1) out.push({ x, y });
    }
  }
  return out;
}
