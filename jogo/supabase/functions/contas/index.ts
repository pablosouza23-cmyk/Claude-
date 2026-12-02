// Battle Island — servidor das contas (função de borda do Supabase).
// Roda a mesma lógica do servidor original (core.js: senhas com scrypt, sessões, correio, códigos, painel do dono)
// guardando tudo nas tabelas do Postgres. A chave de serviço só existe aqui dentro (variável de ambiente do Supabase).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { handle } from './core.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// cada prefixo de chave do servidor original vira uma tabela
function where(key: string): { table: string; col: string; id: string } {
  const i = key.indexOf(':'), pre = key.slice(0, i), id = key.slice(i + 1);
  if (pre === 'u') return { table: 'accounts', col: 'username', id };
  if (pre === 'in') return { table: 'inbox', col: 'username', id };
  if (pre === 'cd') return { table: 'redeem_codes', col: 'code_hash', id };
  if (pre === 'rd') return { table: 'code_redemptions', col: 'code_hash', id };
  if (pre === 'g') return { table: 'google_links', col: 'google_sub', id };
  return { table: 'app_config', col: 'key', id: key };
}
// guarda leituras durante o pedido: listar as contas busca todas de uma vez (ranking e painel do dono)
function makeStore() {
  const cache = new Map<string, unknown>();
  return {
    async get(key: string) {
      if (cache.has(key)) return cache.get(key);
      const w = where(key);
      const { data, error } = await db.from(w.table).select('data').eq(w.col, w.id).maybeSingle();
      if (error) throw error;
      const v = data ? data.data : null;
      cache.set(key, v);
      return v;
    },
    async setJSON(key: string, value: unknown) {
      const w = where(key);
      const { error } = await db.from(w.table).upsert({ [w.col]: w.id, data: value, updated_at: new Date().toISOString() }, { onConflict: w.col });
      if (error) throw error;
      cache.set(key, value);
    },
    async delete(key: string) {
      const w = where(key);
      const { error } = await db.from(w.table).delete().eq(w.col, w.id);
      if (error) throw error;
      cache.set(key, null);
    },
    async list(opts: { prefix: string }) {
      const w = where(opts.prefix);
      const keys: string[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from(w.table).select(w.col + ', data').range(from, from + 999);
        if (error) throw error;
        for (const r of (data || []) as Record<string, any>[]) {
          const k = (w.table === 'app_config' ? '' : opts.prefix) + r[w.col];
          if (w.table === 'app_config' && !k.startsWith(opts.prefix)) continue;
          keys.push(k); cache.set(k, r.data);
        }
        if (!data || data.length < 1000) break;
      }
      return { blobs: keys.map((key) => ({ key })) };
    },
  };
}

const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method' });
  let body: any;
  try {
    const raw = await req.text();
    if (raw.length > 260 * 1024) return json(413, { ok: false, error: 'bad_profile' });
    body = JSON.parse(raw || '{}');
  } catch (_e) { return json(400, { ok: false, error: 'bad_json' }); }
  const store = makeStore();
  try {
    let before: any = null;
    if (body && body.op === 'save' && body.u) {
      before = await store.get('u:' + String(body.u).trim().toLowerCase());
    }
    const r = await handle(body, store, {
      ownerHash: Deno.env.get('OWNER_HASH') || undefined,
      googleClientId: Deno.env.get('GOOGLE_CLIENT_ID') || '',
      mpToken: Deno.env.get('MP_ACCESS_TOKEN') || '',
      ownerUsers: Deno.env.get('OWNER_USERS') || '',
      adminUsers: Deno.env.get('ADMIN_USERS') || '',
    });
    // partida nova registrada: guarda no histórico
    if (before && r.status === 200 && body.p && body.p.stats && before.p && before.p.stats) {
      const dm = n(body.p.stats.matches) - n(before.p.stats.matches);
      if (dm > 0) {
        const dk = Math.min(99, n(body.p.stats.kills) - n(before.p.stats.kills)), won = n(body.p.stats.wins) > n(before.p.stats.wins);
        await db.from('match_history').insert({ username: String(body.u).trim().toLowerCase(), kills: Math.max(0, dk), won, level: n(body.p.level) || 1 });
      }
    }
    return json(r.status, r.body);
  } catch (e) {
    console.error('contas', e);
    return json(500, { ok: false, error: 'server' });
  }
});
