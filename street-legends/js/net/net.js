// Multiplayer client: rooms, presence/friends, chat, remote cars (interpolated),
// server-validated online races, leaderboards, WebRTC voice (opt-in, mic permission).
import * as THREE from '../vendor/three.module.js';
import { CarModel } from '../car/carModel.js';
import { carById } from '../data/cars.js';
import { computeSpec, normaliseConfig } from '../data/parts.js';
import { eventById } from '../race/events.js';

class RemoteCar {
  constructor(session, info) {
    this.session = session; this.id = info.id; this.name = info.name; this.buf = []; this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion();
    this.setCar(info.car, info.cfg);
    // name tag
    const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, 256, 48); g.fillStyle = '#7cf7ff'; g.font = 'bold 26px Arial'; g.textAlign = 'center'; g.fillText(String(info.name).slice(0, 16), 128, 33);
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    this.tag.scale.set(3, 0.56, 1); session.scene.add(this.tag);
  }
  setCar(carId, cfg) {
    const def = carById(carId) || carById('hatch88');
    if (this.model) this.session.removeModel(this.model);
    const c = normaliseConfig(def, cfg || {});
    this.spec = computeSpec(def, c);
    this.model = this.session.addModel(def, c, this.spec); this.carId = carId;
    this.fake = { wheels: [0, 1, 2, 3].map(i => ({ travel: this.spec.susp.travel, comp: this.spec.susp.travel * 0.5, hardpoint: new THREE.Vector3(i % 2 ? this.spec.track / 2 : -this.spec.track / 2, -(this.spec.cgHeight - this.spec.tyreRadius) + this.spec.susp.travel * 0.5, i < 2 ? -this.spec.wheelbase / 2 : this.spec.wheelbase / 2), steer: 0, angle: 0, camber: 0, left: i % 2 === 0 })), input: { steer: 0, brake: 0, handbrake: 0 }, gear: 1, damage: { rearLights: false, frontLights: false, tyres: [0, 0, 0, 0] }, spec: this.spec, telemetry: () => ({ speed: 0, rpm: 0, redline: 1, gear: '1', boost: 0, hasTurbo: false }) };
  }
  push(s, t) { this.buf.push({ t, p: new THREE.Vector3(...s.p), q: new THREE.Quaternion(...s.q), v: s.v, steer: s.steer || 0, brake: s.brake || 0, lights: s.lights }); if (this.buf.length > 20) this.buf.shift(); }
  update(dt) {
    const now = performance.now() - 120; // interpolation delay
    let a = null, b = null;
    for (let i = 0; i < this.buf.length - 1; i++) if (this.buf[i].t <= now && this.buf[i + 1].t >= now) { a = this.buf[i]; b = this.buf[i + 1]; break; }
    if (!a && this.buf.length) { const last = this.buf[this.buf.length - 1]; a = b = last; }
    if (!a) return;
    const k = a === b ? 0 : (now - a.t) / Math.max(1, b.t - a.t);
    this.pos.lerpVectors(a.p, b.p, k); this.quat.slerpQuaternions(a.q, b.q, k);
    const speed = Math.hypot(...(b.v || [0, 0, 0]));
    for (const w of this.fake.wheels) { w.angle += speed / this.spec.tyreRadius * dt; w.steer = w.hardpoint.z < 0 ? b.steer * 0.5 : 0; }
    this.fake.input.brake = b.brake; this.model.setLights(!!b.lights);
    this.model.group.position.copy(this.pos); this.model.group.quaternion.copy(this.quat);
    this.model.update(this.fake, dt, 'chase');
    this.tag.position.copy(this.pos).add(new THREE.Vector3(0, 2.2, 0));
  }
  dispose() { this.session.removeModel(this.model); this.session.scene.remove(this.tag); }
}

export class Net {
  constructor(app) {
    this.app = app; this.ws = null; this.connected = false; this.id = null; this.rooms = []; this.room = null;
    this.chatLog = []; this.rankings = []; this.onlineIds = new Set(); this.status = 'Offline'; this.onChange = null;
    this.sendT = 0; this.boards = new Map(); this.timeOffset = 0; this.voice = null; this.pending = new Map(); this.reqId = 0;
  }
  defaultUrl() { const cfg = (typeof window !== 'undefined' && window.SL_CONFIG) || {}; if (cfg.multiplayerUrl) return cfg.multiplayerUrl; return location.protocol.startsWith('http') && location.host ? (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws' : 'ws://localhost:8080/ws'; }
  changed() { this.onChange && this.onChange(); }
  connect(url) {
    this.disconnect();
    url = url || this.defaultUrl();
    this.status = 'Connecting to ' + url + '…'; this.changed();
    let ws;
    try { ws = new WebSocket(url); } catch (e) { this.status = 'Invalid server address'; this.changed(); return; }
    this.ws = ws;
    ws.onopen = () => { this.connected = true; this.status = 'Connected'; const c = this.app.career; this.send({ t: 'hello', name: c.s.name, playerId: c.s.playerId, publicId: c.mode === 'cloud' ? c.s.playerId : null, car: c.s.current, cfg: c.cfg, friends: (c.s.friends || []).map(f => f.id) }); this.send({ t: 'listRooms' }); this.send({ t: 'rankings' }); this.changed(); };
    ws.onclose = () => { this.connected = false; this.status = 'Disconnected'; this.room = null; this.clearRemotes(); this.changed(); };
    ws.onerror = () => { this.status = 'Could not reach the server (is server/server.js running?)'; this.changed(); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } this.handle(m); };
  }
  disconnect() { if (this.ws) { this.ws.onclose = null; this.ws.close(); } this.ws = null; this.connected = false; this.room = null; this.clearRemotes(); this.disableVoice(); this.status = 'Offline'; this.changed(); }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  request(m) { return new Promise((res, rej) => { if (!this.connected) return rej(new Error('offline')); const id = ++this.reqId; this.pending.set(id, res); this.send({ ...m, rid: id }); setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); rej(new Error('timeout')); } }, 4000); }); }
  serverNow() { return Date.now() + this.timeOffset; }

  handle(m) {
    if (m.rid && this.pending.has(m.rid)) { this.pending.get(m.rid)(m); this.pending.delete(m.rid); }
    switch (m.t) {
      case 'welcome': this.id = m.id; this.timeOffset = m.now - Date.now(); break;
      case 'rooms': this.rooms = m.rooms; break;
      case 'room': this.room = m.room; this.syncRemotes(); break;
      case 'left': this.room = null; this.clearRemotes(); break;
      case 'chat': this.chatLog.push({ from: m.from, text: m.text }); if (this.chatLog.length > 80) this.chatLog.shift(); this.app.hud && this.app.hud.setChat(this.chatLog.slice(-6)); break;
      case 'state': this.onState(m); break;
      case 'presence': this.onlineIds = new Set(m.online); break;
      case 'rankings': this.rankings = m.list; break;
      case 'board': this.boards.set(m.eventId, m.list); break;
      case 'raceStart': this.onRaceStart(m); break;
      case 'raceResult': this.onRaceResult(m); break;
      case 'rtc': this.voice && this.voice.signal(m.from, m.data); break;
      case 'error': this.app.hud && this.app.hud.toast(m.message, 'warn'); this.status = m.message; break;
    }
    this.changed();
  }

  // ---- rooms ----
  need() { if (this.connected) return true; this.status = 'Not connected: start the server and press Connect first'; this.app.hud && this.app.hud.toast(this.status, 'warn'); this.changed(); return false; }
  createRoom(priv) { if (!this.need()) return; this.send({ t: 'createRoom', private: !!priv, name: `${this.app.career.s.name}'s room` }); }
  joinRoom(id, code) { if (!this.need()) return; this.send({ t: 'joinRoom', id, code }); }
  leaveRoom() { this.send({ t: 'leaveRoom' }); }
  toggleReady() { const me = this.room && this.room.players.find(p => p.id === this.id); this.send({ t: 'ready', ready: !(me && me.ready) }); }
  setEvent(eventId) { this.send({ t: 'setEvent', eventId }); }
  startRace() { if (!this.need()) return; this.send({ t: 'startRace' }); }
  chat(text) { if (!this.need()) return; this.send({ t: 'chat', text }); }
  addFriend(id) { const c = this.app.career.s; c.friends = c.friends || []; if (!c.friends.some(f => f.id === id) && id !== c.playerId) { c.friends.push({ id }); this.app.career.save(); } this.send({ t: 'friends', ids: c.friends.map(f => f.id) }); }
  submitScore(eventId, value, lowerBetter, car) { this.send({ t: 'score', eventId, value, lowerBetter, car, name: this.app.career.s.name }); }
  async leaderboard(eventId) { if (!this.connected) return null; const r = await this.request({ t: 'board', eventId }); return r.list; }

  // ---- remote cars ----
  syncRemotes() {
    const s = this.app.session; if (!s || !this.room) return;
    const ids = new Set(this.room.players.map(p => p.id));
    for (const [id, rc] of s.remote) if (!ids.has(id)) { rc.dispose(); s.remote.delete(id); }
    for (const p of this.room.players) {
      if (p.id === this.id || s.remote.has(p.id)) { if (s.remote.has(p.id) && s.remote.get(p.id).carId !== p.car) s.remote.get(p.id).setCar(p.car, p.cfg); continue; }
      s.remote.set(p.id, new RemoteCar(s, p));
    }
  }
  clearRemotes() { const s = this.app.session; if (!s) return; for (const rc of s.remote.values()) rc.dispose(); s.remote.clear(); }
  onState(m) {
    const s = this.app.session; if (!s) return;
    if (!s.remote.has(m.id) && this.room) this.syncRemotes();
    const rc = s.remote.get(m.id); if (rc) rc.push(m.s, performance.now());
  }
  update(dt) {
    if (!this.connected || !this.room || !this.app.session) return;
    if (this.app.session.remote.size !== this.room.players.length - 1) this.syncRemotes();
    this.sendT += dt;
    if (this.sendT > 1 / 15) {
      this.sendT = 0;
      const v = this.app.session.player.veh;
      this.send({ t: 'state', s: { p: [+v.pos.x.toFixed(2), +v.pos.y.toFixed(2), +v.pos.z.toFixed(2)], q: [v.quat.x, v.quat.y, v.quat.z, v.quat.w].map(x => +x.toFixed(4)), v: [v.vel.x, v.vel.y, v.vel.z].map(x => +x.toFixed(2)), steer: +v.input.steer.toFixed(2), brake: v.input.brake > 0.1 ? 1 : 0, lights: this.app.session.lightsOn ? 1 : 0 } });
    }
    // online race: report checkpoint progress to the server (it validates and decides the result)
    const race = this.app.session.race;
    if (race && race.online) {
      const p = race.player;
      if (p.cp !== race.sentCp || p.lap !== race.sentLap || (p.finished && !race.sentFinish)) {
        race.sentCp = p.cp; race.sentLap = p.lap;
        if (p.finished) race.sentFinish = true;
        this.send({ t: 'progress', cp: p.cp, lap: p.lap, finished: p.finished, pos: [v3(p.veh.pos)], speed: Math.abs(p.veh.speedKmh) });
      }
    }
  }
  onRaceStart(m) {
    const ev = eventById(m.eventId); if (!ev) return;
    const app = this.app;
    if (app.state !== 'drive') app.startDrive();
    app.ui.hideAll(); app.paused = false;
    const s = app.session;
    // online race: no AI opponents, other players are shown as interpolated cars
    // drag strips run as a straight sprint online (shared countdown instead of the staging tree)
    s.startEvent({ ...ev, type: ev.type === 'drag' ? 'sprint' : ev.type, opponents: 0, online: true });
    const race = s.race; race.online = true; race.onlineSlot = m.slot;
    // grid slot assigned by the server so players do not overlap
    const slot = race.route.gridSlot(m.slot, race.startIdx);
    race.player.veh.place(slot.x, slot.y + race.player.veh.spec.cgHeight + 0.15, slot.z, slot.heading);
    race.countdown = Math.max(1, (m.startAt - this.serverNow()) / 1000);
    race.onFinish = res => { app.hud.toast('Finished! Waiting for the server result…'); race.localRes = res; };
  }
  onRaceResult(m) {
    const s = this.app.session, c = this.app.career;
    c.stat('onlineRaces', 1);
    const me = m.results.find(r => r.id === this.id);
    const ev = eventById(m.eventId);
    const res = { event: ev, type: ev.type, rows: m.results.map(r => ({ name: r.name, time: r.time ?? 9999, isPlayer: r.id === this.id, car: r.carName || '' })), place: me ? me.place : m.results.length, win: me && me.place === 1, cash: me ? me.cash : 0, xp: me ? me.xp : 0, rep: me ? me.rep : 0, online: true };
    c.claimOnline(res, me && me.claim).then(r => { if (!r.ok && r.reason !== 'unsigned') this.app.hud.toast('Online reward refused: ' + r.reason, 'warn'); });
    if (res.win) c.stat('wins', 1);
    if (s && s.race) s.race.state = 'finished';
    this.app.ui.showResults(res);
  }

  // ---- voice (WebRTC mesh, opt-in) ----
  async enableVoice() {
    if (this.voice) return;
    if (!this.room) { this.app.hud.toast('Join a room first', 'warn'); return; }
    this.voice = new Voice(this); await this.voice.start(); this.changed();
  }
  disableVoice() { if (this.voice) { this.voice.stop(); this.voice = null; this.changed(); } }
}
const v3 = v => [+v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1)];

class Voice {
  constructor(net) { this.net = net; this.peers = new Map(); this.status = 'requesting microphone…'; }
  async start() {
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }); }
    catch (e) { this.status = 'microphone permission denied'; this.net.changed(); return; }
    this.status = 'mic on'; this.net.send({ t: 'voiceJoin' });
    for (const p of this.net.room.players) if (p.id !== this.net.id && p.voice) this.call(p.id);
  }
  peer(id) {
    if (this.peers.has(id)) return this.peers.get(id);
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    if (this.stream) for (const t of this.stream.getTracks()) pc.addTrack(t, this.stream);
    pc.onicecandidate = e => { if (e.candidate) this.net.send({ t: 'rtc', to: id, data: { ice: e.candidate } }); };
    pc.ontrack = e => { const a = new Audio(); a.srcObject = e.streams[0]; a.play().catch(() => {}); this.peers.get(id).audio = a; };
    const o = { pc, audio: null }; this.peers.set(id, o); return o;
  }
  async call(id) { const { pc } = this.peer(id); const offer = await pc.createOffer(); await pc.setLocalDescription(offer); this.net.send({ t: 'rtc', to: id, data: { sdp: pc.localDescription } }); }
  async signal(from, data) {
    if (!this.stream) return;
    const { pc } = this.peer(from);
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') { const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); this.net.send({ t: 'rtc', to: from, data: { sdp: pc.localDescription } }); }
    } else if (data.ice) { try { await pc.addIceCandidate(data.ice); } catch (e) { /* ignore late candidates */ } }
  }
  stop() { for (const p of this.peers.values()) { p.pc.close(); if (p.audio) p.audio.srcObject = null; } this.peers.clear(); if (this.stream) for (const t of this.stream.getTracks()) t.stop(); this.net.send({ t: 'voiceLeave' }); }
}
