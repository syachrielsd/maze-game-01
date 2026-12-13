// render-maze.js — all drawing: the living hedge (explored corridors warm sand,
// unexplored deep teal), the lantern moth, the Dawn Gate beacon, the Thorn
// Warden, the filling map panel, HUD, and title/win/lose overlays.
'use strict';

const VIEW = { w: 1280, h: 800, mazeX: 16, mazeY: 80, mazeW: 912, mazeH: 704, panelX: 944, panelW: 320 };

function mazeGeometry(world) {
  const cs = Math.min(VIEW.mazeW / world.maze.cols, VIEW.mazeH / world.maze.rows);
  return {
    cs,
    ox: VIEW.mazeX + (VIEW.mazeW - cs * world.maze.cols) / 2,
    oy: VIEW.mazeY + (VIEW.mazeH - cs * world.maze.rows) / 2,
  };
}
function cellCenter(geo, x, y) { return { px: geo.ox + (x + 0.5) * geo.cs, py: geo.oy + (y + 0.5) * geo.cs }; }
function pixelToCell(world, px, py) {
  const geo = mazeGeometry(world);
  const x = Math.floor((px - geo.ox) / geo.cs), y = Math.floor((py - geo.oy) / geo.cs);
  return (x >= 0 && y >= 0 && x < world.maze.cols && y < world.maze.rows) ? { x, y } : null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function label(ctx, text, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function drawFloors(ctx, state, geo) {
  const { maze } = state.world;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const seen = state.explored.has(x + ',' + y);
      const px = geo.ox + x * geo.cs, py = geo.oy + y * geo.cs;
      ctx.fillStyle = seen ? (cellHash(x, y, 3) > 0.5 ? '#ecd9a4' : '#e6d096') : '#1b414d';
      roundRect(ctx, px + 1, py + 1, geo.cs - 2, geo.cs - 2, Math.min(6, geo.cs * 0.18));
      ctx.fill();
      if (seen && cellHash(x, y, 9) > 0.82) { // a pebble or tuft on explored sand
        ctx.fillStyle = 'rgba(146,110,52,.55)';
        ctx.beginPath();
        ctx.arc(px + geo.cs * (0.25 + cellHash(x, y, 10) * 0.5), py + geo.cs * (0.3 + cellHash(x, y, 11) * 0.4), geo.cs * 0.06, 0, 7);
        ctx.fill();
      }
    }
  }
}

function drawHedgeWalls(ctx, state, geo) {
  const { maze } = state.world;
  const segments = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const c = maze.cells[y][x];
      const seen = state.explored.has(x + ',' + y);
      if (c.walls.n) segments.push([x, y, x + 1, y, seen]);
      if (c.walls.w) segments.push([x, y, x, y + 1, seen]);
      if (x === maze.cols - 1 && c.walls.e) segments.push([x + 1, y, x + 1, y + 1, seen]);
      if (y === maze.rows - 1 && c.walls.s) segments.push([x, y + 1, x + 1, y + 1, seen]);
    }
  }
  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    for (const [x1, y1, x2, y2, seen] of segments) {
      ctx.strokeStyle = pass === 0
        ? (seen ? '#123f2a' : '#0d303c')
        : (seen ? '#20704a' : '#175263');
      ctx.lineWidth = geo.cs * (pass === 0 ? 0.40 : 0.27);
      ctx.beginPath();
      ctx.moveTo(geo.ox + x1 * geo.cs, geo.oy + y1 * geo.cs);
      ctx.lineTo(geo.ox + x2 * geo.cs, geo.oy + y2 * geo.cs);
      ctx.stroke();
    }
  }
  // Leaf speckles + the odd flower on lit hedge.
  for (const [x1, y1, x2, y2, seen] of segments) {
    if (!seen) continue;
    for (let i = 0; i < 3; i++) {
      const t = 0.2 + 0.3 * i + cellHash(x1 * 3 + i, y1 * 5, 21) * 0.15;
      const px = geo.ox + (x1 + (x2 - x1) * t) * geo.cs + (cellHash(x1, y1 + i, 22) - 0.5) * geo.cs * 0.18;
      const py = geo.oy + (y1 + (y2 - y1) * t) * geo.cs + (cellHash(x1 + i, y1, 23) - 0.5) * geo.cs * 0.18;
      ctx.fillStyle = cellHash(x1 + i, y1, 24) > 0.88 ? '#f2a7c3' : '#3fae6d';
      ctx.beginPath(); ctx.arc(px, py, geo.cs * 0.055, 0, 7); ctx.fill();
    }
  }
}

function drawDawnGate(ctx, state, geo, t) {
  const { exit } = state.world;
  const { px, py } = cellCenter(geo, exit.x, exit.y);
  const open = state.seedsHeld >= SEEDS_TO_UNLOCK;
  const pulse = 0.75 + 0.25 * Math.sin(t * 2.4);
  const glow = ctx.createRadialGradient(px, py, 2, px, py, geo.cs * 2.6);
  glow.addColorStop(0, open ? 'rgba(255,214,90,.85)' : 'rgba(255,190,80,.45)');
  glow.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - geo.cs * 2.6, py - geo.cs * 2.6, geo.cs * 5.2, geo.cs * 5.2);
  // Beacon column so the way out is findable from anywhere.
  const beam = ctx.createLinearGradient(0, py - geo.cs * 4.5, 0, py);
  beam.addColorStop(0, 'rgba(255,220,120,0)');
  beam.addColorStop(1, 'rgba(255,220,120,' + (0.30 * pulse) + ')');
  ctx.fillStyle = beam;
  ctx.fillRect(px - geo.cs * 0.16, py - geo.cs * 4.5, geo.cs * 0.32, geo.cs * 4.5);
  // The arch itself.
  const w = geo.cs * 0.78, h = geo.cs * 0.92;
  ctx.fillStyle = open ? '#fff3c4' : '#8a6a35';
  roundRect(ctx, px - w / 2, py - h / 2, w, h, w * 0.48); ctx.fill();
  ctx.fillStyle = open ? '#ffd65a' : '#5e4722';
  roundRect(ctx, px - w / 2 + 4, py - h / 2 + 4, w - 8, h - 4, w * 0.42); ctx.fill();
  if (open) {
    ctx.fillStyle = '#fffbe8';
    roundRect(ctx, px - w * 0.26, py - h * 0.34, w * 0.52, h * 0.72, w * 0.26); ctx.fill();
  } else {
    label(ctx, '🔒', px, py - 2, geo.cs * 0.52, '#fff', 'center');
  }
  const gateLabel = open ? 'DAWN GATE — OPEN!' : 'DAWN GATE 🔒';
  const labelY = exit.y < 2 ? py + h / 2 + 14 : py - h / 2 - 14;
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  const lw = ctx.measureText(gateLabel).width + 22;
  const glx = Math.max(VIEW.mazeX + lw / 2 + 4, Math.min(VIEW.mazeX + VIEW.mazeW - lw / 2 - 4, px));
  ctx.fillStyle = 'rgba(4,26,34,.88)';
  roundRect(ctx, glx - lw / 2, labelY - 13, lw, 26, 13); ctx.fill();
  ctx.strokeStyle = '#ffd65a'; ctx.lineWidth = 1.2; ctx.stroke();
  label(ctx, gateLabel, glx, labelY + 1, 15, '#ffd65a', 'center', 800);
}

function drawSunSeed(ctx, seed, geo, t) {
  if (seed.taken) return;
  const { px, py } = cellCenter(geo, seed.x, seed.y);
  const bob = Math.sin(t * 3 + seed.x) * geo.cs * 0.06;
  const glow = ctx.createRadialGradient(px, py + bob, 1, px, py + bob, geo.cs * 0.85);
  glow.addColorStop(0, 'rgba(255,190,60,.8)'); glow.addColorStop(1, 'rgba(255,190,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - geo.cs, py - geo.cs + bob, geo.cs * 2, geo.cs * 2);
  ctx.fillStyle = '#ffb52e';
  ctx.beginPath(); ctx.arc(px, py + bob, geo.cs * 0.21, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(px - geo.cs * 0.06, py + bob - geo.cs * 0.07, geo.cs * 0.09, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2e7d52'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(px, py + bob - geo.cs * 0.2);
  ctx.quadraticCurveTo(px + geo.cs * 0.16, py + bob - geo.cs * 0.38, px + geo.cs * 0.3, py + bob - geo.cs * 0.34);
  ctx.stroke();
}

function drawBramble(ctx, b, geo) {
  const { px, py } = cellCenter(geo, b.x, b.y);
  ctx.strokeStyle = b.sprung ? '#6e4a56' : '#3d2438';
  ctx.lineWidth = Math.max(2, geo.cs * 0.07); ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const a = cellHash(b.x, b.y, 30 + i) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(px - Math.cos(a) * geo.cs * 0.3, py - Math.sin(a) * geo.cs * 0.3);
    ctx.quadraticCurveTo(px, py - geo.cs * 0.22, px + Math.cos(a) * geo.cs * 0.32, py + Math.sin(a) * geo.cs * 0.3);
    ctx.stroke();
  }
  if (!b.sprung) {
    ctx.fillStyle = '#e5487c';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(px + (cellHash(b.x, b.y, 40 + i) - 0.5) * geo.cs * 0.55,
              py + (cellHash(b.x, b.y, 50 + i) - 0.5) * geo.cs * 0.55, geo.cs * 0.05, 0, 7);
      ctx.fill();
    }
  }
}

function drawLanternMoth(ctx, state, geo, t) {
  const px = geo.ox + (state.player.x + 0.5) * geo.cs;
  const py = geo.oy + (state.player.y + 0.5) * geo.cs;
  const r = geo.cs * 0.44;
  const glow = ctx.createRadialGradient(px, py, 2, px, py, geo.cs * 3.1);
  glow.addColorStop(0, 'rgba(255,224,150,.55)');
  glow.addColorStop(0.4, 'rgba(255,205,110,.18)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - geo.cs * 3.1, py - geo.cs * 3.1, geo.cs * 6.2, geo.cs * 6.2);
  const flap = Math.sin(t * 14) * 0.5 + 0.7;
  ctx.fillStyle = 'rgba(255,240,205,.95)';
  ctx.strokeStyle = 'rgba(146,90,32,.8)'; ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(px + side * r * 1.0, py - r * 0.3, r * 0.95 * flap, r * 0.55, side * -0.55, 0, 7);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(px + side * r * 0.8, py + r * 0.35, r * 0.65 * flap, r * 0.38, side * 0.5, 0, 7);
    ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = '#7a4a21';
  ctx.beginPath(); ctx.ellipse(px, py, r * 0.52, r * 0.78, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#a86a2e';
  ctx.beginPath(); ctx.arc(px, py - r * 0.72, r * 0.42, 0, 7); ctx.fill();
  ctx.fillStyle = '#20130a';
  ctx.beginPath(); ctx.arc(px - r * 0.16, py - r * 0.78, r * 0.09, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(px + r * 0.16, py - r * 0.78, r * 0.09, 0, 7); ctx.fill();
  // The lantern it carries — the light that fills the map.
  const lx = px + state.facing.x * r * 0.9, ly = py + r * 0.75 + Math.sin(t * 5) * 2;
  ctx.strokeStyle = '#5e4722'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(px, py + r * 0.4); ctx.lineTo(lx, ly - r * 0.3); ctx.stroke();
  ctx.fillStyle = '#ffd65a';
  roundRect(ctx, lx - r * 0.26, ly - r * 0.3, r * 0.52, r * 0.62, 4); ctx.fill();
  ctx.fillStyle = '#fff6d8';
  roundRect(ctx, lx - r * 0.15, ly - r * 0.18, r * 0.3, r * 0.4, 3); ctx.fill();
}

function drawThornWarden(ctx, state, geo, t) {
  const w = state.warden;
  if (!w) return;
  const px = geo.ox + (w.x + 0.5) * geo.cs;
  const py = geo.oy + (w.y + 0.5) * geo.cs;
  const r = geo.cs * 0.4;
  ctx.fillStyle = 'rgba(60,10,40,.35)';
  ctx.beginPath(); ctx.ellipse(px, py + r * 0.85, r * 0.9, r * 0.3, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#4a1030';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + Math.sin(t * 2) * 0.08;
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(a) * r * 0.7, py + Math.sin(a) * r * 0.7);
    ctx.lineTo(px + Math.cos(a + 0.16) * r * 1.25, py + Math.sin(a + 0.16) * r * 1.25);
    ctx.lineTo(px + Math.cos(a + 0.34) * r * 0.7, py + Math.sin(a + 0.34) * r * 0.7);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#6d1745';
  ctx.beginPath(); ctx.arc(px, py, r * 0.82, 0, 7); ctx.fill();
  const stunned = state.wardenStun > 0;
  ctx.fillStyle = stunned ? '#ffd65a' : '#ff3b30';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(px + side * r * 0.3, py - r * 0.12, r * 0.13, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = '#2a0a1c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(px, py + r * 0.42, r * 0.3, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  const wardenLabel = stunned ? 'WARDEN — STUNNED' : 'THORN WARDEN';
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  const wlw = ctx.measureText(wardenLabel).width + 18;
  const wlx = Math.max(VIEW.mazeX + wlw / 2 + 4, Math.min(VIEW.mazeX + VIEW.mazeW - wlw / 2 - 4, px));
  const wly = w.y < 2 ? py + r + 14 : py - r - 12;
  ctx.fillStyle = 'rgba(42,10,28,.88)';
  roundRect(ctx, wlx - wlw / 2, wly - 11, wlw, 22, 11); ctx.fill();
  label(ctx, wardenLabel, wlx, wly + 1, 13, '#ff8fb3', 'center', 800);
}

function drawHud(ctx, state) {
  ctx.fillStyle = '#07242f';
  roundRect(ctx, 16, 12, VIEW.w - 32, 56, 12); ctx.fill();
  ctx.strokeStyle = '#175263'; ctx.lineWidth = 1.5; ctx.stroke();
  label(ctx, '✦ LUMEN', 36, 40, 27, '#ffd65a', 'left', 900);
  label(ctx, 'Level ' + (state.levelIndex + 1) + ' — ' + state.world.def.name, 190, 40, 19, '#cfe8dd');
  label(ctx, 'TIME ' + formatTime(state.time), 560, 40, 24, '#ffffff', 'left', 800);
  label(ctx, 'par ' + formatTime(state.world.def.par), 560, 60, 12, '#7fa8b5');
  label(ctx, 'STEPS ' + state.steps, 730, 40, 21, '#ffffff', 'left', 800);
  label(ctx, 'SCORE ' + (state.mode === 'title' ? 0 : Math.max(0, scoreRun(state).total)), 880, 40, 21, '#ffd65a', 'left', 800);
  for (let i = 0; i < SEEDS_TO_UNLOCK; i++) {
    const x = 1085 + i * 34;
    ctx.fillStyle = i < state.seedsHeld ? '#ffb52e' : '#274b52';
    ctx.beginPath(); ctx.arc(x, 40, 12, 0, 7); ctx.fill();
    if (i < state.seedsHeld) {
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(x - 4, 35, 4.5, 0, 7); ctx.fill();
    }
  }
  label(ctx, '☀ seeds', 1085, 62, 12, '#7fa8b5', 'left');
  for (let i = 0; i < 3; i++) {
    label(ctx, i < state.hearts ? '♥' : '♡', 1196 + i * 26, 40, 24, i < state.hearts ? '#ff5d73' : '#3d5a63', 'center');
  }
}

function drawMapPanel(ctx, state, t) {
  const x = VIEW.panelX, w = VIEW.panelW;
  ctx.fillStyle = '#07242f';
  roundRect(ctx, x, VIEW.mazeY, w, VIEW.mazeH, 14); ctx.fill();
  ctx.strokeStyle = '#175263'; ctx.lineWidth = 1.5; ctx.stroke();
  label(ctx, '🗺  MAP', x + 18, VIEW.mazeY + 30, 21, '#ffd65a', 'left', 900);
  label(ctx, 'fills as you explore', x + 118, VIEW.mazeY + 31, 14, '#7fa8b5');
  const { maze, exit } = state.world;
  const mw = w - 36, mh = 208;
  const cs = Math.min(mw / maze.cols, mh / maze.rows);
  const ox = x + 18 + (mw - cs * maze.cols) / 2, oy = VIEW.mazeY + 52;
  ctx.fillStyle = '#04161d';
  roundRect(ctx, x + 12, oy - 6, w - 24, mh + 12, 10); ctx.fill();
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!state.explored.has(cx + ',' + cy)) continue;
      ctx.fillStyle = '#e6d096';
      ctx.fillRect(ox + cx * cs + 0.5, oy + cy * cs + 0.5, cs - 1, cs - 1);
    }
  }
  for (const s of state.world.seeds) {
    if (s.taken) continue;
    ctx.fillStyle = '#ffb52e';
    ctx.beginPath(); ctx.arc(ox + (s.x + 0.5) * cs, oy + (s.y + 0.5) * cs, Math.max(3, cs * 0.3), 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#ffd65a';
  ctx.fillRect(ox + exit.x * cs - 1, oy + exit.y * cs - 1, cs + 2, cs + 2);
  label(ctx, 'EXIT', ox + (exit.x + 0.5) * cs, oy + exit.y * cs - 9, 11, '#ffd65a', 'center', 900);
  if (state.warden) {
    ctx.fillStyle = '#ff3b6e';
    ctx.beginPath();
    ctx.arc(ox + (state.warden.x + 0.5) * cs, oy + (state.warden.y + 0.5) * cs, Math.max(3, cs * 0.32), 0, 7);
    ctx.fill();
  }
  const px = ox + (state.player.x + 0.5) * cs, py = oy + (state.player.y + 0.5) * cs;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#b7791f'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(px, py, Math.max(4, cs * 0.38) + Math.sin(t * 4) * 0.8, 0, 7); ctx.fill(); ctx.stroke();

  const pct = Math.round(100 * state.explored.size / (maze.cols * maze.rows));
  let y = oy + mh + 34;
  label(ctx, 'Explored ' + pct + '%', x + 18, y, 16, '#cfe8dd', 'left', 800);
  ctx.fillStyle = '#12333f'; roundRect(ctx, x + 130, y - 7, w - 148, 14, 7); ctx.fill();
  ctx.fillStyle = '#3fae6d'; roundRect(ctx, x + 130, y - 7, (w - 148) * pct / 100, 14, 7); ctx.fill();

  y += 36;
  label(ctx, 'OBJECTIVE', x + 18, y, 14, '#7fa8b5', 'left', 900);
  y += 26;
  const open = state.seedsHeld >= SEEDS_TO_UNLOCK;
  label(ctx, open ? '☀ Gate open — run for the light!' : '☀ Collect ' + (SEEDS_TO_UNLOCK - state.seedsHeld) + ' more Sun Seed' + (SEEDS_TO_UNLOCK - state.seedsHeld > 1 ? 's' : ''), x + 18, y, 17, open ? '#ffd65a' : '#ffffff', 'left', 800);
  y += 24;
  label(ctx, 'then escape through the Dawn Gate.', x + 18, y, 14, '#9fc3cd');

  y += 34;
  label(ctx, 'TOOLS', x + 18, y, 14, '#7fa8b5', 'left', 900);
  y += 28;
  label(ctx, '✨ Flare  [F]   × ' + state.flares, x + 18, y, 17, state.flares ? '#ffffff' : '#5a7a85', 'left', 800);
  label(ctx, 'reveals + stuns Warden', x + 168, y, 13, '#7fa8b5');
  y += 28;
  label(ctx, '✎ Chalk  [C / right-click]', x + 18, y, 17, '#ffffff', 'left', 800);
  y += 28;
  label(ctx, '💨 Dash  [Shift]', x + 18, y, 17, '#ffffff', 'left', 800);
  ctx.fillStyle = '#12333f'; roundRect(ctx, x + 168, y - 6, w - 186, 12, 6); ctx.fill();
  ctx.fillStyle = '#57c7e3'; roundRect(ctx, x + 168, y - 6, (w - 186) * state.stamina, 12, 6); ctx.fill();

  y += 36;
  label(ctx, 'LEGEND', x + 18, y, 14, '#7fa8b5', 'left', 900);
  const legend = [
    ['#ffb52e', 'Sun Seed — unlocks the gate'],
    ['#ffd65a', 'Dawn Gate — the way out'],
    ['#e5487c', 'Bramble — wrong turn, −5s'],
    ['#ff3b6e', 'Thorn Warden — catch = −♥ +10s'],
  ];
  for (const [color, text] of legend) {
    y += 24;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x + 26, y, 7, 0, 7); ctx.fill();
    label(ctx, text, x + 44, y, 14.5, '#cfe8dd');
  }
  y += 34;
  label(ctx, 'WASD / arrows · click to walk', x + 18, y, 14, '#7fa8b5');
  y += 22;
  label(ctx, 'P pause · R restart · M mute', x + 18, y, 14, '#7fa8b5');
}

function drawOverlay(ctx, state, t) {
  if (state.mode === 'playing') return;
  ctx.fillStyle = 'rgba(3,18,24,.72)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const cx = VIEW.w / 2;
  if (state.mode === 'title') {
    label(ctx, '✦', cx, 168, 44, '#ffd65a', 'center');
    label(ctx, 'LUMEN', cx, 238, 96, '#ffd65a', 'center', 900);
    label(ctx, 'Keeper of the Living Maze', cx, 298, 30, '#cfe8dd', 'center', 700);
    const lines = [
      'You are the lantern moth. The hedge is alive, the dark is patient,',
      'and the Dawn Gate only opens for three Sun Seeds.',
      '',
      '☀  Find 3 Sun Seeds hidden in the dead ends',
      '🗺  Your lantern fills the map as you explore',
      '✨  Flare [F] reveals the hedge and stuns the Thorn Warden',
      '✎  Chalk [C] marks your route · Dash [Shift] to flee',
      '⏱  Every run is timed and counted — beat par, keep your hearts',
    ];
    lines.forEach((line, i) => label(ctx, line, cx, 362 + i * 34, 21, i < 2 ? '#9fc3cd' : '#ffffff', 'center', i < 2 ? 600 : 700));
    const pulse = 0.7 + 0.3 * Math.sin(t * 3);
    ctx.globalAlpha = pulse;
    label(ctx, 'PRESS ENTER OR CLICK TO BEGIN', cx, 692, 26, '#ffd65a', 'center', 900);
    ctx.globalAlpha = 1;
  } else if (state.mode === 'won') {
    const s = scoreRun(state), stars = starsFor(state);
    label(ctx, '🌅', cx, 190, 64, '#fff', 'center');
    label(ctx, 'YOU ESCAPED THE HEDGE!', cx, 268, 52, '#ffd65a', 'center', 900);
    label(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), cx, 330, 54, '#ffb52e', 'center');
    const rows = [
      ['Time', formatTime(state.time) + '   (par ' + formatTime(state.world.def.par) + ')'],
      ['Steps', String(state.steps)],
      ['Map explored', s.exploredPct + '%'],
      ['Hearts kept', '♥'.repeat(state.hearts) || '—'],
      ['Score', String(Math.max(0, s.total))],
    ];
    rows.forEach(([k, v], i) => {
      label(ctx, k, cx - 190, 404 + i * 42, 23, '#9fc3cd', 'left', 700);
      label(ctx, v, cx + 190, 404 + i * 42, 23, '#ffffff', 'right', 800);
    });
    label(ctx, state.levelIndex + 1 < LEVELS.length
      ? 'ENTER — next hedge: ' + LEVELS[state.levelIndex + 1].name
      : 'ENTER — you kept the whole garden. Play again!', cx, 656, 24, '#ffd65a', 'center', 900);
  } else if (state.mode === 'lost') {
    label(ctx, '🥀', cx, 220, 64, '#fff', 'center');
    label(ctx, 'THE HEDGE KEEPS YOU…', cx, 300, 50, '#ff8fb3', 'center', 900);
    label(ctx, 'The Warden caught the lantern three times.', cx, 356, 23, '#cfe8dd', 'center');
    label(ctx, 'Time ' + formatTime(state.time) + ' · Steps ' + state.steps + ' · Seeds ' + state.seedsHeld + '/3', cx, 410, 23, '#ffffff', 'center', 800);
    label(ctx, 'PRESS ENTER TO TRY THIS HEDGE AGAIN', cx, 500, 25, '#ffd65a', 'center', 900);
  } else if (state.mode === 'paused') {
    label(ctx, '❚❚ PAUSED', cx, 380, 54, '#ffffff', 'center', 900);
    label(ctx, 'P or click to keep walking', cx, 436, 22, '#9fc3cd', 'center');
  }
}

function drawGame(ctx, state, t) {
  ctx.fillStyle = '#06222b';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const geo = mazeGeometry(state.world);
  ctx.fillStyle = '#041a22';
  roundRect(ctx, VIEW.mazeX - 4, VIEW.mazeY - 4, VIEW.mazeW + 8, VIEW.mazeH + 8, 16); ctx.fill();
  ctx.strokeStyle = '#175263'; ctx.lineWidth = 1.5; ctx.stroke();

  drawFloors(ctx, state, geo);
  // Click-to-walk route dots.
  ctx.fillStyle = 'rgba(87,199,227,.75)';
  for (const cell of state.pathQueue) {
    const { px, py } = cellCenter(geo, cell.x, cell.y);
    ctx.beginPath(); ctx.arc(px, py, geo.cs * 0.09, 0, 7); ctx.fill();
  }
  for (const b of state.world.brambles) drawBramble(ctx, b, geo);
  for (const mark of state.chalkMarks) {
    const { px, py } = cellCenter(geo, mark.x, mark.y);
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    const r = geo.cs * 0.22;
    ctx.beginPath();
    ctx.moveTo(px - r, py - r); ctx.lineTo(px + r, py + r);
    ctx.moveTo(px + r, py - r); ctx.lineTo(px - r, py + r);
    ctx.stroke();
  }
  drawHedgeWalls(ctx, state, geo);
  drawDawnGate(ctx, state, geo, t);
  for (const s of state.world.seeds) drawSunSeed(ctx, s, geo, t);
  drawThornWarden(ctx, state, geo, t);
  drawLanternMoth(ctx, state, geo, t);

  if (state.flareRing) {
    const { px, py } = cellCenter(geo, state.flareRing.x, state.flareRing.y);
    const p = state.flareRing.age / 0.9;
    ctx.strokeStyle = 'rgba(255,230,160,' + (1 - p) + ')';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(px, py, geo.cs * (0.5 + p * 5), 0, 7); ctx.stroke();
  }
  if (state.toast && state.toast.age < 2.6) {
    ctx.globalAlpha = Math.min(1, (2.6 - state.toast.age) / 0.5);
    ctx.fillStyle = 'rgba(4,26,34,.88)';
    const w = 560;
    roundRect(ctx, VIEW.mazeX + (VIEW.mazeW - w) / 2, VIEW.mazeY + 14, w, 46, 23); ctx.fill();
    ctx.strokeStyle = '#ffd65a'; ctx.lineWidth = 1.5; ctx.stroke();
    label(ctx, state.toast.text, VIEW.mazeX + VIEW.mazeW / 2, VIEW.mazeY + 38, 21, '#ffd65a', 'center', 800);
    ctx.globalAlpha = 1;
  }
  drawHud(ctx, state);
  drawMapPanel(ctx, state, t);
  drawOverlay(ctx, state, t);
}
