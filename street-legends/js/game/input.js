// Keyboard + gamepad + touch input with smoothing, speed-sensitive steering and rebindable keys.
export const DEFAULT_KEYS = {
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'], nitro: ['ShiftLeft', 'ShiftRight'], shiftUp: ['KeyE'], shiftDown: ['KeyQ'], clutch: ['KeyX'],
  camera: ['KeyC'], lookBack: ['KeyB'], reset: ['KeyR'], pause: ['Escape', 'KeyP'], lights: ['KeyL'], horn: ['KeyH'],
  map: ['KeyM'], interact: ['KeyF', 'Enter'], chat: ['KeyT'], voice: ['KeyV'], hood: ['KeyO'],
};
const EDGE = ['shiftUp', 'shiftDown', 'camera', 'reset', 'pause', 'lights', 'map', 'interact', 'chat', 'hood'];

export class Input {
  constructor() {
    this.keys = new Set(); this.pressed = new Set(); this.bind = JSON.parse(JSON.stringify(DEFAULT_KEYS));
    this.steer = 0; this.throttle = 0; this.brake = 0; this.enabled = true; this.typing = false;
    this.settings = { steerSens: 1, steerSpeed: 1, deadzone: 0.12 };
    this.gpIndex = null; this.gpPrev = {};
    this.touchSteer = null; // analog steering from the on-screen pad (-1..1), null when not touched
    addEventListener('keydown', e => {
      if (this.typing) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('gamepadconnected', e => { this.gpIndex = e.gamepad.index; this.onGamepad && this.onGamepad(e.gamepad.id); });
    addEventListener('gamepaddisconnected', () => { this.gpIndex = null; });
  }
  held(a) { return this.bind[a].some(k => this.keys.has(k)); }
  /** edge-triggered action (consumed) */
  take(a) {
    const hit = this.bind[a].some(k => this.pressed.has(k)) || this.gpEdge[a];
    if (hit) { for (const k of this.bind[a]) this.pressed.delete(k); this.gpEdge[a] = false; }
    return hit;
  }
  endFrame() { this.pressed.clear(); this.gpEdge = {}; }
  gamepad() {
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = this.gpIndex !== null ? gps[this.gpIndex] : null;
    if (!gp) for (const g of gps) if (g) { gp = g; this.gpIndex = g.index; break; }
    if (!gp) return null;
    const dz = this.settings.deadzone, ax = gp.axes[0] || 0;
    const b = (i) => gp.buttons[i] ? gp.buttons[i].value : 0;
    const state = {
      steer: Math.abs(ax) < dz ? 0 : Math.sign(ax) * (Math.abs(ax) - dz) / (1 - dz),
      throttle: b(7), brake: b(6), handbrake: b(0) > 0.5 || b(1) > 0.5 ? 1 : 0, nitro: b(2) > 0.5,
    };
    const map = { shiftUp: 5, shiftDown: 4, camera: 3, pause: 9, reset: 8, lights: 13, map: 12, interact: 0 };
    this.gpEdge = this.gpEdge || {};
    for (const [a, i] of Object.entries(map)) { const v = b(i) > 0.5; if (v && !this.gpPrev[a]) this.gpEdge[a] = true; this.gpPrev[a] = v; }
    return state;
  }

  /** writes smoothed controls to vehicle.input */
  apply(v, dt, opts = {}) {
    this.gpEdge = this.gpEdge || {};
    const gp = this.gamepad();
    const inp = v.input;
    if (!this.enabled || this.typing) { inp.throttle = 0; inp.brake = opts.hold ? 1 : 0; inp.steer *= 0.9; inp.handbrake = 0; inp.nitro = false; return; }
    const speed = Math.abs(v.speedKmh);
    const kbSteer = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    let target, rate;
    const ts = this.touchSteer;
    if (ts !== null && ts !== undefined) { target = ts * (1 / (1 + speed / 150)); rate = 7; }
    else if (gp && Math.abs(gp.steer) > 0.01) { target = gp.steer * (1 / (1 + speed / 170)); rate = 8; }
    else {
      // keyboard: less lock at speed, faster centring
      const maxLock = 1 / (1 + speed / (95 * this.settings.steerSens));
      target = kbSteer * maxLock;
      rate = (kbSteer === 0 ? 5 : 2.6) * this.settings.steerSpeed * (Math.sign(target) !== Math.sign(this.steer) ? 1.6 : 1);
    }
    // counter-steer helper: when sliding, keyboard steering is allowed full lock in the slide direction
    if (!gp && ts == null && v.assists.steerAssist && Math.abs(v.slipDeg) > 8 && kbSteer !== 0 && Math.sign(kbSteer) === Math.sign(v.slipDeg) * -1) target = kbSteer;
    this.steer += Math.max(-rate * dt, Math.min(rate * dt, target - this.steer));
    const kT = this.held('throttle') ? 1 : 0, kB = this.held('brake') ? 1 : 0;
    const tT = gp ? Math.max(kT, gp.throttle) : kT, tB = gp ? Math.max(kB, gp.brake) : kB;
    this.throttle += Math.max(-dt * 6, Math.min(dt * 4, tT - this.throttle));
    this.brake += Math.max(-dt * 8, Math.min(dt * 6, tB - this.brake));
    inp.steer = this.steer; inp.throttle = this.throttle; inp.brake = this.brake;
    inp.handbrake = this.held('handbrake') || (gp && gp.handbrake) ? 1 : 0;
    inp.nitro = this.held('nitro') || !!(gp && gp.nitro);
    inp.clutch = this.held('clutch') ? 1 : 0;
    if (this.take('shiftUp')) v.shift(1);
    if (this.take('shiftDown')) v.shift(-1);
  }
}
