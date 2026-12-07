/* Card de produto e bloco de preço — usado no build (Node) e no navegador. */
(function (g) {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v || 0).replace(/ /g, ' '); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  var WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2A9.7 9.7 0 0 0 3.7 16.9L2.3 21.7l4.9-1.3A9.7 9.7 0 1 0 12 2.2Zm0 17.7a8 8 0 0 1-4.1-1.1l-.3-.2-2.9.8.8-2.8-.2-.3A8 8 0 1 1 12 19.9Zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8.9c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.6.3 2.7 2.7 0 0 0-.8 2c0 1.2.9 2.3 1 2.5.1.2 1.7 2.6 4.1 3.6 1.5.7 2.1.7 2.9.6.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1l-.4-.3Z"/></svg>';

  function priceHTML(p, cfg) {
    cfg = cfg || {};
    if (!p.price) return '<span class="ask">' + esc(cfg.askLabel || 'Consultar preço') + '</span>';
    var h = '<div class="price">' + (p.priceFrom ? '<small>a partir de </small>' : '') + (p.sale && p.regular ? '<del>' + money(p.regular) + '</del>' : '') + money(p.price) + '</div>';
    var n = (p.installments && p.installments.n) || cfg.installments || 0;
    if (n > 1) {
      var total = (p.installments && p.installments.total) || p.price;
      h += '<div class="inst">ou ' + n + 'x de ' + money(total / n) + (cfg.interestFree && total <= p.price ? ' sem juros' : '') + '</div>';
    }
    return h;
  }

  function waUrl(cfg, msg) { var n = String(cfg.whatsapp || '').replace(/\D/g, ''); return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg) : rel('/contato/', cfg); }

  function rel(u, cfg) {
    if (!cfg || !cfg.base || typeof u !== 'string' || u.charAt(0) !== '/' || u.charAt(1) === '/') return u;
    var m = u.match(/^([^?#]*)(.*)$/), pth = m[1].slice(1);
    if (pth === '' || pth.slice(-1) === '/') pth += 'index.html';
    return cfg.base + pth + m[2];
  }
  function card(p, cfg) {
    cfg = cfg || {};
    if (cfg.base) p = Object.assign({}, p, { url: rel(p.url, cfg), images: Object.assign({}, p.images, { main: rel(p.images.main, cfg), alt: rel(p.images.alt, cfg) }) });
    var range = p.storage && p.storage.length ? (p.storage.length === 1 ? p.storage[0] : p.storage[0] + ' a ' + p.storage[p.storage.length - 1]) : '';
    var sw = (p.colors || []).map(function (c) { return '<i style="background:' + esc(c.hex) + '" title="' + esc(c.name) + '"></i>'; }).join('');
    var pct = p.sale && p.regular && p.price ? Math.round((1 - p.price / p.regular) * 100) : 0;
    var bat = p.battery && p.condition !== 'novo' ? '<span class="bat">Bateria ' + esc(p.battery) + '%</span>' : '';
    var buy;
    var simple = !(p.variations && p.variations.length) && !(p.storage && p.storage.length > 1) && !(p.colors && p.colors.length > 1);
    if (p.price && p.stock !== 'outofstock' && simple && (p.wcId || !cfg.wpUrl)) {
      var item = { key: p.slug, slug: p.slug, name: p.name, opts: [p.storage && p.storage[0], p.colors && p.colors[0] && p.colors[0].name].filter(Boolean).join(', '), price: p.price, img: p.images.main, wcId: p.wcId || null, colorSlug: '' };
      buy = '<button type="button" class="btn btn--gold btn--sm" data-add="' + esc(JSON.stringify(item)) + '">Comprar</button>';
    } else if (p.price && p.stock !== 'outofstock') {
      buy = '<a class="btn btn--gold btn--sm" href="' + esc(p.url) + '">Comprar</a>';
    } else {
      buy = '<a class="btn btn--ghost btn--sm" data-buy-for="' + esc(p.slug) + '" href="' + esc(p.url) + '">Ver detalhes</a>';
    }
    var msg = (cfg.waProduct || 'Olá! Tenho interesse no {produto} disponível na BINI iPhones. Poderia me passar mais informações?').replace('{produto}', p.name);
    return '<li class="card">' +
      '<a class="card__media skel" href="' + esc(p.url) + '" tabindex="-1" aria-hidden="true">' +
        '<img' + (p.images.alt ? ' class="has-alt"' : '') + ' src="' + esc(p.images.main) + '" alt="' + esc(p.name) + '" loading="lazy" decoding="async" width="600" height="600">' +
        (p.images.alt ? '<img class="alt" src="' + esc(p.images.alt) + '" alt="" loading="lazy" decoding="async" width="600" height="600">' : '') + '</a>' +
      '<div class="badges">' + (p.condition ? '<span class="tag tag--' + esc(p.condition) + '">' + esc(cap(p.condition)) + '</span>' : '<span></span>') + (pct ? '<span class="tag tag--sale">-' + pct + '%</span>' : (p.stock === 'outofstock' ? '<span class="tag tag--usado">Esgotado</span>' : '')) + '</div>' +
      '<div class="card__body"><h3 class="card__title"><a href="' + esc(p.url) + '">' + esc(p.name) + '</a></h3>' +
        (range || sw || bat ? '<div class="card__meta">' + (range ? '<span>' + esc(range) + '</span>' : '') + (sw ? '<span class="sw">' + sw + '</span>' : '') + bat + '</div>' : '') +
        '<div class="card__price" data-price-for="' + esc(p.slug) + '">' + priceHTML(p, cfg) + '</div>' +
        '<div class="card__act">' + buy + '<a class="btn btn-wa" href="' + esc(waUrl(cfg, msg)) + '" target="_blank" rel="noopener" aria-label="Perguntar sobre ' + esc(p.name) + ' no WhatsApp">' + WA_ICON + '</a></div>' +
      '</div></li>';
  }

  var api = { rel: rel, card: card, priceHTML: priceHTML, money: money, esc: esc, waUrl: waUrl, WA_ICON: WA_ICON };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { g.BiniiCard = function (p) { return card(p, g.BINII); }; g.BiniiPrice = function (p) { return priceHTML(p, g.BINII); }; g.BiniiRel = function (u) { return rel(u, g.BINII); }; }
})(this);
