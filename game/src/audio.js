// audio.js — every sound in Lantern Maze is synthesised with WebAudio at runtime.
// No audio files, no network: a low night-wind bed, soft footsteps on stone, a
// coin's bright ding that climbs a scale as the satchel fills, the brass key's
// chime, chains falling off the gate, a sputter when the oil runs low, a tick in
// the last ten seconds, and a little pentatonic arpeggio when the keeper steps
// through. The context is created on the first user gesture, as browsers require,
// and M mutes everything.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.stepFlip = false;
    this.lastStepAt = 0;
  }

  /** Create (or resume) the AudioContext; safe to call on every gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.startWind();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** Looping filtered noise, barely there: the night garden breathing. */
  startWind() {
    const length = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let level = 0;
    for (let i = 0; i < length; i++) {
      // Brown-ish noise so the loop has no hissy edge.
      level = (level + (Math.random() * 2 - 1) * 0.02) * 0.98;
      data[i] = level * 3;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.05;
    // A slow LFO swells and settles the wind like distant leaves.
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain).connect(filter.frequency);
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    lfo.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** One oscillator note with a gentle attack and exponential decay. */
  tone(freq, { type = 'sine', dur = 0.18, gain = 0.16, delay = 0, slideTo = null } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** A short filtered noise burst: footsteps, bumps, chain rattles. */
  noise({ dur = 0.07, gain = 0.08, delay = 0, lowpass = 900 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    source.connect(filter).connect(env).connect(this.master);
    source.start(t0);
  }

  /** Alternating soft taps while the keeper walks, throttled to stride pace. */
  footstep(speedShare = 1) {
    const now = performance.now();
    const strideMs = speedShare > 1.15 ? 150 : 210; // sprinting strides land faster
    if (now - this.lastStepAt < strideMs) return;
    this.lastStepAt = now;
    this.stepFlip = !this.stepFlip;
    this.noise({ dur: 0.05, gain: 0.045, lowpass: this.stepFlip ? 620 : 520 });
    this.tone((this.stepFlip ? 132 : 118) * (speedShare > 1.15 ? 1.12 : 1),
      { type: 'triangle', dur: 0.06, gain: 0.03 });
  }

  bump() {
    this.noise({ dur: 0.09, gain: 0.07, lowpass: 340 });
    this.tone(82, { type: 'triangle', dur: 0.1, gain: 0.05 });
  }

  /** Each coin rings a step higher, so a good haul literally sounds like one. */
  coin(count = 1) {
    const ladder = [0, 2, 4, 7, 9, 12, 14, 16];
    const lift = Math.pow(2, ladder[(Math.max(1, count) - 1) % ladder.length] / 12);
    this.tone(1318 * lift, { dur: 0.14, gain: 0.12 });
    this.tone(1975 * lift, { dur: 0.22, gain: 0.1, delay: 0.055 });
  }

  /** The lantern coughs as the oil gauge crosses into the red. */
  lowOil() {
    this.noise({ dur: 0.14, gain: 0.06, lowpass: 800 });
    this.tone(587, { dur: 0.3, gain: 0.08, slideTo: 349 });
    this.tone(587, { dur: 0.34, gain: 0.07, delay: 0.22, slideTo: 311 });
  }

  /** One dry tick per second in the final countdown; the last three bite. */
  tick(secondsLeft) {
    const urgent = secondsLeft <= 3;
    this.tone(urgent ? 1568 : 1046, { type: 'square', dur: 0.05, gain: urgent ? 0.07 : 0.045 });
  }

  oil() {
    this.tone(523, { type: 'triangle', dur: 0.16, gain: 0.12, slideTo: 784 });
    this.tone(1046, { dur: 0.2, gain: 0.07, delay: 0.09 });
  }

  key() {
    // A little brass arpeggio: the key is the level's turning point.
    [880, 1108, 1318, 1760].forEach((freq, i) =>
      this.tone(freq, { type: 'triangle', dur: 0.26, gain: 0.11, delay: i * 0.07 }));
  }

  unlockGate() {
    this.noise({ dur: 0.16, gain: 0.1, lowpass: 2600 });
    this.noise({ dur: 0.12, gain: 0.08, delay: 0.1, lowpass: 1800 });
    this.tone(392, { type: 'triangle', dur: 0.4, gain: 0.12, delay: 0.05 });
    this.tone(587, { type: 'triangle', dur: 0.5, gain: 0.1, delay: 0.16 });
  }

  lockedRattle() {
    this.noise({ dur: 0.08, gain: 0.09, lowpass: 3000 });
    this.noise({ dur: 0.08, gain: 0.07, delay: 0.11, lowpass: 2400 });
    this.tone(196, { type: 'square', dur: 0.12, gain: 0.035, delay: 0.02 });
  }

  deadEnd() {
    // The lantern sputters: a falling, breathy sigh.
    this.tone(440, { type: 'sine', dur: 0.32, gain: 0.07, slideTo: 262 });
    this.noise({ dur: 0.2, gain: 0.03, lowpass: 700 });
  }

  marker() {
    this.tone(988, { type: 'triangle', dur: 0.1, gain: 0.07 });
  }

  win() {
    // Pentatonic climb, then a warm held chord as the gate light takes over.
    [523, 659, 784, 1046, 1318].forEach((freq, i) =>
      this.tone(freq, { type: 'triangle', dur: 0.42, gain: 0.12, delay: i * 0.11 }));
    [523, 659, 784].forEach((freq) =>
      this.tone(freq, { dur: 1.1, gain: 0.06, delay: 0.58 }));
    // Firefly sparkles over the held chord.
    [1568, 2093, 2637].forEach((freq, i) =>
      this.tone(freq, { dur: 0.5, gain: 0.045, delay: 0.72 + i * 0.16 }));
  }

  timeUp() {
    [392, 330, 262].forEach((freq, i) =>
      this.tone(freq, { type: 'triangle', dur: 0.4, gain: 0.1, delay: i * 0.18 }));
  }
}
