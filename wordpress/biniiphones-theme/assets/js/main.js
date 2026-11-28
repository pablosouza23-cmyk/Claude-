/* BiniiPhones — interações do tema */
(function () {
  'use strict';
  var CFG = window.BINII || {};
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  requestAnimationFrame(function () { document.documentElement.classList.add('is-loaded'); });

  /* ---------- Cabeçalho ---------- */
  var header = $('.site-header');
  var heroEl = $('.hero');
  function onScroll() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 24);
    if (heroEl) header.classList.toggle('is-past-stage', heroEl.getBoundingClientRect().bottom < 70);
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---------- Gaveta (menu mobile) ---------- */
  var drawer = $('#drawer');
  function setDrawer(open) {
    if (!drawer) return;
    drawer.classList.toggle('is-open', open);
    drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    $$('[data-drawer-open]').forEach(function (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) { var f = $('a, button', drawer.querySelector('.drawer__panel')); if (f) f.focus(); }
  }
  $$('[data-drawer-open]').forEach(function (b) { b.addEventListener('click', function () { setDrawer(true); }); });
  $$('[data-drawer-close]').forEach(function (b) { b.addEventListener('click', function () { setDrawer(false); }); });

  /* ---------- Pesquisa inteligente ---------- */
  var sp = $('#search-panel');
  function setSearch(open) {
    if (!sp) return;
    sp.classList.toggle('is-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) setTimeout(function () { var i = $('input[type=search]', sp); if (i) i.focus(); }, 30);
  }
  $$('[data-search-open]').forEach(function (b) { b.addEventListener('click', function () { setSearch(true); }); });
  if (sp) sp.addEventListener('click', function (e) { if (e.target === sp) setSearch(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { setSearch(false); setDrawer(false); } });
  var sInput = sp && $('input[type=search]', sp), sOut = sp && $('.search-results', sp), sTimer;
  if (sInput && sOut) {
    sInput.addEventListener('input', function () {
      clearTimeout(sTimer);
      var q = sInput.value.trim();
      if (q.length < 2) { sOut.innerHTML = ''; return; }
      sTimer = setTimeout(function () { search(q); }, 220);
    });
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function search(q) {
    var done = function (items) {
      if (!items.length) { sOut.innerHTML = '<p class="search-hint">Nenhum produto encontrado para “' + esc(q) + '”. Tente o nome do modelo, como “15 Pro”.</p>'; return; }
      sOut.innerHTML = items.map(function (it) {
        return '<a href="' + esc(it.url) + '"><img src="' + esc(it.img || '') + '" alt="" loading="lazy"><span>' + esc(it.title) + '</span><span class="price">' + (it.price || '') + '</span></a>';
      }).join('');
    };
    if (CFG.demoSearch) { done(CFG.demoSearch(q)); return; }
    if (!CFG.ajaxUrl) return;
    fetch(CFG.ajaxUrl + '?action=binii_search&nonce=' + encodeURIComponent(CFG.nonce || '') + '&q=' + encodeURIComponent(q), { credentials: 'same-origin' })
      .then(function (r) { return r.json(); }).then(function (r) { done((r && r.data) || []); }).catch(function () {});
  }

  /* ---------- 3D: decide se roda ou usa imagem ---------- */
  function can3D() {
    var mode = CFG.mode3d || 'auto';
    if (mode === 'off' || !window.BiniiPhone3D || !BiniiPhone3D.supported()) return false;
    if (mode === 'auto' && BiniiPhone3D.lowEnd()) return false;
    return true;
  }
  function make3D(canvas, opts) {
    try { return new BiniiPhone3D(canvas, Object.assign({ accent: CFG.accent || '#a7822e', screen: { brand: CFG.brand || 'BINII PHONES', date: CFG.today } }, opts)); }
    catch (e) { return null; }
  }
  function useFallback(wrap) {
    var c = $('canvas', wrap); if (c) c.remove();
    var img = $('img[data-fallback]', wrap); if (img) img.hidden = false;
  }

  /* ---------- HERO ---------- */
  var heroWrap = $('[data-hero-3d]');
  if (heroWrap) {
    var hc = $('canvas', heroWrap), hero = null;
    if (can3D()) hero = make3D(hc, { layout: heroWrap.dataset.layout || 'plateau', color: heroWrap.dataset.color || '#5c1f2a', view: 'hero', autoSpeed: 0.16 });
    if (!hero) useFallback(heroWrap);
    var heroSec = $('.hero'), copy = $('.hero__copy');
    if (hero && heroSec && !reduce) {
      var tick = function () {
        var r = heroSec.getBoundingClientRect();
        var range = Math.max(1, heroSec.offsetHeight - innerHeight);
        var p = Math.min(1, Math.max(0, -r.top / range));
        hero.setScroll(p * Math.PI * 1.05, p * 0.18);
        if (copy && innerWidth > 860) { copy.style.opacity = String(1 - p * 1.3); copy.style.transform = 'translateY(' + (p * -60) + 'px)'; }
      };
      window.addEventListener('scroll', function () { requestAnimationFrame(tick); }, { passive: true }); tick();
    }
  }

  /* ---------- CONHEÇA O IPHONE ---------- */
  var sc = $('[data-showcase]');
  if (sc) {
    var models = []; try { models = JSON.parse($('script[type="application/json"]', sc).textContent); } catch (e) {}
    var stage = $('.showcase__stage', sc), phone = null, curModel = 0, curColor = 0;
    var tabs = $('.model-tabs', sc), picks = $('.color-picks', sc), cname = $('.color-name', sc), specs = $('.specs', sc);
    var cta = $('[data-showcase-link]', sc), price = $('.showcase__price', sc), fimg = $('img[data-fallback]', stage);
    var lazy = function () {
      if (phone || !models.length) return;
      if (can3D()) phone = make3D($('canvas', stage), { layout: models[0].layout, color: models[0].colors[0].hex, view: 'front', autoRotate: false, float: true, intro: false });
      if (!phone) useFallback(stage);
    };
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { lazy(); io.disconnect(); } }, { rootMargin: '300px' });
      io.observe(stage);
    } else lazy();

    var renderColors = function () {
      var m = models[curModel];
      picks.innerHTML = m.colors.map(function (c, i) {
        return '<button type="button" style="background:' + esc(c.hex) + '" aria-label="' + esc(c.name) + '" aria-pressed="' + (i === curColor) + '" data-i="' + i + '"></button>';
      }).join('');
      cname.textContent = m.colors[curColor].name;
    };
    var renderSpecs = function () {
      var m = models[curModel];
      specs.classList.add('is-swapping');
      setTimeout(function () {
        specs.innerHTML = (m.specs || []).map(function (s) { return '<div><dt>' + esc(s[0]) + '</dt><dd>' + esc(s[1]) + '</dd></div>'; }).join('');
        specs.classList.remove('is-swapping');
      }, reduce ? 0 : 220);
      if (cta) { cta.href = m.url; cta.textContent = 'Ver ' + m.name; }
      if (price) price.innerHTML = m.price || '';
      if (fimg && m.image) fimg.src = m.image;
    };
    if (tabs) tabs.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      curModel = +b.dataset.i; curColor = 0;
      $$('button', tabs).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      var m = models[curModel];
      if (phone) { phone.setModel(m.layout, m.colors[0].hex, m.camera_control); }
      renderColors(); renderSpecs();
    });
    if (picks) picks.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      curColor = +b.dataset.i;
      $$('button', picks).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      cname.textContent = models[curModel].colors[curColor].name;
      if (phone) phone.setColor(models[curModel].colors[curColor].hex, true);
    });
    $$('.view-picks button', sc).forEach(function (b) {
      b.addEventListener('click', function () {
        $$('.view-picks button', sc).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        if (phone) phone.setView(b.dataset.view);
      });
    });
    if (models.length) { renderColors(); }
  }

  /* ---------- Abas da prateleira ---------- */
  $$('[data-tabs]').forEach(function (wrap) {
    var btns = $$('[role=tab]', wrap);
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (x) {
          var on = x === b; x.setAttribute('aria-selected', on ? 'true' : 'false');
          var p = document.getElementById(x.getAttribute('aria-controls')); if (p) { p.hidden = !on; if (on) { var g = $('.reveal-seq', p); if (g) g.classList.add('is-in'); } }
        });
      });
    });
  });

  /* ---------- Revelação sequencial de produtos ---------- */
  if ('IntersectionObserver' in window && !reduce) {
    var ro = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); ro.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px' });
    $$('.reveal-seq').forEach(function (el) { ro.observe(el); });
  } else $$('.reveal-seq').forEach(function (el) { el.classList.add('is-in'); });

  /* ---------- Skeleton das imagens ---------- */
  $$('.pcard__media img, .gallery__main img').forEach(function (img) {
    var box = img.closest('.skeleton');
    var ok = function () { if (box) box.classList.add('is-ready'); };
    if (img.complete) ok(); else { img.addEventListener('load', ok); img.addEventListener('error', ok); }
  });

  /* ---------- Parallax leve do banner de ofertas ---------- */
  var ob = $$('.offer-banner__media img');
  if (ob.length && !reduce) {
    var obTick = function () {
      ob.forEach(function (img, i) {
        var r = img.parentNode.getBoundingClientRect();
        var p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
        img.style.transform = 'translateY(' + (p * (i ? 40 : 70)) + 'px)';
      });
    };
    window.addEventListener('scroll', function () { requestAnimationFrame(obTick); }, { passive: true }); obTick();
  }

  /* ---------- Feedback do carrinho ---------- */
  var toast = $('#cart-toast');
  function cartFeedback(btn, name, img) {
    var cart = $('[data-cart-icon]');
    if (cart && btn && !reduce) {
      var a = btn.getBoundingClientRect(), b = cart.getBoundingClientRect();
      var dot = document.createElement('span'); dot.className = 'fly-dot';
      dot.style.left = (a.left + a.width / 2) + 'px'; dot.style.top = (a.top + a.height / 2) + 'px';
      document.body.appendChild(dot);
      dot.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(' + (b.left + b.width / 2 - a.left - a.width / 2) + 'px,' + (b.top + b.height / 2 - a.top - a.height / 2) + 'px) scale(.4)', opacity: .6 }],
        { duration: 650, easing: 'cubic-bezier(.5,-0.3,.6,1)' }).onfinish = function () { dot.remove(); cart.classList.remove('cart-bump'); void cart.offsetWidth; cart.classList.add('cart-bump'); };
    }
    if (toast) {
      $('[data-toast-name]', toast).textContent = name || 'Produto';
      var ti = $('img', toast); if (ti) { if (img) { ti.src = img; ti.hidden = false; } else ti.hidden = true; }
      toast.classList.add('is-on'); clearTimeout(toast._t);
      toast._t = setTimeout(function () { toast.classList.remove('is-on'); }, 4200);
    }
  }
  window.biniiCartFeedback = cartFeedback;
  if (window.jQuery) {
    jQuery(document.body).on('added_to_cart', function (e, frag, hash, $btn) {
      var btn = $btn && $btn[0], card = btn && btn.closest('.pcard');
      cartFeedback(btn, card ? ($('.pcard__title', card) || {}).textContent : '', card ? ($('.pcard__media img', card) || {}).src : '');
    });
  }
  var added = $('[data-just-added]');
  if (added) cartFeedback(null, added.dataset.justAdded, added.dataset.img);

  /* ---------- Página de produto: galeria ---------- */
  var gm = $('.gallery__main img');
  $$('.gallery__thumbs button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('.gallery__thumbs button').forEach(function (x) { x.setAttribute('aria-current', x === b ? 'true' : 'false'); });
      if (!gm) return; gm.style.opacity = '0';
      setTimeout(function () { gm.src = b.dataset.full; gm.srcset = ''; gm.style.opacity = '1'; }, reduce ? 0 : 180);
    });
  });

  /* ---------- Variações em botões (cor e armazenamento) ---------- */
  var vf = $('.variations_form');
  if (vf) {
    var colorMap = CFG.colors || {};
    var holder = $('[data-option-pills]');
    var table = $('table.variations', vf);
    $$('select', table).forEach(function (sel) {
      var isColor = /cor|color/i.test(sel.name);
      var labelEl = vf.querySelector('label[for="' + sel.id + '"]');
      var g = document.createElement('div'); g.className = 'opt-group';
      var title = document.createElement('p');
      title.innerHTML = esc(labelEl ? labelEl.textContent : sel.name) + ': <span></span>';
      var pills = document.createElement('div'); pills.className = 'opt-pills' + (isColor ? ' is-color' : '');
      $$('option', sel).forEach(function (o) {
        if (!o.value) return;
        var b = document.createElement('button'); b.type = 'button'; b.dataset.v = o.value;
        if (isColor) { b.style.background = colorMap[o.value] || colorMap[o.textContent.trim()] || '#ccc'; b.setAttribute('aria-label', o.textContent); b.title = o.textContent; }
        else b.textContent = o.textContent;
        b.addEventListener('click', function () {
          var v = sel.value === o.value ? '' : o.value;
          if (window.jQuery) jQuery(sel).val(v).trigger('change'); else { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        });
        pills.appendChild(b);
      });
      g.appendChild(title); g.appendChild(pills);
      (holder || table.parentNode).insertBefore(g, holder ? null : table);
      var sync = function () {
        $$('button', pills).forEach(function (b) {
          var opt = sel.querySelector('option[value="' + CSS.escape(b.dataset.v) + '"]');
          b.disabled = !opt; b.setAttribute('aria-pressed', sel.value === b.dataset.v ? 'true' : 'false');
        });
        $('span', title).textContent = sel.value ? sel.options[sel.selectedIndex].text : 'escolha';
      };
      sel.addEventListener('change', sync);
      if (window.jQuery) jQuery(vf).on('woocommerce_update_variation_values', sync);
      sync();
    });
    table.classList.add('binii-hidden');
    // Atualiza preço da barra fixa e a mensagem do WhatsApp com a variação escolhida
    if (window.jQuery) {
      jQuery(vf).on('found_variation', function (e, v) {
        var s = $('.sticky-buy .p strong'); if (s && v.price_html) s.innerHTML = v.price_html;
        updateWa(v.attributes);
      }).on('reset_data', function () { updateWa({}); });
    }
  }
  function updateWa(attrs) {
    $$('[data-wa-product]').forEach(function (a) {
      var base = a.dataset.waProduct, extra = [];
      Object.keys(attrs || {}).forEach(function (k) {
        var v = attrs[k]; if (!v) return;
        var sel = vf && vf.querySelector('select[name="' + k + '"]');
        var txt = sel && sel.querySelector('option[value="' + CSS.escape(v) + '"]');
        extra.push(txt ? txt.textContent.trim() : v);
      });
      var name = base + (extra.length ? ' (' + extra.join(', ') + ')' : '');
      var msg = (CFG.waTemplate || 'Olá! Tenho interesse no {produto} disponível na BiniiPhones. Poderia me passar mais informações?').replace('{produto}', name);
      a.href = 'https://wa.me/' + (CFG.waNumber || '') + '?text=' + encodeURIComponent(msg);
    });
  }
})();
