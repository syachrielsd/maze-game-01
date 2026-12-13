// main.js — game state, input (keyboard + mouse), the loop, movement, tools
// (flare / chalk / dash), the Warden's hunt, and deterministic ?shot= scenes
// used to take the entry's screenshots from the game's own code.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = parseInt(params.get('seed') || '7', 10) || 7;

function fitCanvas() {
  const scale = Math.min(innerWidth / VIEW.w, innerHeight / VIEW.h);
  canvas.style.width = Math.floor(VIEW.w * scale) + 'px';
  canvas.style.height = Math.floor(VIEW.h * scale) + 'px';
}
addEventListener('resize', fitCanvas);
fitCanvas();

function freshState(levelIndex) {
  const world = buildLevel(levelIndex, SEED + levelIndex * 13);
  const state = {
    mode: 'title', levelIndex, world,
    player: { x: world.start.x, y: world.start.y },
    playerCell: { ...world.start }, playerTarget: null,
    facing: { x: 1, y: 0 },
    warden: world.wardenHome ? { x: world.wardenHome.x, y: world.wardenHome.y } : null,
    wardenCell: world.wardenHome ? { ...world.wardenHome } : null,
    wardenTarget: null, wardenStun: 0,
    explored: new Set(), chalkMarks: [], pathQueue: [],
    seedsHeld: 0, hearts: 3, flares: 3, stamina: 1,
    time: 0, steps: 0, penaltySeconds: 0,
    checkpoint: { ...world.start },
    toast: null, flareRing: null, invuln: 0, slowTimer: 0, lockToastAt: -9,
    held: new Set(), dashing: false,
  };
  revealAround(state, state.playerCell.x, state.playerCell.y, 2);
  return state;
}

let state = freshState(0);

function revealAround(state, cx, cy, radius) {
  const { maze } = state.world;
  for (let y = Math.max(0, cy - radius); y <= Math.min(maze.rows - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(maze.cols - 1, cx + radius); x++) {
      if (Math.hypot(x - cx, y - cy) <= radius + 0.4) state.explored.add(x + ',' + y);
    }
  }
}

function showToast(text) { state.toast = { text, age: 0 }; }

function startLevel(levelIndex) {
  const keepMode = 'playing';
  state = freshState(levelIndex);
  state.mode = keepMode;
  showToast('Level ' + (levelIndex + 1) + ' — find 3 Sun Seeds ☀');
  SoundSynth.unlock();
}

// ---- movement -------------------------------------------------------------
function tryStepFrom(cell, dx, dy) {
  const c = state.world.maze.cells[cell.y][cell.x];
  const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
  if (!dir || c.walls[dir.wall]) return null;
  return { x: cell.x + dx, y: cell.y + dy };
}

function heldDirection() {
  const k = state.held;
  if (k.has('left')) return { x: -1, y: 0 };
  if (k.has('right')) return { x: 1, y: 0 };
  if (k.has('up')) return { x: 0, y: -1 };
  if (k.has('down')) return { x: 0, y: 1 };
  return null;
}

function onEnterCell(cell) {
  state.steps++;
  revealAround(state, cell.x, cell.y, 2);
  SoundSynth.step();
  for (const seed of state.world.seeds) {
    if (!seed.taken && seed.x === cell.x && seed.y === cell.y) {
      seed.taken = true;
      state.seedsHeld++;
      state.checkpoint = { ...cell };
      if (state.seedsHeld >= SEEDS_TO_UNLOCK) {
        showToast('☀ The Dawn Gate is OPEN — run for the light!');
        SoundSynth.gateOpen();
      } else {
        showToast('☀ Sun Seed ' + state.seedsHeld + ' of 3 — ' + (3 - state.seedsHeld) + ' to go!');
        SoundSynth.seed();
      }
    }
  }
  for (const b of state.world.brambles) {
    if (!b.sprung && b.x === cell.x && b.y === cell.y) {
      b.sprung = true;
      state.time += 5; state.penaltySeconds += 5; state.slowTimer = 1.4;
      showToast('🌹 Bramble! Wrong turn costs +5s');
      SoundSynth.bramble();
    }
  }
  const { exit } = state.world;
  if (cell.x === exit.x && cell.y === exit.y) {
    if (state.seedsHeld >= SEEDS_TO_UNLOCK) {
      state.mode = 'won';
      SoundSynth.win();
    } else if (state.time - state.lockToastAt > 3) {
      state.lockToastAt = state.time;
      showToast('🔒 Locked — the gate wants ' + (SEEDS_TO_UNLOCK - state.seedsHeld) + ' more Sun Seeds');
      SoundSynth.bump();
    }
  }
}

function updatePlayer(dt) {
  const wantDash = state.held.has('dash') && state.stamina > 0.02;
  state.dashing = wantDash && !!state.playerTarget;
  state.stamina = Math.max(0, Math.min(1, state.stamina + (wantDash ? -dt * 0.45 : dt * 0.3)));
  let speed = state.dashing ? 9.2 : 5.4;
  if (state.slowTimer > 0) { speed *= 0.45; state.slowTimer -= dt; }

  if (!state.playerTarget) {
    let next = null;
    if (state.pathQueue.length) next = state.pathQueue.shift();
    else {
      const dir = heldDirection();
      if (dir) {
        state.facing = dir;
        next = tryStepFrom(state.playerCell, dir.x, dir.y);
        if (!next && state.bumpCooldown <= 0) { SoundSynth.bump(); state.bumpCooldown = 0.35; }
      }
    }
    if (next) {
      state.facing = { x: Math.sign(next.x - state.playerCell.x) || state.facing.x, y: Math.sign(next.y - state.playerCell.y) };
      state.playerTarget = next;
    }
  }
  state.bumpCooldown = Math.max(0, (state.bumpCooldown || 0) - dt);
  if (state.playerTarget) {
    const dx = state.playerTarget.x - state.player.x;
    const dy = state.playerTarget.y - state.player.y;
    const dist = Math.hypot(dx, dy), move = speed * dt;
    if (move >= dist) {
      state.player.x = state.playerTarget.x;
      state.player.y = state.playerTarget.y;
      state.playerCell = state.playerTarget;
      state.playerTarget = null;
      onEnterCell(state.playerCell);
    } else {
      state.player.x += dx / dist * move;
      state.player.y += dy / dist * move;
    }
  }
}

function updateWarden(dt) {
  if (!state.warden) return;
  if (state.wardenStun > 0) { state.wardenStun -= dt; return; }
  if (!state.wardenTarget) {
    const path = bfsPath(state.world.maze, state.wardenCell.x, state.wardenCell.y,
                         state.playerCell.x, state.playerCell.y);
    if (path && path.length > 1) state.wardenTarget = path[1];
  }
  if (state.wardenTarget) {
    const dx = state.wardenTarget.x - state.warden.x;
    const dy = state.wardenTarget.y - state.warden.y;
    const dist = Math.hypot(dx, dy), move = state.world.def.wardenSpeed * dt;
    if (move >= dist) {
      state.warden.x = state.wardenTarget.x;
      state.warden.y = state.wardenTarget.y;
      state.wardenCell = state.wardenTarget;
      state.wardenTarget = null;
    } else {
      state.warden.x += dx / dist * move;
      state.warden.y += dy / dist * move;
    }
  }
  const caught = Math.hypot(state.warden.x - state.player.x, state.warden.y - state.player.y) < 0.55;
  if (caught && state.invuln <= 0 && state.mode === 'playing') {
    state.hearts--;
    state.time += 10; state.penaltySeconds += 10;
    SoundSynth.sting();
    if (state.hearts <= 0) {
      state.mode = 'lost';
      SoundSynth.lose();
      return;
    }
    showToast('🌹 The Warden caught you! −♥ +10s');
    state.player = { ...state.checkpoint };
    state.playerCell = { ...state.checkpoint };
    state.playerTarget = null; state.pathQueue = [];
    state.warden = { ...state.world.wardenHome };
    state.wardenCell = { ...state.world.wardenHome };
    state.wardenTarget = null;
    state.invuln = 2.5;
    revealAround(state, state.playerCell.x, state.playerCell.y, 2);
  }
}

// ---- tools ----------------------------------------------------------------
function castFlare() {
  if (state.mode !== 'playing' || state.flares <= 0) return;
  state.flares--;
  revealAround(state, state.playerCell.x, state.playerCell.y, 5);
  state.flareRing = { x: state.playerCell.x, y: state.playerCell.y, age: 0 };
  if (state.warden && Math.hypot(state.warden.x - state.player.x, state.warden.y - state.player.y) < 6) {
    state.wardenStun = 4;
    showToast('✨ Flare! The Warden is stunned');
  } else {
    showToast('✨ Flare — the hedge lights up');
  }
  SoundSynth.flare();
}

function chalkAt(cell) {
  if (!cell) return;
  const i = state.chalkMarks.findIndex((m) => m.x === cell.x && m.y === cell.y);
  if (i >= 0) state.chalkMarks.splice(i, 1);
  else state.chalkMarks.push({ ...cell });
  SoundSynth.chalk();
}

// ---- input ----------------------------------------------------------------
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ShiftLeft: 'dash', ShiftRight: 'dash',
};
addEventListener('keydown', (e) => {
  SoundSynth.unlock();
  if (KEYMAP[e.code]) { state.held.add(KEYMAP[e.code]); state.pathQueue = []; e.preventDefault(); }
  if (e.code === 'Space' || e.code === 'KeyF') { castFlare(); e.preventDefault(); }
  if (e.code === 'KeyC') chalkAt(state.playerCell);
  if (e.code === 'KeyM') showToast(SoundSynth.toggleMute() ? '🔇 Muted' : '🔊 Sound on');
  if (e.code === 'KeyP') {
    if (state.mode === 'playing') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'playing';
  }
  if (e.code === 'KeyR' && state.mode !== 'title') startLevel(state.levelIndex);
  if (e.code === 'Enter') advance();
});
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) state.held.delete(KEYMAP[e.code]); });

function advance() {
  if (state.mode === 'title') startLevel(0);
  else if (state.mode === 'won') startLevel(state.levelIndex + 1 < LEVELS.length ? state.levelIndex + 1 : 0);
  else if (state.mode === 'lost') startLevel(state.levelIndex);
  else if (state.mode === 'paused') state.mode = 'playing';
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  SoundSynth.unlock();
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) * VIEW.w / rect.width;
  const py = (e.clientY - rect.top) * VIEW.h / rect.height;
  if (state.mode !== 'playing') { advance(); return; }
  const cell = pixelToCell(state.world, px, py);
  if (!cell) return;
  if (e.button === 2) { chalkAt(cell); return; }
  const path = bfsPath(state.world.maze, state.playerCell.x, state.playerCell.y, cell.x, cell.y);
  if (path && path.length > 1) state.pathQueue = path.slice(1);
});

// ---- screenshot scenes (?shot=cover|start|deep|win) -----------------------
// Each scene is reached by really walking the maze logic, so the screenshots
// show the game's own state: explored map, seeds, timer, Warden and all.
function simulateWalk(target, stopAfterSteps) {
  const path = bfsPath(state.world.maze, state.playerCell.x, state.playerCell.y, target.x, target.y);
  if (!path) return;
  const steps = stopAfterSteps ? Math.min(stopAfterSteps, path.length - 1) : path.length - 1;
  for (let i = 1; i <= steps; i++) {
    state.playerCell = path[i];
    state.player = { ...path[i] };
    state.steps++;
    revealAround(state, path[i].x, path[i].y, 2);
    for (const seed of state.world.seeds) {
      if (!seed.taken && seed.x === path[i].x && seed.y === path[i].y) {
        seed.taken = true; state.seedsHeld++; state.checkpoint = { ...path[i] };
      }
    }
    if (i % 9 === 0) state.chalkMarks.push({ ...path[i] });
  }
  const prev = path[Math.max(0, steps - 1)], cur = path[steps];
  state.facing = { x: Math.sign(cur.x - prev.x) || 1, y: Math.sign(cur.y - prev.y) };
}

function placeWardenNearPlayer(cellsAway) {
  if (!state.warden) return;
  const { dist, key } = bfsFrom(state.world.maze, state.playerCell.x, state.playerCell.y);
  let best = null, bestD = 1e9;
  for (let y = 0; y < state.world.maze.rows; y++) {
    for (let x = 0; x < state.world.maze.cols; x++) {
      const d = dist.get(key(x, y));
      if (d === undefined || y < 3) continue; // keep it out from under the toast banner
      const score = Math.abs(d - cellsAway) + (state.explored.has(key(x, y)) ? 0 : 3);
      if (score < bestD) { bestD = score; best = { x, y }; }
    }
  }
  if (best) {
    state.warden = { ...best }; state.wardenCell = { ...best };
    revealAround(state, best.x, best.y, 2);
  }
}

function setupShotScene(name) {
  if (name === 'start') {
    state = freshState(0);
    state.mode = 'title';
    simulateWalk(state.world.seeds[0], 14);
    state.time = 0; state.steps = 0;
  } else if (name === 'cover') {
    state = freshState(2);
    state.mode = 'playing';
    simulateWalk(state.world.seeds[0]);
    simulateWalk(state.world.seeds[1]);
    simulateWalk(state.world.seeds[2], 7);
    placeWardenNearPlayer(6);
    state.time = 107; state.flares = 2;
    state.flareRing = { x: state.playerCell.x, y: state.playerCell.y, age: 0.32 };
    showToast('☀ Sun Seed 2 of 3 — one more!');
  } else if (name === 'deep') {
    state = freshState(4);
    state.mode = 'playing';
    simulateWalk(state.world.seeds[0]);
    simulateWalk(state.world.exit, 16);
    placeWardenNearPlayer(4);
    state.time = 164; state.hearts = 2; state.flares = 1; state.stamina = 0.55;
    showToast('🌹 The Thorn Warden is close — dash!');
  } else if (name === 'win') {
    state = freshState(2);
    simulateWalk(state.world.seeds[0]);
    simulateWalk(state.world.seeds[1]);
    simulateWalk(state.world.seeds[2]);
    simulateWalk(state.world.exit);
    state.time = 128; state.mode = 'won';
  }
}
if (SHOT) setupShotScene(SHOT);

// ---- loop -----------------------------------------------------------------
let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (!SHOT && state.mode === 'playing') {
    state.time += dt;
    state.invuln = Math.max(0, state.invuln - dt);
    updatePlayer(dt);
    updateWarden(dt);
  }
  if (state.toast) state.toast.age += SHOT ? 0 : dt;
  if (state.flareRing && !SHOT) {
    state.flareRing.age += dt;
    if (state.flareRing.age > 0.9) state.flareRing = null;
  }
  drawGame(ctx, state, SHOT ? 1.234 : ts / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
