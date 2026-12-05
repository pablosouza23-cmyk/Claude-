// Synthesised audio (WebAudio, no samples): per-car engine voices built from the
// cylinder layout's firing harmonics, turbo/supercharger whine, blow-off valve,
// exhaust pops, nitro, tyre squeal, wind, rain, impacts, UI and countdown beeps.
import { Vector3 } from '../vendor/three.module.js';
const _dirV = new Vector3();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class AudioEngine {
  constructor() {
    this.ctx = null; this.vol = { master: 0.8, engine: 0.8, sfx: 0.8, ambience: 0.6 }; this.voices = new Set();
    this.ready = false;
  }
  /** must be called from a user gesture */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.master = ctx.createGain(); this.master.gain.value = this.vol.master;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.engineBus = ctx.createGain(); this.engineBus.gain.value = this.vol.engine; this.engineBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(this.master);
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = this.vol.ambience; this.ambBus.connect(this.master);
    // shared noise buffer
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    this.shaper = this.makeShaper(2.2);
    // ambience loops
    this.wind = this.loopNoise('lowpass', 500, 0, this.ambBus);
    this.rain = this.loopNoise('lowpass', 2500, 0, this.ambBus);
    this.squeal = this.loopNoise('bandpass', 900, 0, this.sfxBus, 6);
    this.squeal2 = this.loopNoise('bandpass', 1300, 0, this.sfxBus, 9);
    this.gravel = this.loopNoise('lowpass', 350, 0, this.sfxBus);
    this.nitroHiss = this.loopNoise('highpass', 3000, 0, this.sfxBus);
    this.scrapeLoop = this.loopNoise('bandpass', 2200, 0, this.sfxBus, 2);
    this.ready = true;
  }
  setVolume(k, v) {
    this.vol[k] = v; if (!this.ctx) return;
    ({ master: this.master, engine: this.engineBus, sfx: this.sfxBus, ambience: this.ambBus })[k].gain.value = v;
  }
  makeShaper(k) {
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; curve[i] = Math.tanh(x * k) / Math.tanh(k); }
    const s = this.ctx.createWaveShaper(); s.curve = curve; s.oversample = '2x'; return s;
  }
  loopNoise(type, freq, gain, bus, q = 1) {
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(bus); src.start(); return { src, f, g };
  }
  setLoop(l, gain, freq) { if (!l) return; const t = this.ctx.currentTime; l.g.gain.setTargetAtTime(gain, t, 0.05); if (freq) l.f.frequency.setTargetAtTime(freq, t, 0.05); }

  /** engine voice for a car; positional if `spatial` */
  createVoice(spec, { spatial = false } = {}) {
    if (!this.ctx) return null;
    const v = new EngineVoice(this, spec, spatial); this.voices.add(v); return v;
  }
  removeVoice(v) { if (v) { v.stop(); this.voices.delete(v); } }

  listener(cam) {
    if (!this.ctx) return;
    const L = this.ctx.listener, p = cam.position, t = this.ctx.currentTime;
    const f = cam.getWorldDirection(_dirV);
    if (L.positionX) { L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t); L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t); L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t); }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }

  /** per-frame ambience driven by the player car */
  ambience({ speed = 0, rain = 0, squeal = 0, gravel = 0, nitro = false, scrape = 0, inCar = false }) {
    if (!this.ready) return;
    this.setLoop(this.wind, clamp((speed - 20) / 200, 0, 1) ** 2 * (inCar ? 0.25 : 0.5), 300 + speed * 6);
    this.setLoop(this.rain, rain * (inCar ? 0.2 : 0.35));
    this.setLoop(this.squeal, squeal * 0.22, 820 + squeal * 260); this.setLoop(this.squeal2, squeal * 0.1, 1250 + squeal * 300);
    this.setLoop(this.gravel, gravel * 0.5, 250 + gravel * 300);
    this.setLoop(this.nitroHiss, nitro ? 0.14 : 0);
    this.setLoop(this.scrapeLoop, scrape * 0.25);
  }
  /** one-shot noise burst through a filter with an envelope */
  burst({ type = 'bandpass', freq = 1000, q = 1, attack = 0.005, decay = 0.2, gain = 0.4, sweep = 0, at = 0, pan = 0, bus }) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + at;
    const src = c.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + attack + decay);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    src.connect(f); f.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(bus || this.sfxBus); } else g.connect(bus || this.sfxBus);
    src.start(t, Math.random()); src.stop(t + attack + decay + 0.05);
  }
  tone({ freq = 440, type = 'sine', dur = 0.15, gain = 0.25, at = 0, slide = 0 }) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }
  bov(amount = 1) { this.burst({ type: 'bandpass', freq: 3200, q: 0.8, attack: 0.01, decay: 0.35 + amount * 0.2, gain: 0.25 * amount, sweep: 0.45 }); this.burst({ type: 'highpass', freq: 5000, attack: 0.005, decay: 0.15, gain: 0.08 }); }
  pop(amount = 1) {
    const n = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) { const at = k * (0.05 + Math.random() * 0.07); this.burst({ type: 'lowpass', freq: 900 + Math.random() * 600, q: 2, attack: 0.002, decay: 0.07, gain: 0.5 * amount, at }); this.tone({ freq: 90 + Math.random() * 40, type: 'square', dur: 0.05, gain: 0.12 * amount, at, slide: 0.5 }); }
  }
  shiftClunk() { this.burst({ type: 'lowpass', freq: 400, q: 3, attack: 0.002, decay: 0.06, gain: 0.12 }); }
  hit(strength) {
    const s = clamp(strength / 15, 0.1, 1);
    this.tone({ freq: 110, type: 'sine', dur: 0.35, gain: 0.6 * s, slide: 0.35 });
    this.burst({ type: 'lowpass', freq: 1800, q: 0.7, attack: 0.002, decay: 0.25 + s * 0.3, gain: 0.55 * s, sweep: 0.3 });
    if (s > 0.5) this.burst({ type: 'bandpass', freq: 4000, q: 2, attack: 0.001, decay: 0.4, gain: 0.2 * s, at: 0.02 });
  }
  glass() { for (let k = 0; k < 6; k++) this.burst({ type: 'bandpass', freq: 3000 + Math.random() * 5000, q: 8, attack: 0.001, decay: 0.15 + Math.random() * 0.2, gain: 0.12, at: k * 0.02 }); }
  cone() { this.tone({ freq: 300, type: 'triangle', dur: 0.12, gain: 0.15, slide: 0.6 }); this.burst({ type: 'lowpass', freq: 800, attack: 0.002, decay: 0.1, gain: 0.15 }); }
  beep(high) { this.tone({ freq: high ? 1320 : 660, type: 'square', dur: high ? 0.6 : 0.22, gain: 0.12 }); }
  click() { this.tone({ freq: 1800, type: 'triangle', dur: 0.04, gain: 0.07 }); }
  cash() { [1046, 1318, 1568].forEach((f, k) => this.tone({ freq: f, type: 'triangle', dur: 0.25, gain: 0.12, at: k * 0.07 })); }
  ding(level = 1) { this.tone({ freq: 880 * Math.pow(1.122, Math.min(8, level)), type: 'sine', dur: 0.3, gain: 0.12 }); }
  horn(on) {
    if (!this.ready) return;
    if (on && !this.hornNodes) {
      const c = this.ctx, g = c.createGain(); g.gain.value = 0.12; g.connect(this.sfxBus);
      this.hornNodes = [400, 505].map(f => { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; const lp = c.createBiquadFilter(); lp.frequency.value = 1500; o.connect(lp); lp.connect(g); o.start(); return o; });
      this.hornGain = g;
    } else if (!on && this.hornNodes) { this.hornNodes.forEach(o => o.stop()); this.hornGain.disconnect(); this.hornNodes = null; }
  }
  stopAll() { for (const v of this.voices) v.stop(); this.voices.clear(); if (this.ready) this.ambience({}); this.horn(false); }
}



/** cylinder layout -> harmonic amplitudes over the engine-cycle fundamental (rpm/120 Hz) */
function engineWave(ctx, cyl, layout, onLoad) {
  const N = 40, re = new Float32Array(N), im = new Float32Array(N);
  for (let h = 1; h < N; h++) {
    let a = 0;
    if (h % cyl === 0) a = 1 / Math.pow(h / cyl, onLoad ? 0.7 : 1.1);           // firing order
    else if (layout === 'V8' && h % (cyl / 2) === 0) a = 0.55 / Math.pow(h / cyl, 0.8); // cross-plane burble
    else a = (onLoad ? 0.12 : 0.05) / Math.pow(h, 0.6) * (0.6 + 0.4 * Math.sin(h * 1.7));  // irregularity
    re[h] = 0; im[h] = a * (h % 2 ? 1 : -1);
  }
  return ctx.createPeriodicWave(re, im, { disableNormalization: false });
}

class EngineVoice {
  constructor(ae, spec, spatial) {
    const c = ae.ctx; this.ae = ae; this.spec = spec; this.c = c;
    const e = spec.engine, cyl = e.cyl, layout = (e.id || '').startsWith('V8') ? 'V8' : '';
    this.cyl = cyl;
    this.out = c.createGain(); this.out.gain.value = 0;
    if (spatial) {
      this.panner = c.createPanner(); this.panner.panningModel = 'equalpower'; this.panner.distanceModel = 'inverse'; this.panner.refDistance = 6; this.panner.rolloffFactor = 1.3; this.panner.maxDistance = 400;
      this.out.connect(this.panner); this.panner.connect(ae.engineBus);
    } else this.out.connect(ae.engineBus);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 1.2;
    this.shaper = ae.makeShaper(cyl >= 8 ? 2.6 : 1.8);
    this.lp.connect(this.shaper); this.shaper.connect(this.out);
    this.oscOn = c.createOscillator(); this.oscOn.setPeriodicWave(engineWave(c, cyl, layout, true));
    this.oscOff = c.createOscillator(); this.oscOff.setPeriodicWave(engineWave(c, cyl, layout, false));
    this.gOn = c.createGain(); this.gOff = c.createGain(); this.gOn.gain.value = 0; this.gOff.gain.value = 0;
    this.oscOn.connect(this.gOn); this.oscOff.connect(this.gOff); this.gOn.connect(this.lp); this.gOff.connect(this.lp);
    // intake / mechanical noise
    this.noise = c.createBufferSource(); this.noise.buffer = ae.noise; this.noise.loop = true;
    this.nf = c.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.Q.value = 1.5; this.ng = c.createGain(); this.ng.gain.value = 0;
    this.noise.connect(this.nf); this.nf.connect(this.ng); this.ng.connect(this.out);
    // forced induction whine / whistle
    this.turbo = c.createOscillator(); this.turbo.type = e.induction === 'super' ? 'sawtooth' : 'sine';
    this.tg = c.createGain(); this.tg.gain.value = 0; this.tf = c.createBiquadFilter(); this.tf.type = 'bandpass'; this.tf.Q.value = 6;
    this.turbo.connect(this.tf); this.tf.connect(this.tg); this.tg.connect(this.out);
    const t = c.currentTime; this.oscOn.start(t); this.oscOff.start(t); this.noise.start(t); this.turbo.start(t);
    this.induction = e.induction; this.rumble = layout === 'V8' ? 1.25 : 1;
    this.base = 0.33 * (0.7 + cyl / 20) * (spec.engine.exhaustLevel ? 1 + spec.engine.exhaustLevel * 0.15 : 1);
  }
  setSpec(spec) { this.spec = spec; }
  update(tel, throttle, pos, dt) {
    const c = this.c, t = c.currentTime, e = this.spec.engine;
    const rpm = Math.max(e.idle * 0.8, tel.rpm), fc = rpm / 120;
    let load = clamp(throttle, 0, 1);
    if (tel.limiter) load *= Math.random() < 0.5 ? 0.2 : 1;
    this.oscOn.frequency.setTargetAtTime(fc, t, 0.015); this.oscOff.frequency.setTargetAtTime(fc, t, 0.015);
    const r = rpm / e.redline;
    const vol = this.base * (0.45 + 0.55 * r) * (0.55 + 0.45 * load) * (tel.health < 0.3 ? 0.7 + Math.random() * 0.3 : 1);
    this.gOn.gain.setTargetAtTime(load * 0.9 * this.rumble, t, 0.03); this.gOff.gain.setTargetAtTime((1 - load) * 0.6 + 0.15, t, 0.03);
    this.lp.frequency.setTargetAtTime(350 + r * 2600 + load * 2200, t, 0.03);
    this.out.gain.setTargetAtTime(vol, t, 0.03);
    this.nf.frequency.setTargetAtTime(fc * this.cyl * 2.2, t, 0.03); this.ng.gain.setTargetAtTime(0.06 * load * r, t, 0.05);
    if (this.induction !== 'none') {
      const boost = Math.max(0, tel.boost) / Math.max(0.2, tel.boostMax || 1);
      const f = this.induction === 'super' ? rpm * 0.6 : 2400 + boost * 5200;
      this.turbo.frequency.setTargetAtTime(f, t, 0.05); this.tf.frequency.setTargetAtTime(f, t, 0.05);
      this.tg.gain.setTargetAtTime((this.induction === 'super' ? 0.05 * r * load : 0.045 * boost * boost), t, 0.06);
    }
    if (this.panner && pos) {
      if (this.panner.positionX) { this.panner.positionX.setValueAtTime(pos.x, t); this.panner.positionY.setValueAtTime(pos.y, t); this.panner.positionZ.setValueAtTime(pos.z, t); }
      else this.panner.setPosition(pos.x, pos.y, pos.z);
    }
  }
  silence() { this.out.gain.setTargetAtTime(0, this.c.currentTime, 0.05); }
  stop() { try { const t = this.c.currentTime + 0.1; this.out.gain.setTargetAtTime(0, this.c.currentTime, 0.03); this.oscOn.stop(t); this.oscOff.stop(t); this.noise.stop(t); this.turbo.stop(t); } catch (e) { /* already stopped */ } }
}
