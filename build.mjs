/**
 * BINII PHONES — gerador do site estático (Netlify).
 * Sem dependências: `node build.mjs` gera a pasta dist/.
 *
 * Variáveis de ambiente (Netlify > Project configuration > Environment variables):
 *   WP_URL            endereço do WordPress/WooCommerce (ex.: https://loja.biniiphones.com.br)
 *   WHATSAPP_NUMBER   número com DDI e DDD, só números (ex.: 5541999999999)
 *   URL               definido pela própria Netlify (endereço público do site)
 * Sem WP_URL, o site usa o catálogo de data/catalog.json ("Consultar preço")
 * e a finalização acontece pelo WhatsApp.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, 'dist');
const { card, priceHTML, money, esc, waUrl, WA_ICON } = require('./assets/js/card.js');
const ICONS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/icons.json'), 'utf8'));
const SITE = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/site.json'), 'utf8'));
const LOCAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/catalog.json'), 'utf8'));
const I = (n) => ICONS[n] || '';

const WP_URL = (process.env.WP_URL || '').replace(/\/$/, '');
const ARTIFACT = process.env.ARTIFACT === '1';
const SITE_URL = (process.env.URL || 'https://biniiphones.netlify.app').replace(/\/$/, '');
const CFG = {
  wpUrl: WP_URL,
  whatsapp: (process.env.WHATSAPP_NUMBER || SITE.whatsapp || '').replace(/\D/g, ''),
  waGeneral: SITE.whatsappGeneral,
  waProduct: SITE.whatsappProduct,
  installments: SITE.installments,
  interestFree: SITE.interestFree,
  askLabel: SITE.askLabel,
  mode3d: SITE.mode3d,
  today: new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date()),
};
const VERSION = Date.now().toString(36);

/* ---------------- Dados ---------------- */
const slugify = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const LINE_RANK = { 'iPhone 18': 18, 'iPhone 17': 17, 'iPhone 16': 16, 'iPhone 15': 15, 'iPhone 14': 14 };
const ECO_IMG = { 'apple-watch': '/assets/img/eco/watch.webp', airpods: '/assets/img/eco/airpods.webp', macbook: '/assets/img/eco/macbook.webp', ipad: '/assets/img/eco/ipad.webp' };

function localImages(slug, type, category, icon, colors) {
  if (type === 'iphone' && fs.existsSync(path.join(ROOT, 'assets/img/produtos', slug))) {
    const b = `/assets/img/produtos/${slug}/`;
    const cmap = {}; (colors || []).forEach((c) => { cmap[c.slug] = `${b}cor-${c.slug}.webp`; });
    return { main: b + 'traseira.webp', alt: b + 'frente.webp', gallery: [
      { src: b + 'traseira.webp', label: 'Traseira' }, { src: b + 'frente.webp', label: 'Frente' },
      { src: b + 'cameras.webp', label: 'Câmeras' }, { src: b + 'lateral.webp', label: 'Lateral' }], colors: cmap, illustrative: true };
  }
  const main = ECO_IMG[category] || (icon ? `/assets/img/acessorios/acc-${icon}.webp` : '/assets/img/eco/iphone.webp');
  return { main, alt: '', gallery: [{ src: main, label: 'Imagem' }], colors: {}, illustrative: true };
}

function fromLocal() {
  return LOCAL.products.map((x, i) => {
    const colors = (x.colors || []).map((c) => ({ ...c, slug: slugify(c.name) }));
    const isPhone = x.type === 'iphone';
    return {
      slug: x.slug, name: x.name, type: isPhone ? 'iphone' : 'simple', line: x.line || '', layout: x.layout || '', cc: !!x.camera_control,
      condition: isPhone ? 'novo' : '', battery: null, warranty: '', specs: x.specs || [], storage: x.storage || [], colors,
      cats: isPhone ? ['iphones', 'iphones-novos'] : [x.category], images: localImages(x.slug, x.type, x.category, x.icon, colors),
      price: null, regular: null, sale: false, priceFrom: false, installments: null, stock: 'ask', qty: null, variations: [],
      short: isPhone ? `${x.name} com armazenamento de ${x.storage[0]}${x.storage.length > 1 ? ' a ' + x.storage[x.storage.length - 1] : ''}. Cores: ${colors.map((c) => c.name).join(', ')}.` : '',
      desc: '', featured: false, date: '', rank: isPhone ? (LINE_RANK[x.line] || 10) * 10 - i * 0.01 : 1 - i * 0.01,
      url: isPhone ? `/iphone/${x.slug}/` : `/produto/${x.slug}/`, wcId: null, rslug: x.slug,
    };
  });
}

async function fromWordPress() {
  if (!WP_URL) return null;
  try {
    const r = await fetch(`${WP_URL}/wp-json/binii/v1/catalog`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    console.log(`WordPress: ${d.products.length} produtos publicados.`);
    return d;
  } catch (e) {
    console.warn('Não foi possível ler o WordPress (' + e.message + '). Usando o catálogo local.');
    return null;
  }
}

function mergeWp(d) {
  const local = Object.fromEntries(fromLocal().map((p) => [p.slug, p]));
  return d.products.map((p) => {
    const base = local[p.catalog_slug] || local[p.slug] || {};
    const colors = (p.colors || []).map((c) => ({ ...c, slug: c.slug || slugify(c.name) }));
    const imgs = p.images && p.images.main ? p.images : (base.images || localImages(p.slug, p.type, (p.cats || [])[0], null, colors));
    const isPhone = p.type === 'iphone' || (p.cats || []).some((c) => c.startsWith('iphones'));
    const rslug = base.slug || (Object.values(local).find((l) => l.type === 'iphone' && l.layout === p.layout) || {}).slug || 'iphone-18-pro';
    return {
      ...base, ...p, rslug, colors, images: imgs, type: isPhone ? 'iphone' : 'simple',
      layout: p.layout || base.layout || (isPhone ? 'plateau' : ''), line: p.line || base.line || '',
      specs: p.specs && p.specs.length ? p.specs : (base.specs || []),
      url: isPhone ? `/iphone/${p.slug}/` : `/produto/${p.slug}/`,
      rank: (p.featured ? 1000 : 0) + (p.sales || 0) + (LINE_RANK[p.line || base.line] || 0),
    };
  });
}

/* ---------------- Layout ---------------- */
const LOGO_MARK = `<svg class="logo__mark" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e7b8"/><stop offset=".45" stop-color="#c9a24a"/><stop offset="1" stop-color="#7d5f1f"/></linearGradient></defs><rect x="17" y="9" width="30" height="46" rx="8" fill="none" stroke="url(#lg)" stroke-width="2.4" class="mark-stroke"/><path d="M26 19v26M26 19h6.5a5.5 5.5 0 0 1 0 11H26M26 30h7.5a7.5 7.5 0 0 1 0 15H26" fill="none" stroke="url(#lg)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" class="mark-stroke"/></svg>`;
const LOGO = `<a class="logo" href="/" aria-label="BiniiPhones, página inicial">${LOGO_MARK}<span class="logo__word"><b>BINII</b><small>PHONES</small></span></a>`;

const NAV = [
  ['Início', '/'],
  ['iPhones', '/loja/iphones/'],
  ['Apple', null, [['MacBook', '/loja/macbook/', '/assets/img/eco/macbook.webp'], ['iPad', '/loja/ipad/', '/assets/img/eco/ipad.webp'], ['Apple Watch', '/loja/apple-watch/', '/assets/img/eco/watch.webp'], ['AirPods', '/loja/airpods/', '/assets/img/eco/airpods.webp']]],
  ['Acessórios', '/loja/acessorios/'],
  ['Ofertas', '/loja/?ofertas=1'],
  ['Sobre', '/sobre/'],
  ['Contato', '/contato/'],
];

function header(current) {
  const items = NAV.map(([label, href, sub]) => {
    if (sub) return `<li><button class="nav__drop" type="button" aria-expanded="false">${label}</button><ul class="nav__menu">${sub.map(([l, h, img]) => `<li><a href="${h}"><img src="${img}" alt="" loading="lazy" width="40" height="40">${l}</a></li>`).join('')}</ul></li>`;
    return `<li><a href="${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a></li>`;
  }).join('');
  const account = WP_URL ? `<a class="icon-btn" href="${esc(WP_URL)}/minha-conta/" aria-label="Minha conta">${I('user')}</a>` : '';
  return `<header class="header"><div class="wrap header__in">${LOGO}
<nav class="nav" aria-label="Principal"><ul>${items}</ul></nav>
<div class="header__act"><button class="icon-btn" type="button" data-open="busca" aria-controls="busca" aria-label="Pesquisar">${I('search')}</button>${account}
<button class="icon-btn" type="button" data-open="carrinho" aria-controls="carrinho" aria-label="Carrinho" data-cart-icon>${I('bag')}<span class="cart-n"></span></button>
<button class="icon-btn menu-btn" type="button" data-open="menu" aria-controls="menu" aria-expanded="false" aria-label="Abrir menu">${I('menu')}</button></div></div></header>`;
}

function overlays() {
  const mobile = [['Início', '/', ''], ['iPhones', '/loja/iphones/', 'novos, seminovos e usados'], ['MacBook', '/loja/macbook/', ''], ['iPad', '/loja/ipad/', ''], ['Apple Watch', '/loja/apple-watch/', ''], ['AirPods', '/loja/airpods/', ''], ['Acessórios', '/loja/acessorios/', ''], ['Ofertas', '/loja/?ofertas=1', ''], ['Sobre', '/sobre/', ''], ['Contato', '/contato/', '']];
  return `<div class="mnav" id="menu" aria-hidden="true" role="dialog" aria-label="Menu"><div class="mnav__top">${LOGO}<button class="icon-btn" type="button" data-close aria-label="Fechar menu">${I('close')}</button></div>
<ul>${mobile.map(([l, h, s]) => `<li><a href="${h}">${l}${s ? `<span>${s}</span>` : ''}</a></li>`).join('')}</ul>
<div class="mnav__foot"><a class="btn btn--wa btn--block" href="${esc(waUrl(CFG, CFG.waGeneral))}" target="_blank" rel="noopener">${WA_ICON}Falar no WhatsApp</a>${WP_URL ? `<a class="btn btn--ghost btn--block" href="${esc(WP_URL)}/minha-conta/">Minha conta e pedidos</a>` : ''}</div></div>
<div class="search" id="busca" aria-hidden="true" role="dialog" aria-label="Pesquisar produtos"><div class="search__box"><form action="/loja/" role="search"><span>${I('search')}</span><input type="search" name="q" placeholder="Busque por modelo, cor ou capacidade" aria-label="Buscar produtos" autocomplete="off"><button class="icon-btn" type="button" data-close aria-label="Fechar pesquisa">${I('close')}</button></form>
<div class="search__res" aria-live="polite"></div><p class="search__hint">Buscas comuns</p><div class="chips">${['iPhone 17 Pro Max', 'iPhone 16', 'Seminovo', 'AirPods', 'Carregador'].map((c) => `<a class="chip" href="/loja/?q=${encodeURIComponent(c)}">${c}</a>`).join('')}</div></div></div>
<div class="drawer" id="carrinho" aria-hidden="true" role="dialog" aria-label="Carrinho"><div class="drawer__scrim" data-close></div><div class="drawer__panel">
<div class="drawer__head"><h2>Seu carrinho</h2><button class="icon-btn" type="button" data-close aria-label="Fechar carrinho">${I('close')}</button></div>
<div class="drawer__body" data-cart-lines></div>
<div class="drawer__foot" data-cart-foot hidden><div class="sum"><span>Subtotal</span><strong data-cart-total>—</strong></div><p class="note" data-cart-note></p>
<a class="btn btn--gold btn--block" data-checkout hidden href="#">Finalizar compra</a><a class="btn btn--block" data-cart-wa target="_blank" rel="noopener" href="#">${WA_ICON}Finalizar pelo WhatsApp</a><a class="btn btn--ghost btn--block btn--sm" href="/carrinho/">Ver carrinho completo</a></div></div></div>
<div class="toast" id="toast" role="status" aria-live="polite"><img alt=""><div><strong data-toast-name></strong><div style="font-size:.84rem;color:var(--muted)">Adicionado ao carrinho</div></div><button class="btn btn--gold btn--sm" type="button" data-open="carrinho">Ver carrinho</button></div>
<div class="lightbox" id="lightbox" aria-hidden="true" role="dialog" aria-label="Foto ampliada"><img alt=""><button class="icon-btn" type="button" data-close aria-label="Fechar">${I('close')}</button></div>
<a class="wa-fab" href="${esc(waUrl(CFG, CFG.waGeneral))}" target="_blank" rel="noopener" aria-label="Falar no WhatsApp">${WA_ICON}</a>`;
}

function footer(cats) {
  const L = SITE.legal || {};
  const legal = [L.companyName, L.cnpj ? 'CNPJ ' + L.cnpj : '', L.address].filter(Boolean).join(', ');
  const pays = (DATA.gateways && DATA.gateways.length) ? DATA.gateways : [];
  return `<footer class="footer"><div class="wrap"><div class="footer__top">
<div class="footer__brand">${LOGO}<p>iPhones novos e seminovos, MacBook, iPad, Apple Watch, AirPods e acessórios, com atendimento direto pelo WhatsApp.</p>
<div class="social"><a href="${esc(SITE.instagram.url)}" target="_blank" rel="noopener" aria-label="Instagram ${esc(SITE.instagram.handle)}">${I('instagram')}</a><a href="${esc(waUrl(CFG, CFG.waGeneral))}" target="_blank" rel="noopener" aria-label="WhatsApp">${WA_ICON}</a></div></div>
<div><h4>Categorias</h4><ul>${cats.filter((c) => c.slug !== 'iphones' && c.slug !== 'outros-smartphones').map((c) => `<li><a href="/loja/${c.slug}/">${esc(c.name)}</a></li>`).join('')}</ul></div>
<div><h4>Atendimento</h4><ul><li><a href="${esc(waUrl(CFG, CFG.waGeneral))}" target="_blank" rel="noopener">WhatsApp</a></li><li><a href="/contato/">Contato</a></li>${WP_URL ? `<li><a href="${esc(WP_URL)}/minha-conta/">Minha conta</a></li><li><a href="${esc(WP_URL)}/acompanhar-pedido/">Acompanhar pedido</a></li>` : ''}<li><a href="/perguntas-frequentes/">Perguntas frequentes</a></li><li><a href="/informacoes-de-entrega/">Informações de entrega</a></li>${L.hours ? `<li>${esc(L.hours)}</li>` : ''}${L.email ? `<li><a href="mailto:${esc(L.email)}">${esc(L.email)}</a></li>` : ''}</ul></div>
<div><h4>Políticas</h4><ul><li><a href="/sobre/">Sobre a BiniiPhones</a></li><li><a href="/trocas-e-devolucoes/">Trocas e devoluções</a></li><li><a href="/politica-de-privacidade/">Política de privacidade</a></li><li><a href="/termos-de-uso/">Termos de uso</a></li></ul></div></div>
${pays.length ? `<div class="footer__pay"><span>Formas de pagamento</span>${pays.map((g) => `<span class="pay">${esc(g)}</span>`).join('')}</div>` : ''}
<div class="footer__legal"><span>© <span data-year>${new Date().getFullYear()}</span> ${esc(SITE.storeName)}. Todos os direitos reservados.</span>${legal ? `<span>${esc(legal)}</span>` : ''}</div></div></footer>`;
}

function page({ path: p, title, desc, body, bodyClass = '', jsonld = [], current = '', image = '/assets/img/og.jpg', noindex = false, with3d = false }) {
  const url = SITE_URL + p;
  const ld = jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('');
  const three = with3d ? `<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>
<script src="/assets/js/binii-3d.js?v=${VERSION}" defer></script>
<script>window.__binii3=true;</script><script type="module">import('${ARTIFACT ? relBase(p) : '/'}assets/js/phone-three.js?v=${VERSION}').catch(function(){window.dispatchEvent(new Event('binii-three-failed'))});</script>` : '';
  const html = `<!doctype html>
<html lang="pt-BR" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website"><meta property="og:site_name" content="BiniiPhones"><meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(SITE_URL + image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#000000">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/assets/img/brand/icon-180.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=Montserrat:wght@500;600;700;800&display=swap">
<link rel="stylesheet" href="/assets/css/site.css?v=${VERSION}">
<script>window.BINII=${JSON.stringify(Object.assign({}, CFG, ARTIFACT ? { base: relBase(p), artifact: true } : {}))};</script>
${three}
<script src="/assets/js/card.js?v=${VERSION}" defer></script>
<script src="/assets/js/app.js?v=${VERSION}" defer></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js" defer></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js" defer></script>
${ld}
</head>
<body class="${bodyClass}">
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
<div class="loader" aria-hidden="true"><svg viewBox="0 0 64 64"><defs><linearGradient id="ld" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e7b8"/><stop offset=".45" stop-color="#c9a24a"/><stop offset="1" stop-color="#7d5f1f"/></linearGradient></defs><rect x="17" y="9" width="30" height="46" rx="8" fill="none" stroke="url(#ld)" stroke-width="1.6" class="mark-stroke"/><path d="M26 19v26M26 19h6.5a5.5 5.5 0 0 1 0 11H26M26 30h7.5a7.5 7.5 0 0 1 0 15H26" fill="none" stroke="url(#ld)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" class="mark-stroke"/></svg><div class="loader__bar"><i></i></div></div>
${header(current)}
<main id="conteudo">${body}</main>
${footer(DATA.categories)}
${overlays()}
</body>
</html>`;
  const file = path.join(OUT, p, p.endsWith('.html') ? '' : 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, ARTIFACT ? relativize(html, relBase(p)) : html);
  if (!noindex) SITEMAP.push(p);
}

/* Caminhos relativos (versão artefato: cada página é um arquivo, sem servidor) */
function relBase(p) {
  const depth = p.endsWith('.html') ? p.split('/').length - 2 : p.split('/').filter(Boolean).length;
  return depth ? '../'.repeat(depth) : './';
}
function relUrl(u, base) {
  const m = u.match(/^([^?#]*)(.*)$/);
  let pth = m[1].slice(1);
  if (pth === '' || pth.endsWith('/')) pth += 'index.html';
  return base + pth + m[2];
}
function relativize(html, base) {
  return html.replace(/(href|src|data-full|action)="(\/(?!\/)[^"]*)"/g, (all, attr, u) => `${attr}="${relUrl(u, base)}"`);
}

/* ---------------- Blocos ---------------- */
const grid = (list, cls = '') => `<ul class="grid rv-seq ${cls}">${list.map((p) => card(p, CFG)).join('')}</ul>`;
const empty = (title, text, cta) => `<div class="empty rv"><strong>${title}</strong><span>${text}</span>${cta || ''}</div>`;
const waBtn = (label, msg, cls = 'btn btn--wa') => `<a class="${cls}" href="${esc(waUrl(CFG, msg))}" target="_blank" rel="noopener">${WA_ICON}${label}</a>`;
const stage = (layout, color, img, alt, extra = '') => `<div class="stage-3d" data-3d data-layout="${esc(layout)}" data-color="${esc(color)}"${extra}><canvas role="img" aria-label="${esc(alt)} em 3D. Arraste para girar."></canvas><img class="fallback" hidden src="${esc(img)}" alt="${esc(alt)}"></div>`;
const crumbs = (items) => `<nav class="crumbs" aria-label="Você está em">${items.map(([l, h], i) => (h && i < items.length - 1 ? `<a href="${h}">${esc(l)}</a>` : `<span>${esc(l)}</span>`)).join(' / ')}</nav>`;
const breadcrumbLD = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, h], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE_URL + (h || '/') })) });

/* ---------------- Páginas ---------------- */
function home() {
  const P = DATA.products;
  const phones = P.filter((p) => p.type === 'iphone' && p.condition !== 'seminovo' && p.condition !== 'usado');
  const spot = P.find((p) => p.slug === SITE.spotlight || p.catalog_slug === SITE.spotlight) || phones[0] || P.find((p) => p.type === 'iphone') || fromLocal()[0];
  const lines = [...new Set(phones.map((p) => p.line).filter(Boolean))];
  const sale = P.filter((p) => p.sale).slice(0, 4);
  const semi = P.filter((p) => p.condition === 'seminovo' || p.condition === 'usado').slice(0, 4);
  const acc = P.filter((p) => (p.cats || []).includes('acessorios')).slice(0, 4);
  const H = SITE.hero;
  const chip = (spot.specs.find((s) => s[0] === 'Chip') || [])[1] || 'Apple';
  const tile = (cls, title, text, href, img) => `<a class="eco__tile ${cls}" href="${href}"><div><h3>${title}</h3><p>${text}</p><span class="go">Ver ${title} ${I('right').replace('<svg', '<svg width="16" height="16"')}</span></div><img src="${img}" alt="" loading="lazy" data-parallax="50"></a>`;
  const body = `
<section class="hero" aria-label="Destaque">
  <div class="hero__bg"><div class="hero__beam"></div></div>
  <div class="wrap hero__grid">
    <div class="hero__copy">
      <h1 class="d1 metal hero__title">${H.lines.map((l) => `<span class="ln"><span>${esc(l)}</span></span>`).join('')}</h1>
      <p class="lead" data-in="2">${esc(H.sub)}</p>
      <div class="hero__ctas" data-in="3"><a class="btn btn--gold" href="/loja/iphones/">Explorar iPhones</a><a class="btn btn--ghost" href="#ofertas">Ver ofertas</a></div>
    </div>
    <div class="hero__stage">${stage(H.model, H.color, '/assets/img/hero.webp', H.caption)}<div class="hero__meta" data-in="4"><i></i>${esc(H.caption)}</div></div>
  </div>
  <div class="scroll-cue" aria-hidden="true">Role para descobrir</div>
</section>

<section class="sec brand-sec glow" aria-label="A marca">
  <div class="wrap">
    <div class="brand-sec__mark">${LOGO_MARK.replace('class="logo__mark"', 'style="width:100%;height:auto"')}</div>
    <p class="brand-sec__word">BINII</p><p class="brand-sec__sub">PHONES</p>
    <div class="brand-sec__line"></div>
    <p class="lead lead--c rv">Uma loja feita para quem leva tecnologia a sério: iPhones novos e seminovos escolhidos a dedo, informação clara sobre cada aparelho e atendimento de verdade, do primeiro “oi” até a entrega.</p>
  </div>
</section>

<section class="spot" aria-label="${esc(spot.name)} em destaque">
  <div class="spot__pin">
    <div class="spot__name" aria-hidden="true"><span>${esc(spot.name.replace('iPhone ', ''))}</span></div>
    ${stage(spot.layout, (spot.colors.find((c) => c.name === 'Prateado') || spot.colors[0]).hex, spot.images.main, spot.name)}
    <div class="spot__beats">
      <div class="beat is-on"><p class="kicker" style="justify-content:center">Em destaque</p><h3 class="d3 metal">${esc(spot.name)}</h3><p>${esc((spot.specs.find((s) => s[0] === 'Tela') || [])[1] || '')}${chip ? ', chip ' + esc(chip) : ''}.</p></div>
      <div class="beat"><h3 class="d3 metal">Escolha a sua cor</h3><p class="spot__colorname">${esc((spot.colors.find((c) => c.name === 'Prateado') || spot.colors[0]).name)}</p><div class="spot__swatches">${spot.colors.map((c) => `<button class="sw-btn" type="button" style="background:${esc(c.hex)}" data-hex="${esc(c.hex)}" aria-label="${esc(c.name)}" aria-pressed="${c === (spot.colors.find((x) => x.name === 'Prateado') || spot.colors[0])}"></button>`).join('')}</div></div>
      <div class="beat"><h3 class="d3 metal">${esc(spot.storage[0])} a ${esc(spot.storage[spot.storage.length - 1])}</h3><p data-price-for="${esc(spot.slug)}">${priceHTML(spot, CFG)}</p><p style="margin-top:18px"><a class="btn btn--gold" href="${spot.url}">Conhecer o ${esc(spot.name)}</a></p></div>
    </div>
    <div class="spot__dots" aria-hidden="true"><i class="is-on"></i><i></i><i></i></div>
  </div>
</section>

<section class="sec" data-rail aria-label="Linha de iPhones">
  <div class="wrap">
    <div class="head"><div><p class="kicker">Linha completa</p><h2 class="d2 metal rv">Escolha seu iPhone</h2><p class="lead">Do iPhone 14 ao 18 Pro Max. Toque em um modelo para ver cores, capacidades e preço.</p></div>
      <div class="rail-nav"><button type="button" data-dir="-1" aria-label="Modelos anteriores">${I('left')}</button><button type="button" data-dir="1" aria-label="Próximos modelos">${I('right')}</button></div></div>
    <div class="lines-tabs" style="margin-bottom:22px"><button class="chip" type="button" data-line="all" aria-pressed="true">Todos</button>${lines.map((l) => `<button class="chip" type="button" data-line="${esc(l)}" aria-pressed="false">${esc(l)}</button>`).join('')}</div>
    <div class="rail">${phones.map((p) => `<article class="model" data-line="${esc(p.line)}"><div class="model__img"><img src="${esc(p.images.main)}" alt="${esc(p.name)}" loading="lazy" width="600" height="600"></div><h3 class="model__name"><a href="${p.url}">${esc(p.name)}</a></h3><div class="model__meta"><span>${esc(p.storage.join(' · '))}</span><span class="sw">${p.colors.map((c) => `<i style="background:${esc(c.hex)}" title="${esc(c.name)}"></i>`).join('')}</span></div><div class="model__price"><div data-price-for="${esc(p.slug)}">${priceHTML(p, CFG)}</div></div></article>`).join('')}</div>
  </div>
</section>

<section class="sec sec--pearl" aria-label="Experiência Apple">
  <div class="wrap">
    <div class="head"><div><p class="kicker" style="color:#7d5f1f">Ecossistema</p><h2 class="d2 metal rv">Experiência Apple</h2><p class="lead">Tudo conversa entre si: iPhone, MacBook, Apple Watch, iPad e AirPods.</p></div></div>
    <div class="eco rv-seq">
      ${tile('eco__tile--a', 'iPhone', 'Novos, seminovos e usados, do 14 ao 18 Pro Max.', '/loja/iphones/', '/assets/img/eco/iphone-costas.webp')}
      ${tile('eco__tile--b', 'MacBook', 'Air e Pro para estudar, trabalhar e criar.', '/loja/macbook/', '/assets/img/eco/macbook.webp')}
      ${tile('eco__tile--c', 'iPad', 'Do mini ao Pro.', '/loja/ipad/', '/assets/img/eco/ipad.webp')}
      ${tile('eco__tile--d', 'Watch', 'Saúde e notificações no pulso.', '/loja/apple-watch/', '/assets/img/eco/watch.webp')}
      ${tile('eco__tile--e', 'AirPods', 'Som que acompanha você.', '/loja/airpods/', '/assets/img/eco/airpods.webp')}
      ${tile('eco__tile--f', 'Acessórios', 'Capas, películas, cabos e carregadores.', '/loja/acessorios/', '/assets/img/acessorios/acc-charger.webp')}
    </div>
  </div>
</section>

<section class="sec" aria-label="Tecnologia em detalhes">
  <div class="wrap">
    <div class="head"><div><p class="kicker">Tecnologia em detalhes</p><h2 class="d2 metal rv">Feito para durar anos</h2><p class="lead">Câmeras, tela, desempenho e acabamento: o que observar na hora de escolher.</p></div></div>
    <div class="tech rv-seq">
      <article class="tech__card" data-zoom><figure><img src="/assets/img/produtos/${spot.rslug}/cameras.webp" alt="" loading="lazy"></figure><h3>Câmeras</h3><p>${esc((spot.specs.find((s) => s[0] === 'Câmeras traseiras') || [])[1] || 'Sistema de câmeras avançado.')}</p></article>
      <article class="tech__card" data-zoom><figure><img src="/assets/img/produtos/${spot.rslug}/frente.webp" alt="" loading="lazy"></figure><h3>Tela</h3><p>${esc((spot.specs.find((s) => s[0] === 'Tela') || [])[1] || '')}</p></article>
      <article class="tech__card" data-zoom><div class="tech__chip"><div><span>${esc(chip)}</span></div></div><h3>Desempenho</h3><p>Chip ${esc(chip)} no ${esc(spot.name)}. Cada modelo traz o chip na página de especificações.</p></article>
      <article class="tech__card" data-zoom><figure><img src="/assets/img/produtos/${spot.rslug}/lateral.webp" alt="" loading="lazy"></figure><h3>Acabamento</h3><p>Estrutura em metal, vidro resistente e botões com toque preciso.</p></article>
    </div>
  </div>
</section>

<section class="sec sec--ink" id="ofertas" aria-label="Ofertas especiais">
  <div class="wrap">
    <div class="offer"><div><p class="kicker">Ofertas especiais</p><h2 class="d2 metal">Seu próximo iPhone está aqui.</h2><p class="lead">Preços promocionais cadastrados pela loja, com etiqueta de desconto automática.</p><p style="margin-top:28px"><a class="btn btn--gold" href="/loja/?ofertas=1">Ver todas as ofertas</a></p></div>
      <div class="offer__img"><img src="/assets/img/produtos/iphone-17-pro-max/traseira.webp" alt="" loading="lazy" data-parallax="70"><img src="/assets/img/produtos/iphone-18-pro/frente.webp" alt="" loading="lazy" data-parallax="40"></div></div>
    ${sale.length ? grid(sale) : empty('Nenhuma oferta ativa neste momento', 'Quando a loja cadastrar um preço promocional, o produto aparece aqui com a etiqueta de desconto.', waBtn('Pedir condição especial', CFG.waGeneral, 'btn btn--ghost btn--sm'))}
  </div>
</section>

<section class="sec" aria-label="Seminovos">
  <div class="wrap">
    <div class="semi-head"><div><p class="kicker">Seminovos</p><h2 class="d2 metal rv">Seminovos com ficha completa</h2>
      <ul class="semi-points"><li>${I('check')}Condição informada</li><li>${I('check')}Armazenamento e cor</li><li>${I('check')}Saúde da bateria de cada aparelho</li></ul></div>
      <a class="btn btn--ghost" href="/loja/iphones-seminovos/">Ver todos os seminovos</a></div>
    ${semi.length ? grid(semi) : empty('Os seminovos aparecem aqui assim que forem cadastrados', 'Cada aparelho é um anúncio próprio, com fotos reais, condição, armazenamento e saúde da bateria.', waBtn('Avise-me quando chegar', 'Olá! Quero ser avisado quando chegarem iPhones seminovos na BiniiPhones.', 'btn btn--wa btn--sm'))}
  </div>
</section>

<section class="sec sec--tight sec--ink" aria-label="Acessórios">
  <div class="wrap">
    <div class="head"><div><p class="kicker">Acessórios</p><h2 class="d2 metal rv">Proteja e carregue</h2></div><a class="link-gold" href="/loja/acessorios/">Ver acessórios</a></div>
    ${grid(acc)}
  </div>
</section>

<section class="sec" aria-label="Por que escolher a BiniiPhones">
  <div class="wrap">
    <div class="head"><h2 class="d2 metal rv">Por que a BiniiPhones?</h2></div>
    <div class="why rv-seq">${(SITE.why || []).map((w) => `<div class="why__it">${I(w.icon)}<h3>${esc(w.title)}</h3><p>${esc(w.text)}</p></div>`).join('')}</div>
  </div>
</section>

<section class="sec sec--tight" aria-label="Instagram">
  <div class="wrap"><div class="insta rv">
    <div><p class="kicker">Instagram</p><p class="insta__handle metal">${esc(SITE.instagram.handle)}</p><p class="lead">Chegadas, lançamentos e bastidores da loja. Siga para ver primeiro.</p><p style="margin-top:24px"><a class="btn btn--gold" href="${esc(SITE.instagram.url)}" target="_blank" rel="noopener">${I('instagram')}Seguir no Instagram</a></p></div>
    ${(SITE.instagram.images || []).length ? `<div class="insta__grid">${SITE.instagram.images.slice(0, 6).map((im) => `<a href="${esc(im.url || SITE.instagram.url)}" target="_blank" rel="noopener"><img src="${esc(im.src)}" alt="Publicação da BiniiPhones no Instagram" loading="lazy"></a>`).join('')}</div>` : `<div class="insta__mark" aria-hidden="true">${LOGO_MARK.replace('class="logo__mark"', '')}</div>`}
  </div></div>
</section>

${(DATA.reviews || []).length ? `<section class="sec sec--tight" aria-label="Avaliações"><div class="wrap"><div class="head"><h2 class="d2 metal rv">Quem comprou, avalia</h2></div><div class="reviews rv-seq">${DATA.reviews.slice(0, 6).map((r) => `<figure class="review"><div class="stars" aria-label="${r.rating} de 5 estrelas">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div><blockquote>${esc(r.text)}</blockquote><figcaption><strong>${esc(r.author)}</strong>${esc(r.product)}${r.verified ? ', compra verificada' : ''}</figcaption></figure>`).join('')}</div></div></section>` : ''}

<section class="sec final" aria-label="Encontre seu iPhone">
  <div class="wrap"><h2 class="d1 metal">Encontre seu<br>próximo iPhone.</h2><a class="btn btn--gold" href="/loja/">Explorar a loja</a></div>
</section>`;
  page({ path: '/', title: 'BiniiPhones | iPhones novos e seminovos, Apple e acessórios', desc: 'Seu próximo iPhone começa aqui. iPhones novos e seminovos, MacBook, iPad, Apple Watch, AirPods e acessórios na BiniiPhones, com atendimento pelo WhatsApp.', body, bodyClass: 'home', current: '/', with3d: true,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Store', name: 'BiniiPhones', url: SITE_URL + '/', logo: SITE_URL + '/assets/img/brand/icon-512.png', sameAs: [SITE.instagram.url], ...(SITE.legal.address ? { address: SITE.legal.address } : {}), ...(SITE.legal.phone ? { telephone: SITE.legal.phone } : {}) },
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'BiniiPhones', url: SITE_URL + '/', potentialAction: { '@type': 'SearchAction', target: SITE_URL + '/loja/?q={search_term_string}', 'query-input': 'required name=search_term_string' } }] });
}

function shopPage(catSlug) {
  const cats = DATA.categories;
  const cat = cats.find((c) => c.slug === catSlug);
  const all = DATA.products;
  const list = catSlug ? all.filter((p) => (p.cats || []).includes(catSlug)) : all;
  const uniq = (arr) => [...new Set(arr)];
  const lines = uniq(all.map((p) => p.line).filter(Boolean)).sort().reverse();
  const storages = ['128 GB', '256 GB', '512 GB', '1 TB', '2 TB'].filter((s) => all.some((p) => (p.storage || []).includes(s)));
  const colors = []; const seenC = new Set();
  all.forEach((p) => (p.colors || []).forEach((c) => { if (!seenC.has(c.name)) { seenC.add(c.name); colors.push(c); } }));
  const cnt = (f) => all.filter(f).length;
  const title = cat ? cat.name : 'Loja';
  const desc = cat ? `${cat.name} na BiniiPhones: compare modelos, cores, capacidades, condição e preço.` : 'Todos os produtos da BiniiPhones: iPhones novos e seminovos, MacBook, iPad, Apple Watch, AirPods e acessórios.';
  const opt = (name, value, label, count, extra = '') => `<label class="opt"><input type="checkbox" name="${name}" value="${esc(value)}"${extra}> ${esc(label)}${count != null ? `<small>${count}</small>` : ''}</label>`;
  const body = `
<section class="page-top"><div class="wrap">${crumbs([['Início', '/'], ['Loja', '/loja/'], ...(cat ? [[cat.name, null]] : [])])}<h1 class="d2 metal">${esc(title)}</h1></div></section>
<div class="wrap shop" data-shop data-cat="${esc(catSlug || '')}">
  <form class="filters" id="filtros" aria-label="Filtros">
    <div class="filters__grab"></div>
    <div class="fgroup"><h3>Categoria</h3>${[['', 'Todas', all.length], ...cats.filter((c) => c.slug !== 'outros-smartphones').map((c) => [c.slug, c.name, cnt((p) => (p.cats || []).includes(c.slug))])].map(([v, l, n]) => `<label class="opt"><input type="radio" name="categoria" value="${v}" data-label="${esc(l)}"${v === (catSlug || '') ? ' checked' : ''}> ${esc(l)}<small>${n}</small></label>`).join('')}</div>
    <div class="fgroup"><h3>Modelo</h3>${lines.map((l) => opt('modelo', l, l, cnt((p) => p.line === l))).join('')}</div>
    <div class="fgroup"><h3>Preço (R$)</h3><div class="range"><input type="number" name="min" inputmode="numeric" min="0" placeholder="Mínimo" aria-label="Preço mínimo"><input type="number" name="max" inputmode="numeric" min="0" placeholder="Máximo" aria-label="Preço máximo"></div></div>
    <div class="fgroup"><h3>Armazenamento</h3>${storages.map((s) => opt('armazenamento', s, s, cnt((p) => (p.storage || []).includes(s)))).join('')}</div>
    <div class="fgroup"><h3>Cor</h3>${colors.map((c) => `<label class="opt"><input type="checkbox" name="cor" value="${esc(c.name)}"> <span class="sw"><i style="background:${esc(c.hex)}"></i></span> ${esc(c.name)}</label>`).join('')}</div>
    <div class="fgroup"><h3>Condição</h3>${[['novo', 'Novo'], ['seminovo', 'Seminovo'], ['usado', 'Usado']].map(([v, l]) => opt('condicao', v, l, cnt((p) => p.condition === v))).join('')}</div>
    <div class="fgroup"><h3>Disponibilidade</h3>${opt('disponivel', '1', 'Disponível para compra imediata', null)}${opt('ofertas', '1', 'Em oferta', null)}</div>
    <div class="filters__done"><button class="btn btn--gold btn--block" type="button" data-close>Ver resultados</button></div>
  </form>
  <div>
    <div class="shop__bar"><span class="shop__count">${list.length} produtos</span><div style="display:flex;gap:8px"><button class="btn btn--ghost btn--sm filter-btn" type="button" data-open="filtros" aria-controls="filtros">${I('filter')}Filtrar</button>
      <select class="select" name="ordem" aria-label="Ordenar"><option value="relevancia">Relevância</option><option value="menor">Menor preço</option><option value="maior">Maior preço</option><option value="novos">Mais recentes</option></select></div></div>
    <div class="active-filters"></div>
    <ul class="grid">${list.map((p) => card(p, CFG)).join('')}</ul>
    <div data-shop-empty hidden>${empty('Nenhum produto com esses filtros', 'Tire alguns filtros ou fale com a gente: podemos ter o aparelho que você procura.', `<button class="btn btn--ghost btn--sm" type="button" data-clear>Limpar filtros</button>`)}</div>
  </div>
</div>`;
  const p = catSlug ? `/loja/${catSlug}/` : '/loja/';
  page({ path: p, title: `${title} | BiniiPhones`, desc, body, current: catSlug === 'iphones' ? '/loja/iphones/' : catSlug === 'acessorios' ? '/loja/acessorios/' : '', jsonld: [breadcrumbLD([['Início', '/'], ['Loja', '/loja/'], ...(cat ? [[cat.name, p]] : [])])] });
}

function productPage(p) {
  const isPhone = p.type === 'iphone';
  const spec = (k) => (p.specs.find((s) => s[0] === k) || [])[1] || '';
  const related = DATA.products.filter((x) => x.slug !== p.slug && (isPhone ? x.type === 'iphone' && (x.line === p.line || x.condition !== 'novo') : (x.cats || [])[0] === (p.cats || [])[0])).slice(0, 4);
  const more = related.length < 4 ? DATA.products.filter((x) => x.slug !== p.slug && !related.includes(x) && x.type === p.type).slice(0, 4 - related.length) : [];
  const L = SITE.legal || {};
  const warranty = p.warranty || L.warranty || '';
  const cond = p.condition ? p.condition.charAt(0).toUpperCase() + p.condition.slice(1) : 'Consultar';
  const pdata = { slug: p.slug, name: p.name, layout: p.layout, cc: p.cc, storage: p.storage || [], colors: p.colors || [], images: p.images, price: p.price, regular: p.regular, sale: p.sale, priceFrom: p.priceFrom, installments: p.installments, stock: p.stock, qty: p.qty, variations: p.variations || [], wcId: p.wcId };
  const gallery = [...p.images.gallery, ...(isPhone ? (p.colors || []).filter((c) => p.images.colors[c.slug]).map((c) => ({ src: p.images.colors[c.slug], label: c.name })) : [])];
  const crumbItems = [['Início', '/'], [isPhone ? 'iPhones' : 'Loja', isPhone ? '/loja/iphones/' : '/loja/'], [p.name, null]];
  const pillsStorage = (p.storage || []).length ? `<div class="opt-g"><p>Armazenamento: <span data-sel-label="storage">escolha</span></p><div class="pills">${p.storage.map((s) => `<button class="pill" type="button" data-opt="storage" data-val="${esc(s)}" aria-pressed="false">${esc(s)}</button>`).join('')}</div></div>` : '';
  const pillsColor = (p.colors || []).length ? `<div class="opt-g"><p>Cor: <span data-sel-label="color">escolha</span></p><div class="pills">${p.colors.map((c) => `<button class="sw-btn" type="button" data-opt="color" data-val="${esc(c.name)}" style="background:${esc(c.hex)}" aria-label="${esc(c.name)}" aria-pressed="false"></button>`).join('')}</div></div>` : '';
  const msg = CFG.waProduct.replace('{produto}', p.name);
  const body = `
<section class="p-hero"><div class="wrap">${crumbs(crumbItems)}
<div class="p-hero__grid">
  <div class="gal">
    <div class="gal__main skel" role="button" tabindex="0" aria-label="Ampliar foto"><img src="${esc(p.images.main)}" alt="${esc(p.name)}" width="1000" height="1000" fetchpriority="high"><div class="badges">${p.condition ? `<span class="tag tag--${esc(p.condition)}">${esc(cond)}</span>` : '<span></span>'}${p.sale && p.regular ? `<span class="tag tag--sale">-${Math.round((1 - p.price / p.regular) * 100)}%</span>` : ''}</div></div>
    ${gallery.length > 1 ? `<div class="gal__thumbs" role="group" aria-label="Fotos">${gallery.map((g, i) => `<button type="button" data-full="${esc(g.src)}" aria-current="${i === 0}" aria-label="${esc(g.label)}"><img src="${esc(g.src)}" alt="" loading="lazy" width="120" height="120"></button>`).join('')}</div>` : ''}
    ${p.images.illustrative ? '<p class="note" style="margin-top:10px">Imagens ilustrativas geradas a partir do modelo 3D. Fotos reais do aparelho com a loja.</p>' : ''}
  </div>
  <div class="buy">
    <p class="kicker">${esc(p.line || ((DATA.categories.find((c) => c.slug === (p.cats || [])[0]) || {}).name) || 'BiniiPhones')}</p>
    <h1>${esc(p.name)}</h1>
    ${p.short ? `<p class="buy__lede">${esc(p.short)}</p>` : ''}
    <div class="buy__price"><div data-pprice>${priceHTML(p, CFG)}</div><span class="stock stock--ask" data-pstock>Consulte a disponibilidade</span></div>
    <dl class="facts"><div><dt>Condição</dt><dd>${esc(cond)}</dd></div>${p.storage && p.storage.length ? `<div><dt>Armazenamento</dt><dd>${esc(p.storage.length > 1 ? p.storage[0] + ' a ' + p.storage[p.storage.length - 1] : p.storage[0])}</dd></div>` : ''}${p.battery && p.condition !== 'novo' ? `<div><dt>Saúde da bateria</dt><dd><span class="battery"><span class="battery__bar"><i style="width:${+p.battery}%"></i></span>${+p.battery}%</span></dd></div>` : warranty ? `<div><dt>Garantia</dt><dd>${esc(warranty.split(/[.;]/)[0].slice(0, 40))}</dd></div>` : ''}</dl>
    ${pillsStorage}${pillsColor}
    <div class="buy__ctas">
      <p class="note" data-buy-hint hidden>Escolha armazenamento e cor para comprar.</p>
      <p class="note" data-ask-hint${p.price ? ' hidden' : ''}>Preço e disponibilidade sob consulta: chame no WhatsApp com a capacidade e a cor escolhidas.</p>
      <button class="btn btn--gold btn--block" type="button" data-buy="now" disabled>Comprar agora</button>
      <div class="row"><button class="btn btn--ghost" type="button" data-buy="cart" disabled>${I('bag')}Adicionar ao carrinho</button><a class="btn btn--wa" data-pwa href="${esc(waUrl(CFG, msg))}" target="_blank" rel="noopener">${WA_ICON}Comprar pelo WhatsApp</a></div>
    </div>
    <ul class="trust">${warranty ? `<li>${I('shield')}<span><strong>Garantia:</strong> ${esc(warranty)}</span></li>` : ''}${L.shippingNote ? `<li>${I('truck')}<span>${esc(L.shippingNote)}</span></li>` : ''}<li>${I('card')}<span>${WP_URL ? 'Pagamento por Pix ou cartão no checkout seguro. Frete calculado pelo CEP.' : 'Pedido finalizado com a equipe pelo WhatsApp: disponibilidade, frete e pagamento confirmados na conversa.'}</span></li></ul>
  </div>
</div></div></section>

${isPhone ? `<section class="sec sec--ink" aria-label="${esc(p.name)} em 3D"><div class="wrap p3d">
  <div class="p3d__stage">${stage(p.layout, p.colors[0] ? p.colors[0].hex : '#2b2c2e', p.images.main, p.name)}</div>
  <div><p class="kicker">Em 3D</p><h2 class="d2 metal rv">Veja de todos os ângulos</h2><p class="lead">Arraste para girar. Escolha uma cor e um ângulo.</p>
    <div class="views">${[['front', 'Frente', 'front'], ['back', 'Traseira', 'back'], ['camera', 'Câmeras', 'camera'], ['screen', 'Tela', 'screen'], ['side', 'Lateral', 'side']].map(([v, l, ic]) => `<button type="button" data-view="${v}" aria-pressed="${v === 'front'}">${I(ic)}${l}</button>`).join('')}</div>
    <p class="ctrl-label" style="color:var(--muted);margin:0 0 10px">Cor: <span data-colorname>${esc(p.colors[0] ? p.colors[0].name : '')}</span></p>
    <div class="pills">${p.colors.map((c, i) => `<button class="sw-btn" type="button" data-hex="${esc(c.hex)}" aria-label="${esc(c.name)}" aria-pressed="${i === 0}"></button>`).join('').replace(/<button class="sw-btn" type="button" data-hex="([^"]+)"/g, '<button class="sw-btn" type="button" style="background:$1" data-hex="$1"')}</div>
  </div></div></section>

${p.colors.length > 1 ? `<section class="sec sec--tight" aria-label="Cores"><div class="wrap"><div class="head"><h2 class="d2 metal rv">${p.colors.length} cores</h2></div><div class="colors-row">${p.colors.map((c) => `<figure class="color-card" style="margin:0"><img src="${esc(p.images.colors[c.slug] || p.images.main)}" alt="${esc(p.name)} ${esc(c.name)}" loading="lazy" width="640" height="640"><p><span class="sw"><i style="background:${esc(c.hex)}"></i></span>${esc(c.name)}</p></figure>`).join('')}</div></div></section>` : ''}` : ''}

${p.specs.length || (p.storage || []).length ? `<section class="sec sec--tight" aria-label="Especificações"><div class="wrap">
  <div class="head"><h2 class="d2 metal rv">Especificações</h2></div>
  ${isPhone ? `<div class="specs-grid rv-seq">
    <div class="spec">${I('screen')}<h3>Tela</h3><p>${esc(spec('Tela') || 'Consulte')}</p></div>
    <div class="spec">${I('chip')}<h3>Desempenho</h3><p>${esc(spec('Chip') ? 'Chip ' + spec('Chip') : 'Consulte')}</p></div>
    <div class="spec">${I('camera')}<h3>Câmeras</h3><p>${esc(spec('Câmeras traseiras') || 'Consulte')}</p></div>
    <div class="spec">${I('storage')}<h3>Armazenamento</h3><p>${esc((p.storage || []).join(', '))}</p></div></div>` : ''}
  <table class="table" style="margin-top:28px"><tbody>
    <tr><th scope="row">Modelo</th><td>${esc(p.name)}</td></tr>
    ${(p.storage || []).length ? `<tr><th scope="row">Capacidade</th><td>${esc(p.storage.join(', '))}</td></tr>` : ''}
    ${(p.colors || []).length ? `<tr><th scope="row">Cores</th><td>${esc(p.colors.map((c) => c.name).join(', '))}</td></tr>` : ''}
    <tr><th scope="row">Condição</th><td>${esc(cond)}</td></tr>
    ${p.battery && p.condition !== 'novo' ? `<tr><th scope="row">Saúde da bateria</th><td>${+p.battery}%</td></tr>` : ''}
    ${warranty ? `<tr><th scope="row">Garantia</th><td>${esc(warranty)}</td></tr>` : ''}
    ${p.specs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
  </tbody></table>
  ${p.desc ? `<div class="prose" style="margin-top:34px">${p.desc}</div>` : ''}
</div></section>` : ''}

${related.length + more.length ? `<section class="sec sec--tight sec--ink" aria-label="Relacionados"><div class="wrap"><div class="head"><h2 class="d2 metal rv">Você também pode gostar</h2></div>${grid([...related, ...more])}</div></section>` : ''}

<div class="buybar"><div>${esc(p.name)}<strong>${p.price ? money(p.price) : esc(CFG.askLabel)}</strong></div><a class="btn btn--gold btn--sm" href="#conteudo" onclick="document.querySelector('.buy').scrollIntoView({behavior:'smooth'});return false">Comprar</a><a class="btn btn--wa btn--sm" data-pwa href="${esc(waUrl(CFG, msg))}" target="_blank" rel="noopener" aria-label="WhatsApp">${WA_ICON}</a></div>
<script type="application/json" id="pdata">${JSON.stringify(pdata).replace(/</g, '\\u003c')}</script>`;
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, image: [SITE_URL + p.images.main], description: p.short || `${p.name} na BiniiPhones.`, sku: p.slug, brand: { '@type': 'Brand', name: /iphone|ipad|macbook|apple|airpods/i.test(p.name) ? 'Apple' : 'BiniiPhones' } };
  if (p.price) ld.offers = { '@type': 'Offer', url: SITE_URL + p.url, priceCurrency: 'BRL', price: p.price.toFixed(2), availability: p.stock === 'outofstock' ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', itemCondition: { novo: 'https://schema.org/NewCondition', seminovo: 'https://schema.org/RefurbishedCondition', usado: 'https://schema.org/UsedCondition' }[p.condition] || 'https://schema.org/NewCondition' };
  page({ path: p.url, title: `${p.name}${p.condition && p.condition !== 'novo' ? ' ' + cond : ''} | BiniiPhones`, desc: p.short || `${p.name} na BiniiPhones. Veja cores, capacidades, condição e preço.`, body, bodyClass: 'has-buybar', with3d: isPhone, image: p.images.main, jsonld: [ld, breadcrumbLD(crumbItems.map(([l, h]) => [l, h || p.url]))] });
}

function textPage(slug, title, desc, html, extra = {}) {
  page({ path: `/${slug}/`, title: `${title} | BiniiPhones`, desc, current: `/${slug}/`, body: `<section class="page-top"><div class="wrap">${crumbs([['Início', '/'], [title, null]])}<h1 class="d2 metal">${esc(title)}</h1></div></section><div class="wrap" style="padding-bottom:110px"><div class="prose">${html}</div></div>`, ...extra });
}

function legalPages() {
  const L = SITE.legal || {};
  const seller = [L.companyName || 'BiniiPhones', L.cnpj ? 'CNPJ ' + L.cnpj : '', L.address].filter(Boolean).join(', ');
  const wa = (t) => `<a href="${esc(waUrl(CFG, CFG.waGeneral))}" target="_blank" rel="noopener">${t}</a>`;
  textPage('sobre', 'Sobre a BiniiPhones', 'Conheça a BiniiPhones: iPhones novos e seminovos, produtos Apple e acessórios com atendimento próximo.', `
<p>A BiniiPhones vende iPhones novos e seminovos, MacBook, iPad, Apple Watch, AirPods e acessórios, com atendimento direto pelo WhatsApp.</p>
<p>Cada anúncio informa o que importa na hora de decidir: condição, armazenamento, cor e, nos seminovos, a saúde da bateria.</p>
${L.companyName ? `<p><strong>Razão social:</strong> ${esc(L.companyName)}</p>` : ''}${L.cnpj ? `<p><strong>CNPJ:</strong> ${esc(L.cnpj)}</p>` : ''}${L.address ? `<p><strong>Endereço:</strong> ${esc(L.address)}</p>` : ''}
<p><a class="btn btn--gold" href="/loja/">Ver a loja</a></p>`);
  textPage('perguntas-frequentes', 'Perguntas frequentes', 'Dúvidas sobre compra, seminovos, bateria, garantia, pagamento, frete e trocas na BiniiPhones.', `<div class="faq">
${[['Qual a diferença entre novo, seminovo e usado?', 'Novo é o aparelho sem uso anterior. Seminovo e usado já tiveram dono; a condição, a saúde da bateria e a garantia de cada aparelho aparecem no anúncio.'],
  ['Como vejo a saúde da bateria?', 'Nos seminovos e usados, a porcentagem aparece no anúncio. Se quiser, peça fotos e vídeo do aparelho pelo WhatsApp antes de comprar.'],
  ['Os aparelhos têm garantia?', (L.warranty ? esc(L.warranty) + ' ' : 'A garantia de cada aparelho aparece no anúncio. ') + 'Todo produto também tem a garantia legal de 90 dias para defeitos, prevista no Código de Defesa do Consumidor.'],
  ['Quais são as formas de pagamento?', (DATA.gateways && DATA.gateways.length ? 'Aceitamos: ' + esc(DATA.gateways.join(', ')) + '.' : 'Pix e cartão no checkout, conforme os meios ativos na loja.') + ' Também é possível combinar pelo WhatsApp.'],
  ['Quanto custa o frete?', WP_URL ? 'O valor e o prazo são calculados pelo CEP no checkout, antes do pagamento.' : 'Informe seu CEP pelo WhatsApp e passamos valor e prazo antes de fechar o pedido.'],
  ['Como acompanho meu pedido?', WP_URL ? `Em <a href="${esc(WP_URL)}/minha-conta/">Minha conta</a> ou em <a href="${esc(WP_URL)}/acompanhar-pedido/">Acompanhar pedido</a>.` : `Pelo ${wa('WhatsApp')}, com o número do pedido.`],
  ['Posso desistir da compra?', 'Em compras pela internet, você pode desistir em até 7 dias após receber o produto (art. 49 do CDC). Veja a <a href="/trocas-e-devolucoes/">política de trocas</a>.']]
  .map(([q, a]) => `<details><summary>${q}</summary><div><p>${a}</p></div></details>`).join('')}</div>`);
  textPage('politica-de-privacidade', 'Política de privacidade', 'Como a BiniiPhones trata dados pessoais, conforme a LGPD.', `
<p>Esta política explica como a ${esc(SITE.storeName)} trata dados pessoais de quem usa este site, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
<h2>Controlador</h2><p>${esc(seller)}.</p>
<h2>Dados que coletamos</h2><ul><li>Pedido e cadastro: nome, CPF, e-mail, telefone e endereço de entrega.</li><li>Pagamento: processado pela empresa de pagamento escolhida no checkout; a loja não armazena os dados completos do cartão.</li><li>Mensagens enviadas pelo formulário de contato ou pelo WhatsApp.</li><li>No seu navegador: o carrinho fica salvo localmente (localStorage) para você não perder os itens. Não usamos cookies de publicidade.</li></ul>
<h2>Para que usamos</h2><ul><li>Processar e entregar pedidos, emitir documentos fiscais e prestar atendimento (execução de contrato e obrigação legal).</li><li>Prevenir fraudes e manter o site seguro (legítimo interesse).</li><li>Enviar ofertas, somente com o seu consentimento.</li></ul>
<h2>Compartilhamento</h2><p>Com empresas de pagamento, transportadoras e serviços de hospedagem, apenas no necessário, e com autoridades quando a lei exigir.</p>
<h2>Seus direitos</h2><p>Confirmação, acesso, correção, anonimização, portabilidade, eliminação e informação sobre compartilhamento (art. 18 da LGPD). Fale com a gente pelo ${wa('WhatsApp')}${L.email ? ` ou pelo e-mail ${esc(L.email)}` : ''}.</p>`);
  textPage('trocas-e-devolucoes', 'Trocas e devoluções', 'Direito de arrependimento, garantia e como solicitar trocas na BiniiPhones.', `
<h2>Direito de arrependimento</h2><p>Em compras online, você pode desistir em até ${+(L.returnsDays || 7)} dias corridos a partir do recebimento (art. 49 do CDC), com devolução integral do valor pago.</p>
<h2>Produto com defeito</h2><p>Todo produto tem garantia legal de 90 dias para defeitos (art. 26 do CDC).${L.warranty ? ' Além dela, a loja oferece: ' + esc(L.warranty) : ''}</p>
<h2>Como solicitar</h2><p>Fale com a gente pelo ${wa('WhatsApp')} com o número do pedido. Orientamos o envio e, quando for o caso, a coleta.</p>`);
  textPage('termos-de-uso', 'Termos de uso', 'Termos de uso do site e das compras na BiniiPhones.', `
<p>Ao usar este site e comprar na ${esc(SITE.storeName)}, você concorda com estes termos.</p>
<h2>Produtos e preços</h2><p>Imagens podem ser ilustrativas. Condição, armazenamento, cor, saúde da bateria (quando aplicável) e garantia de cada aparelho estão no anúncio. Preços e disponibilidade podem mudar; vale o valor exibido na finalização da compra.</p>
<h2>Pedidos</h2><p>O pedido é confirmado após a aprovação do pagamento. Se um produto ficar indisponível, você escolhe outro item ou recebe o reembolso integral.</p>
<h2>Vendedor</h2><p>${esc(seller)}.</p>`);
  textPage('informacoes-de-entrega', 'Informações de entrega', 'Frete, prazos e acompanhamento de pedidos na BiniiPhones.', `
<p>${WP_URL ? 'O valor e o prazo do frete são calculados pelo CEP no checkout, antes do pagamento.' : 'Informe seu CEP pelo WhatsApp: passamos valor e prazo do frete antes de fechar o pedido.'}</p>
<p>O prazo começa a contar após a aprovação do pagamento. Quando o pedido for enviado, você recebe o código de rastreio.</p>
${L.shippingNote ? `<p>${esc(L.shippingNote)}</p>` : ''}`);
  // Contato com Netlify Forms (proteção contra spam e consentimento LGPD)
  textPage('contato', 'Contato', 'Fale com a BiniiPhones pelo WhatsApp, e-mail ou formulário.', `
<p>O jeito mais rápido é o WhatsApp.</p><p>${waBtn('Chamar no WhatsApp', CFG.waGeneral)}</p>
${L.email ? `<p><strong>E-mail:</strong> <a href="mailto:${esc(L.email)}">${esc(L.email)}</a></p>` : ''}${L.phone ? `<p><strong>Telefone:</strong> ${esc(L.phone)}</p>` : ''}${L.hours ? `<p><strong>Horário:</strong> ${esc(L.hours)}</p>` : ''}${L.address ? `<p><strong>Endereço:</strong> ${esc(L.address)}</p>` : ''}
<h2>Envie uma mensagem</h2>
<form class="form" name="contato" method="POST" action="/contato/obrigado/" data-netlify="true" netlify-honeypot="empresa">
<input type="hidden" name="form-name" value="contato"><p hidden><label>Não preencha: <input name="empresa"></label></p>
<div class="field"><label for="f-nome">Nome</label><input id="f-nome" name="nome" required autocomplete="name"></div>
<div class="field"><label for="f-email">E-mail</label><input id="f-email" type="email" name="email" required autocomplete="email"></div>
<div class="field"><label for="f-tel">WhatsApp</label><input id="f-tel" type="tel" name="telefone" autocomplete="tel" inputmode="tel"></div>
<div class="field"><label for="f-msg">Mensagem</label><textarea id="f-msg" name="mensagem" required></textarea></div>
<label class="check"><input type="checkbox" name="consentimento" value="sim" required> Concordo com o uso dos meus dados para responder este contato, conforme a <a href="/politica-de-privacidade/">Política de privacidade</a>.</label>
<button class="btn btn--gold" type="submit">Enviar mensagem</button></form>`);
  textPage('contato/obrigado', 'Mensagem enviada', 'Recebemos sua mensagem.', `<p>Recebemos sua mensagem e respondemos em breve pelo e-mail ou WhatsApp informado.</p><p><a class="btn btn--gold" href="/loja/">Voltar para a loja</a></p>`, { noindex: true });
  textPage('carrinho', 'Carrinho', 'Seu carrinho na BiniiPhones.', `<div data-cart-lines></div><div data-cart-foot hidden style="max-width:460px;margin-top:24px;display:grid;gap:10px"><div class="sum"><span>Subtotal</span><strong data-cart-total>—</strong></div><p class="note" data-cart-note></p><a class="btn btn--gold btn--block" data-checkout hidden href="#">Finalizar compra</a><a class="btn btn--block" data-cart-wa target="_blank" rel="noopener" href="#">${WA_ICON}Finalizar pelo WhatsApp</a></div>`, { noindex: true });
}

/* ---------------- Arquivos de infraestrutura ---------------- */
function infra() {
  const SM = SITEMAP.filter((p) => !p.includes('obrigado') && !p.includes('carrinho'));
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${SM.map((p) => `  <url><loc>${SITE_URL}${p}</loc><changefreq>${p === '/' || p.startsWith('/loja') ? 'daily' : 'weekly'}</changefreq><priority>${p === '/' ? '1.0' : p.startsWith('/iphone/') ? '0.9' : '0.7'}</priority></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /carrinho/\nDisallow: /contato/obrigado/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  const wp = WP_URL ? ' ' + WP_URL : '';
  const csp = `default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:${wp}; connect-src 'self' https://cdn.jsdelivr.net${wp}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'${wp}; upgrade-insecure-requests`;
  fs.writeFileSync(path.join(OUT, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()\n  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  Content-Security-Policy: ${csp}\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/data/*\n  Cache-Control: public, max-age=300\n`);
  fs.writeFileSync(path.join(OUT, '_redirects'), `/seminovos   /loja/iphones-seminovos/   301\n/ofertas     /loja/?ofertas=1          301\n/iphones     /loja/iphones/            301\n/conta       ${WP_URL ? WP_URL + '/minha-conta/' : '/contato/'}   302\n/checkout    /carrinho/                302\n`);
  fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), JSON.stringify({ name: 'BiniiPhones', short_name: 'BiniiPhones', start_url: '/', display: 'standalone', background_color: '#000000', theme_color: '#000000', icons: [{ src: '/assets/img/brand/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/assets/img/brand/icon-512.png', sizes: '512x512', type: 'image/png' }] }));
  fs.copyFileSync(path.join(ROOT, 'assets/img/brand/mark.svg'), path.join(OUT, 'favicon.svg'));
  fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'data/catalog.json'), JSON.stringify({ products: DATA.products, categories: DATA.categories }));
  page({ path: '/404.html', title: 'Página não encontrada | BiniiPhones', desc: 'Página não encontrada.', noindex: true, body: `<section class="sec final" style="min-height:80vh;display:grid;align-items:center"><div class="wrap"><h1 class="d1 metal">404</h1><p class="lead lead--c">Esta página não existe ou mudou de endereço.</p><p style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:28px"><a class="btn btn--gold" href="/loja/">Ir para a loja</a><button class="btn btn--ghost" type="button" data-open="busca">Pesquisar</button></p></div></section>` });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

/* ---------------- Execução ---------------- */
const SITEMAP = [];
let DATA;
(async () => {
  const wp = await fromWordPress();
  DATA = wp
    ? { products: mergeWp(wp), categories: LOCAL.categories, reviews: wp.reviews || [], gateways: wp.gateways || [] }
    : { products: fromLocal(), categories: LOCAL.categories, reviews: [], gateways: [] };
  if (wp && wp.settings) {
    const s = wp.settings;
    if (s.whatsapp_number && !process.env.WHATSAPP_NUMBER) CFG.whatsapp = s.whatsapp_number;
    if (s.whatsapp_message_product) CFG.waProduct = s.whatsapp_message_product;
    if (s.whatsapp_message_general) CFG.waGeneral = s.whatsapp_message_general;
    if (s.installments_default) CFG.installments = +s.installments_default;
    CFG.interestFree = !!s.installments_interest_free;
    SITE.legal = { ...SITE.legal, companyName: s.company_name || '', cnpj: s.cnpj || '', address: s.store_address || '', email: s.store_email || '', phone: s.store_phone || '', hours: s.store_hours || '', warranty: s.warranty_default || '', shippingNote: s.shipping_note || '', returnsDays: s.returns_days || 7 };
    if (s.instagram_url) SITE.instagram.url = s.instagram_url;
    if (Array.isArray(s.why) && s.why.length) SITE.why = s.why;
  }
  // Categoria "iphones" agrupa novos, seminovos e usados
  DATA.products.forEach((p) => { if (p.type === 'iphone' && !(p.cats || []).includes('iphones')) p.cats = ['iphones', ...(p.cats || [])]; });
  DATA.products.sort((a, b) => (b.rank || 0) - (a.rank || 0));

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
  home();
  shopPage('');
  DATA.categories.forEach((c) => shopPage(c.slug));
  DATA.products.forEach(productPage);
  legalPages();
  infra();
  const n = fs.readdirSync(OUT, { recursive: true }).filter((f) => String(f).endsWith('.html')).length;
  console.log(`Build concluído: ${n} páginas, ${DATA.products.length} produtos${WP_URL ? ' (WordPress conectado)' : ' (catálogo local, sem preços)'}.`);
})().catch((e) => { console.error(e); process.exit(1); });
