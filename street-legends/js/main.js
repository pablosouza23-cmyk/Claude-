// Street Legends – app bootstrap, render loop and state machine (menu / drive / garage).
import * as THREE from './vendor/three.module.js';
import { World } from './world/world.js';
import { WorldView } from './world/worldView.js';
import { setMaxAnisotropy } from './world/textures.js';
import { Environment } from './render/environment.js';
import { Post } from './render/post.js';
import { FX } from './fx/fx.js';
import { AudioEngine } from './audio/audio.js';
import { Input, DEFAULT_KEYS } from './game/input.js';
import { CameraRig } from './game/cameras.js';
import { Career } from './game/career.js';
import { Session } from './game/session.js';
import { Garage } from './game/garage.js';
import { HUD } from './ui/hud.js';
import { UI } from './ui/screens.js';
import { Net } from './net/net.js';
import { createBrowserCloud } from './cloud/cloud.js';
import { preloadVehicleAssets } from './car/assetCar.js';
import { CarModel } from './car/carModel.js';
import { TouchControls, isTouchDevice } from './ui/touch.js';
import { Founder } from './game/founder.js';

const SETTINGS_KEY = 'streetLegends.settings.v1';
export const DEFAULT_SETTINGS = {
  quality: 'high', shadows: true, bloom: true, motionBlur: true, fov: 62, camSens: 1, units: 'kmh', pixelRatio: 1,
  assists: { abs: true, tcs: true, esc: true, autoGear: true, steerAssist: true, countersteer: 0.6, steerSens: 1 },
  damage: 'full', traffic: 10, dayCycle: true, timeOfDay: 16.5, weather: 'dynamic',
  volume: { master: 0.8, engine: 0.8, sfx: 0.8, ambience: 0.6 }, keys: null, server: '',
};

class App {
  constructor() {
    this.state = 'loading';
    this.defaultSettings = DEFAULT_SETTINGS;
    this.settings = this.loadSettings();
    this.career = new Career();
    this.input = new Input();
    if (this.settings.keys) Object.assign(this.input.bind, this.settings.keys);
    this.audio = new AudioEngine();
    this.audio.vol = { ...this.settings.volume };
  }
  loadSettings() {
    try { const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); if (s) return { ...DEFAULT_SETTINGS, ...s, assists: { ...DEFAULT_SETTINGS.assists, ...(s.assists || {}) }, volume: { ...DEFAULT_SETTINGS.volume, ...(s.volume || {}) } }; } catch (e) { /* ignore */ }
    const d = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    // phones and tablets: lighter defaults (the player can raise them in Settings)
    if (isTouchDevice()) Object.assign(d, { quality: 'medium', shadows: false, motionBlur: false, traffic: 6 });
    return d;
  }
  saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
    if (this.cloud && this.cloud.signedIn) this.cloud.saveSettings(this.settings);
  }
  /** settings stored in the account (another device) replace the local ones */
  applyCloudSettings(remote) {
    const d = DEFAULT_SETTINGS;
    this.settings = { ...d, ...remote, assists: { ...d.assists, ...(remote.assists || {}) }, volume: { ...d.volume, ...(remote.volume || {}) } };
    if (this.settings.keys) Object.assign(this.input.bind, this.settings.keys);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
    this.applySettings();
  }
  assistSettings() { const a = this.settings.assists; return { abs: a.abs, tcs: a.tcs, esc: a.esc, autoGear: a.autoGear, steerAssist: a.steerAssist, countersteer: a.countersteer, steerSens: a.steerSens }; }

  async boot() {
    const step = async (pct, text, fn) => { document.getElementById('loadbar').style.width = pct + '%'; document.getElementById('loadtext').textContent = text; await new Promise(r => setTimeout(r, 30)); return fn(); };
    const r = this.renderer = await step(5, 'Starting renderer…', () => {
      const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.8;
      r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
      setMaxAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));
      document.getElementById('game').appendChild(r.domElement);
      return r;
    });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.12, 30000);
    this.world = await step(15, 'Generating terrain, roads and city…', () => new World());
    this.worldView = await step(45, 'Building city, harbour, circuit and forests…', () => new WorldView(this.world, this.scene));
    this.env = await step(70, 'Sky, weather and lighting…', () => new Environment(r, this.scene));
    // rigged 3D vehicle assets (if one fails to load, that car falls back to its procedural model)
    this.assetStatus = await step(78, 'Loading vehicle models…', () => preloadVehicleAssets(undefined, () => {}));
    this.fx = new FX(this.scene);
    this.post = new Post(r, this.scene, this.camera);
    this.rig = new CameraRig(this.camera);
    this.hud = new HUD(document.getElementById('ui'));
    this.hud.setMap(await step(85, 'Drawing the map…', () => this.worldView.mapCanvas(1024)));
    this.garage = new Garage(this);
    this.net = new Net(this);
    this.ui = new UI(this);
    // accounts / cloud saves (only active when the build has Supabase configured)
    this.cloud = await step(92, 'Connecting account…', () => createBrowserCloud(this));
    this.founder = new Founder(this);
    this.touch = isTouchDevice() ? new TouchControls(this) : null;
    if (this.touch) {
      document.body.classList.add('touchdev');
      // phones: every tap re-enters full screen (like F11) until the player leaves the game
      addEventListener('pointerup', () => { if (this.state !== 'loading' && !this.noAutoFs) this.enterFullscreen(); }, { passive: true });
    }
    this.applySettings();
    addEventListener('resize', () => this.resize()); this.resize();
    this.career.on((type, data) => this.onCareer(type, data));
    await step(100, 'Ready', () => null);
    document.getElementById('loading').classList.add('done');
    this.state = 'menu'; this.ui.showMenu();
    this.last = performance.now();
    window.__app = this; // exposed for automated tests
    r.setAnimationLoop(t => this.frame(t));
    this.cloud.init().catch(e => console.warn('cloud init', e)).finally(() => this.founder.refresh().then(() => this.ui.onCloudChange()));
  }

  // ---------- full screen (phones: hides the browser bars, locks landscape) ----------
  enterFullscreen() {
    const d = document, de = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) return;
    const req = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!req) return;
    try {
      const p = req.call(de, { navigationUI: 'hide' });
      if (p && p.then) p.then(() => this.lockLandscape()).catch(() => {});
      else this.lockLandscape();
    } catch (e) { /* not allowed here */ }
  }
  lockLandscape() { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (e) { /* ignore */ } }
  toggleFullscreen() {
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); this.noAutoFs = true; }
    else { this.noAutoFs = false; this.enterFullscreen(); }
  }

  applySettings() {
    const s = this.settings, r = this.renderer;
    const pr = Math.min(window.devicePixelRatio || 1, s.quality === 'low' ? 0.75 : s.quality === 'medium' ? 1 : 1.5) * s.pixelRatio;
    r.setPixelRatio(pr);
    r.shadowMap.enabled = s.shadows && s.quality !== 'low';
    this.env.sun.castShadow = r.shadowMap.enabled;
    this.env.sun.shadow.mapSize.set(s.quality === 'high' ? 2048 : 1024, s.quality === 'high' ? 2048 : 1024);
    if (this.env.sun.shadow.map) { this.env.sun.shadow.map.dispose(); this.env.sun.shadow.map = null; }
    this.post.bloom.enabled = s.bloom; this.post.motionBlur = s.motionBlur;
    this.fx.quality = s.quality === 'low' ? 0.4 : s.quality === 'medium' ? 0.7 : 1;
    this.rig.baseFov = s.fov; this.rig.sens = s.camSens;
    this.env.cycle = s.dayCycle; this.env.dynamicWeather = s.weather === 'dynamic';
    if (s.weather !== 'dynamic') this.env.setWeather(s.weather);
    for (const k of Object.keys(s.volume)) this.audio.setVolume(k, s.volume[k]);
    this.input.settings.steerSens = s.assists.steerSens;
    if (this.session && this.session.player) { Object.assign(this.session.player.veh.assists, this.assistSettings()); this.session.player.veh.mechDamage = s.damage === 'full'; this.session.player.veh.damageEnabled = s.damage !== 'off'; this.session.traffic.count = s.traffic; }
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h); this.post.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.garage) this.garage.resize(w, h);
  }

  onCareer(type, data) {
    if (type === 'level') { this.hud.toast(`LEVEL UP! Level ${data.level}`, 'gold'); this.audio.cash(); }
    else if (type === 'achievement') { this.hud.toast(`🏆 ${data.name} (+$${data.reward.toLocaleString()})`, 'gold'); this.audio.cash(); }
    else if (type === 'daily') { this.hud.toast(`Daily done: ${data.text} (+$${data.reward.toLocaleString()})`, 'gold'); this.audio.cash(); }
  }

  // ---------- state changes ----------
  startDrive(at, opts = {}) {
    this.audio.init();
    this.garage.hide();
    if (!this.session) this.session = new Session(this);
    this.testDrive = !!opts.testCfg;
    this.session.spawnPlayer(at, opts.testCfg || null);
    this.session.player.veh.mechDamage = this.settings.damage === 'full';
    if (!this.envInit) { this.env.setTime(this.settings.timeOfDay); this.env.setWeather(this.settings.weather === 'dynamic' ? 'clear' : this.settings.weather, true); this.envInit = true; }
    this.state = 'drive'; this.paused = false;
    this.hud.show(true); this.ui.hideAll();
    if (this.touch) this.touch.show(true);
    document.body.classList.add('driving');
    this.post.setCamera(this.camera);
  }
  openGarage(tab) {
    this.audio.init();
    if (this.session) { this.session.endRace(true); if (!this.testDrive && this.session.player) { this.career.s.garage[this.career.s.current].damage = this.session.player.veh.damage.body; this.career.save(); this.career.reportDrive(); } }
    this.testDrive = false;
    this.state = 'garage'; this.paused = false;
    this.hud.show(false); if (this.touch) this.touch.show(false); document.body.classList.remove('driving'); this.audio.stopAll(); if (this.session) { this.session.player && (this.session.player.voice = null); }
    this.garage.show(tab);
  }
  toMenu() {
    if (this.session) { this.session.dispose(); this.session = null; }
    this.audio.stopAll(); this.garage.hide(); this.hud.show(false); if (this.touch) this.touch.show(false); document.body.classList.remove('driving');
    this.state = 'menu'; this.paused = false; this.ui.showMenu();
  }
  pause(on) {
    if (this.state !== 'drive') return;
    this.paused = on; if (this.touch) this.touch.root.classList.toggle('paused', on);
    if (on) { this.ui.showPause(); this.audio.stopAll(); if (this.session.player) this.session.player.voice = null; }
    else { this.ui.hideAll(); this.session.player.voice = this.audio.createVoice(this.session.player.veh.spec); if (this.session.race) for (const rc of this.session.race.racers) if (!rc.isPlayer) rc.veh.voice = this.audio.createVoice(rc.veh.spec, { spatial: true }); }
  }

  frame(t) {
    const raw = Math.max(0.001, (t - this.last) / 1000); this.last = t;
    const dt = Math.min(0.05, raw); // long frames run in slow motion rather than tunnelling through walls
    this.fps = this.fps ? this.fps * 0.9 + (1 / raw) * 0.1 : 60;
    try {
      CarModel.viewer = this.state === 'drive' ? this.camera.position : null;
      if (this.state === 'drive') this.frameDrive(dt);
      else if (this.state === 'garage') { this.garage.update(dt); this.garage.render(); }
      else if (this.state === 'menu') this.frameMenu(dt);
    } catch (e) { console.error(e); this.ui && this.ui.error(e); }
    this.input.endFrame();
  }
  frameMenu(dt) {
    // slow cinematic orbit over the city as the menu background
    this.menuT = (this.menuT || 0) + dt * 0.03;
    const a = this.menuT, cx = Math.cos(a) * 520, cz = Math.sin(a) * 520;
    this.camera.position.set(cx, 120 + Math.sin(a * 2) * 25, cz); this.camera.lookAt(0, 30, 0);
    if (this.camera.fov !== 55) { this.camera.fov = 55; this.camera.updateProjectionMatrix(); }
    this.env.update(dt, this.camera.position.clone().setY(0), this.camera.position, null);
    this.worldView.setNight(this.env.night); this.worldView.setWet(this.env.wet);
    this.worldView.update(dt, this.env.time, this.camera.position, this.env.night);
    this.post.setParams({}); this.post.render(dt);
  }
  frameDrive(dt) {
    const s = this.session, input = this.input;
    if (input.take('pause')) { this.pause(!this.paused); }
    if (input.take('map')) { const mapOpen = this.ui.cur && this.ui.cur.classList.contains('mapview'); if (!this.paused || mapOpen) this.ui.toggleMap(); }
    if (input.take('chat') && this.net.room) this.ui.openChat();
    if (input.take('hood')) { const m = s.player.model; m.hoodTarget = m.hoodTarget ? 0 : 1; }
    if (!this.paused) s.update(dt);
    const pv = s.player.veh;
    if (this.touch) this.touch.update({ autoGear: pv.assists.autoGear, prompt: !this.hud.prompt.classList.contains('hidden') });
    this.rig.update(this.paused ? 0 : dt, pv, s.player.model, { world: this.world });
    this.env.update(this.paused ? 0 : dt, pv.pos, this.camera.position, pv.vel);
    this.worldView.setNight(this.env.night); this.worldView.setWet(this.env.wet);
    this.worldView.update(dt, this.env.time, this.camera.position, this.env.night);
    if (!this.paused) this.fx.update(dt);
    // headlights automatically on at night
    if (this.env.night > 0.5 && !s.autoLights) { s.autoLights = true; s.lightsOn = true; s.player.model.setLights(true); }
    if (this.env.night < 0.3 && s.autoLights) { s.autoLights = false; s.lightsOn = false; s.player.model.setLights(false); }
    if (!this.headlight) {
      this.headlight = new THREE.SpotLight(0xfff2dd, 0, 90, 0.5, 0.45, 1.4); this.headlight.castShadow = false;
      this.scene.add(this.headlight, this.headlight.target);
    }
    const f = pv.forward(new THREE.Vector3());
    this.headlight.intensity = s.lightsOn && !pv.damage.frontLights ? 220 : 0;
    this.headlight.position.copy(pv.pos).addScaledVector(f, pv.spec.dims.len * 0.45).add(new THREE.Vector3(0, 0.3, 0));
    this.headlight.target.position.copy(pv.pos).addScaledVector(f, 30).add(new THREE.Vector3(0, -2, 0));
    this.audio.listener(this.camera);
    const race = s.race;
    this.hud.update(dt, {
      veh: pv, race, drift: race ? race.drift : s.drift, units: this.settings.units,
      info: race ? '' : s.infoHTML(),
      markers: race ? [] : s.markers.map(m => ({ x: m.x, z: m.z, color: m.color })).concat((this.worldView.gasStations || []).map(g => ({ x: g.x, z: g.z, color: '#3ddc84', r: 4 }))).concat(s.garageMarker ? [{ x: s.garageMarker.x, z: s.garageMarker.z, color: '#ff2d55', r: 6 }] : []),
      others: [...s.remote.values()].map(r => ({ x: r.pos.x, z: r.pos.z, color: '#7cf7ff' })),
    });
    this.net.update(dt);
    this.post.setParams({ speed: Math.abs(pv.speedKmh), nitro: pv.eng.nitroActive ? 1 : 0, damage: Math.max(0, 0.6 - pv.eng.health) * 0.6, wet: this.env.cur.rain });
    this.post.render(dt);
  }
}

const app = new App();
app.boot().catch(e => {
  console.error(e);
  const t = document.getElementById('loadtext'); if (t) t.textContent = 'Failed to start: ' + e.message + ' (WebGL 2 is required)';
});
export { DEFAULT_KEYS };
