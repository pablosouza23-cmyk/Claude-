// Menus and overlays: main menu, events, results, pause, settings, profile,
// world map (fast travel), multiplayer lobby, chat, about/licences.
import { EVENTS, EVENT_TYPES, eventById } from '../race/events.js';
import { fmt } from '../race/raceManager.js';
import { ACHIEVEMENTS, LEVEL_XP } from '../game/career.js';
import { carById } from '../data/cars.js';
import { WORLD_HALF } from '../world/layout.js';
import { DEFAULT_KEYS } from '../game/input.js';
import { esc } from './hud.js';

const h = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };

export class UI {
  constructor(app) { this.app = app; this.root = document.getElementById('ui'); this.cur = null; }
  hideAll() { if (this.cur) { this.cur.remove(); this.cur = null; } }
  mount(el) { this.hideAll(); this.cur = el; this.root.appendChild(el); el.addEventListener('click', e => { if (e.target.closest('.btn,.card,.opt')) this.app.audio.click(); }); return el; }
  error(e) { this.app.hud.toast('Error: ' + (e.message || e), 'warn'); }

  // ---------- main menu ----------
  showMenu() {
    const c = this.app.career.s, car = carById(c.current);
    const el = this.mount(h(`<div class="screen menu">
      <div>
        <div class="logo">STREET <span>LEGENDS</span></div><div class="sub">ULTIMATE DRIVING</div>
        <div id="founder">${this.app.founder ? this.app.founder.bannerHTML() : ''}</div>
        <div class="items">
          <button class="btn primary" data-a="drive">▶ PLAY · Free Roam</button>
          <button class="btn" data-a="events">🏁 Career Events</button>
          <button class="btn" data-a="garage">🔧 Garage & Tuning</button>
          <button class="btn" data-a="dealer">🚗 Dealership</button>
          <button class="btn" data-a="mp">🌐 Multiplayer</button>
          <button class="btn" data-a="profile">🏆 Profile & Challenges</button>
          <button class="btn" data-a="settings">⚙ Settings</button>
          <button class="btn" data-a="about">ℹ About & Licences</button>
        </div>
      </div>
      <div class="profile panel acct" id="acct">${this.accountChip()}</div>
      <div class="foot">W/S throttle & brake · A/D steer · Space handbrake · Shift nitro · E/Q gears · C camera · R reset · F interact · M map · Esc pause</div>
    </div>`));
    el.onclick = e => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      this.app.audio.init();
      if (this.accountAction(a)) return;
      if (a === 'drive') {
        if (this.starting) return; this.starting = true;
        const btn = e.target.closest('[data-a]'); btn.disabled = true; btn.textContent = '▶ Starting…';
        const f = this.app.founder ? this.app.founder.claimOnPlay().catch(() => null) : Promise.resolve();
        f.finally(() => { this.starting = false; if (this.app.state === 'menu') this.app.startDrive(); });
      }
      else if (a === 'events') this.showEvents();
      else if (a === 'garage') this.app.openGarage();
      else if (a === 'dealer') this.app.openGarage('dealer');
      else if (a === 'mp') this.showMultiplayer();
      else if (a === 'profile') this.showProfile();
      else if (a === 'settings') this.showSettings(() => this.showMenu());
      else if (a === 'about') this.showAbout();
    };
  }

  // ---------- account (Google via Supabase) ----------
  cloudStatusText() {
    const cl = this.app.cloud; if (!cl) return '';
    const ago = cl.lastSync ? Math.max(0, Math.round((Date.now() - cl.lastSync) / 1000)) : null;
    const pending = cl.queue.filter(q => cl.user && q.uid === cl.user.id).length + (cl.dirty ? 1 : 0);
    if (cl.status === 'online') return `<span class="sync ok">☁ Synced${ago !== null ? ` ${ago < 60 ? ago + ' s' : Math.round(ago / 60) + ' min'} ago` : ''}${pending ? ` · ${pending} pending` : ''}</span>`;
    if (cl.status === 'offline') return `<span class="sync warn">☁ Offline: ${pending} change${pending === 1 ? '' : 's'} will sync automatically</span>`;
    if (cl.status === 'connecting') return '<span class="sync">☁ Connecting…</span>';
    return '';
  }
  googleButton(label = 'Sign in with Google') {
    return `<button class="gbtn" data-a="signin"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg><span>${label}</span></button>`;
  }
  avatar(url, name, size = 44) {
    return url ? `<img class="avatar" src="${esc(url)}" referrerpolicy="no-referrer" width="${size}" height="${size}" alt="">`
      : `<span class="avatar ph" style="width:${size}px;height:${size}px;font-size:${size * 0.45}px">${esc((name || '?')[0].toUpperCase())}</span>`;
  }
  accountChip() {
    const c = this.app.career.s, car = carById(c.current), cl = this.app.cloud;
    const head = `<div class="cash">$${c.cash.toLocaleString()}</div>`;
    if (cl && cl.signedIn) {
      return `<div class="row" style="justify-content:flex-end">${this.avatar(c.avatar, c.name)}<div style="text-align:right">${head}<div><b>${esc(c.name)}</b> · Level ${c.level} · Rep ${c.rep}</div></div></div>
        <div class="mut" style="font-size:12px">${esc(car.name)} · ID ${esc(c.playerId)}</div>${this.cloudStatusText()}
        <div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn sm" data-a="profile">Account</button><button class="btn sm" data-a="signout">Sign out</button></div>`;
    }
    const guest = `${head}<div>${esc(c.name)} · Level ${c.level} · Rep ${c.rep} <span class="tag">GUEST</span></div><div class="mut" style="font-size:12px">${esc(car.name)}</div>`;
    if (cl && cl.configured) return `${guest}<div style="margin-top:8px">${this.googleButton()}</div><div class="mut" style="font-size:11.5px;margin-top:4px">Save your progress online and continue on any device.${cl.status === 'connecting' ? ' Connecting…' : ''}</div>`;
    return `${guest}<div class="mut" style="font-size:11.5px;margin-top:6px;max-width:250px">Online accounts are not configured for this build. Progress is saved in this browser.</div>`;
  }
  accountAction(a) {
    const cl = this.app.cloud;
    if (!cl) return false;
    if (a === 'signin') { cl.signInWithGoogle(); return true; }
    if (a === 'signout') { if (confirm('Sign out? Your progress stays saved in your account.')) cl.signOut().then(() => this.showMenu()); return true; }
    if (a === 'syncnow') { cl.dirty = true; cl.pump(); cl.flushProgress().catch(() => {}); cl.resync().then(() => this.onCloudChange()); return true; }
    if (a === 'rename') {
      const v = document.getElementById('acctname').value;
      cl.rename(v).then(r => { this.app.hud.toast(r.ok ? 'Name updated' : r.reason, r.ok ? 'gold' : 'warn'); this.onCloudChange(); });
      return true;
    }
    if (a === 'copyid') { if (navigator.clipboard) navigator.clipboard.writeText(this.app.career.s.playerId); this.app.hud.toast('Player ID copied'); return true; }
    return false;
  }
  accountHTML() {
    const cl = this.app.cloud;
    if (!cl || !cl.signedIn) {
      return `<div class="acctbox"><div><h3 style="margin:0">Guest profile</h3><div class="mut">Progress is saved only in this browser.</div></div>
        ${cl && cl.configured ? `<div>${this.googleButton('Sign in with Google to save online')}</div>` : '<div class="mut">Online accounts are not configured for this build.</div>'}</div>`;
    }
    const p = cl.profile, tx = this.app.career.transactions || [];
    const kind = { start: 'Starting cash', buy_car: 'Bought car', sell_car: 'Sold car', upgrade: 'Workshop', repair: 'Repair', service: 'Fuel station', event_reward: 'Event reward', championship: 'Championship', achievement: 'Achievement', daily: 'Daily challenge', level_up: 'Level up', founder: 'Founder reward', online_race: 'Online race', activity_xp: 'Driving XP' };
    const rows = tx.slice(0, 12).map(t => {
      const what = (kind[t.kind] || t.kind) + (t.detail && t.detail.car ? ' · ' + ((carById(t.detail.car) || {}).name || t.detail.car) : '') + (t.detail && t.detail.event ? ' · ' + ((eventById(t.detail.event) || {}).name || '') : '');
      const amt = Number(t.amount);
      return `<div><span>${esc(what)} <span class="mut">${new Date(t.created_at).toLocaleString()}</span></span><span class="${amt >= 0 ? 'up' : 'down'}">${amt >= 0 ? '+' : '-'}$${Math.abs(amt).toLocaleString()}${Number(t.xp) ? ` · +${t.xp} XP` : ''}</span></div>`;
    }).join('');
    return `<div class="acctbox">
      <div class="row" style="gap:16px">${this.avatar(p.avatar, p.username, 72)}
        <div class="col" style="gap:4px">
          <div class="row"><input class="txt" id="acctname" maxlength="20" value="${esc(p.username)}" style="width:200px"><button class="btn sm" data-a="rename">Save name</button></div>
          <div class="mut">Player ID <b style="color:var(--txt)">${esc(p.publicId)}</b> <button class="btn sm" data-a="copyid">Copy</button></div>
          <div class="mut">${esc(p.email || '')} · Signed in with ${p.provider === 'google' ? 'Google' : esc(p.provider)} · Member since ${new Date(p.created).toLocaleDateString()}</div>
          <div>${this.cloudStatusText()}</div>
        </div></div>
      <div class="col" style="align-items:flex-end"><button class="btn sm" data-a="syncnow">Sync now</button><button class="btn sm" data-a="signout">Sign out</button></div>
    </div>
    <h3>Recent transactions</h3>
    <div class="plist txlist">${rows || '<div class="mut">No transactions yet.</div>'}</div>`;
  }
  onCloudChange() {
    if (!this.cur) return;
    const chip = this.cur.querySelector('#acct'); if (chip) chip.innerHTML = this.accountChip();
    const fb = this.cur.querySelector('#founder'); if (fb && this.app.founder) fb.innerHTML = this.app.founder.bannerHTML();
    const box = this.cur.querySelector('#acctsection'); if (box && !box.contains(document.activeElement)) box.innerHTML = this.accountHTML();
  }


  // ---------- events ----------
  showEvents(back) {
    const c = this.app.career;
    const types = ['all', ...new Set(EVENTS.map(e => e.type))];
    let filter = 'all', sel = null;
    const el = this.mount(h(`<div class="screen dim"><div class="panel wide">
      <div class="head"><div class="title">Career <b>Events</b></div><div class="row"><span class="mut">Level ${c.s.level} · $${c.s.cash.toLocaleString()}</span><button class="btn" data-a="back">Back</button></div></div>
      <div class="tabs">${types.map(t => `<button class="btn ${t === 'all' ? 'on' : ''}" data-f="${t}">${t === 'all' ? 'All' : EVENT_TYPES[t]}</button>`).join('')}</div>
      <div class="body"><div class="grid" id="evgrid"></div></div>
      <div class="row" style="justify-content:space-between;margin-top:10px"><div id="evinfo" class="mut">Select an event.</div><button class="btn primary" data-a="start" disabled>Start Event</button></div>
    </div></div>`));
    const draw = () => {
      el.querySelector('#evgrid').innerHTML = EVENTS.filter(e => filter === 'all' || e.type === filter).map(e => {
        const done = c.s.eventsDone[e.id], best = c.s.records.events[e.id], locked = c.s.level < e.level;
        const bestTxt = best === undefined ? '' : (e.type === 'drift' || e.type === 'tandem' || e.type === 'speedtrap') ? `Best ${Math.round(best).toLocaleString()}` : `Best ${fmt(best)}`;
        return `<div class="card ${sel === e.id ? 'sel' : ''} ${locked ? 'locked' : ''}" data-e="${e.id}">
          ${done ? `<span class="done" style="color:${done === 1 ? '#ffd400' : '#cfd8e3'}">${done === 1 ? '★ WON' : 'P' + done}</span>` : ''}
          <div class="meta">${EVENT_TYPES[e.type]}${e.laps > 1 ? ` · ${e.laps} laps` : ''}${e.opponents ? ` · ${e.opponents} rivals` : ''}</div>
          <h3>${esc(e.name)}</h3><div class="meta">${esc(e.desc)}</div>
          <div class="price">$${e.reward[0].toLocaleString()} <span class="mut" style="font-size:12px">· ${e.xp} XP</span></div>
          <div class="meta">${locked ? '🔒 Level ' + e.level : bestTxt}</div></div>`;
      }).join('');
    };
    draw();
    el.onclick = async e => {
      const f = e.target.closest('[data-f]'); if (f) { filter = f.dataset.f; el.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('on', b === f)); draw(); return; }
      const card = e.target.closest('[data-e]');
      if (card) {
        sel = card.dataset.e; draw(); const ev = eventById(sel), locked = c.s.level < ev.level;
        el.querySelector('[data-a=start]').disabled = locked;
        const board = await this.app.net.leaderboard(ev.id).catch(() => null);
        const local = c.s.records.events[ev.id];
        el.querySelector('#evinfo').innerHTML = `<b>${esc(ev.name)}</b> — rewards $${ev.reward.map(r => r.toLocaleString()).join(' / ')}` + (ev.target ? ` · targets ${ev.target.map(t => ev.type === 'timeattack' ? fmt(t) : t.toLocaleString()).join(' / ')}` : '') +
          `<br>Your best: ${local === undefined ? '—' : (ev.type === 'drift' || ev.type === 'tandem' || ev.type === 'speedtrap' ? Math.round(local).toLocaleString() : fmt(local))}` +
          (board && board.length ? ` · Online #1: ${esc(board[0].name)} ${ev.type === 'drift' || ev.type === 'tandem' || ev.type === 'speedtrap' ? Math.round(board[0].value).toLocaleString() : fmt(board[0].value)}` : (this.app.net.connected ? ' · no online times yet' : ' · online leaderboard needs the multiplayer server'));
        return;
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'back') { if (back) back(); else if (this.app.state === 'drive') this.showPause(); else this.showMenu(); }
      if (a === 'start' && sel) { const ev = eventById(sel); if (this.app.state !== 'drive') this.app.startDrive(); else { this.app.paused = false; this.hideAll(); } this.app.session.startEvent(ev); }
    };
  }

  showResults(res) {
    if (this.app.state !== 'drive') return;
    const ev = res.event, c = this.app.career.s;
    const placeTxt = res.medal !== undefined ? (res.medal || 'No medal') : (res.place === 1 ? '1st' : res.place === 2 ? '2nd' : res.place === 3 ? '3rd' : res.place + 'th');
    let body = '';
    if (res.rows) body += `<table>${res.rows.map((r, k) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${k + 1}</td><td>${esc(r.name)}</td><td class="mut">${esc(r.car || '')}</td><td style="text-align:right">${r.time > 900 ? (res.foul && r.isPlayer ? 'FOUL' : 'DNF') : fmt(r.time)}</td><td class="mut" style="text-align:right">${r.best ? 'best ' + fmt(r.best) : ''}</td></tr>`).join('')}</table>`;
    if (res.type === 'drag') body += `<div class="stats"><span>Elapsed time <b>${fmt(res.et)}</b></span><span>Trap speed <b>${Math.round(res.trap || 0)} km/h</b></span><span>Reaction <b>${res.reaction !== null && res.reaction !== undefined ? res.reaction.toFixed(3) + ' s' : '—'}</b></span><span>Start <b>${res.foul ? 'RED LIGHT' : 'clean'}</b></span></div>`;
    if (res.score !== undefined) body += `<div class="stats"><span>Score <b>${res.score.toLocaleString()}</b></span><span>Targets <b>${ev.target.map(t => t.toLocaleString()).join(' / ')}</b></span>${res.best ? `<span>Best combo <b>${res.best.toLocaleString()}</b></span>` : ''}${res.cameras ? `<span>Cameras <b>${res.cameras.join(' · ')}</b></span>` : ''}</div>`;
    if (res.type === 'timeattack') body += `<div class="stats"><span>Best lap <b>${fmt(res.bestLap)}</b></span><span>Targets <b>${ev.target.map(fmt).join(' / ')}</b></span><span>Total <b>${fmt(res.time)}</b></span></div>`;
    if (res.champ) body += `<h4>Championship — round ${res.champ.round}/${res.champ.total}</h4><table>${res.champ.standings.map(([n, p], k) => `<tr class="${n === c.name ? 'me' : ''}"><td>${k + 1}</td><td>${esc(n)}</td><td style="text-align:right">${p} pts</td></tr>`).join('')}</table>`;
    const champDone = res.champ && res.champ.done, champWin = champDone && res.champ.standings[0][0] === c.name;
    if (champDone) {
      const ce = eventById('c_legends'), place = res.champ.standings.findIndex(([n]) => n === c.name) + 1;
      const prize = ce.reward[place - 1] || 0;
      if (!res.champPaid) { res.champPaid = true; this.app.career.claimChampionship(ce, place, prize, ce.xp * (champWin ? 1 : 0.5)).then(r => { if (!r.ok) this.app.hud.toast('Championship prize refused: ' + r.reason, 'warn'); }); }
      body += `<h3>${champWin ? '🏆 CHAMPION!' : 'Championship finished: P' + place}${prize ? ` — prize $${prize.toLocaleString()}` : ''}</h3>`;
    }
    const el = this.mount(h(`<div class="screen dim"><div class="panel results">
      <div class="mut">${EVENT_TYPES[res.type]} · ${esc(ev.name)}</div>
      <div class="place" style="color:${res.win ? '#ffd400' : '#fff'}">${placeTxt}</div>
      ${body}
      <div class="rewards"><div>Cash<b>$${res.cash.toLocaleString()}</b></div><div>XP<b>+${res.xp}</b></div><div>Reputation<b>+${res.rep}</b></div>${res.pb ? '<div>Record<b style="color:#3ddc84">NEW PB</b></div>' : ''}${res.cleanBonus ? '<div>Clean race<b>+10%</b></div>' : ''}</div>
      <div class="mut" style="font-size:12px">Level ${c.level} · ${c.xp.toLocaleString()} / ${LEVEL_XP(c.level).toLocaleString()} XP</div>
      <div class="row" style="justify-content:flex-end;margin-top:14px">
        ${res.champ && !res.champ.done ? '<button class="btn primary" data-a="next">Next Round</button>' : ''}
        <button class="btn" data-a="retry">Retry</button><button class="btn" data-a="garage">Garage</button><button class="btn ${res.champ && !res.champ.done ? '' : 'primary'}" data-a="free">Continue</button>
      </div></div></div>`));
    el.onclick = e => {
      const a = e.target.closest('[data-a]')?.dataset.a; const s = this.app.session;
      if (a === 'next') { this.hideAll(); s.nextChampionshipRound(); }
      if (a === 'retry') { this.hideAll(); if (res.champ) { s.champ = null; s.startEvent(ev); } else s.restartEvent(); }
      if (a === 'free') { this.hideAll(); s.endRace(); s.champ = null; }
      if (a === 'garage') { s.endRace(); this.app.openGarage(); }
    };
  }

  // ---------- pause ----------
  showPause() {
    const s = this.app.session, inRace = !!(s && s.race), env = this.app.env;
    const el = this.mount(h(`<div class="screen dim"><div class="panel" style="margin:auto;padding:24px 28px;width:420px">
      <div class="title">Paused</div>
      <div class="col">
        <button class="btn primary" data-a="resume">Resume</button>
        ${inRace ? '<button class="btn" data-a="restart">Restart Event</button><button class="btn" data-a="leave">Leave Event</button>' : '<button class="btn" data-a="events">Career Events</button>'}
        <button class="btn" data-a="garage">Garage & Tuning</button>
        <button class="btn" data-a="settings">Settings</button>
        <button class="btn" data-a="menu">Main Menu</button>
      </div>
      ${inRace ? '' : `<div class="set" style="grid-template-columns:1fr;margin-top:14px">
        <label>Time of day <input type="range" min="0" max="24" step="0.25" value="${env.time.toFixed(2)}" data-k="time"></label>
        <label>Weather <select data-k="weather">${['dynamic', 'clear', 'cloudy', 'rain', 'storm', 'fog'].map(w => `<option ${this.app.settings.weather === w ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
      </div>`}
    </div></div>`));
    el.oninput = e => {
      const k = e.target.dataset.k;
      if (k === 'time') { env.setTime(+e.target.value); this.app.settings.timeOfDay = +e.target.value; }
      if (k === 'weather') { this.app.settings.weather = e.target.value; env.dynamicWeather = e.target.value === 'dynamic'; if (e.target.value !== 'dynamic') env.setWeather(e.target.value, true); this.app.saveSettings(); }
    };
    el.onclick = e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'resume') this.app.pause(false);
      if (a === 'restart') { this.app.pause(false); s.restartEvent(); }
      if (a === 'leave') { this.app.pause(false); s.endRace(); s.champ = null; }
      if (a === 'events') this.showEvents(() => this.showPause());
      if (a === 'garage') this.app.openGarage();
      if (a === 'settings') this.showSettings(() => this.showPause());
      if (a === 'menu') this.app.toMenu();
    };
  }

  // ---------- settings ----------
  showSettings(back) {
    const S = this.app.settings, A = S.assists, V = S.volume, input = this.app.input;
    const sel = (k, opts, cur) => `<select data-k="${k}">${opts.map(o => `<option value="${o[0]}" ${String(cur) === String(o[0]) ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`;
    const chk = (k, v) => `<input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}>`;
    const rng = (k, v, a, b, st) => `<input type="range" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${v}">`;
    const keys = Object.keys(DEFAULT_KEYS);
    const el = this.mount(h(`<div class="screen dim"><div class="panel wide">
      <div class="head"><div class="title">Settings</div><div class="row"><button class="btn" data-a="reset">Defaults</button><button class="btn primary" data-a="back">Done</button></div></div>
      <div class="body"><div class="set">
        <h4>Graphics</h4>
        <label>Quality ${sel('quality', [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], S.quality)}</label>
        <label>Resolution scale ${rng('pixelRatio', S.pixelRatio, 0.5, 1, 0.05)}</label>
        <label>Shadows ${chk('shadows', S.shadows)}</label>
        <label>Bloom ${chk('bloom', S.bloom)}</label>
        <label>Motion blur ${chk('motionBlur', S.motionBlur)}</label>
        <label>Traffic cars ${rng('traffic', S.traffic, 0, 16, 1)}</label>
        <h4>Camera</h4>
        <label>Field of view ${rng('fov', S.fov, 50, 85, 1)}</label>
        <label>Mouse / camera sensitivity ${rng('camSens', S.camSens, 0.3, 2.5, 0.1)}</label>
        <label>Units ${sel('units', [['kmh', 'km/h'], ['mph', 'mph']], S.units)}</label>
        <h4>Driving assists</h4>
        <label>ABS ${chk('a.abs', A.abs)}</label>
        <label>Traction control ${chk('a.tcs', A.tcs)}</label>
        <label>Stability control (ESC) ${chk('a.esc', A.esc)}</label>
        <label>Automatic gearbox ${chk('a.autoGear', A.autoGear)}</label>
        <label>Speed-sensitive steering ${chk('a.steerAssist', A.steerAssist)}</label>
        <label>Counter-steer assist ${rng('a.countersteer', A.countersteer, 0, 1, 0.1)}</label>
        <label>Steering sensitivity ${rng('a.steerSens', A.steerSens, 0.5, 1.5, 0.05)}</label>
        <label>Damage ${sel('damage', [['full', 'Full (mechanical + visual)'], ['visual', 'Visual only'], ['off', 'Off']], S.damage)}</label>
        <h4>World</h4>
        <label>Day / night cycle ${chk('dayCycle', S.dayCycle)}</label>
        <label>Weather ${sel('weather', [['dynamic', 'Dynamic'], ['clear', 'Clear'], ['cloudy', 'Overcast'], ['rain', 'Rain'], ['storm', 'Storm'], ['fog', 'Fog']], S.weather)}</label>
        <h4>Audio</h4>
        <label>Master ${rng('v.master', V.master, 0, 1, 0.05)}</label>
        <label>Engines ${rng('v.engine', V.engine, 0, 1, 0.05)}</label>
        <label>Effects ${rng('v.sfx', V.sfx, 0, 1, 0.05)}</label>
        <label>Ambience ${rng('v.ambience', V.ambience, 0, 1, 0.05)}</label>
        <h4>Controls (click a key to rebind)</h4>
        ${keys.map(k => `<label>${k} <button class="btn sm keybind" data-bind="${k}">${input.bind[k].join(' / ')}</button></label>`).join('')}
        <h4>Profile</h4>
        <label>Driver name <input type="text" maxlength="16" data-k="name" value="${esc(this.app.career.s.name)}"></label>
        <label>Reset career <button class="btn sm" data-a="wipe">Erase save</button></label>
      </div></div></div></div>`));
    const set = (k, v) => {
      if (k.startsWith('a.')) A[k.slice(2)] = v; else if (k.startsWith('v.')) V[k.slice(2)] = v;
      else if (k === 'name') { this.app.career.s.name = String(v).slice(0, 16) || 'Driver'; this.app.career.save(); return; }
      else S[k] = v;
      this.app.saveSettings(); this.app.applySettings();
    };
    el.onchange = e => { const k = e.target.dataset.k; if (!k) return; const v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' ? +e.target.value : e.target.value; set(k, v); };
    el.onclick = e => {
      const b = e.target.closest('[data-bind]');
      if (b) {
        b.textContent = 'press a key…';
        const on = ev => { ev.preventDefault(); input.bind[b.dataset.bind] = [ev.code]; S.keys = input.bind; this.app.saveSettings(); b.textContent = ev.code; removeEventListener('keydown', on, true); };
        addEventListener('keydown', on, true); return;
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'back') back();
      if (a === 'reset') { this.resetSettings(); this.showSettings(back); }
      if (a === 'wipe' && confirm('Erase your whole career (cash, cars, progress)?')) { this.app.career.reset(); this.app.toMenu(); }
    };
  }
  resetSettings() {
    const d = JSON.parse(JSON.stringify(this.app.defaultSettings));
    Object.keys(this.app.settings).forEach(k => delete this.app.settings[k]); Object.assign(this.app.settings, d);
    this.app.input.bind = JSON.parse(JSON.stringify(DEFAULT_KEYS)); this.app.saveSettings(); this.app.applySettings();
  }

  // ---------- profile ----------
  showProfile() {
    const c = this.app.career.s;
    const el = this.mount(h(`<div class="screen dim"><div class="panel wide">
      <div class="head"><div class="title">${esc(c.name)} · <b>Level ${c.level}</b></div><button class="btn" data-a="back">Back</button></div>
      <div class="body">
        <div id="acctsection">${this.accountHTML()}</div>
        <div class="bars"><div class="b"><span>XP</span><i><u style="width:${(c.xp / LEVEL_XP(c.level) * 100).toFixed(1)}%"></u></i><span>${c.xp.toLocaleString()}/${LEVEL_XP(c.level).toLocaleString()}</span></div></div>
        <div class="stats" style="grid-template-columns:repeat(4,1fr)">
          <span>Cash <b>$${c.cash.toLocaleString()}</b></span><span>Reputation <b>${c.rep}</b></span><span>Races <b>${c.stats.races}</b></span><span>Wins <b>${c.stats.wins}</b></span>
          <span>Distance <b>${c.stats.km.toFixed(1)} km</b></span><span>Top speed <b>${Math.round(c.stats.topSpeed)} km/h</b></span><span>Best drift <b>${c.records.bestDrift.toLocaleString()}</b></span><span>Best ¼ mile <b>${c.records.bestQuarter ? c.records.bestQuarter.toFixed(3) + ' s' : '—'}</b></span>
          <span>Cars owned <b>${Object.keys(c.garage).length}</b></span><span>Engine swaps <b>${c.stats.swaps}</b></span><span>Saved in <b>${this.app.cloud && this.app.cloud.signedIn ? 'your account' : 'this browser'}</b></span>
        </div>
        <h3>Daily challenges <span class="mut" style="font-size:13px">(${c.daily.date})</span></h3>
        ${c.daily.list.map(d => `<div class="opt ${d.done ? 'on' : ''}"><div><div class="n">${esc(d.text)}</div><div class="d">${d.done ? 'Completed' : `Progress: ${typeof d.progress === 'number' ? (d.progress % 1 ? d.progress.toFixed(1) : Math.round(d.progress).toLocaleString()) : d.progress} / ${d.target.toLocaleString()}`}</div></div><div class="p">$${d.reward.toLocaleString()}</div></div>`).join('')}
        <h3>Achievements (${Object.keys(c.achievements).length}/${ACHIEVEMENTS.length})</h3>
        <div class="grid">${ACHIEVEMENTS.map(a => `<div class="card ${c.achievements[a.id] ? 'sel' : 'locked'}"><h3>${c.achievements[a.id] ? '🏆 ' : '🔒 '}${esc(a.name)}</h3><div class="meta">${esc(a.desc)}</div><div class="price">$${a.reward.toLocaleString()}</div></div>`).join('')}</div>
      </div></div></div>`));
    el.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; if (a === 'back') { this.showMenu(); return; } this.accountAction(a); };
    el.onfocusin = () => { this.app.input.typing = true; }; el.onfocusout = () => { this.app.input.typing = false; };
  }

  // ---------- world map ----------
  toggleMap() {
    if (this.cur && this.cur.classList.contains('mapview')) { this.app.pause(false); return; }
    const app = this.app, s = app.session; if (!s) return;
    app.pause(true);
    const S = Math.min(innerHeight * 0.86, innerWidth * 0.6);
    const el = this.mount(h(`<div class="screen dim mapview"><div class="panel" style="margin:auto;padding:16px;display:flex;gap:16px">
      <div style="position:relative;width:${S}px;height:${S}px"><canvas width="${S}" height="${S}" style="border-radius:10px;cursor:crosshair"></canvas></div>
      <div style="width:260px" class="col"><div class="title" style="font-size:22px">World <b>Map</b></div>
        <div class="mut" style="font-size:13px">Click an event marker, the garage or a fuel station to fast travel there (free roam only).</div>
        <div class="col" id="maplist" style="max-height:${S - 140}px;overflow:auto"></div>
        <button class="btn" data-a="close">Close (M)</button></div></div></div>`));
    const cv = el.querySelector('canvas'), g = cv.getContext('2d');
    g.drawImage(app.hud.mapImg, 0, 0, S, S);
    const P = (x, z) => [(x + WORLD_HALF) / (WORLD_HALF * 2) * S, (z + WORLD_HALF) / (WORLD_HALF * 2) * S];
    const spots = [];
    for (const m of s.markers) spots.push({ x: m.x, z: m.z, name: m.ev.name, color: m.color, locked: app.career.s.level < m.ev.level, heading: null });
    if (s.garageMarker) spots.push({ x: s.garageMarker.x, z: s.garageMarker.z - 10, name: 'Street Legends Garage', color: '#ff2d55' });
    for (const gs of app.worldView.gasStations || []) spots.push({ x: gs.x, z: gs.z, name: 'Fuel Station', color: '#3ddc84' });
    for (const sp of spots) { const [x, y] = P(sp.x, sp.z); g.fillStyle = sp.color; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.strokeStyle = '#000'; g.stroke(); }
    const pv = s.player.veh, [px, py] = P(pv.pos.x, pv.pos.z);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 7, 0, 7); g.fill(); g.fillStyle = '#000'; g.font = 'bold 10px Arial'; g.textAlign = 'center'; g.fillText('YOU', px, py - 10);
    el.querySelector('#maplist').innerHTML = spots.map((sp, i) => `<button class="btn sm" data-i="${i}" style="justify-content:flex-start;border-left:4px solid ${sp.color}">${esc(sp.name)}${sp.locked ? ' 🔒' : ''}</button>`).join('');
    const travel = sp => {
      if (s.race) { app.hud.toast('Fast travel is disabled during events', 'warn'); return; }
      const p = app.world.nearestRoadPoint(sp.x, sp.z);
      const t = p ? p.t : { x: 0, z: -1 };
      const tx = p ? p.x : sp.x, tz = p ? p.z : sp.z;
      const y = app.world.sample(tx, tz, 200).h;
      pv.place(tx, y + pv.spec.cgHeight + 0.5, tz, Math.atan2(-t.x, -t.z)); app.rig.snap(); app.fx.skids.last.clear();
      app.pause(false);
    };
    cv.onclick = e => { const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; let best = null, bd = 14; for (const sp of spots) { const [x, y] = P(sp.x, sp.z); const d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = sp; } } if (best) travel(best); };
    el.onclick = e => { const i = e.target.closest('[data-i]'); if (i) travel(spots[+i.dataset.i]); if (e.target.closest('[data-a=close]')) app.pause(false); };
  }

  // ---------- chat ----------
  openChat() {
    const app = this.app; app.input.typing = true;
    const box = h(`<div class="screen" style="pointer-events:auto;align-items:flex-end;padding:0 0 280px 18px"><input class="txt" maxlength="160" placeholder="Say something… (Enter to send, Esc to cancel)" style="width:360px"></div>`);
    this.root.appendChild(box); const inp = box.querySelector('input'); inp.focus();
    const close = () => { box.remove(); app.input.typing = false; app.input.keys.clear(); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { if (inp.value.trim()) app.net.chat(inp.value.trim()); close(); } if (e.key === 'Escape') close(); };
  }

  // ---------- multiplayer ----------
  showMultiplayer() {
    const app = this.app, net = app.net;
    const el = this.mount(h(`<div class="screen dim"><div class="panel wide">
      <div class="head"><div class="title">Multi<b>player</b></div><div class="row"><span id="mpstatus" class="mut"></span><button class="btn" data-a="back">Back</button></div></div>
      <div class="body"><div class="mp">
        <div class="col">
          <div class="box"><div class="row"><input class="txt" id="srv" style="flex:1" placeholder="ws://host:8080" value="${esc(app.settings.server || net.defaultUrl())}"><button class="btn sm cyan" data-a="connect">Connect</button><button class="btn sm" data-a="disconnect">Disconnect</button></div>
            <div class="notice" style="margin-top:6px">Start the included server (<kbd>cd server && npm install && npm start</kbd>), open the game from <b>http://localhost:8080</b> and press Connect. The server is authoritative for rooms, race results and rankings.</div></div>
          <div class="box" style="flex:1"><div class="row" style="justify-content:space-between"><b>Rooms</b><div class="row"><button class="btn sm" data-a="create">Create public</button><button class="btn sm" data-a="createPriv">Create private</button><input class="txt" id="code" placeholder="code" style="width:80px"><button class="btn sm" data-a="join">Join</button></div></div><div class="plist" id="rooms"></div></div>
          <div class="box" id="roombox"></div>
        </div>
        <div class="col">
          <div class="box"><b>Friends</b><div class="row" style="margin:6px 0"><input class="txt" id="fid" placeholder="friend's player ID" style="flex:1"><button class="btn sm" data-a="addFriend">Add</button></div><div class="plist" id="friends"></div><div class="notice">Your ID: <b>${esc(app.career.s.playerId)}</b></div></div>
          <div class="box"><b>Chat</b><div class="chatlog" id="chatlog"></div><div class="row" style="margin-top:6px"><input class="txt" id="chatin" style="flex:1" maxlength="160" placeholder="Message"><button class="btn sm" data-a="send">Send</button></div></div>
          <div class="box"><b>Voice chat</b><div class="notice">Uses your microphone only after you allow it in the browser prompt. Peer-to-peer (WebRTC), signalled by the server.</div><div class="row" style="margin-top:6px"><button class="btn sm" data-a="voiceOn">Enable mic</button><button class="btn sm" data-a="voiceOff">Disable</button><span id="voicest" class="mut"></span></div></div>
          <div class="box"><b>Global rankings</b><div class="plist" id="ranks"></div></div>
        </div>
      </div></div></div></div>`));
    const render = () => {
      if (!el.isConnected) return;
      el.querySelector('#mpstatus').textContent = net.connected ? `Online as ${app.career.s.name}` : net.status || 'Offline';
      el.querySelector('#rooms').innerHTML = net.rooms.length ? net.rooms.map(r => `<div><span>${esc(r.name)} <span class="mut">${r.players}/${r.max} · ${esc(r.event || 'free roam')}${r.racing ? ' · racing' : ''}</span></span><button class="btn sm" data-join="${r.id}">Join</button></div>`).join('') : `<div class="mut">${net.connected ? 'No public rooms. Create one!' : 'Not connected.'}</div>`;
      const rm = net.room;
      el.querySelector('#roombox').innerHTML = rm ? `<div class="row" style="justify-content:space-between"><b>${esc(rm.name)}</b><span class="mut">${rm.private ? 'Private code ' + esc(rm.code) : 'Public'}</span></div>
        <div class="plist">${rm.players.map(p => `<div><span>${p.id === net.id ? '▶ ' : ''}${esc(p.name)} <span class="mut">${esc(p.car || '')}</span></span><span class="${p.ready ? 'online' : 'mut'}">${p.id === rm.host ? 'HOST · ' : ''}${p.ready ? 'READY' : 'not ready'}</span></div>`).join('')}</div>
        <div class="row" style="margin-top:8px;flex-wrap:wrap">${rm.host === net.id ? `<select id="mpev" class="txt">${['e_circuit1', 'e_city1', 'e_city2', 'e_coast', 'e_touge', 'e_ring', 'e_drag1', 'e_trail'].map(id => `<option value="${id}" ${rm.event === id ? 'selected' : ''}>${esc(eventById(id).name)}</option>`).join('')}</select><button class="btn sm" data-a="setEvent">Set event</button><button class="btn sm primary" data-a="startRace">Start race</button>` : ''}<button class="btn sm" data-a="ready">${rm.players.find(p => p.id === net.id)?.ready ? 'Unready' : 'Ready'}</button><button class="btn sm cyan" data-a="drive">Drive (free roam together)</button><button class="btn sm" data-a="leave">Leave room</button></div>` : '<span class="mut">Join or create a room to race with others.</span>';
      el.querySelector('#friends').innerHTML = (app.career.s.friends || []).map(f => `<div><span>${esc(f.name || f.id)}</span><span class="${net.onlineIds.has(f.id) ? 'online' : 'offline'}">${net.onlineIds.has(f.id) ? 'online' : 'offline'}</span></div>`).join('') || '<div class="mut">No friends yet.</div>';
      const log = el.querySelector('#chatlog'); log.innerHTML = net.chatLog.map(m => `<div><b>${esc(m.from)}</b> ${esc(m.text)}</div>`).join(''); log.scrollTop = 1e9;
      el.querySelector('#ranks').innerHTML = net.rankings.length ? net.rankings.slice(0, 10).map((r, k) => `<div><span>${k + 1}. ${esc(r.name)}</span><span>${r.points} pts · ${r.wins} wins</span></div>`).join('') : '<div class="mut">No ranked races yet.</div>';
      el.querySelector('#voicest').textContent = net.voice ? net.voice.status : '';
    };
    net.onChange = render; render();
    el.onkeydown = e => { e.stopPropagation(); if (e.target.id === 'chatin' && e.key === 'Enter') el.querySelector('[data-a=send]').click(); };
    el.onfocusin = () => { app.input.typing = true; }; el.onfocusout = () => { app.input.typing = false; };
    el.onclick = e => {
      const j = e.target.closest('[data-join]'); if (j) { net.joinRoom(j.dataset.join); return; }
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'back') { net.onChange = null; app.input.typing = false; if (app.state === 'drive') this.hideAll(); else this.showMenu(); }
      if (a === 'connect') { app.settings.server = el.querySelector('#srv').value.trim(); app.saveSettings(); net.connect(app.settings.server); }
      if (a === 'disconnect') net.disconnect();
      if (a === 'create') net.createRoom(false);
      if (a === 'createPriv') net.createRoom(true);
      if (a === 'join') net.joinRoom(null, el.querySelector('#code').value.trim());
      if (a === 'leave') net.leaveRoom();
      if (a === 'ready') net.toggleReady();
      if (a === 'setEvent') net.setEvent(el.querySelector('#mpev').value);
      if (a === 'startRace') net.startRace();
      if (a === 'drive') { net.onChange = null; app.input.typing = false; if (app.state !== 'drive') app.startDrive(); else this.hideAll(); }
      if (a === 'send') { const i = el.querySelector('#chatin'); if (i.value.trim()) net.chat(i.value.trim()); i.value = ''; }
      if (a === 'addFriend') { const id = el.querySelector('#fid').value.trim(); if (id) net.addFriend(id); render(); }
      if (a === 'voiceOn') net.enableVoice();
      if (a === 'voiceOff') net.disableVoice();
    };
  }

  showAbout() {
    const el = this.mount(h(`<div class="screen dim"><div class="panel wide">
      <div class="head"><div class="title">About & <b>Licences</b></div><button class="btn" data-a="back">Back</button></div>
      <div class="body" style="line-height:1.6;font-size:14px">
        <p><b>Street Legends – Ultimate Driving</b> is a browser racing game built with <b>three.js</b> (MIT licence, bundled in <code>js/vendor</code>, licence text in <code>js/vendor/THREE_LICENSE</code>).</p>
        <p>Everything else was written for this project: the vehicle physics, the procedural cars, world, textures and the synthesised audio. The <b>Aurora GT Concept</b> uses the model “Car Concept” by Eric Chadwick / Darmstadt Graphics Group GmbH (based on a CC0 model by Unity Fan), licensed <b>CC BY 4.0</b>, modified for the game (logos removed, re-rigged). Accounts use Supabase (supabase-js, MIT). Car and brand names are fictional.</p>
        <p>Physics: 240 Hz rigid body with raycast suspension, Pacejka-style combined-slip tyres, engine torque curves, turbo/supercharger spool, nitro, clutch, gearbox, open/LSD/locked differentials, FWD/RWD/AWD, tyre temperature and wear, weight transfer, ABS/TCS/ESC, aerodynamic drag and downforce, and damage.</p>
        <p>Multiplayer uses the included Node.js server (<code>server/server.js</code>, needs the <code>ws</code> package, MIT). Voice chat is peer-to-peer WebRTC and only starts after you grant microphone permission.</p>
      </div></div></div>`));
    el.onclick = e => { if (e.target.closest('[data-a=back]')) this.showMenu(); };
  }
}
