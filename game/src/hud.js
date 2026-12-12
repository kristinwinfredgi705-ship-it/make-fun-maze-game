// hud.js — the frame around the garden: title bar with the current objective and
// its walking distance, the keeper's satchel panel with clock, steps, coins, oil
// gauge and the fog-of-war minimap that fills in as she explores, plus the title,
// victory (stars, score and the full tally), time-up and pause overlays. Panels
// are rounded and translucent so the night shows through; nothing loads an image.

import { roundRect, STAGE } from './render.js';
import { formatClock, LEVELS } from './levels.js';

const PANEL = { x: 944, y: 88, w: 306, h: 672 };
const INK = '#eaf1ff';
const MUTED = '#9db4dd';
const GOLD = '#ffd166';

function panel(ctx, x, y, w, h, alpha = 0.78) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = `rgba(13,24,52,${alpha})`;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(150,180,240,0.35)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 18);
  ctx.stroke();
}

function text(ctx, value, x, y, { size = 16, colour = INK, weight = 600, align = 'left', font = 'system-ui, sans-serif' } = {}) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

export function drawTopBar(ctx, state, t) {
  panel(ctx, 30, 16, STAGE.width - 60, 56, 0.72);
  // Little lantern glyph beside the name.
  const lx = 66;
  const ly = 44;
  const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 30);
  glow.addColorStop(0, 'rgba(255,205,110,0.55)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  roundRect(ctx, lx - 8, ly - 11, 16, 22, 5);
  ctx.fill();
  ctx.strokeStyle = '#8a6a3b';
  ctx.lineWidth = 2;
  roundRect(ctx, lx - 8, ly - 11, 16, 22, 5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lx, ly - 13, 6, Math.PI, 0);
  ctx.stroke();

  text(ctx, 'LANTERN MAZE', 92, 38, { size: 24, weight: 800, font: 'Georgia, serif' });
  text(ctx, '灯笼迷宫 · find the brass key, light the way out', 93, 60, { size: 13.5, colour: MUTED, weight: 500 });

  // The current objective, centred: what to seek and how far the walk is.
  const objective = state.screen === 'won'
    ? '✨  Through the gate!'
    : state.screen === 'timeup'
      ? '🌑  The lantern gutters out'
      : state.hasKey
        ? `🎯  Reach the green gate · ${state.objectiveDist} steps away`
        : `🎯  Find the brass key · ${state.objectiveDist} steps away`;
  ctx.font = '700 15px system-ui, sans-serif';
  const pillW = ctx.measureText(objective).width + 38;
  const pillX = 712 - pillW / 2;
  ctx.fillStyle = state.hasKey && state.screen === 'playing'
    ? 'rgba(20,90,58,0.72)' : 'rgba(58,44,14,0.72)';
  roundRect(ctx, pillX, 30, pillW, 28, 14);
  ctx.fill();
  ctx.strokeStyle = state.hasKey && state.screen === 'playing'
    ? 'rgba(110,255,190,0.55)' : 'rgba(255,209,102,0.5)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, pillX, 30, pillW, 28, 14);
  ctx.stroke();
  text(ctx, objective, 712, 45, { size: 15, weight: 700, align: 'center', colour: '#ffeec4' });

  // Level pips on the right of the bar.
  LEVELS.forEach((level, i) => {
    const x = STAGE.width - 268 + i * 46;
    const done = i < state.levelIndex || (i === state.levelIndex && state.screen === 'won');
    const current = i === state.levelIndex;
    ctx.beginPath();
    ctx.arc(x, 44, current ? 15 : 12, 0, Math.PI * 2);
    ctx.fillStyle = done ? '#2fbf71' : current ? GOLD : 'rgba(120,150,210,0.35)';
    ctx.fill();
    if (current) {
      ctx.strokeStyle = `rgba(255,225,160,${0.6 + 0.4 * Math.sin(t * 4)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    text(ctx, String(i + 1), x, 45, { size: 14, weight: 800, colour: done || current ? '#14213f' : MUTED, align: 'center' });
  });
}

function statRow(ctx, x, y, w, label, value, colour = INK) {
  text(ctx, label, x, y, { size: 14, colour: MUTED, weight: 600 });
  text(ctx, value, x + w, y, { size: 19, colour, weight: 800, align: 'right' });
}

function gauge(ctx, x, y, w, share, colour, danger = false) {
  ctx.fillStyle = 'rgba(90,120,190,0.28)';
  roundRect(ctx, x, y, w, 12, 6);
  ctx.fill();
  const filled = Math.max(0, Math.min(1, share)) * w;
  if (filled > 2) {
    const grad = ctx.createLinearGradient(x, y, x + filled, y);
    grad.addColorStop(0, colour);
    grad.addColorStop(1, danger ? '#ff7a59' : '#ffe9a8');
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, filled, 12, 6);
    ctx.fill();
  }
}

/**
 * The minimap: explored corridors glow warm, the rest is night. The keeper is a
 * lantern dot, the gate a green diamond, and the key glints once its ground is known.
 */
function drawMinimap(ctx, state, x, y, w, t) {
  const { cols, rows } = state.maze;
  const cell = Math.min(w / cols, 186 / rows);
  const mapW = cell * cols;
  const mapH = cell * rows;
  const ox = x + (w - mapW) / 2;
  const oy = y;

  ctx.fillStyle = 'rgba(5,10,26,0.9)';
  roundRect(ctx, ox - 8, oy - 8, mapW + 16, mapH + 16, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,180,240,0.3)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, ox - 8, oy - 8, mapW + 16, mapH + 16, 12);
  ctx.stroke();

  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const explored = state.explored.has(cy * cols + cx);
      ctx.fillStyle = explored ? '#33548f' : '#101c38';
      ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, cell);
    }
  }
  // Walls of explored ground, drawn as pale hedges.
  ctx.strokeStyle = 'rgba(190,214,255,0.85)';
  ctx.lineWidth = Math.max(1, cell * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      if (!state.explored.has(cy * cols + cx)) continue;
      const walls = state.maze.cells[cy][cx].walls;
      const px = ox + cx * cell;
      const py = oy + cy * cell;
      if (walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (cx === cols - 1 && walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (cy === rows - 1 && walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  // Coins and oil glint on ground already explored.
  for (const coin of state.coins) {
    if (coin.taken || !state.explored.has(coin.y * cols + coin.x)) continue;
    ctx.fillStyle = '#f7c948';
    ctx.beginPath();
    ctx.arc(ox + (coin.x + 0.5) * cell, oy + (coin.y + 0.5) * cell, Math.max(1.6, cell * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
  if (!state.key.taken && state.explored.has(state.key.y * cols + state.key.x)) {
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.arc(ox + (state.key.x + 0.5) * cell, oy + (state.key.y + 0.5) * cell, Math.max(2.4, cell * 0.24), 0, Math.PI * 2);
    ctx.fill();
  }

  // The gate: always marked, it is the point of the walk.
  const ex = ox + (state.exit.x + 0.5) * cell;
  const ey = oy + (state.exit.y + 0.5) * cell;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
  ctx.fillStyle = `rgba(80,255,170,${0.75 + pulse * 0.25})`;
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(Math.PI / 4);
  const s = Math.max(4, cell * 0.42);
  ctx.fillRect(-s / 2, -s / 2, s, s);
  ctx.restore();

  // The keeper, warm and unmistakable.
  const px = ox + (state.player.x + 0.5) * cell;
  const py = oy + (state.player.y + 0.5) * cell;
  const halo = ctx.createRadialGradient(px, py, 0, px, py, cell * 1.1);
  halo.addColorStop(0, 'rgba(255,210,120,0.8)');
  halo.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(px, py, cell * 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2.6, cell * 0.26), 0, Math.PI * 2);
  ctx.fill();

  return mapH + 16;
}

export function drawSidePanel(ctx, state, t) {
  panel(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 0.8);
  const x = PANEL.x + 24;
  const w = PANEL.w - 48;
  let y = PANEL.y + 30;

  text(ctx, `LEVEL ${state.levelIndex + 1} · ${state.level.name.toUpperCase()}`, x, y, { size: 15, weight: 800, colour: GOLD });
  text(ctx, state.level.subtitle, x + w, y, { size: 15, colour: MUTED, align: 'right' });
  y += 26;

  const timeLeft = Math.max(0, state.level.seconds - state.elapsed);
  const urgent = timeLeft < 15 && state.screen === 'playing';
  statRow(ctx, x, y, w, '⏱  Time left', formatClock(timeLeft), urgent && Math.sin(t * 8) > 0 ? '#ff8a70' : INK);
  y += 18;
  gauge(ctx, x, y, w, timeLeft / state.level.seconds, urgent ? '#ff7a59' : '#57c7ff', urgent);
  y += 30;

  statRow(ctx, x, y, w, '👣  Steps', String(state.steps));
  y += 29;
  statRow(ctx, x, y, w, '🪙  Coins', `${state.coinsGot} / ${state.level.coins}`, GOLD);
  y += 29;
  statRow(ctx, x, y, w, '🔑  Brass key', state.hasKey ? 'In hand ✓' : 'Not yet', state.hasKey ? '#7dffb0' : MUTED);
  y += 22;
  statRow(ctx, x, y, w, '🏮  Lamp oil', `${Math.round(state.oil)}%`, state.oil < 25 ? '#ff8a70' : INK);
  y += 18;
  gauge(ctx, x, y, w, state.oil / 100, '#ffb84d', state.oil < 25);
  y += 34;

  text(ctx, 'MAP · fills as you explore', x, y, { size: 13, weight: 800, colour: MUTED });
  y += 16;
  y += drawMinimap(ctx, state, x, y, w, t) + 10;

  const exploredShare = Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100);
  statRow(ctx, x, y, w, 'Explored', `${exploredShare}%`);
  y += 29;

  // Legend: what the glints in the dark mean.
  const legend = [
    ['#ffe066', 'Brass key — unlocks the green gate'],
    ['#f7c948', 'Coin — worth a detour'],
    ['#5fe8d8', 'Oil flask — brighter lantern'],
    ['#50ffaa', 'The gate — get out before dark'],
  ];
  for (const [colour, label] of legend) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x + 7, y, 6, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, label, x + 24, y, { size: 13.5, colour: MUTED, weight: 500 });
    y += 22;
  }
  y += 4;
  text(ctx, 'WASD / arrows walk · Shift sprint (oil)', x, y, { size: 13.5, colour: MUTED, weight: 500 });
  y += 21;
  text(ctx, 'Click a corridor — walk there', x, y, { size: 13.5, colour: MUTED, weight: 500 });
  y += 21;
  text(ctx, 'R restart · P pause · M mute', x, y, { size: 13.5, colour: MUTED, weight: 500 });
}

/** A short-lived toast under the top bar: pickups, warnings, discoveries. */
export function drawMessage(ctx, state, t) {
  if (!state.message || t > state.message.until) return;
  const remaining = state.message.until - t;
  const alpha = Math.min(1, remaining / 0.4);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 17px system-ui, sans-serif';
  const w = ctx.measureText(state.message.text).width + 44;
  panel(ctx, 476 - w / 2, 84, w, 40, 0.88);
  text(ctx, state.message.text, 476, 105, { size: 17, weight: 700, align: 'center', colour: '#ffeec4' });
  ctx.restore();
}

function overlayCard(ctx, w, h, alpha = 0.92) {
  const x = 476 - w / 2;
  const y = 424 - h / 2;
  ctx.fillStyle = 'rgba(4,8,22,0.28)';
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  panel(ctx, x, y, w, h, alpha);
  return { x, y, w, h, cx: 476 };
}

function promptLine(ctx, value, cx, y, t) {
  const pulse = 0.72 + 0.28 * Math.sin(t * 3.6);
  ctx.save();
  ctx.globalAlpha = pulse;
  text(ctx, value, cx, y, { size: 19, weight: 800, colour: GOLD, align: 'center' });
  ctx.restore();
}

export function drawTitle(ctx, state, t) {
  const card = overlayCard(ctx, 620, 440, 0.86);
  let y = card.y + 64;
  text(ctx, '🏮', card.cx, y, { size: 44, align: 'center' });
  y += 62;
  text(ctx, 'LANTERN MAZE', card.cx, y, { size: 56, weight: 800, align: 'center', font: 'Georgia, serif', colour: '#fff3cf' });
  y += 44;
  text(ctx, '灯 笼 迷 宫', card.cx, y, { size: 24, weight: 700, align: 'center', colour: GOLD });
  y += 46;
  const lines = [
    'Five night gardens, one lantern, and a gate that only opens for brass.',
    'Find the key, gather coins, keep the oil burning — dead ends drink it.',
    'Your map fills in as you walk. Beat the clock, then walk deeper.',
  ];
  for (const line of lines) {
    text(ctx, line, card.cx, y, { size: 16.5, colour: MUTED, weight: 500, align: 'center' });
    y += 28;
  }
  y += 14;
  text(ctx, 'WASD / arrows to walk · Shift to sprint · click a corridor to stroll there', card.cx, y, { size: 15, weight: 700, align: 'center' });
  y += 52;
  promptLine(ctx, '▶  Press ENTER or click to light the lantern', card.cx, y, t);
}

function drawStars(ctx, cx, y, stars, t, wonAt = -10) {
  for (let i = 0; i < 3; i++) {
    const x = cx + (i - 1) * 74;
    const earned = i < stars;
    // Earned stars land one by one with a little overshoot, then breathe.
    const landed = Math.max(0, Math.min(1, (t - wonAt - 0.25 - i * 0.3) / 0.35));
    const pop = landed === 0 ? 0.01 : 1 + Math.sin(landed * Math.PI) * 0.45 * (1 - landed);
    const scale = earned ? pop * (1 + Math.sin(t * 3 + i) * 0.05) : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    for (let point = 0; point < 10; point++) {
      const radius = point % 2 === 0 ? 30 : 13;
      const angle = -Math.PI / 2 + (point * Math.PI) / 5;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (point === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = earned ? GOLD : 'rgba(120,150,210,0.3)';
    ctx.fill();
    if (earned) {
      ctx.strokeStyle = '#fff0bd';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawVictory(ctx, state, t) {
  const final = state.levelIndex === LEVELS.length - 1;
  const card = overlayCard(ctx, 600, 478);
  let y = card.y + 54;
  text(ctx, final ? '🌕  THE NINTH GATE OPENS' : '✨  THROUGH THE GATE!', card.cx, y,
    { size: 36, weight: 800, align: 'center', font: 'Georgia, serif', colour: '#d9ffe8' });
  y += 42;
  text(ctx, `${state.level.name} · ${state.level.subtitle} cleared`, card.cx, y, { size: 17, colour: MUTED, align: 'center' });
  y += 56;
  drawStars(ctx, card.cx, y, state.stars, t, state.wonAt);
  y += 62;

  const exploredShare = Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100);
  const stats = [
    ['⏱  Time', `${formatClock(state.elapsed)}  (${formatClock(state.level.seconds - state.elapsed)} to spare)`],
    ['👣  Steps', String(state.steps)],
    ['🪙  Coins', `${state.coinsGot} / ${state.level.coins}`],
    ['🏮  Oil left', `${Math.round(state.oil)}%`],
    ['🗺️  Explored', `${exploredShare}% of the garden`],
  ];
  for (const [label, value] of stats) {
    text(ctx, label, card.cx - 190, y, { size: 17, colour: MUTED, weight: 600 });
    text(ctx, value, card.cx + 190, y, { size: 18, weight: 800, align: 'right' });
    y += 34;
  }
  y += 8;
  // The score line: coins, spare time and oil, and ground covered, in one number.
  ctx.strokeStyle = 'rgba(150,180,240,0.3)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(card.cx - 190, y - 14);
  ctx.lineTo(card.cx + 190, y - 14);
  ctx.stroke();
  text(ctx, '⭐  Score', card.cx - 190, y + 8, { size: 18, colour: GOLD, weight: 800 });
  text(ctx, state.score.toLocaleString('en-US'), card.cx + 190, y + 8,
    { size: 24, weight: 800, align: 'right', colour: GOLD });
  y += 44;
  promptLine(ctx, final ? '▶  ENTER — walk the gardens again' : `▶  ENTER — next garden: ${LEVELS[state.levelIndex + 1].name}`, card.cx, y, t);
}

export function drawTimeUp(ctx, state, t) {
  const card = overlayCard(ctx, 560, 330);
  let y = card.y + 70;
  text(ctx, '🌑  THE LANTERN GUTTERS OUT', card.cx, y, { size: 32, weight: 800, align: 'center', font: 'Georgia, serif', colour: '#ffd9c9' });
  y += 52;
  text(ctx, `Time ran out in ${state.level.name}.`, card.cx, y, { size: 17, colour: MUTED, align: 'center' });
  y += 30;
  text(ctx, `You explored ${Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100)}% of the garden in ${state.steps} steps.`, card.cx, y, { size: 17, colour: MUTED, align: 'center' });
  y += 62;
  promptLine(ctx, '▶  ENTER — relight and try again', card.cx, y, t);
}

export function drawPaused(ctx, t) {
  const card = overlayCard(ctx, 440, 240);
  text(ctx, '⏸  PAUSED', card.cx, card.y + 84, { size: 38, weight: 800, align: 'center', font: 'Georgia, serif' });
  text(ctx, 'The fireflies wait with you.', card.cx, card.y + 132, { size: 16, colour: MUTED, align: 'center' });
  promptLine(ctx, 'P or ENTER — keep walking', card.cx, card.y + 188, t);
}

export function drawHud(ctx, state, t) {
  drawTopBar(ctx, state, t);
  drawSidePanel(ctx, state, t);
  drawMessage(ctx, state, t);
  if (state.screen === 'title') drawTitle(ctx, state, t);
  else if (state.screen === 'won') drawVictory(ctx, state, t);
  else if (state.screen === 'timeup') drawTimeUp(ctx, state, t);
  else if (state.screen === 'paused') drawPaused(ctx, t);
}
