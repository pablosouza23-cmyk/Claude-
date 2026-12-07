// Cloud accounts and saves (Supabase Auth with Google + Postgres functions).
//
// * Sign-in: supabase.auth.signInWithOAuth({ provider: 'google' }) with PKCE; the session
//   is persisted by supabase-js and refreshed automatically, so returning players are
//   signed in again on load ("session recovery").
// * After sign-in, bootstrap_player() creates or loads the account; the returned state
//   becomes the career (see Career.useCloud). Every device sees the same progress.
// * Economy changes go through server functions via a persistent queue: each operation
//   carries a UUID (idempotency key) and is retried with exponential backoff while the
//   network is down, so it is applied exactly once. Rejected operations (not enough cash,
//   conflict with another device, ...) trigger a full resync from the server.
// * Non-economic progress (stats, records, daily progress, discovered regions, current car)
//   autosaves with optimistic concurrency: on a version conflict the server copy is merged
//   (all values only grow) and the save is retried.
// * Settings are stored in player_settings and applied on other devices after sign-in.
// Only the public anon key is used here. It is safe to ship: Row Level Security and the
// SECURITY DEFINER functions decide what a signed-in user may read or change.

const QUEUE_KEY = 'streetLegends.cloud.queue';
const uuid = () => (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const isLogicError = e => !!e && typeof e.code === 'string' && (/^[0-9A-Z]{5}$/.test(e.code) || e.code.startsWith('PGRST'));
const REASONS = {
  insufficient_funds: 'Not enough cash', locked: 'Not unlocked yet', already_owned: 'You already own this car', not_owned: 'You do not own this car',
  last_car: 'You need at least one car', conflict: 'Your garage changed on another device. It has been reloaded, please try again.',
  too_fast: 'Reward refused: claimed faster than the event can be completed', already_claimed: 'Already claimed', not_earned: 'Not earned yet',
  nothing_to_repair: 'Nothing to repair', bad_config: 'That configuration is not allowed', unknown_event: 'Unknown event',
};
export const reasonText = r => REASONS[(r || '').split(':')[0]] || r || 'Server error';

export class Cloud {
  /**
   * @param {object} o
   *  career   – Career instance
   *  config   – { supabaseUrl, supabaseAnonKey }
   *  createClient – supabase.createClient (injected so tests can provide their own)
   *  storage  – localStorage-like
   *  onChange – called when status/profile changes
   *  toast    – (text, kind) => void
   *  redirectTo – OAuth return URL
   */
  constructor(o) {
    this.o = o; this.career = o.career; this.storage = o.storage;
    this.status = 'disabled'; this.user = null; this.lastSync = null; this.error = '';
    this.queue = this.loadQueue(); this.running = false; this.backoff = 0; this.waiters = new Map();
    this.saveTimer = null; this.dirty = false; this.settingsTimer = null; this.ticks = null;
    this.configured = !!(o.config && o.config.supabaseUrl && o.config.supabaseAnonKey && o.createClient);
    if (!this.configured) { this.status = 'disabled'; return; }
    this.sb = o.createClient(o.config.supabaseUrl, o.config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storage: o.authStorage },
    });
    this.status = 'signed-out';
  }
  changed() { this.o.onChange && this.o.onChange(this); }
  toast(t, k) { this.o.toast && this.o.toast(t, k); }

  // ---------------- auth ----------------
  async init() {
    if (!this.configured) return;
    this.status = 'connecting'; this.changed();
    this.sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') this.onSignedOut();
      else if (session && (!this.user || this.user.id !== session.user.id)) this.onSession(session);
    });
    const { data, error } = await this.sb.auth.getSession();
    if (error) { this.error = error.message; }
    if (data && data.session) await this.onSession(data.session);
    else if (!this.user) { this.status = 'signed-out'; this.changed(); }
  }
  async signInWithGoogle() {
    if (!this.configured) { this.toast('Cloud accounts are not configured for this build', 'warn'); return; }
    const { error } = await this.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: this.o.redirectTo, queryParams: { prompt: 'select_account' } } });
    if (error) { this.error = error.message; this.toast('Google sign-in failed: ' + error.message, 'warn'); this.changed(); }
  }
  async signOut() {
    await this.whenIdle(4000).catch(() => {});
    await this.flushProgress().catch(() => {});
    if (this.sb) await this.sb.auth.signOut();
    this.onSignedOut();
  }
  async onSession(session) {
    if (this.bootstrapping) return; this.bootstrapping = true;
    this.user = session.user; this.status = 'connecting'; this.changed();
    try {
      const st = await this.call('bootstrap_player', {});
      this.career.useCloud(this, this.user.id, st);
      this.applyRemoteSettings(st.settings);
      this.status = 'online'; this.lastSync = Date.now(); this.error = '';
      this.toast(`Signed in as ${st.player.username}`, 'gold');
      this.startLoops(); this.pump();
      if (this.o.onSignedIn) Promise.resolve().then(() => this.o.onSignedIn(this)).catch(() => {});
    } catch (e) {
      // offline at start-up: use the cached copy of this account if there is one
      this.career.useCloud(this, this.user.id, null);
      this.status = 'offline'; this.error = e.message; this.retryBootstrap();
    } finally { this.bootstrapping = false; this.changed(); }
  }
  retryBootstrap() { clearTimeout(this.bootT); this.bootT = setTimeout(async () => { if (!this.user) return; try { const st = await this.call('bootstrap_player', {}); this.career.applyCloudState(st); this.status = 'online'; this.lastSync = Date.now(); this.startLoops(); this.pump(); this.changed(); } catch (e) { this.retryBootstrap(); } }, 5000); }
  onSignedOut() {
    if (!this.user) return;
    this.user = null; this.stopLoops(); this.status = this.configured ? 'signed-out' : 'disabled';
    this.career.useGuest(); this.changed();
  }
  get signedIn() { return !!this.user; }
  get profile() {
    if (!this.user) return null;
    const s = this.career.s, m = this.user.user_metadata || {};
    return { id: this.user.id, publicId: s.playerId, username: s.name, avatar: s.avatar || m.avatar_url || null, email: this.user.email || s.email, provider: (this.user.app_metadata && this.user.app_metadata.provider) || 'google', created: s.created, level: s.level };
  }

  // ---------------- RPC + operation queue ----------------
  async call(fn, args) {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) { const e = new Error(error.message); e.code = error.code; e.logic = isLogicError(error); throw e; }
    return data;
  }
  loadQueue() { try { return JSON.parse((this.storage && this.storage.getItem(QUEUE_KEY)) || '[]'); } catch (e) { return []; } }
  saveQueue() { try { this.storage && this.storage.setItem(QUEUE_KEY, JSON.stringify(this.queue.filter(q => q.uid === (this.user && this.user.id)))); } catch (e) { /* ignore */ } }
  /**
   * Queue a server operation. Resolves { ok, state } when applied, { ok:false, reason } when
   * the server refuses it, or { ok:true, queued:true } if it could not reach the server
   * within `wait` ms (it keeps retrying in the background and survives reloads).
   */
  op(fn, args, { noOpId = false, fireAndForget = false, wait = this.o.opWait ?? 6000 } = {}) {
    if (!this.user) return Promise.resolve({ ok: false, reason: 'signed_out' });
    const item = { id: uuid(), uid: this.user.id, fn, args: noOpId ? args : { p_op: null, ...args }, t: Date.now() };
    if (!noOpId) item.args.p_op = item.id;
    this.queue.push(item); this.saveQueue();
    const p = new Promise(res => {
      this.waiters.set(item.id, res);
      if (!fireAndForget) setTimeout(() => { if (this.waiters.has(item.id)) { this.waiters.delete(item.id); res({ ok: true, queued: true }); } }, wait);
      else { this.waiters.delete(item.id); res({ ok: true, queued: true }); }
    });
    this.pump();
    return p;
  }
  async pump() {
    if (this.running || !this.user || !this.queue.length || this.status === 'connecting') return;
    this.running = true;
    try {
      while (this.queue.length && this.user) {
        const item = this.queue[0];
        if (item.uid !== this.user.id) { this.queue.shift(); continue; }
        let result;
        try {
          const data = await this.call(item.fn, item.args);
          this.backoff = 0; this.status = 'online'; this.lastSync = Date.now();
          if (data && data.player) this.career.applyCloudState(data);
          result = { ok: true, state: data };
        } catch (e) {
          if (!e.logic) { // network / server unavailable: keep it and retry later
            this.status = 'offline'; this.error = e.message; this.changed();
            this.backoff = Math.min(30000, this.backoff ? this.backoff * 2 : 1000);
            clearTimeout(this.retryT); this.retryT = setTimeout(() => this.pump(), this.backoff);
            break;
          }
          result = { ok: false, reason: e.message };
          if (!/^already_claimed|^not_earned/.test(e.message)) this.toast(reasonText(e.message), 'warn');
          await this.resync();
        }
        this.queue.shift(); this.saveQueue();
        const w = this.waiters.get(item.id); if (w) { this.waiters.delete(item.id); w(result); }
        this.changed();
      }
    } finally { this.running = false; }
  }
  /** resolves once every queued operation has been sent (or the timeout passes) */
  async whenIdle(timeout = 10000) {
    const t0 = Date.now();
    while ((this.running || this.queue.some(q => this.user && q.uid === this.user.id)) && Date.now() - t0 < timeout) {
      if (!this.running) this.pump();
      await new Promise(r => setTimeout(r, 50));
    }
  }
  async resync() { try { const st = await this.call('get_state', {}); this.career.applyCloudState(st); this.lastSync = Date.now(); } catch (e) { /* next sync */ } }

  // ---------------- progress autosave ----------------
  progressChanged() { if (!this.user) return; this.dirty = true; clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.flushProgress().catch(() => {}), 4000); }
  async flushProgress(attempt = 0) {
    if (!this.user || !this.dirty) return;
    clearTimeout(this.saveTimer);
    this.dirty = false;
    try {
      const r = await this.call('save_progress', { p_doc: this.career.progressDoc(), p_expected_version: this.career.progressVersion || 1 });
      if (r.conflict) {
        // another device saved first: merge its copy (stats and records only grow) and save again
        this.career.applyCloudState({ ...(await this.call('get_state', {})) });
        this.dirty = true;
        if (attempt < 3) return this.flushProgress(attempt + 1);
      } else { this.career.progressVersion = r.version; this.lastSync = Date.now(); this.status = 'online'; }
    } catch (e) {
      this.dirty = true;
      if (e.logic) throw e;
      this.status = 'offline'; this.error = e.message;
      clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.flushProgress().catch(() => {}), 10000);
    }
    this.changed();
  }

  // ---------------- settings ----------------
  applyRemoteSettings(remote) {
    const app = this.o.app; if (!app) return;
    if (remote && Object.keys(remote).length) { app.applyCloudSettings(remote); }
    else this.saveSettings(app.settings);
  }
  saveSettings(settings) {
    if (!this.user) return;
    clearTimeout(this.settingsTimer);
    this.settingsTimer = setTimeout(async () => {
      const { error } = await this.sb.from('player_settings').upsert({ player_id: this.user.id, settings, updated_at: new Date().toISOString() });
      if (error && !isLogicError(error)) this.saveSettings(settings); // retry later when offline
    }, 1500);
  }
  async rename(name) {
    name = String(name || '').trim().slice(0, 20);
    if (name.length < 2 || /[<>"\\]/.test(name)) return { ok: false, reason: 'Name must be 2–20 characters' };
    const { error } = await this.sb.from('players').update({ username: name }).eq('id', this.user.id);
    if (error) return { ok: false, reason: error.message };
    this.career.s.name = name; this.career.save(); this.changed(); return { ok: true };
  }

  // ---------------- background loops ----------------
  startLoops() {
    this.stopLoops();
    this.ticks = setInterval(() => {
      if (!this.user) return;
      const c = this.career;
      if (c.activityXP > 0) { const n = Math.round(c.activityXP); c.activityXP = 0; this.op('add_activity_xp', { p_xp: n }, { fireAndForget: true }); }
      c.reportDrive();
      if (this.dirty) this.flushProgress().catch(() => {});
      if (this.queue.length) this.pump();
    }, 20000);
    if (typeof addEventListener === 'function' && !this.onlineHooked) {
      this.onlineHooked = true;
      addEventListener('online', () => { this.backoff = 0; this.pump(); this.flushProgress().catch(() => {}); });
      addEventListener('pagehide', () => { if (this.dirty) this.flushProgress().catch(() => {}); });
    }
  }
  stopLoops() { clearInterval(this.ticks); this.ticks = null; clearTimeout(this.saveTimer); clearTimeout(this.retryT); }
}

/** Browser bootstrap: loads supabase-js (vendored UMD) only when the build is configured. */
export async function createBrowserCloud(app) {
  const config = (typeof window !== 'undefined' && window.SL_CONFIG) || {};
  let createClient = null;
  if (config.supabaseUrl && config.supabaseAnonKey) {
    await new Promise((res) => { const s = document.createElement('script'); s.src = 'js/vendor/supabase.js'; s.onload = res; s.onerror = res; document.head.appendChild(s); });
    createClient = window.supabase && window.supabase.createClient;
  }
  const cloud = new Cloud({
    app, career: app.career, config, createClient, storage: localStorage,
    redirectTo: location.origin + location.pathname,
    toast: (t, k) => app.hud && app.hud.toast(t, k),
    onChange: () => app.ui && app.ui.onCloudChange && app.ui.onCloudChange(),
    onSignedIn: () => app.founder && app.founder.redeemIfNeeded().then(() => app.founder.refresh()).then(() => app.ui && app.ui.onCloudChange()),
  });
  cloud.o.app = app;
  return cloud;
}
