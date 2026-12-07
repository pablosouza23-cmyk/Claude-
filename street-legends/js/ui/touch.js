// On-screen controls for phones and tablets: analog steering pad (left thumb),
// throttle / brake pedals, nitro and handbrake (right thumb), plus small buttons for
// pause, camera, reset, map, look-back, lights and the context action (garage, events...).
// Buttons press the same actions as the keyboard (through Input), so every game
// system works unchanged; steering is analog through Input.touchSteer.

export const isTouchDevice = () => typeof window !== 'undefined' && (
  (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);

const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };

export class TouchControls {
  constructor(app) {
    this.app = app; this.input = app.input;
    this.root = el('div', 'touch hidden', document.body);
    // steering pad
    this.pad = el('div', 'tc-pad', this.root, '<span class="l">◀</span><span class="r">▶</span>');
    this.knob = el('div', 'tc-knob', this.pad);
    // pedals and right-hand buttons
    const right = el('div', 'tc-right', this.root);
    this.btn(right, 'tc-nitro', 'N₂O', 'nitro');
    this.btn(right, 'tc-hand', 'DRIFT', 'handbrake');
    this.btn(right, 'tc-brake', 'BRAKE', 'brake');
    this.btn(right, 'tc-gas', 'GAS', 'throttle');
    // gear buttons (only with manual gearbox)
    this.gears = el('div', 'tc-gears', this.root);
    this.btn(this.gears, '', '▲', 'shiftUp'); this.btn(this.gears, '', '▼', 'shiftDown');
    // top row
    const top = el('div', 'tc-top', this.root);
    this.btn(top, '', '⏸', 'pause', 'Pause');
    this.btn(top, '', '🎥', 'camera', 'Camera');
    this.btn(top, '', '↺', 'reset', 'Reset car');
    this.btn(top, '', '🗺', 'map', 'Map');
    this.btn(top, '', '👀', 'lookBack', 'Look back');
    this.btn(top, '', '💡', 'lights', 'Lights');
    this.btn(top, '', '📯', 'horn', 'Horn');
    const fs = el('button', 'tc-b', top, '⛶'); fs.title = 'Full screen';
    fs.addEventListener('pointerdown', e => { e.preventDefault(); app.toggleFullscreen(); });
    this.action = this.btn(this.root, 'tc-action hidden', 'GO', 'interact');
    this.setupPad();
  }
  code(action) { return (this.input.bind[action] || [])[0]; }
  btn(parent, cls, label, action, title) {
    const b = el('button', 'tc-b ' + cls, parent, label);
    if (title) b.title = title;
    const ids = new Set();
    const down = e => {
      e.preventDefault(); ids.add(e.pointerId); b.classList.add('on');
      try { b.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const c = this.code(action); if (!c) return;
      if (!this.input.keys.has(c)) this.input.pressed.add(c);
      this.input.keys.add(c);
      if (navigator.vibrate && (action === 'nitro' || action === 'handbrake')) navigator.vibrate(12);
    };
    const up = e => {
      ids.delete(e.pointerId); if (ids.size) return;
      b.classList.remove('on'); const c = this.code(action); if (c) this.input.keys.delete(c);
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', e => e.preventDefault());
    return b;
  }
  setupPad() {
    let id = null, x0 = 0;
    const w = () => Math.max(50, this.pad.clientWidth * 0.36);
    const set = (v) => {
      this.input.touchSteer = v;
      this.knob.style.transform = `translate(calc(-50% + ${v === null ? 0 : v * w()}px), -50%)`;
      this.pad.classList.toggle('on', v !== null);
    };
    this.pad.addEventListener('pointerdown', e => {
      e.preventDefault(); if (id !== null) return;
      id = e.pointerId; try { this.pad.setPointerCapture(id); } catch (err) { /* ignore */ }
      // the pad centre is the neutral point; touching off-centre steers straight away
      const r = this.pad.getBoundingClientRect(); x0 = r.left + r.width / 2;
      set(Math.max(-1, Math.min(1, (e.clientX - x0) / w())));
    });
    this.pad.addEventListener('pointermove', e => { if (e.pointerId !== id) return; set(Math.max(-1, Math.min(1, (e.clientX - x0) / w()))); });
    const end = e => { if (e.pointerId !== id) return; id = null; set(null); };
    this.pad.addEventListener('pointerup', end); this.pad.addEventListener('pointercancel', end); this.pad.addEventListener('lostpointercapture', end);
  }
  show(on) {
    this.root.classList.toggle('hidden', !on);
    if (!on) { this.input.touchSteer = null; for (const b of this.root.querySelectorAll('.on')) b.classList.remove('on'); this.input.keys.clear(); }
  }
  /** called every frame while driving */
  update(state) {
    this.gears.classList.toggle('hidden', !!(state.autoGear));
    const hasAction = !!state.prompt;
    this.action.classList.toggle('hidden', !hasAction);
  }
}
