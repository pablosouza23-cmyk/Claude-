// Founder reward: the very first player who presses Play receives a fully tuned
// Aurelion Vortex Hyper. The database decides who was first (claim_founder_reward in
// supabase/migrations/0004_founder.sql) and builds the car's configuration itself.
// Guests keep a one-time code; when they sign in with Google the code moves the car
// into their account (redeem_founder_code).
import { carById } from '../data/cars.js';
import { normaliseConfig } from '../data/parts.js';

const DEVICE_KEY = 'streetLegends.device';
const CODE_KEY = 'streetLegends.founder';
const uuid = () => (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const withTimeout = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res(null), ms))]);

export class Founder {
  constructor(app, storage = localStorage) {
    this.app = app; this.storage = storage; this.status = null;
    this.device = storage.getItem(DEVICE_KEY);
    if (!this.device) { this.device = uuid(); try { storage.setItem(DEVICE_KEY, this.device); } catch (e) { /* ignore */ } }
  }
  get cloud() { return this.app.cloud; }
  get available() { return !!(this.cloud && this.cloud.configured && this.cloud.sb); }
  get saved() { try { return JSON.parse(this.storage.getItem(CODE_KEY) || 'null'); } catch (e) { return null; } }
  set saved(v) { try { this.storage.setItem(CODE_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ } }

  async rpc(fn, args) {
    const { data, error } = await this.cloud.sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data;
  }
  /** is the reward still up for grabs? (cached; used by the menu banner) */
  async refresh() {
    if (!this.available) return null;
    try { this.status = await withTimeout(this.rpc('founder_status', {}), 5000) || this.status; } catch (e) { /* offline */ }
    return this.status;
  }

  /** Called when the player presses Play. Never blocks for more than a few seconds. */
  async claimOnPlay() {
    if (!this.available || (this.status && this.status.claimed && !this.status.mine && !this.saved)) return null;
    if (this.saved && this.saved.won && !this.cloud.signedIn) return null; // already ours on this device
    let r = null;
    try { r = await withTimeout(this.rpc('claim_founder_reward', { p_device: this.device }), 4000); } catch (e) { return null; }
    if (!r) return null;
    if (!r.ok) { this.status = { claimed: true, mine: false }; return r; }
    this.status = { claimed: true, mine: true };
    if (r.state) this.app.career.applyCloudState(r.state);
    else if (r.config) this.giveLocal(r.config);
    if (r.code) this.saved = { won: true, code: r.code };
    else this.saved = { won: true, redeemed: true };
    if (!r.again) this.celebrate();
    return r;
  }
  /** guest winner: put the car in the local (browser) garage */
  giveLocal(config) {
    const c = this.app.career, car = carById('hyper');
    if (c.cloud || !car) return;
    c.s.garage.hyper = { cfg: normaliseConfig(car, config), damage: 0, km: 0, bought: Date.now(), founder: true };
    c.s.current = 'hyper'; c.save(); c.emit('profile', {});
  }
  /** after a Google sign-in: a guest winner's code moves the car into the account */
  async redeemIfNeeded() {
    const s = this.saved;
    if (!this.available || !this.cloud.signedIn || !s || !s.code) return;
    try {
      const st = await this.rpc('redeem_founder_code', { p_code: s.code });
      this.app.career.applyCloudState(st);
      this.saved = { won: true, redeemed: true };
      this.status = { claimed: true, mine: true };
      this.app.hud.toast('🏆 Founder car added to your account', 'gold');
    } catch (e) {
      if (/already_claimed|bad_code/.test(e.message)) this.saved = { won: true, lost: true };
    }
  }
  celebrate() {
    const app = this.app; app.audio.cash && app.audio.cash();
    const d = document.createElement('div');
    d.className = 'founder-pop';
    d.innerHTML = `<div class="panel"><div class="crown">🏆</div><h2>YOU WERE THE FIRST!</h2><p class="pt">Você foi o primeiro a jogar!</p>
      <p>Your reward: <b>Aurelion Vortex Hyper</b> — <b>FULL TUNE</b><br>6.5L V12 · twin turbo at max boost · every engine part at Race level · race nitrous ·
      racing slicks · widebody · race suspension, sequential gearbox, carbon clutch, racing brakes · −10% weight.</p>
      <p class="mut">It is already in your garage and selected.${app.cloud && app.cloud.signedIn ? ' Saved to your account.' : ' Sign in with Google to keep it in your account on any device.'}</p>
      <button class="btn primary">DRIVE IT</button></div>`;
    document.body.appendChild(d);
    const close = () => d.remove();
    d.querySelector('button').onclick = close;
    setTimeout(close, 12000);
  }
  bannerHTML() {
    const s = this.status;
    if (!this.available || !s) return '';
    if (s.mine || (this.saved && this.saved.won)) return '<div class="founder panel">🏆 <b>FOUNDER</b> · You own the full-tune Aurelion Vortex Hyper</div>';
    if (!s.claimed) return '<div class="founder panel">🏆 <b>FOUNDER REWARD</b> · The first player to press <b>Play</b> wins a FULL-TUNE Aurelion Vortex Hyper. Still available!</div>';
    return '';
  }
}
