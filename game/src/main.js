// main.js — Lantern Maze game state and loop.
//
// The keeper walks a procedurally carved night garden: find the brass key, gather
// coins and lamp oil, and slip through the green gate before the clock runs out.
// Steering is direct (WASD / arrows with eased acceleration and a short glide to a
// stop, Shift to sprint on extra oil, circle-vs-wall collision) or by clicking a
// corridor, which drops a marker and walks the shortest path. Dead ends drink lamp
// oil, oil sets the lantern's radius, the HUD always names the current objective
// and its walking distance, and the minimap fills in as ground is explored. Five
// gardens grow larger and tighter on time.
//
// Screenshot states for the entry dossier: ?shot=start|play|deep|end&seed=1
// places the keeper mid-story with a fixed seed so renders are reproducible.

import { generateMaze, makeRng, distanceField, findPath, isDeadEnd, pickSpreadCells } from './maze-gen.js';
import { LEVELS, rateRun } from './levels.js';
import { drawGarden, pxToCell, STAGE } from './render.js';
import { drawHud } from './hud.js';
import { Input } from './input.js';
import { LanternAudio } from './audio.js';

const PLAYER_RADIUS = 0.3; // in cells
const WALK_SPEED = 4.7; // cells per second
const SPRINT_SPEED = 6.6; // Shift: faster, but the flame burns harder
const SPRINT_OIL_PER_SECOND = 2.4;
const ACCEL = 30; // cells/s^2 toward the desired velocity: a step, not a teleport
const BRAKE = 42; // easing off is quicker than setting off, but still glides
const OIL_DRAIN_PER_SECOND = 0.5;
const DEAD_END_OIL_COST = 6;
const FLASK_OIL = 38;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const audio = new LanternAudio();

const params = new URLSearchParams(location.search);
const baseSeed = Number.parseInt(params.get('seed') ?? '', 10) || 20261212;
const shotMode = params.get('shot');

const state = {
  screen: 'title', // title | playing | paused | won | timeup
  levelIndex: 0,
  level: LEVELS[0],
  maze: null,
  wallSegments: [],
  player: { x: 0, y: 0, vx: 0, vy: 0, facing: 1, moving: false, cellX: 0, cellY: 0 },
  exit: { x: 0, y: 0 },
  key: { x: 0, y: 0, taken: false },
  coins: [],
  flasks: [],
  hasKey: false,
  coinsGot: 0,
  steps: 0,
  elapsed: 0,
  oil: 100,
  lightRadius: 4,
  explored: new Set(),
  visitedCells: new Set(),
  marker: null,
  path: null,
  particles: [],
  trail: [],
  fireflies: [],
  message: null,
  stars: 0,
  score: 0,
  objectiveDist: 0, // walking cells to the key, or to the gate once she holds it
  cycle: 0,
  lockedWarnedAt: -10,
  bumpedAt: -10,
  warnedLowOil: false,
  warnedTime: false,
  lastTickSecond: null,
  wonAt: -10,
};

let clock = 0; // seconds since load, drives animation
let lastFrame = performance.now();

function say(text, seconds = 2.6) {
  state.message = { text, until: clock + seconds };
  statusLine.textContent = text;
}

/** Wall segments in cell coordinates, for circle collision. */
function buildWallSegments(maze) {
  const segments = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const walls = maze.cells[y][x].walls;
      if (walls.n) segments.push({ x1: x, y1: y, x2: x + 1, y2: y });
      if (walls.w) segments.push({ x1: x, y1: y, x2: x, y2: y + 1 });
      if (x === maze.cols - 1 && walls.e) segments.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
      if (y === maze.rows - 1 && walls.s) segments.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
    }
  }
  return segments;
}

function setupLevel(levelIndex) {
  const level = LEVELS[levelIndex];
  const seed = baseSeed + state.cycle * 104729 + levelIndex * 7919;
  const rng = makeRng(seed);
  const maze = generateMaze(level.cols, level.rows, rng, level.braid);

  const start = { x: 0, y: 0 };
  const exit = { x: level.cols - 1, y: level.rows - 1 };
  const dist = distanceField(maze, start.x, start.y);

  // The key hides where both legs of the walk earn their keep: far from the
  // entrance, but never so close to the gate that finding it ends the level.
  // Scoring the shorter leg heaviest keeps the two halves balanced.
  const distFromExit = distanceField(maze, exit.x, exit.y);
  const keyCandidates = pickSpreadCells(maze, dist, 10, rng, [start, exit]);
  const key = keyCandidates.reduce((best, cell) => {
    const legIn = dist[cell.y][cell.x];
    const legOut = distFromExit[cell.y][cell.x];
    const score = Math.min(legIn, legOut) * 1.6 + (legIn + legOut) * 0.4;
    return !best || score > best.score ? { ...cell, score } : best;
  }, null) ?? { x: level.cols - 1, y: 0 };

  const reserved = [start, exit, key];
  const coinCells = pickSpreadCells(maze, dist, level.coins, rng, reserved);
  const flaskCells = pickSpreadCells(maze, dist, level.oilFlasks, rng, [...reserved, ...coinCells]);

  state.levelIndex = levelIndex;
  state.level = level;
  state.maze = maze;
  state.wallSegments = buildWallSegments(maze);
  state.exit = exit;
  state.key = { x: key.x, y: key.y, taken: false };
  state.coins = coinCells.map((cell) => ({ ...cell, taken: false }));
  state.flasks = flaskCells.map((cell) => ({ ...cell, taken: false }));
  state.player = { x: start.x, y: start.y, vx: 0, vy: 0, facing: 1, moving: false, cellX: start.x, cellY: start.y };
  state.hasKey = false;
  state.coinsGot = 0;
  state.steps = 0;
  state.elapsed = 0;
  state.oil = 100;
  state.explored = new Set();
  state.visitedCells = new Set([0]);
  state.marker = null;
  state.path = null;
  state.particles = [];
  state.trail = [];
  state.stars = 0;
  state.score = 0;
  state.warnedLowOil = false;
  state.warnedTime = false;
  state.lastTickSecond = null;
  state.wonAt = -10;
  state.fireflies = Array.from({ length: 26 }, (_, i) => ({
    x: 60 + rng() * 830,
    y: 120 + rng() * 620,
    phase: i * 1.37,
    speed: 0.25 + rng() * 0.4,
  }));
  revealAround(start.x, start.y, 2.4);
  updateLightRadius();
  refreshObjective();
}

function updateLightRadius() {
  state.lightRadius = 1.7 + (state.oil / 100) * 2.7;
}

/** Walking distance (cells, around walls) to whatever she should seek next. */
function refreshObjective() {
  const goal = state.hasKey ? state.exit : state.key;
  const dist = distanceField(state.maze, state.player.cellX, state.player.cellY);
  const cells = dist[goal.y][goal.x];
  state.objectiveDist = Number.isFinite(cells) ? cells : 0;
}

/** One number for the results card: coins, spare time, spare oil, ground covered. */
function computeScore() {
  const timeLeft = Math.max(0, state.level.seconds - state.elapsed);
  const exploredShare = state.explored.size / (state.maze.cols * state.maze.rows);
  return Math.round(
    state.coinsGot * 100 + timeLeft * 10 + state.oil * 2 + exploredShare * 300);
}

/** Mark every cell within reach of the lantern as explored on the minimap. */
function revealAround(cx, cy, radius) {
  const { cols, rows } = state.maze;
  const reach = Math.ceil(radius);
  for (let y = Math.max(0, Math.floor(cy) - reach); y <= Math.min(rows - 1, Math.floor(cy) + reach); y++) {
    for (let x = Math.max(0, Math.floor(cx) - reach); x <= Math.min(cols - 1, Math.floor(cx) + reach); x++) {
      if (Math.hypot(x - cx, y - cy) <= radius) state.explored.add(y * cols + x);
    }
  }
}

function burst(cellX, cellY, colour, count = 14, speed = 1.6) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const velocity = speed * (0.4 + Math.random() * 0.8);
    state.particles.push({
      x: cellX,
      y: cellY,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 0.5,
      life: 0.55 + Math.random() * 0.4,
      maxLife: 0.95,
      colour,
      size: 0.05 + Math.random() * 0.05,
    });
  }
}

/** Push the keeper's circle out of any wall segment it overlaps. */
function collideWithWalls() {
  const player = state.player;
  for (let pass = 0; pass < 3; pass++) {
    for (const seg of state.wallSegments) {
      // Cheap reject: segments far from the keeper cannot touch her.
      if (Math.abs(seg.x1 - player.x) > 1.6 && Math.abs(seg.x2 - player.x) > 1.6) continue;
      if (Math.abs(seg.y1 - player.y) > 1.6 && Math.abs(seg.y2 - player.y) > 1.6) continue;
      const dx = seg.x2 - seg.x1;
      const dy = seg.y2 - seg.y1;
      const lengthSq = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1,
        ((player.x + 0.5 - seg.x1) * dx + (player.y + 0.5 - seg.y1) * dy) / lengthSq));
      const nearestX = seg.x1 + dx * t;
      const nearestY = seg.y1 + dy * t;
      const offsetX = player.x + 0.5 - nearestX;
      const offsetY = player.y + 0.5 - nearestY;
      const distance = Math.hypot(offsetX, offsetY);
      if (distance > 0 && distance < PLAYER_RADIUS) {
        const push = (PLAYER_RADIUS - distance) / distance;
        player.x += offsetX * push;
        player.y += offsetY * push;
      } else if (distance === 0) {
        player.y += PLAYER_RADIUS;
      }
    }
  }
  player.x = Math.max(-0.5 + PLAYER_RADIUS, Math.min(state.maze.cols - 0.5 - PLAYER_RADIUS, player.x));
  player.y = Math.max(-0.5 + PLAYER_RADIUS, Math.min(state.maze.rows - 0.5 - PLAYER_RADIUS, player.y));
}

function onEnterCell(cellX, cellY) {
  state.steps += 1;
  refreshObjective();
  const index = cellY * state.maze.cols + cellX;
  const firstVisit = !state.visitedCells.has(index);
  state.visitedCells.add(index);
  if (!firstVisit) return;

  // A dead end is a wrong turn the lantern pays for — unless the prize is there.
  const holdsPrize =
    (state.key.x === cellX && state.key.y === cellY && !state.key.taken) ||
    state.coins.some((coin) => !coin.taken && coin.x === cellX && coin.y === cellY) ||
    state.flasks.some((flask) => !flask.taken && flask.x === cellX && flask.y === cellY);
  if (isDeadEnd(state.maze, cellX, cellY) && !holdsPrize &&
      !(cellX === state.exit.x && cellY === state.exit.y)) {
    state.oil = Math.max(0, state.oil - DEAD_END_OIL_COST);
    say('Dead end — the lantern sputters (−6 oil) 🕯️', 2.2);
    audio.deadEnd();
    burst(cellX, cellY, '#ffb84d', 8, 0.9);
  }
}

function checkPickups() {
  const player = state.player;
  const near = (item) => Math.hypot(player.x - item.x, player.y - item.y) < 0.55;

  for (const coin of state.coins) {
    if (!coin.taken && near(coin)) {
      coin.taken = true;
      state.coinsGot += 1;
      say(`Coin gathered · ${state.coinsGot} / ${state.level.coins} 🪙`, 1.8);
      audio.coin(state.coinsGot);
      burst(coin.x, coin.y, '#ffd34d', 16);
    }
  }
  for (const flask of state.flasks) {
    if (!flask.taken && near(flask)) {
      flask.taken = true;
      state.oil = Math.min(100, state.oil + FLASK_OIL);
      say('Lamp oil topped up — the light blooms 🏮', 2.2);
      audio.oil();
      burst(flask.x, flask.y, '#5fe8d8', 16);
    }
  }
  if (!state.key.taken && near(state.key)) {
    state.key.taken = true;
    state.hasKey = true;
    refreshObjective();
    say('Brass key in hand — the green gate will open 🔑', 3);
    audio.key();
    burst(state.key.x, state.key.y, '#ffe066', 26, 2.1);
  }
}

function checkGate() {
  const player = state.player;
  const distance = Math.hypot(player.x - state.exit.x, player.y - state.exit.y);
  if (distance > 0.5) return;
  if (!state.hasKey) {
    if (clock - state.lockedWarnedAt > 2.4) {
      state.lockedWarnedAt = clock;
      say('Chained shut — find the brass key first 🔒', 2.4);
      audio.lockedRattle();
    }
    return;
  }
  state.screen = 'won';
  state.wonAt = clock;
  state.stars = rateRun(state.level, state.level.seconds - state.elapsed, state.coinsGot);
  state.score = computeScore();
  audio.unlockGate();
  audio.win();
  burst(state.exit.x, state.exit.y, '#7dffb0', 42, 2.6);
  burst(state.exit.x, state.exit.y, '#ffd34d', 28, 2);
  say(`${state.level.name} cleared with ${state.stars} star${state.stars > 1 ? 's' : ''}!`, 4);
}

function updatePlaying(dt, input) {
  state.elapsed += dt;
  state.oil = Math.max(0, state.oil - OIL_DRAIN_PER_SECOND * dt);
  updateLightRadius();

  // Warnings the keeper can act on: oil in the red, half a minute left, last ticks.
  if (!state.warnedLowOil && state.oil < 25) {
    state.warnedLowOil = true;
    say('Oil running low — find a flask, or hurry 🏮', 2.8);
    audio.lowOil();
  }
  if (state.oil >= 40) state.warnedLowOil = false; // a flask re-arms the warning
  const timeLeft = state.level.seconds - state.elapsed;
  if (!state.warnedTime && timeLeft <= 30 && timeLeft > 10) {
    state.warnedTime = true;
    say('Thirty seconds of night left ⏱️', 2.4);
  }
  if (timeLeft <= 10 && timeLeft > 0) {
    const whole = Math.ceil(timeLeft);
    if (whole !== state.lastTickSecond) {
      state.lastTickSecond = whole;
      audio.tick(whole);
    }
  }
  if (state.elapsed >= state.level.seconds) {
    state.screen = 'timeup';
    audio.timeUp();
    say('Time is up — the lantern gutters out 🌑', 4);
    return;
  }

  const player = state.player;
  let moveX = 0;
  let moveY = 0;
  let desiredSpeed = WALK_SPEED;
  const steering = input.steering();
  if (steering.x !== 0 || steering.y !== 0) {
    // Taking the reins cancels any click-to-walk marker.
    state.marker = null;
    state.path = null;
    moveX = steering.x;
    moveY = steering.y;
    if (input.sprinting && state.oil > 0) {
      desiredSpeed = SPRINT_SPEED;
      state.oil = Math.max(0, state.oil - SPRINT_OIL_PER_SECOND * dt);
    }
  } else if (state.path && state.path.length > 0) {
    const target = state.path[0];
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.06) {
      state.path.shift();
      if (state.path.length === 0) state.marker = null;
    } else {
      moveX = dx / distance;
      moveY = dy / distance;
      // Ease into the final cell instead of stopping dead on the marker.
      if (state.path.length === 1) desiredSpeed = Math.max(1.6, WALK_SPEED * Math.min(1, distance));
    }
  }

  // Eased velocity: she leans into a stride and glides a breath past letting go,
  // which keeps corners forgiving without ever feeling like ice.
  const wantX = moveX * desiredSpeed;
  const wantY = moveY * desiredSpeed;
  const dvx = wantX - player.vx;
  const dvy = wantY - player.vy;
  const dv = Math.hypot(dvx, dvy);
  const rate = (moveX !== 0 || moveY !== 0) ? ACCEL : BRAKE;
  if (dv > 0) {
    const step = Math.min(dv, rate * dt);
    player.vx += (dvx / dv) * step;
    player.vy += (dvy / dv) * step;
  }
  const speed = Math.hypot(player.vx, player.vy);
  player.moving = speed > 0.35;
  if (Math.abs(player.vx) > 0.25) player.facing = player.vx > 0 ? 1 : -1;

  const beforeX = player.x;
  const beforeY = player.y;
  if (speed > 0.01) {
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    collideWithWalls();
    const travelled = Math.hypot(player.x - beforeX, player.y - beforeY);
    if (travelled > 0.004) {
      audio.footstep(speed / WALK_SPEED);
      // A fading ribbon of lantern-warm footprints behind her.
      const last = state.trail[state.trail.length - 1];
      if (!last || Math.hypot(player.x - last.x, player.y - last.y) > 0.34) {
        state.trail.push({ x: player.x, y: player.y, life: 1.7, maxLife: 1.7 });
        if (state.trail.length > 90) state.trail.shift();
      }
    } else if ((moveX !== 0 || moveY !== 0) && clock - state.bumpedAt > 0.45) {
      // Pressed into a wall: bleed the velocity so she does not judder against it.
      player.vx *= 0.35;
      player.vy *= 0.35;
      state.bumpedAt = clock;
      audio.bump();
    }
  }

  const cellX = Math.max(0, Math.min(state.maze.cols - 1, Math.floor(player.x + 0.5)));
  const cellY = Math.max(0, Math.min(state.maze.rows - 1, Math.floor(player.y + 0.5)));
  if (cellX !== player.cellX || cellY !== player.cellY) {
    player.cellX = cellX;
    player.cellY = cellY;
    onEnterCell(cellX, cellY);
  }
  revealAround(player.x, player.y, 2.3);
  checkPickups();
  checkGate();
}

function updateParticles(dt) {
  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 1.4 * dt; // gentle gravity, like falling sparks
    particle.life -= dt;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
  for (const print of state.trail) print.life -= dt;
  state.trail = state.trail.filter((print) => print.life > 0);
}

// ---- screen flow -----------------------------------------------------------

function confirm() {
  audio.unlock();
  if (state.screen === 'title') {
    state.screen = 'playing';
    say(`Find the brass key in ${state.level.name} 🔑`, 3);
  } else if (state.screen === 'won') {
    if (state.levelIndex === LEVELS.length - 1) {
      state.cycle += 1;
      setupLevel(0);
    } else {
      setupLevel(state.levelIndex + 1);
    }
    state.screen = 'playing';
    say(`${state.level.name} — ${state.level.subtitle}`, 3);
  } else if (state.screen === 'timeup') {
    setupLevel(state.levelIndex);
    state.screen = 'playing';
    say('Relit. The garden remembers nothing.', 2.6);
  } else if (state.screen === 'paused') {
    state.screen = 'playing';
  }
}

function restartLevel() {
  if (state.screen === 'title') return;
  setupLevel(state.levelIndex);
  state.screen = 'playing';
  say(`${state.level.name}, from the entrance again.`, 2.4);
}

function togglePause() {
  if (state.screen === 'playing') state.screen = 'paused';
  else if (state.screen === 'paused') state.screen = 'playing';
}

function clickStage(x, y) {
  audio.unlock();
  if (state.screen !== 'playing') {
    confirm();
    return;
  }
  const cell = pxToCell(state, x, y);
  if (!cell) return;
  const path = findPath(state.maze, state.player.cellX, state.player.cellY, cell.x, cell.y);
  if (!path || path.length < 2) return;
  state.marker = cell;
  state.path = path.slice(1);
  audio.marker();
  say(cell.x === state.exit.x && cell.y === state.exit.y
    ? 'To the green gate, then 🚪'
    : 'Marker set — strolling there ✨', 1.8);
}

const input = new Input(canvas, {
  onConfirm: confirm,
  onRestart: restartLevel,
  onMute: () => say(audio.toggleMute() ? 'Sound off 🔇' : 'Sound on 🔊', 1.6),
  onPause: togglePause,
  onClickCell: clickStage,
  onAnyGesture: () => audio.unlock(),
});

// ---- screenshot staging ----------------------------------------------------

/** Walk the keeper partway along a route, exploring as she goes (for screenshots). */
function stageWalk(route, share) {
  const upto = Math.max(1, Math.floor(route.length * share));
  for (let i = 0; i < upto; i++) {
    revealAround(route[i].x, route[i].y, 2.3);
    state.visitedCells.add(route[i].y * state.maze.cols + route[i].x);
  }
  const spot = route[upto - 1];
  const next = route[Math.min(upto, route.length - 1)];
  state.player.x = spot.x;
  state.player.y = spot.y;
  state.player.cellX = spot.x;
  state.player.cellY = spot.y;
  state.player.facing = next.x >= spot.x ? 1 : -1;
  state.player.moving = true;
  // Mid-stride velocity and a footprint ribbon, so a frozen frame still moves.
  state.player.vx = (next.x - spot.x) * WALK_SPEED * 0.85;
  state.player.vy = (next.y - spot.y) * WALK_SPEED * 0.85;
  state.trail = route.slice(Math.max(0, upto - 16), upto - 1).map((cell, i, cells) => ({
    x: cell.x,
    y: cell.y,
    life: 0.35 + (i / Math.max(1, cells.length)) * 1.3,
    maxLife: 1.7,
  }));
  state.steps = upto + 17;
  refreshObjective();
  return route.slice(upto);
}

function takeCoinsNearExplored(count) {
  let taken = 0;
  for (const coin of state.coins) {
    if (taken >= count) break;
    if (state.explored.has(coin.y * state.maze.cols + coin.x)) {
      coin.taken = true;
      taken += 1;
    }
  }
  state.coinsGot = taken;
}

function stageShot(mode) {
  if (mode === 'start') {
    // The cover frame: live play, not the title card — maze, gate, minimap,
    // clock and steps all in one glance, lantern lit and marker set.
    setupLevel(0);
    const route = findPath(state.maze, 0, 0, state.key.x, state.key.y);
    const rest = stageWalk(route, 0.55);
    takeCoinsNearExplored(2);
    state.elapsed = 21;
    state.oil = 86;
    state.marker = { x: state.key.x, y: state.key.y };
    state.path = rest;
    state.screen = 'playing';
    say('Coins, oil and one brass key hide in the dark ✨', 60);
  } else if (mode === 'play') {
    setupLevel(1);
    const route = findPath(state.maze, 0, 0, state.key.x, state.key.y);
    const rest = stageWalk(route, 0.62);
    takeCoinsNearExplored(3);
    state.elapsed = 41;
    state.oil = 71;
    state.marker = { x: state.key.x, y: state.key.y };
    state.path = rest;
    state.screen = 'playing';
    say('Marker set — the brass key glints ahead 🔑', 60);
  } else if (mode === 'deep') {
    setupLevel(4);
    const route = findPath(state.maze, 0, 0, state.key.x, state.key.y);
    const rest = stageWalk(route, 0.45);
    takeCoinsNearExplored(4);
    state.elapsed = 88;
    state.oil = 46;
    state.marker = { x: state.key.x, y: state.key.y };
    state.path = rest;
    state.screen = 'playing';
    say('Deeper in — keep the oil burning 🏮', 60);
  } else if (mode === 'end') {
    setupLevel(2);
    const toKey = findPath(state.maze, 0, 0, state.key.x, state.key.y);
    const toGate = findPath(state.maze, state.key.x, state.key.y, state.exit.x, state.exit.y);
    const route = [...toKey, ...toGate.slice(1)];
    stageWalk(route, 1);
    state.player.x = state.exit.x;
    state.player.y = state.exit.y;
    state.player.cellX = state.exit.x;
    state.player.cellY = state.exit.y;
    state.player.moving = false;
    state.key.taken = true;
    state.hasKey = true;
    takeCoinsNearExplored(8);
    state.elapsed = 74;
    state.oil = 58;
    state.steps = route.length + 23;
    state.stars = rateRun(state.level, state.level.seconds - state.elapsed, state.coinsGot);
    state.score = computeScore();
    state.wonAt = -10; // stars already landed when the shutter falls
    refreshObjective();
    state.screen = 'won';
  }
  updateLightRadius();
}

// ---- frame loop ------------------------------------------------------------

function resize() {
  const scale = Math.min(window.innerWidth / STAGE.width, window.innerHeight / STAGE.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(STAGE.width * scale * dpr);
  canvas.height = Math.round(STAGE.height * scale * dpr);
  canvas.dataset.scale = String(scale * dpr);
}
window.addEventListener('resize', resize);
resize();

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  clock += dt;

  // Screenshot staging freezes the simulation so the staged moment is what renders;
  // animation (flicker, fireflies, sparkles) keeps running either way.
  if (state.screen === 'playing' && !shotMode) updatePlaying(dt, input);
  updateParticles(dt);

  const scale = Number(canvas.dataset.scale || 1);
  ctx.setTransform(scale, 0, 0, scale,
    (canvas.width - STAGE.width * scale) / 2,
    (canvas.height - STAGE.height * scale) / 2);
  drawGarden(ctx, state, clock);
  drawHud(ctx, state, clock);
  requestAnimationFrame(frame);
}

if (shotMode) stageShot(shotMode);
else setupLevel(0);
window.__lanternMaze = state;
requestAnimationFrame(frame);
