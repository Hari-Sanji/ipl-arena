// All auction sounds are synthesised with the Web Audio API, so there are no audio
// files to license or load. Browsers only allow audio after the user interacts with
// the page, so the engine starts on the first click ("Turn on sound").

const PREF_KEY = 'ipl-arena-sound';
const defaults = { enabled: false, master: 0.8, effects: 0.9, countdown: 0.8, ambience: 0.25 };

function loadPrefs() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}'), enabled: false };
  } catch {
    return { ...defaults };
  }
}

class SoundEngine {
  constructor() {
    this.prefs = loadPrefs();
    this.ctx = null;
    this.listeners = new Set();
    this.ambience = null;
  }
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  set(patch) {
    this.prefs = { ...this.prefs, ...patch };
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs));
    } catch {
      /* ignore */
    }
    if (this.ambience) this.ambience.gain.gain.value = this.level('ambience') * 0.18;
    if ('enabled' in patch) {
      if (patch.enabled) this.unlock();
      else this.stopAmbience();
    }
    this.listeners.forEach((fn) => fn(this.prefs));
  }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  level(channel) {
    return this.prefs.enabled ? this.prefs.master * this.prefs[channel] : 0;
  }
  ready(channel) {
    return this.ctx && this.level(channel) > 0;
  }

  tone({ freq = 440, to, type = 'sine', dur = 0.15, gain = 0.3, channel = 'effects', delay = 0, attack = 0.005 }) {
    if (!this.ready(channel)) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * this.level(channel)), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ dur = 0.2, gain = 0.3, filter = 1200, q = 1, channel = 'effects', delay = 0, type = 'lowpass' }) {
    if (!this.ready(channel)) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filter;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = gain * this.level(channel);
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start(t);
  }

  // ---- named sounds ----
  tick() {
    this.tone({ freq: 1800, type: 'square', dur: 0.03, gain: 0.08, channel: 'countdown' });
  }
  countdown(n) {
    // 3, 2, 1: each beep higher, longer and louder, with a buzzing square wave.
    const step = 4 - n;
    this.tone({ freq: 520 + step * 180, type: 'square', dur: 0.12 + step * 0.05, gain: 0.12 + step * 0.06, channel: 'countdown' });
    this.tone({ freq: 130 + step * 30, type: 'sawtooth', dur: 0.18 + step * 0.06, gain: 0.05 + step * 0.04, channel: 'countdown' });
  }
  buzzer() {
    this.tone({ freq: 220, to: 180, type: 'sawtooth', dur: 0.75, gain: 0.35, channel: 'countdown' });
    this.tone({ freq: 110, to: 90, type: 'square', dur: 0.75, gain: 0.2, channel: 'countdown' });
  }
  bid() {
    this.tone({ freq: 880, type: 'triangle', dur: 0.12, gain: 0.35 });
    this.tone({ freq: 1320, type: 'triangle', dur: 0.18, gain: 0.3, delay: 0.08 });
  }
  reveal() {
    this.noise({ dur: 0.6, gain: 0.25, filter: 900, type: 'bandpass', q: 0.6 });
    this.tone({ freq: 300, to: 900, type: 'sine', dur: 0.5, gain: 0.12 });
  }
  hammer() {
    this.noise({ dur: 0.12, gain: 0.9, filter: 2500 });
    this.tone({ freq: 140, to: 60, type: 'sine', dur: 0.35, gain: 0.8 });
    this.noise({ dur: 0.6, gain: 0.2, filter: 700, delay: 0.1 }); // crowd swell
  }
  unsold() {
    this.tone({ freq: 440, to: 330, type: 'triangle', dur: 0.25, gain: 0.25 });
    this.tone({ freq: 330, to: 220, type: 'triangle', dur: 0.35, gain: 0.25, delay: 0.22 });
  }
  start() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.3, gain: 0.25, delay: i * 0.12 }));
  }
  complete() {
    [523, 659, 784].forEach((f) => this.tone({ freq: f, type: 'triangle', dur: 1.4, gain: 0.18, attack: 0.05 }));
    [1047, 1319].forEach((f, i) => this.tone({ freq: f, type: 'sine', dur: 1, gain: 0.12, delay: 0.3 + i * 0.15 }));
  }

  startAmbience() {
    if (!this.ctx || this.ambience || !this.prefs.enabled) return;
    // Soft stadium murmur: looping filtered noise with a slow swell.
    const len = this.ctx.sampleRate * 4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = 0.97 * last + 0.03 * (Math.random() * 2 - 1);
      d[i] = last * 3;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 500;
    f.Q.value = 0.4;
    const gain = this.ctx.createGain();
    gain.gain.value = this.level('ambience') * 0.18;
    src.connect(f).connect(gain).connect(this.ctx.destination);
    src.start();
    this.ambience = { src, gain };
  }
  stopAmbience() {
    if (this.ambience) {
      this.ambience.src.stop();
      this.ambience = null;
    }
  }
}

export const sound = new SoundEngine();
