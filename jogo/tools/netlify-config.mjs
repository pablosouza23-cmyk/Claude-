// Netlify (comando de build): grava js/config.js com o endereço do servidor das contas.
// BI_API_URL  = URL da função "contas" (ex.: https://<projeto>.supabase.co/functions/v1/contas)
// BI_ANON_KEY = chave pública (anon/publishable) do projeto Supabase — pode ir para o navegador.
// Nunca coloque a chave de serviço (service_role) aqui: ela fica só dentro da função no Supabase.
import { writeFileSync } from 'node:fs';
const cfg = {};
if (process.env.BI_API_URL) cfg.apiUrl = process.env.BI_API_URL.trim();
if (process.env.BI_ANON_KEY) cfg.anonKey = process.env.BI_ANON_KEY.trim();
if (/service_role/.test(Buffer.from(String(cfg.anonKey || '').split('.')[1] || '', 'base64').toString())) {
  console.error('BI_ANON_KEY é a chave de serviço (service_role). Use a chave pública (anon).');
  process.exit(1);
}
writeFileSync(new URL('../js/config.js', import.meta.url), '// gerado no deploy (tools/netlify-config.mjs)\nwindow.BI_CONFIG = ' + JSON.stringify(cfg) + ';\n');
console.log('js/config.js:', cfg.apiUrl ? 'servidor das contas em ' + cfg.apiUrl : 'sem servidor externo (usa /api/contas ou o aparelho)');
