// In-game HUD (DOM + canvas): speedometer/tachometer, gear, boost, nitro, temps,
// assists, damage, minimap, race info, drift scoring, messages, prompts, toasts.
import { fmt } from '../race/raceManager.js';
import { WORLD_HALF } from '../world/layout.js';
import { Vector3 } from '../vendor/three.module.js';
const _fw = new Vector3();

const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };

export class HUD {
  constructor(root) {
    this.root = el('div', 'hud hidden', root);
    this.top = el('div', 'hud-top', this.root);
    this.raceBox = el('div', 'hud-race hidden', this.top);
    this.center = el('div', 'hud-center', this.root);
    this.big = el('div', 'hud-big', this.center);
    this.msgs = el('div', 'hud-msgs', this.center);
    this.drift = el('div', 'hud-drift hidden', this.root);
    this.info = el('div', 'hud-info', this.root);
    this.prompt = el('div', 'hud-prompt hidden', this.root);
    this.wrong = el('div', 'hud-wrong hidden', this.root, 'WRONG WAY');
    this.toasts = el('div', 'hud-toasts', this.root);
    this.lights = el('div', 'hud-lights hidden', this.root);
    for (let i = 0; i < 5; i++) el('span', '', this.lights);
    // gauges
    this.gauge = el('canvas', 'hud-gauge', this.root); this.gauge.width = this.gauge.height = 300;
    this.assist = el('div', 'hud-assist', this.root, '<span data-k="abs">ABS</span><span data-k="tcs">TCS</span><span data-k="esc">ESC</span><span data-k="lim">LIMIT</span>');
    this.dmg = el('canvas', 'hud-dmg', this.root); this.dmg.width = 70; this.dmg.height = 120;
    this.mini = el('canvas', 'hud-mini', this.root); this.mini.width = this.mini.height = 240;
    this.chat = el('div', 'hud-chat hidden', this.root);
    this.mapImg = null; this.t = 0;
  }
  show(v) { this.root.classList.toggle('hidden', !v); }
  setMap(canvas) { this.mapImg = canvas; }
  toast(text, kind = '') { const t = el('div', 'toast ' + kind, this.toasts, text); setTimeout(() => t.classList.add('out'), 3200); setTimeout(() => t.remove(), 3800); }
  setPrompt(text) { this.prompt.classList.toggle('hidden', !text); if (text && this.prompt.innerHTML !== text) this.prompt.innerHTML = text; }
  setChat(lines) { this.chat.classList.toggle('hidden', !lines.length); this.chat.innerHTML = lines.slice(-6).map(l => `<div><b>${esc(l.from)}</b> ${esc(l.text)}</div>`).join(''); }

  update(dt, s) {
    this.t += dt;
    const { veh, race, drift, info } = s;
    const tel = veh.telemetry();
    this.drawGauge(tel, veh, s.units || 'kmh');
    const a = this.assist.children;
    a[0].classList.toggle('on', veh.absActive > 0); a[1].classList.toggle('on', !!veh.tcsActive && veh.assists.tcs); a[2].classList.toggle('on', !!veh.escActive); a[3].classList.toggle('on', tel.limiter);
    for (const sp of a) sp.classList.toggle('off', sp.dataset.k !== 'lim' && !veh.assists[sp.dataset.k]);
    this.drawDamage(veh);
    this.drawMinimap(veh, s);
    // info corner
    if (info) this.info.innerHTML = info;
    // race block
    if (race) {
      this.raceBox.classList.remove('hidden');
      const p = race.player, n = race.racers.length;
      let h = '';
      if (race.type === 'drift' || race.type === 'tandem') h += `<div class="rb"><small>SCORE</small><b>${race.drift.total.toLocaleString()}</b></div>` + (race.ev.duration ? `<div class="rb"><small>TIME</small><b>${Math.ceil(race.timeLeft)}s</b></div>` : '') + `<div class="rb"><small>TARGET</small><b>${race.ev.target.map(t => (t / 1000) + 'k').join(' / ')}</b></div>`;
      else if (race.type === 'speedtrap') h += `<div class="rb"><small>CAMERAS</small><b>${race.cameras.map(c => c.speed === null ? '—' : Math.round(c.speed)).join(' · ')}</b></div><div class="rb"><small>TIME</small><b>${fmt(race.clock)}</b></div>`;
      else {
        if (n > 1) h += `<div class="rb pos"><small>POS</small><b>${p.pos}<i>/${n}</i></b></div>`;
        if (race.closed && race.type !== 'drag') h += `<div class="rb"><small>LAP</small><b>${Math.min(p.lap + 1, race.laps)}<i>/${race.laps}</i></b></div>`;
        h += `<div class="rb"><small>TIME</small><b>${fmt(race.state === 'grid' ? 0 : race.clock)}</b></div>`;
        if (race.closed && race.type !== 'drag') h += `<div class="rb"><small>BEST</small><b>${fmt(p.best)}</b></div>`;
        if (race.type !== 'drag' && race.cps.length) h += `<div class="rb"><small>CHECKPOINT</small><b>${Math.min(p.cp, race.cps.length)}<i>/${race.cps.length}</i></b></div>`;
        if (race.type === 'drag' && race.dragState) h += `<div class="rb"><small>DIST</small><b>${Math.max(0, Math.round(p.dist))} m</b></div>`;
      }
      this.raceBox.innerHTML = h;
      this.wrong.classList.toggle('hidden', !race.wrongWay);
      // start lights
      const showLights = race.state === 'grid' && race.type !== 'drag';
      this.lights.classList.toggle('hidden', !showLights && !(race.green && race.clock < 1));
      [...this.lights.children].forEach((d, k) => { d.className = race.green ? 'g' : k < race.lights * 5 / 3 ? 'r' : ''; });
      // messages
      const msg = race.messages[race.messages.length - 1];
      this.big.textContent = msg && (msg.kind === 'count' || msg.kind === 'go') ? msg.text : '';
      this.big.className = 'hud-big ' + (msg ? msg.kind : '');
      this.msgs.innerHTML = race.messages.filter(m => m.kind !== 'count' && m.kind !== 'go').slice(-2).map(m => `<div class="m ${m.kind}">${esc(m.text)}</div>`).join('');
    } else { this.raceBox.classList.add('hidden'); this.wrong.classList.add('hidden'); this.lights.classList.add('hidden'); this.big.textContent = ''; this.msgs.innerHTML = (s.messages || []).map(m => `<div class="m">${esc(m)}</div>`).join(''); }
    // drift panel
    const ds = drift;
    if (ds && (ds.active || ds.lastShow > 0 || (race && (race.type === 'drift' || race.type === 'tandem')))) {
      if (ds.events.length) { const e = ds.events[ds.events.length - 1]; ds.flash = e; ds.flashT = 1.6; ds.events.length = 0; }
      ds.flashT = Math.max(0, (ds.flashT || 0) - dt);
      this.drift.classList.remove('hidden');
      const fl = ds.flashT > 0 ? (ds.flash.type === 'bank' ? `<div class="bank">+${ds.flash.pts.toLocaleString()}</div>` : `<div class="fail">CRASH  -${ds.flash.lost.toLocaleString()}</div>`) : '';
      this.drift.innerHTML = (ds.active ? `<div class="live">${ds.live.toLocaleString()}</div><div class="mult">x${ds.mult.toFixed(1)}</div><div class="ang">${Math.round(ds.angle)}°${ds.zoneBonus ? ' <b>ZONE x2</b>' : ''}${ds.tandem ? ' <b>TANDEM</b>' : ''}</div>` : '') + fl;
      if (!ds.active && ds.flashT <= 0 && !(race && (race.type === 'drift' || race.type === 'tandem'))) this.drift.classList.add('hidden');
    } else this.drift.classList.add('hidden');
  }

  drawGauge(t, veh, units) {
    const c = this.gauge.getContext('2d'), W = 300, cx = 150, cy = 160, R = 120;
    c.clearRect(0, 0, W, W);
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, maxRpm = Math.ceil(t.redline / 1000 + 1) * 1000;
    const ang = r => a0 + (a1 - a0) * Math.min(1, r / maxRpm);
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(10,12,18,0.72)'; c.lineWidth = 34; c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
    c.strokeStyle = 'rgba(255,40,60,0.55)'; c.lineWidth = 10; c.beginPath(); c.arc(cx, cy, R + 8, ang(t.redline), a1); c.stroke();
    const shift = t.rpm > t.redline * 0.93;
    const grad = c.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, '#16d6ff'); grad.addColorStop(1, shift ? '#ff2d55' : '#7cf7ff');
    c.strokeStyle = grad; c.lineWidth = 12; c.beginPath(); c.arc(cx, cy, R, a0, ang(t.rpm)); c.stroke();
    c.fillStyle = '#9fb2c8'; c.font = 'bold 13px "Arial Narrow", Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let r = 0; r <= maxRpm; r += 1000) { const a = ang(r); c.fillText(String(r / 1000), cx + Math.cos(a) * (R - 26), cy + Math.sin(a) * (R - 26)); }
    // needle
    const na = ang(t.rpm); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx + Math.cos(na) * 40, cy + Math.sin(na) * 40); c.lineTo(cx + Math.cos(na) * (R + 4), cy + Math.sin(na) * (R + 4)); c.stroke();
    const spd = units === 'mph' ? t.speed * 0.6214 : t.speed;
    c.fillStyle = '#fff'; c.font = 'bold 64px "Arial Narrow", Arial'; c.fillText(String(Math.round(spd)), cx, cy + 4);
    c.font = 'bold 13px "Arial Narrow", Arial'; c.fillStyle = '#9fb2c8'; c.fillText(units === 'mph' ? 'MPH' : 'KM/H', cx, cy + 40);
    c.font = 'bold 34px "Arial Narrow", Arial'; c.fillStyle = shift ? '#ff2d55' : '#ffd400'; c.fillText(t.gear, cx, cy - 52);
    c.font = 'bold 11px "Arial Narrow", Arial'; c.fillStyle = '#9fb2c8'; c.fillText(veh.assists.autoGear ? 'AUTO' : 'MANUAL', cx, cy - 76);
    // boost arc (left) and nitro (right)
    if (t.hasTurbo) {
      const b = Math.max(0, t.boost) / Math.max(0.3, t.boostMax * 1.2);
      c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy + 58, 30, Math.PI * 0.85, Math.PI * 1.45); c.stroke();
      c.strokeStyle = '#ffb000'; c.beginPath(); c.arc(cx, cy + 58, 30, Math.PI * 0.85, Math.PI * 0.85 + Math.PI * 0.6 * Math.min(1, b)); c.stroke();
      c.fillStyle = '#ffb000'; c.font = 'bold 11px "Arial Narrow", Arial'; c.fillText(`${t.boost.toFixed(2)} bar`, cx - 42, cy + 86);
    }
    if (t.hasNitro) {
      c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy + 58, 30, Math.PI * 1.55, Math.PI * 2.15); c.stroke();
      c.strokeStyle = t.nitroOn ? '#9b5bff' : '#38a1ff'; c.beginPath(); c.arc(cx, cy + 58, 30, Math.PI * 2.15 - Math.PI * 0.6 * t.nitro, Math.PI * 2.15); c.stroke();
      c.fillStyle = '#38a1ff'; c.font = 'bold 11px "Arial Narrow", Arial'; c.fillText(`N₂O ${Math.round(t.nitro * 100)}%`, cx + 44, cy + 86);
      if (t.nitroTemp > 60) { c.fillStyle = '#ff6a3d'; c.fillText(`HOT ${Math.round(t.nitroTemp)}°`, cx + 44, cy + 100); }
    }
    // engine temp bar
    const tt = Math.max(0, Math.min(1, (t.temp - 60) / 70));
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(cx - 50, cy + 112, 100, 5);
    c.fillStyle = t.temp > 115 ? '#ff2d55' : t.temp > 105 ? '#ffb000' : '#3ddc84'; c.fillRect(cx - 50, cy + 112, 100 * tt, 5);
    c.fillStyle = '#9fb2c8'; c.font = 'bold 10px "Arial Narrow", Arial'; c.fillText(`ENGINE ${Math.round(t.temp)}°C  ${Math.round(t.hp)} hp`, cx, cy + 126);
  }

  drawDamage(veh) {
    const c = this.dmg.getContext('2d'), d = veh.damage, p = d.panels;
    c.clearRect(0, 0, 70, 120);
    const col = v => v < 0.05 ? 'rgba(255,255,255,0.18)' : `rgba(${255},${Math.round(220 - v * 200)},${Math.round(60 - v * 60)},${0.4 + v * 0.6})`;
    c.fillStyle = col(p.front); c.fillRect(15, 6, 40, 22);
    c.fillStyle = col(p.rear); c.fillRect(15, 92, 40, 22);
    c.fillStyle = col(p.left); c.fillRect(8, 30, 10, 60);
    c.fillStyle = col(p.right); c.fillRect(52, 30, 10, 60);
    c.fillStyle = col(1 - veh.eng.health); c.fillRect(22, 34, 26, 20);
    const tyres = [[4, 14], [58, 14], [4, 88], [58, 88]];
    tyres.forEach(([x, y], i) => { const w = Math.max(d.tyres[i], veh.wheels[i].wear); c.fillStyle = w > 0.5 ? '#ff2d55' : w > 0.2 ? '#ffb000' : 'rgba(255,255,255,0.35)'; c.fillRect(x, y, 8, 18); });
  }

  drawMinimap(veh, s) {
    const c = this.mini.getContext('2d'), S = 240, scale = s.mapZoom || 1.1; // px per metre
    c.save(); c.clearRect(0, 0, S, S);
    c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#0b1a24'; c.fillRect(0, 0, S, S);
    const f = veh.forward(_fw);
    const heading = Math.atan2(f.x, -f.z);
    c.translate(S / 2, S / 2); c.rotate(-heading);
    if (this.mapImg) {
      const k = this.mapImg.width / (WORLD_HALF * 2);
      const sx = (veh.pos.x + WORLD_HALF) * k, sz = (veh.pos.z + WORLD_HALF) * k, span = S / scale * k;
      c.drawImage(this.mapImg, sx - span, sz - span, span * 2, span * 2, -S, -S, S * 2, S * 2);
    }
    const P = (x, z) => [(x - veh.pos.x) * scale, (z - veh.pos.z) * scale];
    // race route & checkpoints
    if (s.race) {
      const r = s.race.route; c.strokeStyle = '#ffd400'; c.lineWidth = 3; c.beginPath();
      for (let i = 0; i < r.pts.length; i += 3) { const [x, y] = P(r.pts[i].x, r.pts[i].z); if (i) c.lineTo(x, y); else c.moveTo(x, y); }
      if (r.closed) c.closePath(); c.stroke();
      const cp = s.race.cps[s.race.player.cp];
      if (cp !== undefined) { const [x, y] = P(r.pts[cp].x, r.pts[cp].z); c.fillStyle = '#00e5ff'; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
      for (const rc of s.race.racers) if (!rc.isPlayer) { const [x, y] = P(rc.veh.pos.x, rc.veh.pos.z); c.fillStyle = '#ff2d55'; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); }
    }
    for (const m of s.markers || []) { const [x, y] = P(m.x, m.z); if (Math.hypot(x, y) > S / 2 + 10) continue; c.fillStyle = m.color || '#ffd400'; c.beginPath(); c.arc(x, y, m.r || 5, 0, 7); c.fill(); }
    for (const o of s.others || []) { const [x, y] = P(o.x, o.z); c.fillStyle = o.color || '#7cf7ff'; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); }
    c.restore();
    // player arrow
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(S / 2, S / 2 - 9); c.lineTo(S / 2 + 6, S / 2 + 7); c.lineTo(S / 2, S / 2 + 3); c.lineTo(S / 2 - 6, S / 2 + 7); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2; c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 12px "Arial Narrow", Arial'; c.textAlign = 'center';
    const nx = Math.sin(-heading) * (S / 2 - 14), ny = -Math.cos(-heading) * (S / 2 - 14); c.fillText('N', S / 2 + nx, S / 2 + ny + 4);
  }
}
export function esc(s) { return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
