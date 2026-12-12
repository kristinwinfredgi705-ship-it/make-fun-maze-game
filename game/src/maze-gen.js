// maze-gen.js — seeded randomness and procedural maze generation for Lantern Maze.
//
// Every maze is carved by a recursive-backtracker walk on a grid of cells, then a few
// walls are knocked through ("braiding") so the labyrinth has loops to escape through
// instead of being one long corridor of dead ends. Placement helpers use breadth-first
// distances from the entrance so the key, coins and oil flasks land in spots that are
// worth the detour, never on the obvious path.

/** Deterministic PRNG (mulberry32): same seed, same maze, on every machine. */
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

function freshCell(x, y) {
  return { x, y, walls: { n: true, e: true, s: true, w: true }, visited: false };
}

/**
 * Carve a cols x rows maze. Returns { cols, rows, cells } where cells[y][x].walls
 * says which of the four sides are still standing.
 */
export function generateMaze(cols, rows, rng, braidRatio = 0.12) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) row.push(freshCell(x, y));
    cells.push(row);
  }

  // Recursive backtracker, written iteratively so big mazes cannot blow the stack.
  const stack = [cells[0][0]];
  cells[0][0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!cells[ny][nx].visited) options.push({ dir, cell: cells[ny][nx] });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, cell } = options[Math.floor(rng() * options.length)];
    current.walls[dir.wall] = false;
    cell.walls[dir.opposite] = false;
    cell.visited = true;
    stack.push(cell);
  }

  braidMaze(cells, cols, rows, rng, braidRatio);
  return { cols, rows, cells };
}

/** Knock through a share of dead-end walls so chases and shortcuts exist. */
function braidMaze(cells, cols, rows, rng, ratio) {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = cells[y][x];
      const standing = DIRS.filter((d) => cell.walls[d.wall]);
      if (standing.length !== 3) continue; // only dead ends get a second way out
      if (rng() > ratio) continue;
      const candidates = standing.filter((d) => {
        const nx = x + d.dx;
        const ny = y + d.dy;
        return nx >= 0 && ny >= 0 && nx < cols && ny < rows;
      });
      if (candidates.length === 0) continue;
      const dir = candidates[Math.floor(rng() * candidates.length)];
      cell.walls[dir.wall] = false;
      cells[y + dir.dy][x + dir.dx].walls[dir.opposite] = false;
    }
  }
}

/** Open neighbours of a cell (no wall between), as {x, y} points. */
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[y][x];
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows) out.push({ x: nx, y: ny });
  }
  return out;
}

/** Breadth-first walking distance from (sx, sy) to every reachable cell. */
export function distanceField(maze, sx, sy) {
  const dist = Array.from({ length: maze.rows }, () => new Array(maze.cols).fill(Infinity));
  const queue = [{ x: sx, y: sy }];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    for (const n of openNeighbours(maze, x, y)) {
      if (dist[n.y][n.x] === Infinity) {
        dist[n.y][n.x] = dist[y][x] + 1;
        queue.push(n);
      }
    }
  }
  return dist;
}

/** Shortest cell path from start to goal (inclusive), or null when unreachable. */
export function findPath(maze, sx, sy, gx, gy) {
  if (sx === gx && sy === gy) return [{ x: sx, y: sy }];
  const prev = new Map();
  const key = (x, y) => y * maze.cols + x;
  const queue = [{ x: sx, y: sy }];
  prev.set(key(sx, sy), null);
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    for (const n of openNeighbours(maze, x, y)) {
      if (prev.has(key(n.x, n.y))) continue;
      prev.set(key(n.x, n.y), { x, y });
      if (n.x === gx && n.y === gy) {
        const path = [n];
        let cur = { x, y };
        while (cur) {
          path.push(cur);
          cur = prev.get(key(cur.x, cur.y));
        }
        return path.reverse();
      }
      queue.push(n);
    }
  }
  return null;
}

/** True when the cell has exactly one opening — a dead end that costs lamp oil. */
export function isDeadEnd(maze, x, y) {
  return openNeighbours(maze, x, y).length === 1;
}

/**
 * Choose spread-out cells for pickups: far from the entrance, far from each other,
 * never on the start or the exit. Greedy farthest-point sampling over BFS distance.
 */
export function pickSpreadCells(maze, dist, count, rng, reserved) {
  const taken = new Set(reserved.map((p) => p.y * maze.cols + p.x));
  const pool = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (taken.has(y * maze.cols + x)) continue;
      if (dist[y][x] < 4) continue;
      pool.push({ x, y, d: dist[y][x] });
    }
  }
  const chosen = [];
  while (chosen.length < count && pool.length > 0) {
    let best = null;
    let bestScore = -1;
    for (const candidate of pool) {
      let nearest = candidate.d; // distance from the entrance counts as spread too
      for (const other of chosen) {
        nearest = Math.min(nearest, Math.abs(other.x - candidate.x) + Math.abs(other.y - candidate.y) + 2);
      }
      const score = nearest + rng() * 2.5;
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    chosen.push({ x: best.x, y: best.y });
    pool.splice(pool.indexOf(best), 1);
  }
  return chosen;
}
