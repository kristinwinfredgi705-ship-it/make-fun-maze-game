// levels.js — the five gardens of the Lantern Maze, easiest first.
//
// Each level grows the maze, tightens the clock per cell of walking, and changes the
// night palette a little, so finishing one garden and stepping into the next feels
// like walking deeper into the dark rather than replaying the same board bigger.

export const LEVELS = [
  {
    name: 'Firefly Court',
    subtitle: '萤火庭',
    cols: 15,
    rows: 11,
    seconds: 95,
    coins: 6,
    oilFlasks: 2,
    braid: 0.16,
    palette: { floorA: '#16264a', floorB: '#132141', wall: '#3d5a8f', wallTop: '#6f93c9', glow: '#ffd98a' },
  },
  {
    name: 'Bamboo Hollow',
    subtitle: '竹影坞',
    cols: 19,
    rows: 13,
    seconds: 115,
    coins: 8,
    oilFlasks: 2,
    braid: 0.13,
    palette: { floorA: '#12283e', floorB: '#0f2236', wall: '#35617e', wallTop: '#5f9db8', glow: '#ffe3a1' },
  },
  {
    name: 'Moonwell Steps',
    subtitle: '月井阶',
    cols: 23,
    rows: 15,
    seconds: 135,
    coins: 10,
    oilFlasks: 3,
    braid: 0.11,
    palette: { floorA: '#1a2148', floorB: '#151c3e', wall: '#4a4f96', wallTop: '#8288d6', glow: '#ffdf9e' },
  },
  {
    name: 'Ember Arcade',
    subtitle: '余烬廊',
    cols: 27,
    rows: 17,
    seconds: 155,
    coins: 12,
    oilFlasks: 3,
    braid: 0.09,
    palette: { floorA: '#241f42', floorB: '#1d1938', wall: '#5b4a86', wallTop: '#9783c4', glow: '#ffc98a' },
  },
  {
    name: 'The Ninth Gate',
    subtitle: '第九门',
    cols: 31,
    rows: 19,
    seconds: 180,
    coins: 14,
    oilFlasks: 4,
    braid: 0.08,
    palette: { floorA: '#101c3a', floorB: '#0c1730', wall: '#2f4d84', wallTop: '#5d84c2', glow: '#ffe9b0' },
  },
];

/** Star rating for a finished run: time left and coins gathered both count. */
export function rateRun(level, secondsLeft, coinsGot) {
  const timeShare = Math.max(0, secondsLeft) / level.seconds;
  const coinShare = level.coins === 0 ? 1 : coinsGot / level.coins;
  const score = timeShare * 0.65 + coinShare * 0.35;
  if (score >= 0.52) return 3;
  if (score >= 0.3) return 2;
  return 1;
}

/** mm:ss clock text for the HUD and the results panel. */
export function formatClock(totalSeconds) {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
