// render.js — painting the night garden: stone floor, thick shadowed walls, the
// keeper and her lantern, the glowing green gate, and the darkness that the lantern
// pushes back. Everything is drawn with canvas paths and gradients; the game ships
// no images at all. The full maze stays faintly visible (it is a garden, not a void),
// while explored ground is warm and bright and the lantern throws a living pool of
// light whose radius follows the oil gauge.

export const STAGE = { width: 1280, height: 800 };
export const MAZE_AREA = { x: 30, y: 88, w: 892, h: 672 };

/** Pixel size of one maze cell for the current level, fitted into the maze area. */
export function cellSize(state) {
  return Math.min(MAZE_AREA.w / state.maze.cols, MAZE_AREA.h / state.maze.rows);
}

/** Top-left pixel of the maze, centred inside its area. */
export function mazeOrigin(state) {
  const size = cellSize(state);
  return {
    x: MAZE_AREA.x + (MAZE_AREA.w - size * state.maze.cols) / 2,
    y: MAZE_AREA.y + (MAZE_AREA.h - size * state.maze.rows) / 2,
    size,
  };
}

/** Centre pixel of a cell (cell coordinates may be fractional for the player). */
export function cellToPx(state, cx, cy) {
  const origin = mazeOrigin(state);
  return { x: origin.x + (cx + 0.5) * origin.size, y: origin.y + (cy + 0.5) * origin.size, size: origin.size };
}

/** Which cell a stage pixel falls in, or null outside the maze. */
export function pxToCell(state, px, py) {
  const origin = mazeOrigin(state);
  const cx = Math.floor((px - origin.x) / origin.size);
  const cy = Math.floor((py - origin.y) / origin.size);
  if (cx < 0 || cy < 0 || cx >= state.maze.cols || cy >= state.maze.rows) return null;
  return { x: cx, y: cy };
}

function hash2(x, y) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function drawBackground(ctx, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, STAGE.height);
  sky.addColorStop(0, '#0a1430');
  sky.addColorStop(0.55, '#0c1838');
  sky.addColorStop(1, '#070d22');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);

  // Stars, twinkling gently; positions are hashed so they never jump between frames.
  for (let i = 0; i < 130; i++) {
    const x = hash2(i, 7) * STAGE.width;
    const y = hash2(i, 13) * STAGE.height;
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.7));
    ctx.globalAlpha = 0.5 * twinkle;
    ctx.fillStyle = '#cfe0ff';
    ctx.beginPath();
    ctx.arc(x, y, hash2(i, 29) * 1.3 + 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // A pale moon in the top-left corner, behind everything.
  const moon = ctx.createRadialGradient(66, 46, 4, 66, 46, 74);
  moon.addColorStop(0, 'rgba(240,246,255,0.95)');
  moon.addColorStop(0.32, 'rgba(205,222,255,0.55)');
  moon.addColorStop(1, 'rgba(160,190,255,0)');
  ctx.fillStyle = moon;
  ctx.fillRect(0, 0, 170, 140);
  ctx.fillStyle = '#eef3ff';
  ctx.beginPath();
  ctx.arc(66, 46, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,198,232,0.5)';
  ctx.beginPath();
  ctx.arc(58, 40, 4.5, 0, Math.PI * 2);
  ctx.arc(73, 54, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawFloor(ctx, state) {
  const { palette } = state.level;
  const origin = mazeOrigin(state);
  const size = origin.size;

  // Garden plinth under the whole maze.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#0d1834';
  roundRect(ctx, origin.x - 14, origin.y - 14, size * state.maze.cols + 28, size * state.maze.rows + 28, 18);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(140,170,230,0.25)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, origin.x - 14, origin.y - 14, size * state.maze.cols + 28, size * state.maze.rows + 28, 18);
  ctx.stroke();

  for (let y = 0; y < state.maze.rows; y++) {
    for (let x = 0; x < state.maze.cols; x++) {
      const explored = state.explored.has(y * state.maze.cols + x);
      ctx.fillStyle = (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
      ctx.globalAlpha = explored ? 1 : 0.55;
      ctx.fillRect(origin.x + x * size, origin.y + y * size, size + 0.5, size + 0.5);
      // Ground she has walked keeps a breath of lantern warmth; the rest stays cold.
      ctx.globalAlpha = 1;
      ctx.fillStyle = explored ? 'rgba(255,186,92,0.07)' : 'rgba(70,110,190,0.05)';
      ctx.fillRect(origin.x + x * size, origin.y + y * size, size + 0.5, size + 0.5);
      // Worn stone speckle, deterministic per cell.
      if (explored) {
        ctx.fillStyle = 'rgba(200,220,255,0.10)';
        for (let s = 0; s < 3; s++) {
          const sx = origin.x + (x + 0.18 + hash2(x * 3 + s, y) * 0.64) * size;
          const sy = origin.y + (y + 0.18 + hash2(x, y * 3 + s) * 0.64) * size;
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1, size * 0.028), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** Every standing wall as a segment, each drawn once (north/west sides + borders). */
function wallSegments(state) {
  const origin = mazeOrigin(state);
  const size = origin.size;
  const segments = [];
  const { cells, cols, rows } = state.maze;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = cells[y][x];
      const px = origin.x + x * size;
      const py = origin.y + y * size;
      const nearExplored =
        state.explored.has(y * cols + x) ||
        (x > 0 && state.explored.has(y * cols + x - 1)) ||
        (y > 0 && state.explored.has((y - 1) * cols + x));
      if (cell.walls.n) segments.push({ x1: px, y1: py, x2: px + size, y2: py, bright: nearExplored });
      if (cell.walls.w) segments.push({ x1: px, y1: py, x2: px, y2: py + size, bright: nearExplored });
      if (x === cols - 1 && cell.walls.e) segments.push({ x1: px + size, y1: py, x2: px + size, y2: py + size, bright: nearExplored });
      if (y === rows - 1 && cell.walls.s) segments.push({ x1: px, y1: py + size, x2: px + size, y2: py + size, bright: nearExplored });
    }
  }
  return { segments, size };
}

function drawWalls(ctx, state) {
  const { palette } = state.level;
  const { segments, size } = wallSegments(state);
  const thickness = Math.max(5, size * 0.26);
  ctx.lineCap = 'round';

  // Cast shadow first, so walls feel raised above the stone.
  for (const pass of ['shadow', 'body', 'crest']) {
    for (const seg of segments) {
      if (pass === 'shadow') {
        ctx.strokeStyle = 'rgba(2,6,18,0.55)';
        ctx.lineWidth = thickness;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1 + thickness * 0.42);
        ctx.lineTo(seg.x2, seg.y2 + thickness * 0.42);
        ctx.stroke();
      } else if (pass === 'body') {
        ctx.strokeStyle = palette.wall;
        ctx.globalAlpha = seg.bright ? 1 : 0.62;
        ctx.lineWidth = thickness;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
      } else {
        // Moonlit crest along the top edge of each wall.
        ctx.strokeStyle = palette.wallTop;
        ctx.globalAlpha = seg.bright ? 0.85 : 0.35;
        ctx.lineWidth = Math.max(2, thickness * 0.34);
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1 - thickness * 0.26);
        ctx.lineTo(seg.x2, seg.y2 - thickness * 0.26);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // Corner posts where walls meet, capped with a pale stone knob.
  const origin = mazeOrigin(state);
  ctx.fillStyle = palette.wallTop;
  for (let y = 0; y <= state.maze.rows; y++) {
    for (let x = 0; x <= state.maze.cols; x++) {
      const nearExplored =
        state.explored.has(Math.min(y, state.maze.rows - 1) * state.maze.cols + Math.min(x, state.maze.cols - 1));
      ctx.globalAlpha = nearExplored ? 0.9 : 0.4;
      ctx.beginPath();
      ctx.arc(origin.x + x * size, origin.y + y * size - thickness * 0.2, Math.max(2, thickness * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function glowDisc(ctx, x, y, radius, colour) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, colour);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawCoin(ctx, x, y, size, t, phase) {
  const squash = Math.abs(Math.cos(t * 3.2 + phase)) * 0.75 + 0.25;
  glowDisc(ctx, x, y, size * 0.62, 'rgba(255,205,80,0.20)');
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 2.4 + phase) * size * 0.05);
  ctx.scale(squash, 1);
  ctx.fillStyle = '#f7c948';
  ctx.strokeStyle = '#b97e10';
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(146,94,8,0.8)';
  ctx.lineWidth = Math.max(1, size * 0.035);
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.19, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(-size * 0.1, -size * 0.12, size * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOilFlask(ctx, x, y, size, t, phase) {
  const bob = Math.sin(t * 2 + phase) * size * 0.05;
  glowDisc(ctx, x, y, size * 0.66, 'rgba(80,230,210,0.18)');
  ctx.save();
  ctx.translate(x, y + bob);
  // Glass bottle with teal lamp oil and a cork.
  ctx.fillStyle = 'rgba(120,240,225,0.9)';
  ctx.strokeStyle = '#1d7a6e';
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  roundRect(ctx, -size * 0.2, -size * 0.08, size * 0.4, size * 0.42, size * 0.14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2bb3a3';
  roundRect(ctx, -size * 0.15, size * 0.08, size * 0.3, size * 0.22, size * 0.09);
  ctx.fill();
  ctx.fillStyle = '#d9a05b';
  roundRect(ctx, -size * 0.09, -size * 0.3, size * 0.18, size * 0.24, size * 0.05);
  ctx.fill();
  ctx.strokeStyle = '#9a6a2f';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(-size * 0.09, size * 0.05, size * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKey(ctx, x, y, size, t) {
  const bob = Math.sin(t * 2.6) * size * 0.07;
  glowDisc(ctx, x, y, size * 0.95, 'rgba(255,215,110,0.30)');
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(Math.sin(t * 1.8) * 0.22 - 0.5);
  ctx.strokeStyle = '#ffd34d';
  ctx.fillStyle = '#ffd34d';
  ctx.lineWidth = Math.max(2.5, size * 0.09);
  ctx.lineCap = 'round';
  // Bow (ring), shaft, and two teeth — an old brass gate key.
  ctx.beginPath();
  ctx.arc(-size * 0.26, 0, size * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-size * 0.1, 0);
  ctx.lineTo(size * 0.38, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size * 0.24, 0);
  ctx.lineTo(size * 0.24, size * 0.18);
  ctx.moveTo(size * 0.38, 0);
  ctx.lineTo(size * 0.38, size * 0.24);
  ctx.stroke();
  ctx.restore();
  // Sparkles so the eye finds the key across the garden.
  for (let i = 0; i < 3; i++) {
    const angle = t * 2.2 + (i * Math.PI * 2) / 3;
    const sx = x + Math.cos(angle) * size * 0.5;
    const sy = y + bob + Math.sin(angle) * size * 0.34;
    drawSparkle(ctx, sx, sy, size * 0.11, 'rgba(255,236,170,0.95)');
  }
}

function drawSparkle(ctx, x, y, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function drawItems(ctx, state, t) {
  state.coins.forEach((coin, i) => {
    if (coin.taken) return;
    const p = cellToPx(state, coin.x, coin.y);
    drawCoin(ctx, p.x, p.y, p.size, t, i * 1.3);
  });
  state.flasks.forEach((flask, i) => {
    if (flask.taken) return;
    const p = cellToPx(state, flask.x, flask.y);
    drawOilFlask(ctx, p.x, p.y, p.size, t, i * 2.1);
  });
  if (!state.key.taken) {
    const p = cellToPx(state, state.key.x, state.key.y);
    drawKey(ctx, p.x, p.y, p.size, t);
  }
}

/** The green gate: arched, glowing, chained until the brass key turns. */
export function drawExit(ctx, state, t) {
  const p = cellToPx(state, state.exit.x, state.exit.y);
  const size = p.size;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
  const unlocked = state.hasKey;

  glowDisc(ctx, p.x, p.y, size * (1.7 + pulse * 0.35),
    unlocked ? 'rgba(70,255,170,0.34)' : 'rgba(70,255,170,0.20)');

  // A soft beam of green light rises from the gate, so the goal reads across
  // the whole garden — faint while chained, bright once the key has turned.
  const beamH = size * (unlocked ? 2.6 : 1.7);
  const beam = ctx.createLinearGradient(p.x, p.y - beamH, p.x, p.y);
  beam.addColorStop(0, 'rgba(110,255,190,0)');
  beam.addColorStop(1, `rgba(110,255,190,${(unlocked ? 0.30 : 0.16) + pulse * 0.06})`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(p.x - size * 0.34, p.y);
  ctx.lineTo(p.x - size * 0.13, p.y - beamH);
  ctx.lineTo(p.x + size * 0.13, p.y - beamH);
  ctx.lineTo(p.x + size * 0.34, p.y);
  ctx.closePath();
  ctx.fill();

  const w = size * 0.78;
  const h = size * 0.92;
  const left = p.x - w / 2;
  const top = p.y - h / 2;

  // Stone arch frame.
  ctx.fillStyle = '#54688f';
  archPath(ctx, left - size * 0.07, top - size * 0.05, w + size * 0.14, h + size * 0.1);
  ctx.fill();
  ctx.fillStyle = '#7d97c4';
  archPath(ctx, left - size * 0.07, top - size * 0.05, w + size * 0.14, size * 0.2);
  ctx.fill();

  // Door leaf: deep green with light leaking around the edges once unlocked.
  const doorGrad = ctx.createLinearGradient(left, top, left, top + h);
  doorGrad.addColorStop(0, unlocked ? '#1f9d63' : '#14663f');
  doorGrad.addColorStop(1, unlocked ? '#0d6e42' : '#0a4a2d');
  ctx.fillStyle = doorGrad;
  archPath(ctx, left, top, w, h);
  ctx.fill();
  ctx.strokeStyle = unlocked ? 'rgba(190,255,220,0.95)' : 'rgba(120,230,180,0.45)';
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  archPath(ctx, left, top, w, h);
  ctx.stroke();

  // Planks and a round window of green light.
  ctx.strokeStyle = 'rgba(4,40,24,0.55)';
  ctx.lineWidth = Math.max(1, size * 0.03);
  for (const fx of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.moveTo(left + w * fx, top + h * 0.24);
    ctx.lineTo(left + w * fx, top + h);
    ctx.stroke();
  }
  const windowGlow = ctx.createRadialGradient(p.x, top + h * 0.3, 1, p.x, top + h * 0.3, size * 0.2);
  windowGlow.addColorStop(0, 'rgba(230,255,240,0.98)');
  windowGlow.addColorStop(1, 'rgba(90,255,180,0.15)');
  ctx.fillStyle = windowGlow;
  ctx.beginPath();
  ctx.arc(p.x, top + h * 0.3, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0a4a2d';
  ctx.stroke();

  if (!unlocked) {
    // Two chains and a padlock: find the brass key first.
    ctx.strokeStyle = '#c8d4ea';
    ctx.lineWidth = Math.max(2, size * 0.055);
    ctx.setLineDash([size * 0.09, size * 0.06]);
    ctx.beginPath();
    ctx.moveTo(left, top + h * 0.42);
    ctx.lineTo(left + w, top + h * 0.62);
    ctx.moveTo(left, top + h * 0.62);
    ctx.lineTo(left + w, top + h * 0.42);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e8b93e';
    ctx.strokeStyle = '#9a7414';
    ctx.lineWidth = Math.max(1.2, size * 0.035);
    roundRect(ctx, p.x - size * 0.13, p.y - size * 0.02, size * 0.26, size * 0.24, size * 0.05);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#c8d4ea';
    ctx.lineWidth = Math.max(2, size * 0.05);
    ctx.beginPath();
    ctx.arc(p.x, p.y - size * 0.02, size * 0.1, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#5c4306';
    ctx.beginPath();
    ctx.arc(p.x, p.y + size * 0.09, size * 0.045, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Unlocked: a bright seam and drifting motes invite the keeper through.
    ctx.fillStyle = `rgba(220,255,235,${0.75 + pulse * 0.25})`;
    ctx.fillRect(p.x - size * 0.02, top + h * 0.18, size * 0.04, h * 0.82);
    for (let i = 0; i < 5; i++) {
      const phase = (t * 0.35 + i * 0.21) % 1;
      const mx = p.x + Math.sin(i * 2.4 + t) * size * 0.3;
      const my = top + h - phase * h;
      ctx.globalAlpha = (1 - phase) * 0.9;
      drawSparkle(ctx, mx, my, size * 0.07, '#baffd9');
    }
    ctx.globalAlpha = 1;
  }
}

function archPath(ctx, x, y, w, h) {
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, 0);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

/** The keeper: hooded cloak, scarf, and the lantern that lights the garden. */
export function drawPlayer(ctx, state, t) {
  const player = state.player;
  const p = cellToPx(state, player.x, player.y);
  const size = p.size;
  const speed = Math.hypot(player.vx || 0, player.vy || 0);
  const strideRate = 8 + speed * 1.1; // bob quickens as she hurries
  const bob = player.moving
    ? Math.abs(Math.sin(t * strideRate)) * size * (0.045 + Math.min(0.03, speed * 0.005))
    : Math.sin(t * 2.2) * size * 0.02;
  const face = player.facing; // -1 left, 1 right

  // Soft shadow on the stone.
  ctx.fillStyle = 'rgba(2,6,18,0.5)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + size * 0.34, size * 0.3, size * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y - bob);
  // She leans a few degrees into her velocity, more when sprinting.
  ctx.rotate(Math.max(-0.14, Math.min(0.14, (player.vx || 0) * 0.022)));

  // Cloak: a rounded teal teardrop with a warm hem.
  const cloak = ctx.createLinearGradient(0, -size * 0.42, 0, size * 0.36);
  cloak.addColorStop(0, '#2a9d8f');
  cloak.addColorStop(1, '#17685e');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.44);
  ctx.bezierCurveTo(size * 0.3, -size * 0.4, size * 0.34, size * 0.05, size * 0.3, size * 0.34);
  ctx.quadraticCurveTo(0, size * 0.42, -size * 0.3, size * 0.34);
  ctx.bezierCurveTo(-size * 0.34, size * 0.05, -size * 0.3, -size * 0.4, 0, -size * 0.44);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.85)';
  ctx.lineWidth = Math.max(1.5, size * 0.04);
  ctx.beginPath();
  ctx.moveTo(-size * 0.29, size * 0.3);
  ctx.quadraticCurveTo(0, size * 0.39, size * 0.29, size * 0.3);
  ctx.stroke();

  // Hood and face.
  ctx.fillStyle = '#1d7a6e';
  ctx.beginPath();
  ctx.arc(0, -size * 0.26, size * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath();
  ctx.arc(face * size * 0.03, -size * 0.24, size * 0.165, 0, Math.PI * 2);
  ctx.fill();
  // Hair fringe and eyes looking the way she walks.
  ctx.fillStyle = '#4a2f22';
  ctx.beginPath();
  ctx.arc(face * size * 0.03, -size * 0.31, size * 0.16, Math.PI * 1.05, Math.PI * 1.95);
  ctx.quadraticCurveTo(face * size * 0.03, -size * 0.24, face * size * 0.03 - size * 0.16, -size * 0.31);
  ctx.fill();
  ctx.fillStyle = '#26303e';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(face * size * 0.05 + side * size * 0.065, -size * 0.23, Math.max(1.4, size * 0.028), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,150,140,0.55)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(face * size * 0.05 + side * size * 0.11, -size * 0.17, size * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }

  // Red scarf tails fluttering behind.
  ctx.strokeStyle = '#e4572e';
  ctx.lineWidth = Math.max(2.5, size * 0.09);
  ctx.lineCap = 'round';
  const flutter = Math.sin(t * (6 + speed)) * size * (0.05 + Math.min(0.05, speed * 0.008));
  const stream = Math.min(0.22, speed * 0.03); // the scarf streams out at a sprint
  ctx.beginPath();
  ctx.moveTo(-face * size * 0.1, -size * 0.08);
  ctx.quadraticCurveTo(-face * size * (0.34 + stream * 0.6), -size * 0.02 + flutter,
    -face * size * (0.42 + stream), size * (0.12 - stream * 0.35) + flutter);
  ctx.stroke();
  ctx.fillStyle = '#f0714a';
  roundRect(ctx, -size * 0.16, -size * 0.13, size * 0.32, size * 0.11, size * 0.05);
  ctx.fill();

  ctx.restore();

  // The lantern itself, held out toward the facing side, swinging as she walks.
  const swing = player.moving ? Math.sin(t * strideRate) * (0.13 + Math.min(0.1, speed * 0.015)) : Math.sin(t * 2.2) * 0.05;
  const lx = p.x + face * size * 0.42;
  const ly = p.y - bob + size * 0.08 + Math.abs(Math.sin(t * strideRate)) * (player.moving ? size * 0.03 : 0);
  ctx.save();
  ctx.translate(lx, ly);
  ctx.rotate(swing * face);
  ctx.strokeStyle = '#8a6a3b';
  ctx.lineWidth = Math.max(1.5, size * 0.04);
  ctx.beginPath();
  ctx.arc(0, -size * 0.17, size * 0.09, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = '#5c4630';
  roundRect(ctx, -size * 0.13, -size * 0.18, size * 0.26, size * 0.07, size * 0.03);
  ctx.fill();
  roundRect(ctx, -size * 0.13, size * 0.13, size * 0.26, size * 0.07, size * 0.03);
  ctx.fill();
  const flame = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.17);
  flame.addColorStop(0, '#fff6d8');
  flame.addColorStop(0.45, '#ffd166');
  flame.addColorStop(1, 'rgba(255,150,60,0.25)');
  ctx.fillStyle = flame;
  roundRect(ctx, -size * 0.11, -size * 0.12, size * 0.22, size * 0.26, size * 0.05);
  ctx.fill();
  ctx.strokeStyle = 'rgba(92,70,48,0.9)';
  ctx.lineWidth = Math.max(1, size * 0.03);
  for (const fx of [-0.11, 0, 0.11]) {
    ctx.beginPath();
    ctx.moveTo(size * fx, -size * 0.12);
    ctx.lineTo(size * fx, size * 0.14);
    ctx.stroke();
  }
  ctx.restore();
  return { x: lx, y: ly, size };
}

/** Darkness with a warm hole where the lantern burns; radius follows the oil. */
function drawLighting(ctx, state, lantern, t) {
  // A full lamp breathes gently; a starving one sputters and shrinks in gulps.
  const sputter = state.oil < 25 ? (25 - state.oil) / 25 : 0;
  const flicker = 1
    + Math.sin(t * 9.3) * (0.015 + sputter * 0.05)
    + Math.sin(t * 23.7) * (0.01 + sputter * 0.045)
    - sputter * Math.max(0, Math.sin(t * 3.1)) * 0.08;
  const radius = lantern.size * state.lightRadius * flicker;

  // The title screen lets the garden show through brighter behind its card.
  const night = state.screen === 'title' ? 0.5 : 1;
  const dark = ctx.createRadialGradient(lantern.x, lantern.y, radius * 0.25, lantern.x, lantern.y, radius * 1.9);
  dark.addColorStop(0, 'rgba(4,8,24,0)');
  dark.addColorStop(0.55, `rgba(4,8,24,${0.18 * night})`);
  dark.addColorStop(1, `rgba(3,6,20,${0.44 * night})`);
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Three nested pools: a wide amber wash, a warm body, a near-white heart.
  glowDisc(ctx, lantern.x, lantern.y, radius * 1.35, 'rgba(255,170,70,0.10)');
  glowDisc(ctx, lantern.x, lantern.y, radius, 'rgba(255,190,90,0.22)');
  glowDisc(ctx, lantern.x, lantern.y, radius * 0.45, 'rgba(255,224,160,0.26)');
  glowDisc(ctx, lantern.x, lantern.y, radius * 0.18, 'rgba(255,246,220,0.30)');
  ctx.restore();

  // A cool moonlit rim just outside the warmth, so the light has an edge to fall from.
  ctx.save();
  ctx.strokeStyle = 'rgba(150,185,255,0.045)';
  ctx.lineWidth = radius * 0.22;
  ctx.beginPath();
  ctx.arc(lantern.x, lantern.y, radius * 1.08, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Low fog drifting between the walls, catching a little of every light. */
function drawFog(ctx, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 8; i++) {
    const drift = ((t * (7 + i * 1.7) + i * 211) % 1250) - 160;
    const y = 150 + hash2(i, 41) * 580 + Math.sin(t * 0.24 + i * 1.9) * 22;
    const rx = 190 + hash2(i, 43) * 170;
    const ry = 30 + hash2(i, 47) * 26;
    const grad = ctx.createRadialGradient(drift, y, 0, drift, y, rx);
    grad.addColorStop(0, 'rgba(165,195,245,0.075)');
    grad.addColorStop(0.65, 'rgba(140,175,235,0.035)');
    grad.addColorStop(1, 'rgba(140,175,235,0)');
    ctx.fillStyle = grad;
    ctx.save();
    ctx.translate(drift, y);
    ctx.scale(1, ry / rx);
    ctx.translate(-drift, -y);
    ctx.beginPath();
    ctx.arc(drift, y, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** The keeper's fading footprints, warm where the lantern has just been. */
function drawTrail(ctx, state) {
  for (const print of state.trail || []) {
    const p = cellToPx(state, print.x, print.y);
    const share = Math.max(0, print.life / print.maxLife);
    glowDisc(ctx, p.x, p.y, p.size * 0.34, `rgba(255,196,100,${0.13 * share})`);
    ctx.fillStyle = `rgba(255,226,170,${0.35 * share})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + p.size * 0.16, p.size * 0.09, p.size * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMarkerAndPath(ctx, state, t) {
  if (!state.marker) return;
  const target = cellToPx(state, state.marker.x, state.marker.y);
  if (state.path && state.path.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,224,150,0.75)';
    ctx.lineWidth = Math.max(2, target.size * 0.07);
    ctx.setLineDash([target.size * 0.16, target.size * 0.14]);
    ctx.lineDashOffset = -t * target.size * 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const start = cellToPx(state, state.player.x, state.player.y);
    ctx.moveTo(start.x, start.y);
    for (const step of state.path) {
      const p = cellToPx(state, step.x, step.y);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
  }
  const pulse = 0.5 + 0.5 * Math.sin(t * 5);
  ctx.strokeStyle = `rgba(255,230,160,${0.65 + pulse * 0.35})`;
  ctx.lineWidth = Math.max(2, target.size * 0.06);
  ctx.beginPath();
  ctx.arc(target.x, target.y, target.size * (0.3 + pulse * 0.08), 0, Math.PI * 2);
  ctx.stroke();
  drawSparkle(ctx, target.x, target.y - target.size * 0.42, target.size * 0.13, '#ffe9a8');
}

function drawParticles(ctx, state) {
  for (const particle of state.particles) {
    const p = cellToPx(state, particle.x, particle.y);
    const lifeShare = particle.life / particle.maxLife;
    ctx.globalAlpha = Math.max(0, lifeShare);
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, particle.size * p.size * lifeShare), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFireflies(ctx, state, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const fly of state.fireflies) {
    const x = fly.x + Math.sin(t * fly.speed + fly.phase) * 26;
    const y = fly.y + Math.cos(t * fly.speed * 0.8 + fly.phase * 1.7) * 18;
    const glow = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.1 + fly.phase * 3));
    glowDisc(ctx, x, y, 13, `rgba(255,240,170,${0.16 * glow})`);
    ctx.fillStyle = `rgba(255,246,190,${0.85 * glow})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Paint the whole garden (HUD and overlays are hud.js's job). */
export function drawGarden(ctx, state, t) {
  drawBackground(ctx, t);
  drawFloor(ctx, state);
  drawItems(ctx, state, t);
  drawWalls(ctx, state);
  drawTrail(ctx, state);
  drawMarkerAndPath(ctx, state, t);
  const lantern = drawPlayer(ctx, state, t);
  drawLighting(ctx, state, lantern, t);
  drawFog(ctx, t);
  // The gate's green light and the key's sparkle punch through the darkness,
  // so the goal is always worth finding even from across the garden.
  drawExit(ctx, state, t);
  if (!state.key.taken) {
    const p = cellToPx(state, state.key.x, state.key.y);
    glowDisc(ctx, p.x, p.y, p.size * 0.8, 'rgba(255,215,110,0.16)');
  }
  drawParticles(ctx, state);
  drawFireflies(ctx, state, t);

  // Vignette to settle the corners.
  const vignette = ctx.createRadialGradient(640, 400, 420, 640, 400, 860);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(2,4,14,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}
