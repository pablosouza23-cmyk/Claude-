// Configuração do servidor das contas. Na Netlify este arquivo é gerado no deploy (tools/netlify-config.mjs)
// a partir das variáveis de ambiente BI_API_URL e BI_ANON_KEY. Sem elas, o jogo usa /api/contas (mesmo site)
// ou guarda as contas só no aparelho.
window.BI_CONFIG = window.BI_CONFIG || {};
