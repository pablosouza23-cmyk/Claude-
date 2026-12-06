// Throwaway PostgreSQL cluster for tests (Unix socket only) with the Supabase shim and all
// migrations applied. Used by tests/cloud.test.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

export async function startCluster() {
  const base = '/usr/lib/postgresql';
  const BIN = fs.existsSync(base) && fs.readdirSync(base).map(v => `${base}/${v}/bin`).find(d => fs.existsSync(d + '/initdb'));
  if (!BIN) return null;
  const asRoot = process.getuid && process.getuid() === 0;
  const run = (cmd, args) => execFileSync(asRoot ? 'runuser' : cmd, asRoot ? ['-u', 'postgres', '--', cmd, ...args] : args, { stdio: 'pipe' }).toString();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-pg-'));
  if (asRoot) execFileSync('chown', ['postgres', dir]);
  run(`${BIN}/initdb`, ['-D', dir + '/data', '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
  run(`${BIN}/pg_ctl`, ['-D', dir + '/data', '-o', `-k ${dir} -c listen_addresses=''`, '-w', '-l', dir + '/log', 'start']);
  const pool = new pg.Pool({ host: dir, user: 'postgres', database: 'postgres', max: 8 });
  const sql = (q, p) => pool.query(q, p).then(r => r.rows);
  await sql(fs.readFileSync(path.join(ROOT, 'supabase/tests/supabase_shim.sql'), 'utf8'));
  for (const f of fs.readdirSync(path.join(ROOT, 'supabase/migrations')).sort()) await sql(fs.readFileSync(path.join(ROOT, 'supabase/migrations', f), 'utf8'));
  let stopped = false;
  const stop = async () => {
    if (stopped) return; stopped = true;
    await pool.end().catch(() => {});
    try { run(`${BIN}/pg_ctl`, ['-D', dir + '/data', '-m', 'fast', 'stop']); } catch (e) { /* ignore */ }
    fs.rmSync(dir, { recursive: true, force: true });
  };
  /** run SQL as a signed-in user, the way PostgREST does with a verified JWT */
  async function as(claims, q, p = []) {
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query(`set local role ${claims ? 'authenticated' : 'anon'}`);
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims || { role: 'anon' })]);
      const r = await c.query(q, p); await c.query('commit'); return r.rows;
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
  return { pool, sql, as, stop };
}

/**
 * Minimal stand-in for the supabase-js client covering what js/cloud/cloud.js uses:
 * auth.getSession / onAuthStateChange / signInWithOAuth / signOut, rpc(), and
 * from(table).upsert() / .update().eq(). Every call really runs against PostgreSQL with
 * the user's JWT claims, so RLS and the SQL functions are exercised for real.
 * `net.down = true` simulates the network being unreachable.
 */
export function fakeSupabase(db, user, net = { down: false, calls: 0 }) {
  let session = user ? { user, access_token: 'test' } : null; const listeners = [];
  const claims = () => session && { sub: session.user.id, role: 'authenticated', email: session.user.email, user_metadata: session.user.user_metadata || {} };
  const netErr = () => ({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
  const pgErr = e => ({ data: null, error: { message: e.message, code: e.code || 'P0001' } });
  return {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithOAuth: async () => ({ data: {}, error: null }),
      signOut: async () => { session = null; listeners.forEach(l => l('SIGNED_OUT', null)); return { error: null }; },
    },
    async rpc(fn, args = {}) {
      net.calls++;
      if (net.down) return netErr();
      const names = Object.keys(args);
      const q = `select public.${fn}(${names.map((n, i) => `${n} := $${i + 1}`).join(', ')}) as r`;
      try { const rows = await db.as(claims(), q, names.map(n => args[n])); return { data: rows[0].r, error: null }; } catch (e) { return pgErr(e); }
    },
    from(table) {
      return {
        async upsert(row) {
          if (net.down) return netErr();
          const cols = Object.keys(row);
          const q = `insert into public.${table} (${cols.join(',')}) values (${cols.map((_, i) => '$' + (i + 1)).join(',')}) on conflict (player_id) do update set ${cols.filter(c => c !== 'player_id').map(c => `${c} = excluded.${c}`).join(', ')}`;
          try { await db.as(claims(), q, cols.map(c => row[c])); return { error: null }; } catch (e) { return pgErr(e); }
        },
        update(row) {
          return { eq: async (col, val) => {
            if (net.down) return netErr();
            const cols = Object.keys(row);
            try { await db.as(claims(), `update public.${table} set ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')} where ${col} = $${cols.length + 1}`, [...cols.map(c => row[c]), val]); return { error: null }; } catch (e) { return pgErr(e); }
          } };
        },
      };
    },
  };
}

export class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
