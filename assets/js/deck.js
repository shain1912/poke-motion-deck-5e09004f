/* ==========================================================================
   Deck — 프레젠테이션 엔진
   · 1600×900 고정 무대를 뷰포트에 맞춰 scale
   · 슬라이드 전환 / 진행 상태 / 오버뷰 / 노트 / 리모컨 API
   · 슬라이드별 모션은 Deck.on(id, {enter, leave, replay}) 로 등록
   ========================================================================== */
window.Deck = (function () {
  'use strict';

  const STAGE_W = 1600;
  const STAGE_H = 900;

  const state = {
    index: 0,
    slides: [],
    hooks: {},          // id -> { enter, leave, replay }
    booted: false,
    animating: false,
    reduce: false,
    forceReduce: false,
  };

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));

  /* --- 모션 감소 -------------------------------------------------------- */
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  function syncReduce() {
    state.reduce = mqReduce.matches || state.forceReduce;
    if (window.gsap) gsap.globalTimeline.timeScale(state.reduce ? 1000 : 1);
    document.documentElement.dataset.reduce = state.reduce ? 'on' : 'off';
  }
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', syncReduce);

  /* --- 무대 스케일링 ---------------------------------------------------- */
  function fit() {
    const stage = $('#stage');
    if (!stage) return;
    const pad = window.innerWidth < 900 ? 0 : 24;
    const scale = Math.min(
      (window.innerWidth - pad) / STAGE_W,
      (window.innerHeight - pad) / STAGE_H
    );
    stage.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
    document.documentElement.style.setProperty('--stage-scale', scale);
  }

  /* --- 전환 ------------------------------------------------------------- */
  function goTo(i, opts) {
    opts = opts || {};
    const n = state.slides.length;
    if (!n) return;
    i = Math.max(0, Math.min(n - 1, i));
    if (i === state.index && state.booted && !opts.force) return;

    const dir = i > state.index ? 1 : -1;
    const prev = state.slides[state.index];
    const next = state.slides[i];
    const prevIdx = state.index;
    state.index = i;

    // 이전 슬라이드 정리
    if (prev && prev !== next && state.booted) {
      const h = state.hooks[prev.id];
      if (h && h.leave) { try { h.leave(prev); } catch (e) { console.warn('[deck] leave', prev.id, e); } }
    }

    // iframe 지연 로딩 — 해당 슬라이드에 들어올 때만 로드한다
    $$('iframe[data-src]', next).forEach(function (f) {
      f.src = f.getAttribute('data-src');
      f.removeAttribute('data-src');
    });

    const dur = state.reduce ? 0.001 : 0.5;
    const shift = 70;

    gsap.killTweensOf(state.slides);

    if (prev && prev !== next) {
      gsap.to(prev, {
        opacity: 0, x: -shift * dir, scale: 0.985, duration: dur * 0.6,
        ease: 'power2.in',
        onComplete: function () { deactivate(prev); }
      });
    }

    next.classList.add('is-active');
    gsap.fromTo(next,
      { opacity: 0, x: prev && prev !== next ? shift * dir : 0, scale: 0.99 },
      {
        opacity: 1, x: 0, scale: 1, duration: dur, ease: 'power3.out',
        delay: prev && prev !== next ? dur * 0.34 : 0,
        onComplete: function () {
          gsap.set(next, { clearProps: 'transform' });
          // 전환이 끝나면 활성 슬라이드는 반드시 하나여야 한다.
          // (빠르게 연타하면 이전 전환의 onComplete 가 유실될 수 있다)
          state.slides.forEach(function (s) { if (s !== next) deactivate(s); });
        }
      }
    );

    // 진입 훅
    const enterHook = state.hooks[next.id];
    const runEnter = function () {
      if (enterHook && enterHook.enter) {
        try { enterHook.enter(next); } catch (e) { console.warn('[deck] enter', next.id, e); }
      }
      autoAnim(next);
    };
    if (state.reduce) runEnter();
    else gsap.delayedCall(prev && prev !== next ? dur * 0.4 : 0.05, runEnter);

    paint();
    if (prevIdx !== i || !state.booted) {
      history.replaceState(null, '', '#/' + (i + 1));
    }
  }

  /* 슬라이드를 완전히 비활성 상태로 되돌린다 */
  function deactivate(s) {
    if (!s) return;
    s.classList.remove('is-active');
    gsap.set(s, { clearProps: 'transform' });
    s.style.opacity = '';
  }

  /* [data-anim] 요소 자동 등장 — 슬라이드마다 훅을 안 짜도 기본은 살아있게 */
  function autoAnim(slide) {
    const els = $$('[data-anim]', slide);
    if (!els.length) return;
    gsap.killTweensOf(els);
    gsap.fromTo(els,
      { opacity: 0, y: 18 },
      {
        opacity: 1, y: 0,
        duration: state.reduce ? 0.001 : 0.5,
        ease: 'power3.out',
        stagger: state.reduce ? 0 : 0.055,
        clearProps: 'transform'
      }
    );
  }

  function next() { goTo(state.index + 1); }
  function prev() { goTo(state.index - 1); }

  function replay() {
    const s = state.slides[state.index];
    if (!s) return;
    const h = state.hooks[s.id];
    if (h && h.replay) { try { h.replay(s); return; } catch (e) { console.warn(e); } }
    if (h && h.enter)  { try { h.enter(s); } catch (e) { console.warn(e); } }
    autoAnim(s);
  }

  /* --- HUD / 진행 ------------------------------------------------------- */
  function paint() {
    const s = state.slides[state.index];
    const n = state.slides.length;
    $('#progress').style.width = ((state.index) / Math.max(1, n - 1) * 100) + '%';
    $('#hud-now').textContent = state.index + 1;
    $('#hud-total').textContent = n;
    $('#hud-chapter').textContent = s.dataset.chapter || '';
    const notes = $('#notes');
    notes.innerHTML = '<b>' + (s.dataset.title || '') + '</b> — ' + (s.dataset.notes || '메모 없음');
    $$('.ov-card').forEach(function (c, i) { c.classList.toggle('is-current', i === state.index); });
    // 폰 리모컨에 현재 위치 알려주기
    if (window.Live && Live.broadcast) {
      Live.broadcast({ type: 'state', index: state.index, total: n, title: s.dataset.title || '' });
    }
  }

  /* --- 오버뷰 ----------------------------------------------------------- */
  function buildOverview() {
    const grid = $('#ov-grid');
    grid.innerHTML = '';
    state.slides.forEach(function (s, i) {
      const b = document.createElement('button');
      b.className = 'ov-card';
      b.innerHTML =
        '<span class="n">' + String(i + 1).padStart(2, '0') + ' · ' + (s.dataset.chapter || '') + '</span>' +
        '<div class="t">' + (s.dataset.title || s.id) + '</div>' +
        '<div class="d">' + (s.dataset.desc || '') + '</div>';
      b.addEventListener('click', function () { toggleOverview(false); goTo(i); });
      grid.appendChild(b);
    });
  }

  function toggleOverview(force) {
    const ov = $('#overview');
    const open = force === undefined ? !ov.classList.contains('is-open') : force;
    ov.classList.toggle('is-open', open);
    if (open) {
      gsap.fromTo('.ov-card', { opacity: 0, y: 14 },
        { opacity: 1, y: 0, duration: 0.35, stagger: 0.02, ease: 'power2.out' });
    }
  }

  /* --- 입력 ------------------------------------------------------------- */
  function bindKeys() {
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;

      switch (e.key) {
        case 'ArrowRight': case 'PageDown': case ' ': case 'Enter':
          e.preventDefault(); next(); break;
        case 'ArrowLeft': case 'PageUp':
          e.preventDefault(); prev(); break;
        case 'Home': e.preventDefault(); goTo(0); break;
        case 'End': e.preventDefault(); goTo(state.slides.length - 1); break;
        case 'o': case 'O': case 'ㅐ':
          e.preventDefault(); toggleOverview(); break;
        case 'n': case 'N': case 'ㅜ':
          $('#notes').classList.toggle('is-open'); break;
        case 'r': case 'R': case 'ㄱ':
          replay(); break;
        case 'b': case 'B': case 'ㅠ':
          $('#blackout').classList.toggle('is-open'); break;
        case 'f': case 'F': case 'ㄹ':
          toggleFullscreen(); break;
        case '?': case '/':
          $('#help').classList.toggle('is-open'); break;
        case 'Escape':
          $('#help').classList.remove('is-open');
          $('#blackout').classList.remove('is-open');
          toggleOverview(false);
          break;
      }
    });

    $('#help').addEventListener('click', function () { this.classList.remove('is-open'); });
    $('#blackout').addEventListener('click', function () { this.classList.remove('is-open'); });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      (document.documentElement.requestFullscreen || function () {}).call(document.documentElement);
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }

  /* 무대 가장자리 클릭 = 페이지 넘김 (본문 인터랙션과 충돌하지 않게 60px만) */
  function bindPointer() {
    const stage = $('#stage');
    stage.addEventListener('click', function (e) {
      if (e.target.closest('button, input, a, iframe, video, .flip-item, .ease-cell, .tl-track, .demo-frame, .relay-wrap')) return;
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * STAGE_W;
      if (x <= 60) prev();
      else if (x >= STAGE_W - 60) next();
    });

    // 스와이프
    let sx = 0, sy = 0, tracking = false;
    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
    }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { dx < 0 ? next() : prev(); }
    }, { passive: true });
  }

  /* 마우스가 3초간 멈추면 커서를 숨긴다 (발표 중 커서가 걸리적거리지 않게) */
  function bindIdle() {
    let t;
    const wake = function () {
      document.body.classList.remove('is-idle');
      clearTimeout(t);
      t = setTimeout(function () { document.body.classList.add('is-idle'); }, 3000);
    };
    document.addEventListener('mousemove', wake);
    document.addEventListener('mousedown', wake);
    wake();
  }

  /* --- 부팅 ------------------------------------------------------------- */
  function boot() {
    if (state.booted) return;
    if (window.gsap) {
      gsap.registerPlugin.apply(gsap, [window.Flip, window.TextPlugin, window.MotionPathPlugin].filter(Boolean));
    }

    state.slides = $$('#stage .slide');
    state.slides.forEach(function (s) { s.classList.remove('is-active'); });

    syncReduce();
    buildOverview();
    bindKeys();
    bindPointer();
    bindIdle();
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', function () { setTimeout(fit, 120); });

    // 주소창의 #/n 을 바꾸면 그 슬라이드로 이동한다 (링크로 특정 장 공유 가능)
    window.addEventListener('hashchange', function () {
      const h = /#\/(\d+)/.exec(location.hash);
      if (!h) return;
      const i = Math.max(0, parseInt(h[1], 10) - 1);
      if (i !== state.index) goTo(i);
    });

    // 슬라이드별 모션 등록 (slides.js)
    if (window.SlideFX && SlideFX.install) SlideFX.install(API);

    const m = /#\/(\d+)/.exec(location.hash);
    const start = m ? Math.max(0, parseInt(m[1], 10) - 1) : 0;

    state.booted = true;
    state.index = -1;
    goTo(start, { force: true });

    // 라이브 중계 (live.js) — 방 코드 준비
    if (window.Live && Live.init) Live.init(API);

    console.log('%c[deck] ' + state.slides.length + ' slides ready', 'color:#ffcb05;font-weight:700');
  }

  /* --- 공개 API --------------------------------------------------------- */
  const API = {
    boot: boot,
    goTo: goTo,
    next: next,
    prev: prev,
    replay: replay,
    fit: fit,
    on: function (id, hooks) { state.hooks[id] = hooks; },
    current: function () { return state.slides[state.index]; },
    currentId: function () { const s = state.slides[state.index]; return s ? s.id : null; },
    index: function () { return state.index; },
    total: function () { return state.slides.length; },
    isReduced: function () { return state.reduce; },
    setForceReduce: function (v) { state.forceReduce = !!v; syncReduce(); },
    $: $, $$: $$,
    STAGE_W: STAGE_W, STAGE_H: STAGE_H
  };

  return API;
})();
