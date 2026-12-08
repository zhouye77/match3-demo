// 项目发起与策划：昼夜（zhouye5277@gmail.com）
const scores = {
  ui: [[0, 680, 0.055, 0.18]],
  pick: [
    [0, 710, 0.075, 0.27],
    [0.038, 1000, 0.065, 0.15],
  ],
  land: [[0, 370, 0.09, 0.2]],
  match: [
    [0, 587, 0.23, 0.4],
    [0.065, 740, 0.23, 0.32],
    [0.14, 880, 0.34, 0.3],
  ],
  undo: [
    [0, 784, 0.14, 0.32],
    [0.085, 587, 0.2, 0.32],
  ],
  move: [
    [0, 392, 0.15, 0.3],
    [0.07, 523, 0.18, 0.3],
    [0.15, 659, 0.23, 0.25],
  ],
  shuffle: [
    [0, 370, 0.13, 0.25],
    [0.05, 554, 0.14, 0.27],
    [0.1, 415, 0.14, 0.3],
    [0.17, 740, 0.26, 0.35],
  ],
  danger: [
    [0, 220, 0.2, 0.25],
    [0.18, 207.65, 0.24, 0.2],
  ],
  won: [
    [0, 523, 0.28, 0.3],
    [0.13, 659, 0.25, 0.34],
    [0.24, 784, 0.27, 0.34],
    [0.4, 1046, 0.65, 0.33],
  ],
  lost: [
    [0, 392, 0.32, 0.25],
    [0.17, 349, 0.35, 0.26],
    [0.38, 293.66, 0.65, 0.28],
  ],
};
export class Sound {
  constructor(prefs) {
    this.prefs = prefs;
    this.hidden = false;
  }
  unlock() {
    if (!this.ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try {
        this.ctx = new Audio();
        this.effects = this.ctx.createGain();
        this.effects.connect(this.ctx.destination);
        this.music = this.ctx.createGain();
        this.music.connect(this.ctx.destination);
      } catch {
        return;
      }
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (!this.loading && !this.buffer && this.prefs.music) this.load();
    this.sync();
  }
  async load() {
    this.loading = true;
    try {
      const r = await fetch(new URL('assets/soundings.m4a', import.meta.url));
      if (!r.ok) throw Error();
      this.buffer = await this.ctx.decodeAudioData(await r.arrayBuffer());
      this.sync();
    } catch {
      /* The next gesture can retry an interrupted download. */
    } finally {
      this.loading = false;
    }
  }
  sync() {
    if (!this.ctx) return;
    this.effects.gain.value = this.prefs.fx && !this.hidden ? 0.55 : 0;
    const play = this.prefs.music && !this.hidden;
    this.music.gain.value = play ? 0.39 : 0;
    if (play && this.buffer && !this.loop) {
      this.loop = this.ctx.createBufferSource();
      this.loop.buffer = this.buffer;
      this.loop.loop = true;
      this.loop.connect(this.music);
      this.loop.start(0, (this.offset || 0) % this.buffer.duration);
      this.started = this.ctx.currentTime;
    }
    if (!play && this.loop) {
      this.offset = (this.offset || 0) + this.ctx.currentTime - this.started;
      this.loop.stop();
      this.loop.disconnect();
      this.loop = null;
    }
  }
  visibility(hidden) {
    this.hidden = hidden;
    this.sync();
    if (hidden) this.ctx?.suspend().catch(() => {});
    else if (this.ctx) this.unlock();
  }
  play(name, combo = 1) {
    if (!this.ctx || !this.prefs.fx || this.hidden) return;
    const pitch = name === 'match' ? 2 ** ((Math.min(5, combo - 1) * 2) / 12) : 1;
    for (const [delay, freq, duration, vol] of scores[name] || []) {
      const at = this.ctx.currentTime + delay;
      for (const [ratio, loud, decay] of [
        [1, 1, 1],
        [2.99, 0.13, 0.58],
      ]) {
        const osc = this.ctx.createOscillator(),
          gain = this.ctx.createGain();
        osc.frequency.value = freq * pitch * ratio;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(vol * loud, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + duration * decay + 0.01);
        osc.connect(gain);
        gain.connect(this.effects);
        osc.start(at);
        osc.stop(at + duration + 0.03);
        osc.onended = () => {
          osc.disconnect();
          gain.disconnect();
        };
      }
    }
  }
  buzz(pattern) {
    if (this.prefs.haptic && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  }
}
