/* BINII PHONES — interações do site (sem dependências obrigatórias).
   GSAP/ScrollTrigger e Three.js são carregados por CDN e usados quando disponíveis;
   sem eles, tudo continua funcionando com recursos nativos do navegador. */
(function () {
  'use strict';
  var CFG = window.BINII || {};
  var D = document, root = D.documentElement;
  var $ = function (s, c) { return (c || D).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || D).querySelectorAll(s)); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var money = function (v) { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v || 0); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  root.classList.remove('no-js');
  var R = function (u) { return window.BiniiRel ? window.BiniiRel(u) : u; };

  /* ---------- Tela de carregamento (só na primeira visita da sessão) ---------- */
  var seen = false; try { seen = sessionStorage.getItem('binii_seen') === '1'; sessionStorage.setItem('binii_seen', '1'); } catch (e) {}
  function ready() { root.classList.add('is-ready'); }
  if (seen || reduce) ready();
  else { var t0 = performance.now(); window.addEventListener('load', function () { setTimeout(ready, Math.max(0, 1150 - (performance.now() - t0))); }); setTimeout(ready, 2600); }

  /* ---------- Cabeçalho ---------- */
  var header = $('.header');
  function onScroll() { if (header) header.classList.toggle('is-solid', scrollY > 20); }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  $$('.nav__drop').forEach(function (b) {
    b.addEventListener('click', function () { b.setAttribute('aria-expanded', b.getAttribute('aria-expanded') === 'true' ? 'false' : 'true'); });
  });

  /* ---------- Painéis (menu mobile, busca, carrinho, filtros) ---------- */
  var openPanel = null;
  function setPanel(el, open) {
    if (!el) return;
    el.classList.toggle('is-open', open);
    el.setAttribute('aria-hidden', open ? 'false' : 'true');
    D.body.style.overflow = open ? 'hidden' : '';
    openPanel = open ? el : null;
    $$('[aria-controls="' + el.id + '"]').forEach(function (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
    if (open) setTimeout(function () { var f = $('input[type=search], button, a', el); if (f) f.focus(); }, 60);
  }
  $$('[data-open]').forEach(function (b) { b.addEventListener('click', function () { setPanel(D.getElementById(b.dataset.open), true); }); });
  $$('[data-close]').forEach(function (b) { b.addEventListener('click', function () { setPanel(b.closest('.mnav, .search, .drawer, .filters, .lightbox'), false); }); });
  D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openPanel) setPanel(openPanel, false); });
  var sp = $('#busca'); if (sp) sp.addEventListener('click', function (e) { if (e.target === sp) setPanel(sp, false); });

  /* ---------- Dados do catálogo (build + atualização ao vivo do WooCommerce) ---------- */
  var catalogP = null;
  function catalog() {
    if (catalogP) return catalogP;
    catalogP = fetch(R('/data/catalog.json')).then(function (r) { return r.json(); }).then(function (base) {
      if (!CFG.wpUrl) return base;
      return live().then(function (lv) { return lv || base; });
    }).catch(function () { return { products: [] }; });
    return catalogP;
  }
  function live() {
    try { var c = JSON.parse(sessionStorage.getItem('binii_live') || 'null'); if (c && Date.now() - c.t < 300000) return Promise.resolve(c.d); } catch (e) {}
    return fetch(CFG.wpUrl.replace(/\/$/, '') + '/wp-json/binii/v1/catalog', { mode: 'cors' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { try { sessionStorage.setItem('binii_live', JSON.stringify({ t: Date.now(), d: d })); } catch (e) {} return d; })
      .catch(function () { return null; });
  }

  function priceHTML(p) { return window.BiniiPrice(p); }


  /* Atualiza preços e estoque dos cards já renderizados com os dados ao vivo */
  if (CFG.wpUrl) {
    catalog().then(function (cat) {
      var by = {}; (cat.products || []).forEach(function (p) { by[p.slug] = p; });
      $$('[data-price-for]').forEach(function (el) { var p = by[el.dataset.priceFor]; if (p) el.innerHTML = priceHTML(p); });
      $$('[data-buy-for]').forEach(function (el) {
        var p = by[el.dataset.buyFor]; if (!p) return;
        if (p.price && p.stock !== 'outofstock') { el.textContent = 'Comprar'; el.classList.remove('btn--ghost'); el.classList.add('btn--gold'); }
      });
    });
  }

  /* ---------- Pesquisa ---------- */
  var sIn = sp && $('input[type=search]', sp), sOut = sp && $('.search__res', sp), sT;
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  if (sIn) sIn.addEventListener('input', function () {
    clearTimeout(sT);
    var q = norm(sIn.value.trim());
    if (q.length < 2) { sOut.innerHTML = ''; return; }
    sT = setTimeout(function () {
      catalog().then(function (cat) {
        var words = q.split(/\s+/);
        var hits = (cat.products || []).filter(function (p) {
          var hay = norm([p.name, p.line, (p.colors || []).map(function (c) { return c.name; }).join(' '), (p.storage || []).join(' '), p.condition, (p.cats || []).join(' ')].join(' '));
          return words.every(function (w) { return hay.indexOf(w) > -1; });
        }).slice(0, 7);
        sOut.innerHTML = hits.length ? hits.map(function (p) {
          p = Object.assign({}, p, { url: R(p.url), images: { main: R(p.images.main) } });
          return '<a href="' + esc(p.url) + '"><img src="' + esc(p.images.main) + '" alt="" loading="lazy"><span>' + esc(p.name) + '<small>' + esc([p.condition ? cap(p.condition) : '', (p.storage || []).join(', ')].filter(Boolean).join(', ')) + '</small></span><span>' + (p.price ? money(p.price) : '') + '</span></a>';
        }).join('') : '<p class="search__hint">Nada encontrado para “' + esc(sIn.value) + '”. Tente o número do modelo, como “16 Pro”.</p>';
      });
    }, 160);
  });
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

  /* ---------- 3D: Three.js quando disponível, motor próprio como reserva ---------- */
  function can3D() {
    var mode = CFG.mode3d || 'auto';
    if (mode === 'off' || !window.BiniiGeo || !BiniiGeo.supported()) return false;
    if (mode === 'auto' && BiniiGeo.lowEnd()) return false;
    return true;
  }
  var threeWait = new Promise(function (res) {
    if (window.BiniiThreePhone) return res(true);
    if (!window.__binii3) return res(false);
    var done = function (v) { res(v); };
    addEventListener('binii-three-ready', function () { done(true); }, { once: true });
    addEventListener('binii-three-failed', function () { done(false); }, { once: true });
    setTimeout(function () { done(!!window.BiniiThreePhone); }, 4000);
  });
  function mount3D(stage, opts) {
    var canvas = $('canvas', stage), fb = $('img.fallback', stage);
    var useFallback = function () { if (canvas) canvas.remove(); if (fb) fb.hidden = false; return null; };
    if (!can3D()) return Promise.resolve(useFallback());
    opts = Object.assign({ key: '#ffd79a', accent: '#3b2c80', screen: { brand: 'BINII PHONES', date: CFG.today } }, opts);
    return threeWait.then(function (ok) {
      var inst = null;
      if (ok && CFG.engine !== 'native') {
        try { inst = new BiniiThreePhone(canvas, opts); inst.engine = 'three'; }
        catch (e) { inst = null; var fresh = canvas.cloneNode(false); canvas.replaceWith(fresh); canvas = fresh; }
      }
      if (!inst) { try { inst = new BiniiPhone3D(canvas, opts); inst.engine = 'webgl'; } catch (e) { return useFallback(); } }
      stage.classList.add('is-live'); stage.dataset.engine = inst.engine;
      return inst;
    });
  }
  window.BiniiMount3D = mount3D;

  /* ---------- Movimento ligado à rolagem ---------- */
  var scrollers = [];
  function onFrame() { scrollers.forEach(function (f) { f(); }); }
  var ticking = false;
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; onFrame(); }); } }, { passive: true });
  addEventListener('resize', onFrame);
  function progress(el) { var r = el.getBoundingClientRect(); return (innerHeight - r.top) / (innerHeight + r.height); }

  /* HERO */
  var heroStage = $('.hero [data-3d]');
  if (heroStage) {
    mount3D(heroStage, { layout: heroStage.dataset.layout, color: heroStage.dataset.color, view: 'hero', autoSpeed: 0.16 }).then(function (ph) {
      if (!ph || reduce) return;
      var hero = $('.hero');
      scrollers.push(function () { var r = hero.getBoundingClientRect(); var p = Math.min(1, Math.max(0, -r.top / r.height)); ph.setScroll(p * 1.6, p * 0.2); });
    });
  }

  /* 2. iPhone em destaque — fixo durante a rolagem */
  var spot = $('.spot');
  if (spot) {
    var sStage = $('[data-3d]', spot), beats = $$('.beat', spot), dots = $$('.spot__dots i', spot), sw = $$('.spot__swatches .sw-btn', spot), sPhone = null, lastBeat = -1;
    var io = new IntersectionObserver(function (en) {
      if (en[0].isIntersecting && !sPhone) {
        io.disconnect();
        mount3D(sStage, { layout: sStage.dataset.layout, color: sStage.dataset.color, view: 'front', autoRotate: false, intro: false }).then(function (ph) { sPhone = ph; onFrame(); });
      }
    }, { rootMargin: '400px' });
    io.observe(spot);
    sw.forEach(function (b) {
      b.addEventListener('click', function () {
        sw.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        if (sPhone) sPhone.setColor(b.dataset.hex, true);
        var n = $('.spot__colorname', spot); if (n) n.textContent = b.getAttribute('aria-label');
      });
    });
    scrollers.push(function () {
      var r = spot.getBoundingClientRect(), range = spot.offsetHeight - innerHeight;
      var p = Math.min(1, Math.max(0, -r.top / Math.max(1, range)));
      if (sPhone && !reduce) sPhone.setScroll(p * Math.PI * 2, Math.sin(p * Math.PI) * 0.18);
      var b = Math.min(beats.length - 1, Math.floor(p * beats.length));
      if (b !== lastBeat) {
        lastBeat = b;
        beats.forEach(function (x, i) { x.classList.toggle('is-on', i === b); });
        dots.forEach(function (x, i) { x.classList.toggle('is-on', i === b); });
      }
    });
  }

  /* Parallax e zoom progressivo (data-parallax / data-zoom) */
  var par = $$('[data-parallax]'), zooms = $$('[data-zoom]');
  if (!reduce && (par.length || zooms.length)) {
    scrollers.push(function () {
      par.forEach(function (el) { var p = progress(el.parentNode) - 0.5; el.style.transform = 'translate3d(0,' + (p * -(+el.dataset.parallax || 60)) + 'px,0)'; });
      zooms.forEach(function (el) { var p = Math.min(1, Math.max(0, progress(el) * 1.6 - 0.2)); el.style.setProperty('--z', (1.3 - p * 0.3).toFixed(3)); });
    });
  }
  onFrame();

  /* Revelações */
  if ('IntersectionObserver' in window && !reduce) {
    var ro = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); ro.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -12% 0px' });
    $$('.rv, .rv-seq, .brand-sec').forEach(function (el) { ro.observe(el); });
  } else $$('.rv, .rv-seq, .brand-sec').forEach(function (el) { el.classList.add('is-in'); });

  /* GSAP: refinamentos quando a biblioteca estiver disponível */
  function withGsap() {
    if (!window.gsap || !window.ScrollTrigger || reduce) return;
    gsap.registerPlugin(ScrollTrigger);
    $$('.d2.rv').forEach(function (el) {
      gsap.fromTo(el, { letterSpacing: '.04em' }, { letterSpacing: '-.02em', ease: 'none', scrollTrigger: { trigger: el, start: 'top 90%', end: 'top 45%', scrub: true } });
    });
    var fw = $('.final .d1');
    if (fw) gsap.fromTo(fw, { scale: .86, opacity: .35 }, { scale: 1, opacity: 1, ease: 'none', scrollTrigger: { trigger: fw, start: 'top 95%', end: 'center 55%', scrub: true } });
    var bw = $('.brand-sec__word');
    if (bw) gsap.fromTo(bw, { yPercent: 30, opacity: 0 }, { yPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: bw, start: 'top 95%', end: 'top 55%', scrub: true } });
  }
  if (D.readyState === 'complete') withGsap(); else addEventListener('load', withGsap);

  /* Trilhos horizontais */
  $$('[data-rail]').forEach(function (wrap) {
    var rail = $('.rail', wrap);
    $$('[data-dir]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { rail.scrollBy({ left: (+b.dataset.dir) * rail.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' }); });
    });
    $$('.lines-tabs .chip', wrap).forEach(function (c) {
      c.addEventListener('click', function () {
        $$('.lines-tabs .chip', wrap).forEach(function (x) { x.setAttribute('aria-pressed', x === c ? 'true' : 'false'); });
        var line = c.dataset.line;
        $$('.model', rail).forEach(function (m) { m.hidden = line !== 'all' && m.dataset.line !== line; });
        rail.scrollTo({ left: 0 });
      });
    });
  });

  /* Filtro rápido por linha (Coleção iPhone) */
  $$('[data-linefilter]').forEach(function (bar) {
    var sec = bar.parentNode;
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-line]'); if (!b || !bar.contains(b)) return;
      $$('[data-line]', bar).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      $$('.grid > [data-line]', sec).forEach(function (c) { c.hidden = !!b.dataset.line && c.dataset.line !== b.dataset.line; });
    });
  });

  /* Skeleton das imagens */
  $$('.skel img').forEach(function (img) {
    var box = img.closest('.skel'), ok = function () { box.classList.add('is-ready'); };
    if (img.complete) ok(); else { img.addEventListener('load', ok); img.addEventListener('error', ok); }
  });

  /* ---------- Carrinho ---------- */
  var cart = store.get('binii_cart', []);
  function saveCart() { store.set('binii_cart', cart); renderCart(); }
  function count() { return cart.reduce(function (a, i) { return a + i.qty; }, 0); }
  function total() { return cart.reduce(function (a, i) { return a + (i.price || 0) * i.qty; }, 0); }
  function waUrl(msg) { var n = (CFG.whatsapp || '').replace(/\D/g, ''); return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg) : R('/contato/'); }
  window.BiniiWa = waUrl;
  function cartMessage() {
    var lines = cart.map(function (i) { return '• ' + i.qty + 'x ' + i.name + (i.opts ? ' (' + i.opts + ')' : '') + (i.price ? ' — ' + money(i.price * i.qty) : ''); });
    return 'Olá! Quero finalizar este pedido na BINI iPhones:\n' + lines.join('\n') + (total() ? '\nTotal: ' + money(total()) : '');
  }
  function checkoutUrl() {
    if (!CFG.wpUrl || !cart.length || cart.some(function (i) { return !i.wcId || !i.price; })) return null;
    var items = cart.map(function (i) { return [i.wcId, i.qty, i.colorSlug || ''].join(':'); }).join(',');
    return CFG.wpUrl.replace(/\/$/, '') + '/?binii_cart=' + encodeURIComponent(items);
  }
  function renderCart() {
    $$('.cart-n').forEach(function (el) { el.textContent = count() ? count() : ''; });
    $$('[data-cart-lines]').forEach(function (box) {
      if (!cart.length) { box.innerHTML = '<div class="empty" style="margin-top:20px"><strong>Seu carrinho está vazio</strong><span>Escolha um iPhone, um Apple Watch ou um acessório para começar.</span><a class="btn btn--gold btn--sm" href="' + esc(R('/loja/')) + '">Ver produtos</a></div>'; return; }
      box.innerHTML = cart.map(function (i, k) {
        return '<div class="line"><img src="' + esc(R(i.img)) + '" alt=""><div><h3>' + esc(i.name) + '</h3><small>' + esc(i.opts || '') + '</small><small>' + (i.price ? money(i.price) : esc(CFG.askLabel || 'Consultar preço')) + '</small>' +
          '<div class="qty"><button type="button" data-q="' + k + '" data-d="-1" aria-label="Diminuir">−</button><span>' + i.qty + '</span><button type="button" data-q="' + k + '" data-d="1" aria-label="Aumentar">+</button></div></div>' +
          '<div style="text-align:right">' + (i.price ? '<strong>' + money(i.price * i.qty) + '</strong>' : '') + '<br><button class="line__rm" type="button" data-rm="' + k + '">Remover</button></div></div>';
      }).join('');
    });
    $$('[data-cart-total]').forEach(function (el) { el.textContent = total() ? money(total()) : '—'; });
    var co = checkoutUrl();
    $$('[data-checkout]').forEach(function (a) { if (co) { a.href = co; a.hidden = false; } else a.hidden = true; });
    $$('[data-cart-wa]').forEach(function (a) { a.href = waUrl(cartMessage()); a.hidden = !cart.length; a.classList.toggle('btn--gold', !co); a.classList.toggle('btn--wa', !!co); });
    $$('[data-cart-note]').forEach(function (n) { n.hidden = !cart.length; n.textContent = co ? 'Frete, cupons e pagamento (Pix ou cartão) são calculados no checkout seguro.' : 'Finalize pelo WhatsApp: nossa equipe confirma disponibilidade, frete e pagamento.'; });
    $$('[data-cart-foot]').forEach(function (f) { f.hidden = !cart.length; });
  }
  D.addEventListener('click', function (e) {
    var q = e.target.closest('[data-q]'), rm = e.target.closest('[data-rm]');
    if (q) { var it = cart[+q.dataset.q]; it.qty = Math.max(1, Math.min(10, it.qty + (+q.dataset.d))); saveCart(); }
    if (rm) { cart.splice(+rm.dataset.rm, 1); saveCart(); }
  });
  function addToCart(item, btn, open) {
    var ex = cart.find(function (i) { return i.key === item.key; });
    if (ex) ex.qty = Math.min(10, ex.qty + (item.qty || 1)); else cart.push(Object.assign({ qty: 1 }, item));
    saveCart(); feedback(btn, item);
    if (open) setPanel($('#carrinho'), true);
  }
  window.BiniiAddToCart = addToCart;
  function feedback(btn, item) {
    var icon = $('[data-cart-icon]');
    if (icon && btn && !reduce && btn.getBoundingClientRect) {
      var a = btn.getBoundingClientRect(), b = icon.getBoundingClientRect(), dot = D.createElement('span');
      dot.className = 'fly'; dot.style.left = (a.left + a.width / 2) + 'px'; dot.style.top = (a.top + a.height / 2) + 'px'; D.body.appendChild(dot);
      dot.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(' + (b.left + b.width / 2 - a.left - a.width / 2) + 'px,' + (b.top + b.height / 2 - a.top - a.height / 2) + 'px) scale(.35)', opacity: .5 }], { duration: 700, easing: 'cubic-bezier(.5,-0.4,.6,1)' })
        .onfinish = function () { dot.remove(); icon.classList.remove('bump'); void icon.offsetWidth; icon.classList.add('bump'); };
    }
    var t = $('#toast'); if (!t) return;
    $('img', t).src = R(item.img || ''); $('[data-toast-name]', t).textContent = item.name;
    t.classList.add('is-on'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('is-on'); }, 3800);
  }
  /* Botões "Comprar" dos cards de produtos simples (com preço) */
  D.addEventListener('click', function (e) {
    var b = e.target.closest('[data-add]'); if (!b) return;
    e.preventDefault();
    try { addToCart(JSON.parse(b.dataset.add), b); } catch (err) {}
  });
  renderCart();

  /* ---------- Página de produto ---------- */
  var pd = $('#pdata');
  if (pd) productPage(JSON.parse(pd.textContent));
  function productPage(P) {
    var sel = { storage: null, color: null }, phone = null;
    var mainImg = $('.gal__main img'), thumbs = $$('.gal__thumbs button');
    var apply = function (p) {
      $$('[data-pprice]').forEach(function (el) { el.innerHTML = priceHTML(p); });
      var st = $('[data-pstock]');
      if (st) {
        var s = p.stock || (p.price ? 'instock' : 'ask');
        st.className = 'stock' + (s === 'outofstock' ? ' stock--out' : s === 'instock' ? '' : ' stock--ask');
        st.textContent = s === 'outofstock' ? 'Esgotado' : s === 'onbackorder' ? 'Sob encomenda' : s === 'instock' ? (p.qty && p.qty <= 3 ? 'Em estoque: últimas ' + p.qty + ' unidades' : 'Em estoque') : 'Consulte a disponibilidade';
      }
    };
    var current = function () {
      var v = null;
      if (P.variations && P.variations.length) {
        v = P.variations.find(function (x) { return (!x.storage || x.storage === sel.storage) && (!x.color || x.color === sel.color) && (sel.storage || !P.storage.length); });
      }
      return v;
    };
    var refresh = function () {
      var v = current();
      var p = v ? Object.assign({}, P, { price: v.price, regular: v.regular, sale: v.sale, stock: v.stock, qty: v.qty, priceFrom: false, installments: v.installments || P.installments }) : P;
      apply(p);
      var needs = (P.storage.length && !sel.storage) || (P.colors.length && !sel.color);
      var canBuy = !!p.price && p.stock !== 'outofstock' && !needs;
      $$('[data-buy]').forEach(function (b) { b.disabled = !canBuy; b.classList.toggle('is-disabled', !canBuy); b.hidden = !p.price; });
      $$('[data-ask-hint]').forEach(function (h) { h.hidden = !!p.price; });
      $$('[data-buy-hint]').forEach(function (h) { h.hidden = !needs || !P.price; });
      var opts = [sel.storage, sel.color].filter(Boolean).join(', ');
      var msg = (CFG.waProduct || 'Olá! Tenho interesse no {produto} disponível na BINI iPhones. Poderia me passar mais informações?').replace('{produto}', P.name + (opts ? ' (' + opts + ')' : ''));
      $$('[data-pwa]').forEach(function (a) { a.href = waUrl(msg); });
      $$('[data-sel-label]').forEach(function (s) { s.textContent = sel[s.dataset.selLabel] || 'escolha'; });
      var bb = $('.buybar strong'); if (bb) bb.innerHTML = p.price ? money(p.price) : esc(CFG.askLabel || 'Consultar preço');
      return { p: p, v: v, opts: opts };
    };
    $$('[data-opt]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.dataset.opt, val = b.dataset.val;
        sel[k] = sel[k] === val ? null : val;
        $$('[data-opt="' + k + '"]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.val === sel[k] ? 'true' : 'false'); });
        if (k === 'color' && sel.color) {
          var c = P.colors.find(function (c) { return c.name === sel.color; });
          if (c && P.images.colors && P.images.colors[c.slug] && mainImg) swap(R(P.images.colors[c.slug]));
          if (c && phone) phone.setColor(c.hex, true);
        }
        refresh();
      });
    });
    function swap(src) { mainImg.style.opacity = 0; setTimeout(function () { mainImg.src = src; mainImg.style.opacity = 1; }, reduce ? 0 : 200); }
    thumbs.forEach(function (b) {
      b.addEventListener('click', function () {
        thumbs.forEach(function (x) { x.setAttribute('aria-current', x === b ? 'true' : 'false'); });
        swap(b.dataset.full);
      });
    });
    var gm = $('.gal__main');
    if (gm) gm.addEventListener('click', function () {
      if (innerWidth < 900) { var lb = $('#lightbox'); $('img', lb).src = mainImg.src; setPanel(lb, true); }
      else gm.classList.toggle('is-zoom');
    });
    if (gm) gm.addEventListener('mousemove', function (e) {
      if (!gm.classList.contains('is-zoom')) return;
      var r = gm.getBoundingClientRect(); mainImg.style.transformOrigin = ((e.clientX - r.left) / r.width * 100) + '% ' + ((e.clientY - r.top) / r.height * 100) + '%';
    });
    $$('[data-buy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var st = refresh(); if (!st.p.price) return;
        var c = P.colors.find(function (c) { return c.name === sel.color; });
        var item = { key: P.slug + '|' + st.opts, slug: P.slug, name: P.name, opts: st.opts, price: st.p.price, img: (c && P.images.colors && P.images.colors[c.slug]) || P.images.main, wcId: st.v ? st.v.id : P.wcId, colorSlug: c ? c.slug : '' };
        if (b.dataset.buy === 'now') {
          addToCart(item, b);
          var co = checkoutUrl();
          location.href = co || waUrl(cartMessage());
        } else addToCart(item, b, true);
      });
    });
    var p3 = $('.p3d [data-3d]');
    if (p3) {
      var io2 = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return; io2.disconnect();
        mount3D(p3, { layout: P.layout, color: P.colors[0] ? P.colors[0].hex : '#2b2c2e', cameraControl: P.cc, view: 'front', autoRotate: true, autoSpeed: 0.12 }).then(function (ph) { phone = ph; });
      }, { rootMargin: '300px' });
      io2.observe(p3);
      $$('.views button').forEach(function (b) {
        b.addEventListener('click', function () {
          $$('.views button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
          if (phone) phone.setView(b.dataset.view);
        });
      });
      $$('.p3d .sw-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          $$('.p3d .sw-btn').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
          if (phone) phone.setColor(b.dataset.hex, true);
          var n = $('.p3d [data-colorname]'); if (n) n.textContent = b.getAttribute('aria-label');
        });
      });
    }
    if (CFG.wpUrl) catalog().then(function (cat) {
      var lp = (cat.products || []).find(function (x) { return x.slug === P.slug; });
      if (lp) { P.price = lp.price; P.regular = lp.regular; P.sale = lp.sale; P.stock = lp.stock; P.qty = lp.qty; P.variations = lp.variations; P.wcId = lp.wcId; P.priceFrom = lp.priceFrom; P.installments = lp.installments; refresh(); }
    });
    refresh();
  }

  /* ---------- Loja: filtros ---------- */
  var shop = $('[data-shop]');
  if (shop) catalog().then(function (cat) { shopPage(cat.products || []); });
  function shopPage(all) {
    var grid = $('.grid', shop), countEl = $('.shop__count', shop), form = $('#filtros');
    var params = new URLSearchParams(location.search);
    var state = { cat: params.get('categoria') || shop.dataset.cat || '', line: params.getAll('modelo'), storage: params.getAll('armazenamento'), color: params.getAll('cor'), cond: params.getAll('condicao'), avail: params.get('disponivel') === '1', sale: params.get('ofertas') === '1', min: params.get('min') || '', max: params.get('max') || '', sort: params.get('ordem') || 'relevancia', q: params.get('q') || '' };
    $$('input[type=checkbox]', form).forEach(function (i) {
      var k = i.name, v = i.value;
      i.checked = k === 'disponivel' ? state.avail : k === 'ofertas' ? state.sale : (state[{ modelo: 'line', armazenamento: 'storage', cor: 'color', condicao: 'cond' }[k]] || []).indexOf(v) > -1;
    });
    $$('input[name=categoria]', form).forEach(function (i) { i.checked = i.value === state.cat; });
    if ($('[name=min]', form)) $('[name=min]', form).value = state.min;
    if ($('[name=max]', form)) $('[name=max]', form).value = state.max;
    var sortSel = $('[name=ordem]', shop); if (sortSel) sortSel.value = state.sort;
    function read() {
      var g = function (n) { return $$('input[name="' + n + '"]:checked', form).map(function (i) { return i.value; }); };
      state.cat = (g('categoria')[0]) || ''; state.line = g('modelo'); state.storage = g('armazenamento'); state.color = g('cor'); state.cond = g('condicao');
      state.avail = !!$('input[name=disponivel]:checked', form); state.sale = !!$('input[name=ofertas]:checked', form);
      state.min = $('[name=min]', form).value; state.max = $('[name=max]', form).value; state.sort = sortSel ? sortSel.value : 'relevancia';
    }
    function match(p) {
      if (state.q && norm(p.name).indexOf(norm(state.q)) < 0) return false;
      if (state.cat && (p.cats || []).indexOf(state.cat) < 0) return false;
      if (state.line.length && state.line.indexOf(p.line) < 0) return false;
      if (state.storage.length && !(p.storage || []).some(function (s) { return state.storage.indexOf(s) > -1; })) return false;
      if (state.color.length && !(p.colors || []).some(function (c) { return state.color.indexOf(c.name) > -1; })) return false;
      if (state.cond.length && state.cond.indexOf(p.condition) < 0) return false;
      if (state.avail && !(p.price && p.stock === 'instock')) return false;
      if (state.sale && !p.sale) return false;
      if (state.min && (!p.price || p.price < +state.min)) return false;
      if (state.max && (!p.price || p.price > +state.max)) return false;
      return true;
    }
    function render() {
      var list = all.filter(match);
      var s = state.sort;
      list.sort(function (a, b) {
        if (s === 'menor') return (a.price || 9e9) - (b.price || 9e9);
        if (s === 'maior') return (b.price || 0) - (a.price || 0);
        if (s === 'novos') return (b.date || '').localeCompare(a.date || '');
        return (b.rank || 0) - (a.rank || 0);
      });
      countEl.textContent = list.length + (list.length === 1 ? ' produto' : ' produtos');
      grid.innerHTML = list.length ? list.map(window.BiniiCard).join('') : '';
      $('[data-shop-empty]', shop).hidden = !!list.length;
      $$('.skel img', grid).forEach(function (img) { var box = img.closest('.skel'); if (img.complete) box.classList.add('is-ready'); else img.addEventListener('load', function () { box.classList.add('is-ready'); }); });
      var q = new URLSearchParams();
      if (state.q) q.set('q', state.q); if (state.cat) q.set('categoria', state.cat);
      state.line.forEach(function (v) { q.append('modelo', v); }); state.storage.forEach(function (v) { q.append('armazenamento', v); });
      state.color.forEach(function (v) { q.append('cor', v); }); state.cond.forEach(function (v) { q.append('condicao', v); });
      if (state.avail) q.set('disponivel', '1'); if (state.sale) q.set('ofertas', '1'); if (state.min) q.set('min', state.min); if (state.max) q.set('max', state.max);
      if (state.sort !== 'relevancia') q.set('ordem', state.sort);
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
      var af = $('.active-filters', shop);
      if (af) {
        var tags = [];
        if (state.q) tags.push('Busca: ' + state.q);
        if (state.cat) { var ci = $('input[name=categoria][value="' + state.cat + '"]', form); tags.push(ci ? ci.dataset.label : state.cat); }
        state.line.concat(state.storage, state.color).forEach(function (v) { tags.push(v); });
        state.cond.forEach(function (v) { tags.push(cap(v)); });
        if (state.avail) tags.push('Disponíveis'); if (state.sale) tags.push('Em oferta');
        if (state.min || state.max) tags.push('Preço: ' + (state.min ? money(state.min) : 'R$ 0') + ' a ' + (state.max ? money(state.max) : 'sem limite'));
        af.innerHTML = tags.map(function (t) { return '<span class="chip" aria-pressed="true">' + esc(t) + '</span>'; }).join('') + (tags.length ? '<button class="chip" type="button" data-clear>Limpar filtros</button>' : '');
      }
    }
    form.addEventListener('change', function () { read(); render(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); read(); render(); });
    if (sortSel) sortSel.addEventListener('change', function () { read(); render(); });
    shop.addEventListener('click', function (e) {
      if (e.target.closest('[data-clear]')) { form.reset(); state.q = ''; read(); render(); }
    });
    render();
  }

  /* Busca: vai para a loja com o termo */
  $$('#busca form').forEach(function (f) {
    f.addEventListener('submit', function (e) { e.preventDefault(); var q = $('input', f).value.trim(); location.href = R('/loja/') + (q ? '?q=' + encodeURIComponent(q) : ''); });
  });
  /* Na versão artefato, o formulário de contato segue pelo WhatsApp */
  if (CFG.artifact) $$('form[name=contato]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var g = function (n) { var el = f.querySelector('[name=' + n + ']'); return el ? el.value : ''; };
      var msg = 'Olá! Sou ' + g('nome') + ' (' + g('email') + (g('telefone') ? ', ' + g('telefone') : '') + ').\n' + g('mensagem');
      var a = D.createElement('a'); a.href = waUrl(msg); a.target = '_blank'; a.rel = 'noopener'; D.body.appendChild(a); a.click(); a.remove();
      if (!f.nextElementSibling || !f.nextElementSibling.classList.contains('note')) f.insertAdjacentHTML('afterend', '<p class="note">Nesta prévia, a mensagem segue pelo WhatsApp. No site publicado, o formulário envia direto para a loja.</p>');
    });
  });

  /* Ano no rodapé */
  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();
