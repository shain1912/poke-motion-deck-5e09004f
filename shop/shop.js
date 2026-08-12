/* ==========================================================================
   POKÉ GOODS SHOP — 애플리케이션 로직
   why: 빌드 도구 없이 <script src> 하나로 끝나야 한다. 발표장에서 npm 설치가
        필요한 순간 데모는 실패한다. 그래서 전부 IIFE + 전역 1개.
   why: alert/confirm/prompt 는 절대 쓰지 않는다. iframe 안에서 브라우저 모달이
        뜨면 발표가 그 자리에서 멈춘다. 확인/알림은 전부 자체 UI(토스트·인라인).
   ========================================================================== */
(function () {
  'use strict';

  var D = window.SHOP_DATA;
  var G = window.Goods;

  /* GSAP Flip 은 별도 플러그인이라 등록이 필요하다 */
  if (window.gsap && window.Flip) gsap.registerPlugin(Flip);

  /* ------------------------------------------------------------------ 환경 */
  /* why: CSS 는 tokens.css 가 처리하지만 JS 타임라인은 스스로 판단해야 한다 */
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var REDUCED = mqReduce.matches;
  mqReduce.addEventListener && mqReduce.addEventListener('change', function (e) { REDUCED = e.matches; });

  /* ?compact=1 → 반반 화면(가로 700px 내외)용 좁은 레이아웃 */
  var COMPACT = false;
  try { COMPACT = new URLSearchParams(window.location.search).get('compact') === '1'; } catch (e) { COMPACT = false; }
  if (COMPACT) document.documentElement.setAttribute('data-compact', '1');

  /* ------------------------------------------------------------------ 유틸 */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* 원화 표기. why: 합산은 전부 Number 로 강제한다 — 문자열 연결 버그 원천 차단 */
  function won(n) { return '₩' + Number(n || 0).toLocaleString('ko-KR'); }
  function num(v, dflt) { var n = Number(v); return isFinite(n) ? n : (dflt || 0); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function byId(id) {
    for (var i = 0; i < D.PRODUCTS.length; i++) if (D.PRODUCTS[i].id === id) return D.PRODUCTS[i];
    return null;
  }
  function catLabel(key) {
    for (var i = 0; i < D.CATEGORIES.length; i++) if (D.CATEGORIES[i].key === key) return D.CATEGORIES[i].label;
    return key;
  }
  function charLabel(key) {
    if (!key) return '';
    for (var i = 0; i < D.CHARACTERS.length; i++) if (D.CHARACTERS[i].key === key) return D.CHARACTERS[i].label;
    return key;
  }
  /* 모션 유틸 — REDUCED 일 때 0초로 눌러 같은 코드 경로를 쓴다 */
  function dur(s) { return REDUCED ? 0 : s; }

  /* ------------------------------------------------------------------ 상태 */
  var STORE_KEY = 'poke-shop-v1';
  /* cat(종류) × char(캐릭터) 두 축은 AND 로 동시에 걸린다 */
  var state = { cat: 'all', char: 'all', tag: null, sort: 'pop', q: '', cart: [] };

  function load() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && Object.prototype.toString.call(o.cart) === '[object Array]') {
        state.cart = o.cart
          .filter(function (i) { return i && byId(i.id); })
          .map(function (i) {
            return { id: String(i.id), opt: String(i.opt || ''), qty: clamp(num(i.qty, 1), 1, 99) };
          });
      }
    } catch (e) {
      /* why: 시크릿 모드·쿠키 차단 브라우저에서 localStorage 접근 자체가 throw 한다.
              저장소가 죽어도 앱은 절대 죽지 않는다. */
    }
  }
  function save() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, cart: state.cart })); } catch (e) {}
  }

  /* ------------------------------------------------------------------ 토스트 */
  var toastBox = $('#toasts');
  function toast(msg, kind) {
    var t = document.createElement('div');
    t.className = 'toast' + (kind ? ' is-' + kind : '');
    var dot = document.createElement('i'); dot.className = 'dot';
    var tx = document.createElement('span'); tx.textContent = msg;
    t.appendChild(dot); t.appendChild(tx);
    toastBox.appendChild(t);

    /* 화면을 덮지 않도록 3개까지만 유지한다 */
    while (toastBox.children.length > 3) toastBox.removeChild(toastBox.firstChild);

    gsap.fromTo(t, { y: 14, opacity: 0, scale: .94 },
      { y: 0, opacity: 1, scale: 1, duration: dur(.3), ease: 'back.out(1.7)' });

    var killed = false;
    function kill() {
      if (killed) return; killed = true;
      gsap.to(t, {
        y: 8, opacity: 0, duration: dur(.22), ease: 'power2.in',
        onComplete: function () { if (t.parentNode) t.parentNode.removeChild(t); }
      });
    }
    setTimeout(kill, 2300);
  }

  /* ==========================================================================
     그리드 — 렌더 / 필터 / 정렬 (GSAP Flip 리플로우)
     ========================================================================== */
  var grid = $('#grid');
  var chipsCat = $('#chips-cat');
  var chipsChar = $('#chips-char');
  var resultMeta = $('#result-meta');
  var emptySearch = $('#empty-search');

  var SORTERS = {
    pop:       function (a, b) { return num(b.pop) - num(a.pop); },
    priceAsc:  function (a, b) { return num(a.price) - num(b.price); },
    priceDesc: function (a, b) { return num(b.price) - num(a.price); }
  };

  /* 상품 이미지 = 생성 스프라이트(기본) + Goods.svg(폴백) 두 겹.
     why: 둘 다 DOM 에 두고 CSS 한 줄(.no-gen-img)로 스위치한다. 실패를 감지한
          시점이 렌더보다 늦어도 되고, 카드가 그림 없이 비는 순간이 없다. */
  function mediaHTML(p) {
    return '<div class="p-img" data-sheet="' + esc(p.sheet) + '" data-cell="' + num(p.cell) + '" ' +
             'role="img" aria-label="' + esc(p.name) + '"></div>' +
           '<div class="p-svg" aria-hidden="true">' +
             G.svg(p.kind, p.pal, { label: p.name }) +
           '</div>';
  }

  function tagsHTML(p) {
    if (!p.tags || !p.tags.length) return '';
    var html = p.tags.map(function (k) {
      var t = D.TAGS[k];
      if (!t) return '';
      return '<span class="tag ' + t.tone + '">' + esc(t.label) + '</span>';
    }).join('');
    return '<div class="p-tags">' + html + '</div>';
  }

  function buildCards() {
    var frag = document.createDocumentFragment();
    D.PRODUCTS.forEach(function (p) {
      var el = document.createElement('article');
      el.className = 'card';
      el.dataset.id = p.id;
      el.innerHTML =
        '<div class="p-media">' + mediaHTML(p) + tagsHTML(p) + '</div>' +
        '<div class="p-body">' +
          '<span class="p-cat">' + esc(p.char ? charLabel(p.char) + ' · ' + catLabel(p.cat) : catLabel(p.cat)) + '</span>' +
          '<h3 class="p-name">' + esc(p.name) + '</h3>' +
          '<p class="p-price">' + won(p.price) + '</p>' +
        '</div>' +
        '<button class="p-open" type="button" aria-label="' + esc(p.name) + ' 상세 보기">상세 보기</button>';
      frag.appendChild(el);
    });
    grid.appendChild(frag);
  }
  function cardOf(id) { return grid.querySelector('.card[data-id="' + id + '"]'); }

  /* 검색어 매칭 대상 문자열 — 이름·종류·캐릭터·설명·태그를 전부 본다 */
  function haystack(p) {
    return (p.name + ' ' + catLabel(p.cat) + ' ' + charLabel(p.char) + ' ' + p.desc + ' ' +
            p.tags.map(function (k) { return D.TAGS[k] ? D.TAGS[k].label : ''; }).join(' ')).toLowerCase();
  }

  /* 하나의 술어로 필터를 모은다.
     why: 목록·칩 개수가 서로 다른 규칙을 쓰면 숫자가 곧 거짓말이 된다.
          skip 으로 "이 축만 빼고 계산" 을 지원해 칩 개수를 정확히 낸다. */
  function matches(p, skip) {
    if (skip !== 'cat' && state.cat !== 'all' && p.cat !== state.cat) return false;
    if (skip !== 'char' && state.char !== 'all' && p.char !== state.char) return false;
    if (state.tag && p.tags.indexOf(state.tag) === -1) return false;
    var q = state.q.trim().toLowerCase();
    if (q && haystack(p).indexOf(q) === -1) return false;
    return true;
  }

  /* 현재 필터/검색/정렬을 적용한 상품 목록 */
  function visibleList() {
    return D.PRODUCTS.filter(function (p) { return matches(p); })
                     .sort(SORTERS[state.sort] || SORTERS.pop);
  }

  /* 해당 칩을 눌렀을 때 몇 개가 남는지 — 자기 축은 빼고 센다 */
  function countFor(axis, key) {
    return D.PRODUCTS.filter(function (p) {
      if (!matches(p, axis)) return false;
      if (key === 'all') return true;
      return axis === 'cat' ? p.cat === key : p.char === key;
    }).length;
  }

  function chipHTML(axis, item, current) {
    return '<button class="chip" type="button" data-axis="' + axis + '" data-key="' + item.key + '" ' +
           'aria-pressed="' + (item.key === current ? 'true' : 'false') + '">' +
           esc(item.label) + ' <span class="n"></span></button>';
  }
  function buildChips() {
    chipsCat.innerHTML = D.CATEGORIES.map(function (c) { return chipHTML('cat', c, state.cat); }).join('');
    chipsChar.innerHTML = D.CHARACTERS.map(function (c) { return chipHTML('char', c, state.char); }).join('');
  }

  function buildSort() {
    var sel = $('#sort');
    sel.innerHTML = D.SORTS.map(function (s) {
      return '<option value="' + s.key + '">' + esc(s.label) + '</option>';
    }).join('');
    sel.value = state.sort;
  }

  /* ★ 이 데모의 핵심: 필터가 바뀌면 카드가 새 자리로 "이동"한다.
       why: 사라졌다 나타나면 사용자는 목록이 통째로 바뀐 줄 안다. 위치가 이어지면
            같은 물건이 재배치됐다는 걸 몸으로 이해한다. */
  function applyView(animate) {
    var cards = $$('.card', grid);
    var list = visibleList();
    var ids = {};
    list.forEach(function (p) { ids[p.id] = true; });

    var flipState = null;
    if (animate && !REDUCED && window.Flip) {
      try { flipState = Flip.getState(cards, { props: 'opacity' }); } catch (e) { flipState = null; }
    }

    /* 정렬 결과 순서대로 DOM 을 다시 꽂는다 → Flip 이 이동을 보간한다 */
    list.forEach(function (p) {
      var el = cardOf(p.id);
      if (el) grid.appendChild(el);
    });
    cards.forEach(function (el) { el.classList.toggle('is-out', !ids[el.dataset.id]); });

    if (flipState) {
      try {
        Flip.from(flipState, {
          duration: .58,
          ease: 'power2.inOut',
          absolute: true,
          stagger: .015,
          onEnter: function (els) {
            return gsap.fromTo(els, { opacity: 0, scale: .72 },
              { opacity: 1, scale: 1, duration: .42, ease: 'back.out(1.5)' });
          },
          onLeave: function (els) {
            return gsap.to(els, { opacity: 0, scale: .72, duration: .26, ease: 'power2.in' });
          }
        });
      } catch (e) { /* Flip 실패해도 목록 자체는 이미 올바르다 */ }
    }

    /* 칩 개수 · 결과 메타 · 빈 상태 */
    $$('.chip', $('.axes')).forEach(function (b) {
      var axis = b.dataset.axis, key = b.dataset.key;
      b.setAttribute('aria-pressed', key === state[axis] ? 'true' : 'false');
      var n = $('.n', b);
      if (n) n.textContent = countFor(axis, key);
    });

    /* 지금 걸린 조건을 사람이 읽을 수 있게 앞에 붙인다 */
    var crumbs = [];
    if (state.tag && D.TAGS[state.tag]) crumbs.push(D.TAGS[state.tag].label);
    if (state.char !== 'all') crumbs.push(charLabel(state.char));
    if (state.cat !== 'all') crumbs.push(catLabel(state.cat));
    var prefix = crumbs.length ? crumbs.join(' · ') + ' · ' : '';
    resultMeta.textContent = list.length
      ? prefix + '상품 ' + list.length + '개'
      : prefix + '검색 결과 없음';

    var none = list.length === 0;
    grid.hidden = none;
    emptySearch.hidden = !none;
    if (none) {
      $('#empty-search-msg').textContent = state.q
        ? '"' + state.q + '" 와(과) 맞는 굿즈가 없어요. 다른 이름으로 찾아보시겠어요?'
        : '이 조건에 맞는 굿즈가 없어요.';
    }
  }

  /* ==========================================================================
     상품 상세 모달 — 카드 ↔ 모달 공유 요소 전환(Flip)
     ========================================================================== */
  var pm = {
    sheet: $('#pm-sheet'),
    panel: null,
    media: $('#pm-media'),
    product: null,
    card: null,
    opt: 0,
    qty: 1
  };
  pm.panel = $('.pmodal', pm.sheet);

  function renderPM() {
    var p = pm.product;
    if (!p) return;
    $('#pm-tags').innerHTML = (p.tags || []).map(function (k) {
      var t = D.TAGS[k];
      return t ? '<span class="tag ' + t.tone + '">' + esc(t.label) + '</span>' : '';
    }).join('') || '<span class="tag volt">' + esc(catLabel(p.cat)) + '</span>';

    $('#pm-name').textContent = p.name;
    $('#pm-price').textContent = won(p.price);
    $('#pm-desc').textContent = p.desc;
    $('#pm-points').innerHTML = (p.points || []).map(function (s) {
      return '<li>' + esc(s) + '</li>';
    }).join('');

    $('#pm-opt-label').textContent = p.option.label;
    $('#pm-opts').innerHTML = p.option.values.map(function (v, i) {
      return '<button class="opt" type="button" role="radio" data-i="' + i + '" ' +
             'aria-checked="' + (i === pm.opt ? 'true' : 'false') + '" ' +
             'tabindex="' + (i === pm.opt ? '0' : '-1') + '">' + esc(v) + '</button>';
    }).join('');

    pm.media.innerHTML = mediaHTML(p);
    $('#pm-qty').textContent = pm.qty;
    $('#pm-minus').disabled = pm.qty <= 1;
    $('#pm-plus').disabled = pm.qty >= 9;
  }

  function openProduct(id) {
    var p = byId(id);
    if (!p) return;
    pm.product = p;
    pm.card = cardOf(id);
    pm.opt = 0;
    pm.qty = 1;
    renderPM();

    var src = pm.card ? $('.p-media', pm.card) : null;

    pm.panel.classList.add('is-bare');   /* 패널 크롬은 투명하게 시작 */
    openSheet('pm');

    if (REDUCED || !src || !window.Flip) {
      pm.panel.classList.remove('is-bare');
      gsap.set(pm.media, { clearProps: 'transform' });
      return;
    }

    /* 원본 카드 이미지는 숨긴다 — 같은 그림이 두 개 보이면 전환이 깨져 보인다 */
    gsap.set(src, { opacity: 0 });

    try {
      Flip.fit(pm.media, src, { scale: true });      /* ① 모달 이미지를 카드 위로 순간이동 */
      var st = Flip.getState(pm.media);              /* ② 그 상태를 기록 */
      gsap.set(pm.media, { clearProps: 'transform' });/* ③ 원래(모달) 자리로 복귀 */
      Flip.from(st, { duration: .55, ease: 'power2.inOut', scale: true }); /* ④ 카드→모달 보간 */
    } catch (e) {
      gsap.set(pm.media, { clearProps: 'transform' });
    }

    gsap.fromTo(pm.panel, { opacity: 0 }, { opacity: 1, duration: .2, ease: 'power1.out' });
    gsap.fromTo($$('[data-pm]', pm.panel),
      { y: 16, opacity: 0 },
      { y: 0, opacity: 1, duration: .42, stagger: .045, delay: .16, ease: 'power3.out', clearProps: 'transform,opacity' });

    requestAnimationFrame(function () { pm.panel.classList.remove('is-bare'); });
  }

  function closeProduct() {
    var src = (pm.card && document.contains(pm.card)) ? $('.p-media', pm.card) : null;

    function done() {
      closeSheet('pm');
      pm.panel.classList.remove('is-bare');
      gsap.set(pm.media, { clearProps: 'transform' });
      if (src) gsap.set(src, { clearProps: 'opacity' });
      gsap.set($$('[data-pm]', pm.panel), { clearProps: 'transform,opacity' });
      gsap.set(pm.panel, { clearProps: 'opacity' });
    }

    if (REDUCED || !src || !window.Flip) { done(); return; }

    pm.panel.classList.add('is-bare');
    gsap.to($$('[data-pm]', pm.panel), { opacity: 0, duration: .16, ease: 'power2.in' });
    try {
      Flip.fit(pm.media, src, { scale: true, duration: .42, ease: 'power2.inOut', onComplete: done });
    } catch (e) { done(); }
  }

  /* ==========================================================================
     장바구니
     ========================================================================== */
  var cartList = $('#cart-list');
  var emptyCart = $('#empty-cart');
  var badge = $('#cart-count');
  var shipFill = $('#ship-fill');

  function keyOf(i) { return i.id + '|' + i.opt; }
  function cartCount() {
    return state.cart.reduce(function (s, i) { return s + num(i.qty); }, 0);
  }
  function subtotal() {
    /* why: 여기서 문자열이 섞이면 "3200032000" 같은 값이 나온다. Number 로 못박는다 */
    return state.cart.reduce(function (s, i) {
      var p = byId(i.id);
      return p ? s + num(p.price) * num(i.qty) : s;
    }, 0);
  }
  function shipFee(sub) {
    if (sub <= 0) return 0;
    return sub >= num(D.FREE_SHIP) ? 0 : num(D.SHIP_FEE);
  }

  function rowHTML(i) {
    var p = byId(i.id);
    if (!p) return '';
    var line = num(p.price) * num(i.qty);
    return '' +
      '<li class="cart-row" data-key="' + esc(keyOf(i)) + '">' +
        '<div class="cr-media">' + mediaHTML(p) + '</div>' +
        '<div class="cr-main">' +
          '<div class="cr-top">' +
            '<div>' +
              '<p class="cr-name">' + esc(p.name) + '</p>' +
              '<span class="cr-opt">' + esc(p.option.label) + ' · ' + esc(i.opt) + '</span>' +
            '</div>' +
            '<button class="cr-del" type="button" data-act="del" ' +
              'aria-label="' + esc(p.name) + ' 삭제">삭제</button>' +
          '</div>' +
          '<div class="cr-bot">' +
            '<div class="stepper" role="group" aria-label="' + esc(p.name) + ' 수량">' +
              '<button class="step-btn" type="button" data-act="dec" aria-label="수량 줄이기"' +
                (num(i.qty) <= 1 ? ' disabled' : '') + '>−</button>' +
              '<output class="step-val" aria-live="polite">' + num(i.qty) + '</output>' +
              '<button class="step-btn" type="button" data-act="inc" aria-label="수량 늘리기"' +
                (num(i.qty) >= 99 ? ' disabled' : '') + '>+</button>' +
            '</div>' +
            '<span class="cr-price">' + won(line) + '</span>' +
          '</div>' +
        '</div>' +
      '</li>';
  }

  function renderCart() {
    cartList.innerHTML = state.cart.map(rowHTML).join('');
    var has = state.cart.length > 0;
    emptyCart.hidden = has;
    cartList.hidden = !has;
    $('#cart-foot').hidden = !has;
    renderTotals();
  }

  function renderTotals() {
    var n = cartCount();
    var sub = subtotal();
    var fee = shipFee(sub);

    badge.textContent = n;
    badge.setAttribute('data-empty', n === 0 ? 'true' : 'false');
    $('#cart-title-count').textContent = n;
    $('#cart-btn').setAttribute('aria-label', '장바구니 열기, 상품 ' + n + '개');

    $('#sum-goods').textContent = won(sub);
    $('#sum-ship').textContent = fee === 0 ? '무료' : won(fee);
    $('#sum-total').textContent = won(sub + fee);

    /* 무료배송 게이지 — width 가 아니라 scaleX 로만 움직인다 */
    var free = num(D.FREE_SHIP);
    var pct = free > 0 ? clamp(sub / free, 0, 1) : 1;
    var isFree = sub >= free;
    shipFill.classList.toggle('is-free', isFree);
    gsap.to(shipFill, { scaleX: pct, duration: dur(.5), ease: 'power2.out', overwrite: true });

    var msg = $('#ship-msg');
    msg.classList.toggle('is-free', isFree);
    msg.innerHTML = isFree
      ? '🎉 <b>무료배송</b> 적용됐어요!'
      : '<b>' + won(free - sub) + '</b> 더 담으면 무료배송';

    var track = $('#ship-track');
    track.setAttribute('aria-label', isFree ? '무료배송 조건 충족' : '무료배송까지 ' + won(free - sub) + ' 남음');
  }

  function popBadge() {
    if (REDUCED) return;
    gsap.fromTo(badge, { scale: 1 },
      { scale: 1.55, duration: .17, yoyo: true, repeat: 1, ease: 'power2.out', overwrite: true });
  }

  function addToCart(id, optLabel, qty) {
    var p = byId(id);
    if (!p) return;
    var q = clamp(num(qty, 1), 1, 99);
    var opt = String(optLabel || (p.option.values[0]));
    var key = id + '|' + opt;
    var found = null;
    for (var i = 0; i < state.cart.length; i++) if (keyOf(state.cart[i]) === key) { found = state.cart[i]; break; }
    if (found) found.qty = clamp(num(found.qty) + q, 1, 99);
    else state.cart.push({ id: id, opt: opt, qty: q });

    save();
    renderCart();
    popBadge();
    toast(p.name + ' ' + q + '개를 담았어요', 'good');
  }

  function setQty(key, delta) {
    var item = null;
    for (var i = 0; i < state.cart.length; i++) if (keyOf(state.cart[i]) === key) { item = state.cart[i]; break; }
    if (!item) return;
    var next = clamp(num(item.qty) + num(delta), 1, 99);
    if (next === num(item.qty)) return;
    item.qty = next;
    save();

    /* 행 전체를 다시 그리지 않는다 — 포커스와 진행 중인 애니메이션을 지키기 위해 */
    var row = cartList.querySelector('.cart-row[data-key="' + cssEscape(key) + '"]');
    if (row) {
      var p = byId(item.id);
      $('.step-val', row).textContent = next;
      $('.cr-price', row).textContent = won(num(p.price) * next);
      $('[data-act="dec"]', row).disabled = next <= 1;
      $('[data-act="inc"]', row).disabled = next >= 99;
      if (!REDUCED) gsap.fromTo($('.cr-price', row), { scale: 1.14 }, { scale: 1, duration: .25, ease: 'back.out(2)' });
    }
    renderTotals();
  }

  /* 속성 선택자에 안전하게 넣기 위한 최소 이스케이프 */
  function cssEscape(s) { return String(s).replace(/(["\\])/g, '\\$1'); }

  function removeItem(key) {
    var row = cartList.querySelector('.cart-row[data-key="' + cssEscape(key) + '"]');
    var item = null;
    for (var i = 0; i < state.cart.length; i++) if (keyOf(state.cart[i]) === key) { item = state.cart[i]; break; }
    if (!item) return;
    var p = byId(item.id);

    function commit() {
      state.cart = state.cart.filter(function (x) { return keyOf(x) !== key; });
      save();
      if (!state.cart.length) renderCart();
      else renderTotals();
      toast((p ? p.name : '상품') + '을(를) 뺐어요');
    }

    if (!row || REDUCED || !window.Flip) {
      if (row && row.parentNode) row.parentNode.removeChild(row);
      commit();
      return;
    }

    /* 남는 행들은 Flip 으로 자연스럽게 위로 붙는다 (height 애니메이션 없이 transform 만) */
    var others = $$('.cart-row', cartList).filter(function (r) { return r !== row; });
    var st = Flip.getState(others);
    gsap.to(row, {
      opacity: 0, x: 56, duration: .24, ease: 'power2.in',
      onComplete: function () {
        if (row.parentNode) row.parentNode.removeChild(row);
        var wasEmpty = state.cart.length <= 1;
        commit();
        if (!wasEmpty) {
          try { Flip.from(st, { duration: .34, ease: 'power2.out' }); } catch (e) {}
        }
      }
    });
  }

  /* 비우기 — confirm() 없이 두 번 누르기로 확인받는다 */
  var clearArmed = false, clearTimer = 0;
  function armClear() {
    var btn = $('#cart-clear');
    if (!state.cart.length) { toast('이미 비어 있어요'); return; }
    if (clearArmed) {
      clearArmed = false;
      clearTimeout(clearTimer);
      btn.textContent = '비우기';
      btn.classList.remove('primary');
      state.cart = [];
      save();
      renderCart();
      toast('장바구니를 비웠어요');
      return;
    }
    clearArmed = true;
    btn.textContent = '정말 비울까요?';
    btn.classList.add('primary');
    if (!REDUCED) gsap.fromTo(btn, { x: -5 }, { x: 0, duration: .4, ease: 'elastic.out(1,.35)' });
    clearTimer = setTimeout(function () {
      clearArmed = false;
      btn.textContent = '비우기';
      btn.classList.remove('primary');
    }, 3000);
  }

  /* ==========================================================================
     시트(드로어·모달) 열기/닫기 · 포커스 관리
     ========================================================================== */
  var SHEETS = {
    cart: { el: $('#cart-sheet'), panel: null, onOpen: null, onClose: null },
    pm:   { el: $('#pm-sheet'),   panel: null },
    co:   { el: $('#co-sheet'),   panel: null }
  };
  SHEETS.cart.panel = $('.drawer', SHEETS.cart.el);
  SHEETS.pm.panel = $('.pmodal', SHEETS.pm.el);
  SHEETS.co.panel = $('.cmodal', SHEETS.co.el);

  var stack = [];
  var lastFocus = null;

  function openSheet(key) {
    var s = SHEETS[key];
    if (!s || stack.indexOf(key) !== -1) return;
    if (!stack.length) lastFocus = document.activeElement;
    stack.push(key);
    s.el.classList.add('is-open');
    s.el.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');
    gsap.to($('.scrim', s.el), { opacity: 1, duration: dur(.28), ease: 'power1.out', overwrite: true });
    if (key === 'cart') $('#cart-btn').setAttribute('aria-expanded', 'true');

    /* 첫 조작 지점으로 포커스를 옮긴다 (스크린리더/키보드) */
    var f = focusables(s.panel)[0];
    if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) {} }, 40);
  }

  function closeSheet(key) {
    var s = SHEETS[key];
    if (!s) return;
    var idx = stack.indexOf(key);
    if (idx !== -1) stack.splice(idx, 1);
    s.el.classList.remove('is-open');
    s.el.setAttribute('aria-hidden', 'true');
    gsap.set($('.scrim', s.el), { opacity: 0 });
    if (key === 'cart') $('#cart-btn').setAttribute('aria-expanded', 'false');
    if (!stack.length) {
      document.body.classList.remove('is-locked');
      if (lastFocus && document.contains(lastFocus)) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
    }
  }

  function openCart() {
    openSheet('cart');
    if (REDUCED) { gsap.set(SHEETS.cart.panel, { x: 0 }); return; }
    gsap.fromTo(SHEETS.cart.panel, { xPercent: 100 }, { xPercent: 0, duration: .42, ease: 'power3.out' });
    gsap.fromTo($$('.cart-row', cartList), { x: 26, opacity: 0 },
      { x: 0, opacity: 1, duration: .38, stagger: .045, delay: .1, ease: 'power3.out', clearProps: 'transform,opacity' });
  }
  function closeCart() {
    if (REDUCED) { closeSheet('cart'); return; }
    gsap.to(SHEETS.cart.panel, {
      xPercent: 100, duration: .3, ease: 'power2.in',
      onComplete: function () { gsap.set(SHEETS.cart.panel, { xPercent: 0 }); closeSheet('cart'); }
    });
    gsap.to($('.scrim', SHEETS.cart.el), { opacity: 0, duration: .3 });
  }

  function closeTop() {
    var key = stack[stack.length - 1];
    if (key === 'cart') closeCart();
    else if (key === 'pm') closeProduct();
    else if (key === 'co') closeCheckout();
  }

  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  function focusables(root) {
    return $$(FOCUSABLE, root).filter(function (el) {
      return el.offsetParent !== null || el === document.activeElement;
    });
  }

  document.addEventListener('keydown', function (e) {
    if (!stack.length) return;
    if (e.key === 'Escape') { e.preventDefault(); closeTop(); return; }
    if (e.key !== 'Tab') return;
    /* 포커스를 시트 안에 가둔다 — 뒤 배경으로 탭이 새면 시연 중 혼란스럽다 */
    var s = SHEETS[stack[stack.length - 1]];
    var f = focusables(s.panel);
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* ==========================================================================
     체크아웃 3스텝
     ========================================================================== */
  var PAYS = [
    { key: 'card', nm: '신용·체크카드', sub: '국내 전 카드사 · 2~3개월 무이자' },
    { key: 'easy', nm: '간편결제',     sub: '포켓페이 · 카카오페이 · 네이버페이' },
    { key: 'bank', nm: '무통장 입금',   sub: '주문 후 24시간 내 입금' }
  ];
  var co = { step: 1, pay: null, order: null };
  var panes = [$('#co-p1'), $('#co-p2'), $('#co-p3')];

  function buildPay() {
    var box = $('#pay-list');
    box.innerHTML = '<p class="pay-label sr-only" id="pay-label">결제수단</p>' + PAYS.map(function (p) {
      return '<button class="pay" type="button" role="radio" data-pay="' + p.key + '" aria-checked="false">' +
        '<span class="mark" aria-hidden="true"></span>' +
        '<span class="pay-tx"><b class="pay-nm">' + esc(p.nm) + '</b>' +
        '<span class="pay-sub">' + esc(p.sub) + '</span></span></button>';
    }).join('');
  }

  function setErr(name, msg) {
    var e = $('#e-' + name), input = $('#f-' + name);
    e.textContent = msg;
    e.hidden = false;
    if (input) input.closest('.field').classList.add('is-bad');
  }
  function clearErr(name) {
    var e = $('#e-' + name), input = $('#f-' + name);
    e.hidden = true;
    e.textContent = '';
    if (input) input.closest('.field').classList.remove('is-bad');
  }

  function validateShip() {
    var ok = true, firstBad = null;

    var name = $('#f-name').value.trim();
    if (name.length < 2) { setErr('name', '받는 분 성함을 2자 이상 입력해 주세요.'); ok = false; firstBad = firstBad || $('#f-name'); }
    else clearErr('name');

    var tel = $('#f-tel').value.replace(/[^0-9]/g, '');
    if (tel.length < 9 || tel.length > 11) { setErr('tel', '연락처를 숫자 9~11자리로 입력해 주세요.'); ok = false; firstBad = firstBad || $('#f-tel'); }
    else clearErr('tel');

    var addr = $('#f-addr').value.trim();
    if (addr.length < 5) { setErr('addr', '배송받을 주소를 5자 이상 입력해 주세요.'); ok = false; firstBad = firstBad || $('#f-addr'); }
    else clearErr('addr');

    if (!ok) {
      toast('입력값을 확인해 주세요', 'bad');
      if (firstBad) {
        try { firstBad.focus({ preventScroll: true }); } catch (e) {}
        if (!REDUCED) gsap.fromTo(firstBad.closest('.field'), { x: -7 }, { x: 0, duration: .5, ease: 'elastic.out(1,.32)' });
      }
    }
    return ok;
  }

  function gotoStep(n, animate) {
    var dir = n >= co.step ? 1 : -1;
    co.step = n;

    panes.forEach(function (el, i) {
      var on = (i === n - 1);
      el.hidden = !on;
      el.classList.toggle('is-on', on);
    });

    $$('.cstep', $('#co-steps')).forEach(function (li) {
      var s = num(li.dataset.step);
      li.classList.toggle('is-on', s === n);
      li.classList.toggle('is-done', s < n);
    });

    gsap.to($('#cs-rail-fill'), {
      scaleX: (n - 1) / (panes.length - 1),
      duration: dur(.45), ease: 'power2.out', overwrite: true
    });

    var back = $('#co-back'), next = $('#co-next');
    if (n === 1) { back.textContent = '취소'; back.hidden = false; next.textContent = '결제수단 선택'; }
    else if (n === 2) { back.textContent = '뒤로'; back.hidden = false; next.textContent = '결제하기 (데모)'; }
    else { back.hidden = true; next.textContent = '쇼핑 계속하기'; }

    if (animate && !REDUCED) {
      var dot = $('.cstep[data-step="' + n + '"] .cs-dot', $('#co-steps'));
      if (dot) gsap.fromTo(dot, { scale: .8 }, { scale: 1.08, duration: .45, ease: 'back.out(2.4)' });
      gsap.fromTo(panes[n - 1].children, { x: dir * 26, opacity: 0 },
        { x: 0, opacity: 1, duration: .4, stagger: .05, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
  }

  function openCheckout() {
    if (!state.cart.length) { toast('장바구니가 비었어요', 'bad'); return; }
    if (stack.indexOf('cart') !== -1) closeCart();

    co.pay = null;
    $$('.pay', $('#pay-list')).forEach(function (b) { b.setAttribute('aria-checked', 'false'); });
    $('#e-pay').hidden = true;
    ['name', 'tel', 'addr'].forEach(clearErr);

    gotoStep(1, false);
    openSheet('co');
    if (!REDUCED) {
      gsap.fromTo(SHEETS.co.panel, { y: 26, opacity: 0, scale: .97 },
        { y: 0, opacity: 1, scale: 1, duration: .44, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.fromTo(panes[0].children, { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: .4, stagger: .05, delay: .12, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
  }

  function closeCheckout() {
    if (REDUCED) { closeSheet('co'); return; }
    gsap.to(SHEETS.co.panel, {
      y: 20, opacity: 0, scale: .98, duration: .26, ease: 'power2.in',
      onComplete: function () {
        gsap.set(SHEETS.co.panel, { clearProps: 'transform,opacity' });
        closeSheet('co');
      }
    });
    gsap.to($('.scrim', SHEETS.co.el), { opacity: 0, duration: .26 });
  }

  function orderNo() {
    var d = new Date();
    var p2 = function (v) { return String(v).padStart(2, '0'); };
    var rnd = String(Math.floor(Math.random() * 9000) + 1000);
    return 'PKM-' + String(d.getFullYear()).slice(2) + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + rnd;
  }

  function placeOrder() {
    var sub = subtotal();
    var fee = shipFee(sub);
    var total = num(sub) + num(fee);          /* Number 로 못박은 합산 */

    co.order = {
      no: orderNo(),
      total: total,
      to: $('#f-name').value.trim() || '트레이너',
      pay: co.pay
    };

    $('#done-no').textContent = co.order.no;
    $('#done-total').textContent = won(co.order.total);
    $('#done-to').textContent = co.order.to + ' 님';

    gotoStep(3, true);

    /* 주문이 확정됐으니 장바구니를 비운다 */
    state.cart = [];
    save();
    renderCart();

    playDone();
    toast('주문이 완료됐어요 · ' + co.order.no, 'good');
  }

  /* 포켓볼이 열리며 컨페티가 터지는 연출 */
  function playDone() {
    var art = $('#done-art');
    var top = $('#ball-top'), bot = $('#ball-bottom'), core = $('#ball-core');
    gsap.set([top, bot, core], { clearProps: 'all' });
    $('#confetti').innerHTML = '';
    if (REDUCED) return;

    var tl = gsap.timeline({ defaults: { transformOrigin: '50% 50%' } });
    tl.fromTo(art, { scale: .6, opacity: 0 }, { scale: 1, opacity: 1, duration: .45, ease: 'back.out(1.8)' })
      .to(core, { scale: 1.3, duration: .16, yoyo: true, repeat: 2, ease: 'power2.inOut' }, '-=.12')
      .to(top,  { y: -30, rotation: -18, duration: .5, ease: 'power2.out' }, '+=.02')
      .to(bot,  { y: 16, rotation: 9, duration: .5, ease: 'power2.out' }, '<')
      .to(core, { scale: 0, opacity: 0, duration: .3, ease: 'power2.in' }, '<')
      .add(confetti, '<+=.04');
  }

  function confetti() {
    var layer = $('#confetti');
    // 흰 모달 위에서 터지므로 파스텔 대신 한 단계 진한 채도를 쓴다
    var cols = ['#f0a500', '#ee1515', '#17a99c', '#8b5cf6', '#22a95a', '#ff5f8f'];
    var N = COMPACT ? 34 : 54;
    var pieces = [], R = [];
    layer.innerHTML = '';
    for (var i = 0; i < N; i++) {
      var b = document.createElement('i');
      b.style.background = cols[i % cols.length];
      layer.appendChild(b);
      pieces.push(b);
      R.push({
        dx: (Math.random() * 2 - 1) * (COMPACT ? 140 : 210),
        dy: -70 - Math.random() * 90 + Math.random() * 260,
        rot: (Math.random() * 2 - 1) * 700,
        sc: .5 + Math.random() * .9
      });
    }
    function cleanup() { layer.innerHTML = ''; }

    var A = window.anime;
    if (A && typeof A.animate === 'function' && typeof A.stagger === 'function') {
      try {
        A.animate(pieces, {
          translateX: function (el, i) { return R[i].dx; },
          translateY: function (el, i) { return R[i].dy; },
          rotate:     function (el, i) { return R[i].rot; },
          scale:      function (el, i) { return R[i].sc; },
          opacity: [{ to: 1, duration: 120 }, { to: 0, duration: 780, delay: 260 }],
          duration: 1150,
          delay: A.stagger(10),
          ease: 'outExpo',
          onComplete: cleanup
        });
        return;
      } catch (e) { /* anime 실패 시 GSAP 폴백 — 콘솔 에러 없이 계속 간다 */ }
    }
    gsap.to(pieces, {
      x: function (i) { return R[i].dx; },
      y: function (i) { return R[i].dy; },
      rotation: function (i) { return R[i].rot; },
      scale: function (i) { return R[i].sc; },
      opacity: 0,
      duration: 1.15,
      stagger: .01,
      ease: 'power2.out',
      onComplete: cleanup
    });
  }

  /* ==========================================================================
     이벤트 배선
     ========================================================================== */
  function bind() {
    /* --- 검색 --- */
    var qEl = $('#q'), qTimer = 0;
    qEl.addEventListener('input', function () {
      $('#q-clear').hidden = qEl.value.length === 0;
      clearTimeout(qTimer);
      qTimer = setTimeout(function () {
        state.q = qEl.value;
        applyView(true);
      }, 160);
    });
    qEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && qEl.value) { e.stopPropagation(); qEl.value = ''; state.q = ''; $('#q-clear').hidden = true; applyView(true); }
    });
    $('#q-clear').addEventListener('click', function () {
      qEl.value = ''; state.q = ''; $('#q-clear').hidden = true; qEl.focus(); applyView(true);
    });

    /* --- 필터 칩 (종류 / 캐릭터 두 축 공통) --- */
    $('.axes').addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      var axis = b.dataset.axis;
      if (axis !== 'cat' && axis !== 'char') return;
      /* 켜져 있는 칩을 다시 누르면 그 축만 해제 — 축 하나씩 껐다 켜는 시연이 편하다 */
      state[axis] = (state[axis] === b.dataset.key) ? 'all' : b.dataset.key;
      state.tag = null;                 /* 칩을 만지면 히어로 태그 필터는 푼다 */
      applyView(true);
    });

    /* --- 정렬 --- */
    $('#sort').addEventListener('change', function (e) {
      state.sort = e.target.value;
      applyView(true);
    });

    /* --- 히어로 CTA --- */
    function heroFilter(tag) {
      state.tag = (state.tag === tag) ? null : tag;
      state.cat = 'all'; state.char = 'all';
      state.q = ''; qEl.value = ''; $('#q-clear').hidden = true;
      applyView(true);
      $('#grid').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
    }
    $('#hero-new').addEventListener('click', function () { heroFilter('new'); });
    $('#hero-best').addEventListener('click', function () { heroFilter('best'); });
    $('#empty-reset').addEventListener('click', function () {
      state.cat = 'all'; state.char = 'all'; state.tag = null; state.q = '';
      qEl.value = ''; $('#q-clear').hidden = true;
      applyView(true);
    });

    /* --- 상품 카드 → 상세 --- */
    grid.addEventListener('click', function (e) {
      var btn = e.target.closest('.p-open');
      if (!btn) return;
      var card = btn.closest('.card');
      if (card) openProduct(card.dataset.id);
    });

    /* --- 상세 모달 --- */
    $('#pm-opts').addEventListener('click', function (e) {
      var b = e.target.closest('.opt');
      if (!b) return;
      pm.opt = num(b.dataset.i);
      $$('.opt', $('#pm-opts')).forEach(function (x, i) {
        x.setAttribute('aria-checked', i === pm.opt ? 'true' : 'false');
        x.tabIndex = i === pm.opt ? 0 : -1;
      });
      if (!REDUCED) gsap.fromTo(b, { scale: .9 }, { scale: 1, duration: .3, ease: 'back.out(2.5)' });
    });
    function bumpQty(d) {
      pm.qty = clamp(num(pm.qty) + d, 1, 9);
      $('#pm-qty').textContent = pm.qty;
      $('#pm-minus').disabled = pm.qty <= 1;
      $('#pm-plus').disabled = pm.qty >= 9;
      if (!REDUCED) gsap.fromTo($('#pm-qty'), { scale: 1.3 }, { scale: 1, duration: .28, ease: 'back.out(2.5)' });
    }
    $('#pm-minus').addEventListener('click', function () { bumpQty(-1); });
    $('#pm-plus').addEventListener('click', function () { bumpQty(1); });
    $('#pm-add').addEventListener('click', function () {
      if (!pm.product) return;
      addToCart(pm.product.id, pm.product.option.values[pm.opt], pm.qty);
      closeProduct();
    });

    /* --- 장바구니 --- */
    $('#cart-btn').addEventListener('click', openCart);
    cartList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var row = b.closest('.cart-row');
      if (!row) return;
      var key = row.dataset.key;
      if (b.dataset.act === 'inc') setQty(key, 1);
      else if (b.dataset.act === 'dec') setQty(key, -1);
      else if (b.dataset.act === 'del') removeItem(key);
    });
    $('#cart-clear').addEventListener('click', armClear);
    $('#cart-checkout').addEventListener('click', openCheckout);

    /* --- 체크아웃 --- */
    $('#pay-list').addEventListener('click', function (e) {
      var b = e.target.closest('.pay');
      if (!b) return;
      co.pay = b.dataset.pay;
      $$('.pay', $('#pay-list')).forEach(function (x) {
        x.setAttribute('aria-checked', x === b ? 'true' : 'false');
      });
      $('#e-pay').hidden = true;
      if (!REDUCED) gsap.fromTo(b, { scale: .98 }, { scale: 1, duration: .3, ease: 'back.out(2)' });
    });
    $('#co-back').addEventListener('click', function () {
      if (co.step === 1) closeCheckout();
      else gotoStep(co.step - 1, true);
    });
    $('#co-next').addEventListener('click', function () {
      if (co.step === 1) { if (validateShip()) gotoStep(2, true); return; }
      if (co.step === 2) {
        if (!co.pay) {
          var e = $('#e-pay');
          e.textContent = '결제수단을 하나 선택해 주세요.';
          e.hidden = false;
          toast('결제수단을 선택해 주세요', 'bad');
          if (!REDUCED) gsap.fromTo($('#pay-list'), { x: -7 }, { x: 0, duration: .5, ease: 'elastic.out(1,.32)' });
          return;
        }
        placeOrder();
        return;
      }
      /* 3스텝 = 완료 → 초기 상태로 되돌린다 */
      closeCheckout();
      setTimeout(function () { gotoStep(1, false); }, 300);
    });

    /* --- 닫기 버튼 / 스크림 공통 --- */
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-close]');
      if (!b) return;
      var k = b.dataset.close;
      if (k === 'cart') closeCart();
      else if (k === 'pm') closeProduct();
      else if (k === 'co') closeCheckout();
    });
  }

  /* ==========================================================================
     첫 진입 연출
     ========================================================================== */
  /* 생성 에셋을 못 쓰는 상황이면 문서 전체를 SVG 폴백 모드로 돌린다 */
  var genFailed = false;
  function failGen() {
    if (genFailed) return;
    genFailed = true;
    document.documentElement.classList.add('no-gen-img');
  }

  /* 스프라이트 시트 4장 프리로드.
     why: 한 장이라도 빠지면 어떤 카드는 사진, 어떤 카드는 SVG 가 되어 룩이
          깨진다 → 하나라도 실패하면 16장 전부 SVG 폴백으로 통일한다. */
  function probeSheets() {
    var map = (D.GEN && D.GEN.sheets) || {};
    Object.keys(map).forEach(function (k) {
      try {
        var img = new Image();
        img.onerror = failGen;
        img.src = map[k];
      } catch (e) { failGen(); }
    });
  }

  /* 히어로 배경.
     why: 반반 화면(compact)이나 모션 최소화 설정에서는 10초 루프 영상이
          프레임을 잡아먹기만 한다 → 같은 그림의 정지 스틸로 대체한다. */
  function heroBg() {
    var box = $('#hero-bg');
    if (!box) return;
    var useVideo = !COMPACT && !REDUCED;

    if (useVideo) {
      var v = document.createElement('video');
      v.src = D.GEN.heroLoop;
      v.poster = D.GEN.heroStill;
      v.autoplay = true; v.loop = true; v.muted = true;
      v.playsInline = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.preload = 'auto';
      v.setAttribute('aria-hidden', 'true');
      v.addEventListener('error', failGen);
      box.appendChild(v);
      /* 자동재생이 막혀도 poster 스틸이 남으므로 조용히 넘어간다 */
      var pr = v.play();
      if (pr && typeof pr.catch === 'function') pr.catch(function () {});
      return;
    }

    var img = document.createElement('img');
    img.src = D.GEN.heroStill;
    img.alt = '';
    img.decoding = 'async';
    img.addEventListener('error', failGen);
    box.appendChild(img);
  }

  function intro() {
    /* 히어로는 CSS 상 이미 보이는 상태 → .from 이라 폰트 로딩 전에도 깜빡임이 없다 */
    if (REDUCED) return;
    /* why: 백그라운드 탭은 rAF 가 멈춰서 .from 의 시작 상태(opacity 0)에 그대로
            갇힌다. 슬라이드가 iframe 을 미리 로드해두는 구조라 실제로 일어난다.
            → 보이지 않으면 재생하지 않고, 보이게 된 순간 딱 한 번 재생한다. */
    if (document.visibilityState !== 'visible') {
      document.addEventListener('visibilitychange', function once() {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', once);
        intro();
      });
      return;
    }
    var tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.from('#hero-bg', { scale: 1.06, opacity: 0, duration: .9, ease: 'power2.out', clearProps: 'transform,opacity' })
      .from('[data-hero]', { y: 26, opacity: 0, duration: .6, stagger: .08, clearProps: 'transform,opacity' }, '-=.62')
      .from(grid.children, { y: 22, opacity: 0, duration: .5, stagger: .035, clearProps: 'transform,opacity' }, '-=.3');
  }

  /* ==========================================================================
     부팅
     ========================================================================== */
  function boot() {
    if (!D || !G) return;      /* 의존 스크립트가 없으면 조용히 멈춘다 */

    /* 빈 상태 일러스트도 외부 이미지 없이 Goods 로 만든다 */
    $('#empty-search-art').innerHTML = G.svg('poster', 'sky', { bg: false, label: '검색 결과 없음' });
    $('#empty-cart-art').innerHTML = G.svg('tote', 'grape', { bg: false, label: '빈 장바구니' });

    probeSheets();
    load();
    buildChips();
    buildSort();
    buildCards();
    buildPay();
    heroBg();
    applyView(false);
    renderCart();
    gsap.set($('#ship-fill'), { scaleX: 0 });
    renderTotals();
    bind();
    intro();
  }

  /* ------------------------------------------------------------ 전역 API */
  /* why: 슬라이드 쪽에서 iframe 을 다시 로드하지 않고도 데모를 초기화할 수 있게
          최소한의 손잡이만 노출한다. */
  window.PokeShop = {
    version: '1.0.0',
    state: state,
    open: function (id) { openProduct(id); },
    openCart: openCart,
    closeAll: function () { stack.slice().reverse().forEach(closeSheet); },
    add: addToCart,
    reset: function () {
      window.PokeShop.closeAll();
      state.cart = []; state.cat = 'all'; state.char = 'all'; state.tag = null;
      state.sort = 'pop'; state.q = '';
      $('#q').value = ''; $('#q-clear').hidden = true; $('#sort').value = 'pop';
      save(); renderCart(); applyView(true);
      toast('데모를 초기화했어요');
    },
    toast: toast
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
