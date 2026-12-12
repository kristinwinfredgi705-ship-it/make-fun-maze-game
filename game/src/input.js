// input.js — keyboard and mouse for Lantern Maze.
//
// WASD and the arrow keys steer the keeper directly (held keys combine, so diagonal
// slides along a wall feel natural), and holding Shift sprints at the cost of extra
// lamp oil. Clicking any corridor cell drops a glowing marker and the keeper walks
// the shortest path to it — handy for crossing ground you have already mapped. Any
// steering key cancels the walk. Enter/Space confirms screens, R restarts the level,
// M mutes, and P pauses.

const KEY_DIRECTIONS = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};

export class Input {
  /**
   * @param canvas  the game canvas (mouse target)
   * @param hooks   { onConfirm, onRestart, onMute, onPause, onClickCell, onAnyGesture }
   *                onClickCell receives canvas-space coordinates in the 1280x800
   *                logical stage, already un-scaled from the window size.
   */
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.held = new Set();

    window.addEventListener('keydown', (event) => this.keyDown(event));
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('pointerdown', (event) => this.pointerDown(event));
  }

  keyDown(event) {
    this.hooks.onAnyGesture();
    if (KEY_DIRECTIONS[event.code]) {
      this.held.add(event.code);
      event.preventDefault();
      return;
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      this.held.add(event.code);
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault();
      this.hooks.onConfirm();
    } else if (event.code === 'KeyR') {
      this.hooks.onRestart();
    } else if (event.code === 'KeyM') {
      this.hooks.onMute();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      this.hooks.onPause();
    }
  }

  pointerDown(event) {
    this.hooks.onAnyGesture();
    const rect = this.canvas.getBoundingClientRect();
    // The stage is a fixed 1280x800 logical space, letterboxed into the window.
    const scale = Math.min(rect.width / 1280, rect.height / 800);
    const offsetX = (rect.width - 1280 * scale) / 2;
    const offsetY = (rect.height - 800 * scale) / 2;
    const x = (event.clientX - rect.left - offsetX) / scale;
    const y = (event.clientY - rect.top - offsetY) / scale;
    this.hooks.onClickCell(x, y);
  }

  /** Combined steering vector from held keys, normalised; {0,0} when idle. */
  steering() {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const dir = KEY_DIRECTIONS[code];
      if (dir) {
        x += dir.x;
        y += dir.y;
      }
    }
    const length = Math.hypot(x, y);
    if (length === 0) return { x: 0, y: 0 };
    return { x: x / length, y: y / length };
  }

  get steeringActive() {
    return [...this.held].some((code) => KEY_DIRECTIONS[code]);
  }

  /** Shift held: sprint, trading lamp oil for speed. */
  get sprinting() {
    return this.held.has('ShiftLeft') || this.held.has('ShiftRight');
  }
}
