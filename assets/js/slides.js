/* ==========================================================================
   SlideFX — 슬라이드별 모션 정의
   Deck.on(id, { enter, leave, replay }) 로 등록한다.
   enter : 슬라이드에 들어올 때  /  leave : 나갈 때(정리)  /  replay : R키
   ========================================================================== */
window.SlideFX = (function () {
  'use strict';

  const A = window.anime || {};
  const animate = A.animate || A;
  const stagger = A.stagger;

  let D; // Deck API
  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const kill = [];   // 슬라이드 이탈 시 정리할 것들

  /* 색은 tokens.css 가 진실이다. GSAP 은 var() 를 트윈하지 못하므로
     "트윈에 쓸 값"만 런타임에 토큰에서 읽어온다 (테마를 바꿔도 따라온다). */
  function token(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  /* ======================================================================
     01 · 커버
     ====================================================================== */
  function coverFX() {
    const fx = $('#cover-fx');
    let orbits = null;

    function build() {
      if (fx.childElementCount) return;
      const specs = [
        { path: 'M 1290 120 a 210 210 0 1 0 .1 0', dur: 26, size: 54, op: .85 },
        { path: 'M 1430 560 a 120 120 0 1 1 -.1 0', dur: 17, size: 34, op: .5 },
        { path: 'M 1120 700 a 90 90 0 1 0 .1 0',   dur: 21, size: 24, op: .35 }
      ];
      specs.forEach(function (s) {
        const b = document.createElement('div');
        b.className = 'orbit-ball';
        b.style.width = b.style.height = s.size + 'px';
        b.style.opacity = s.op;
        b.style.left = '0px';
        b.style.top = '0px';
        fx.appendChild(b);
        s.el = b;
      });
      orbits = specs;
    }

    function enter(slide) {
      build();
      const tl = gsap.timeline();
      tl.fromTo('#s-cover .word',
        { yPercent: 118, rotate: 5, opacity: 0 },
        { yPercent: 0, rotate: 0, opacity: 1, duration: .9, ease: 'power4.out', stagger: .055 }, 0);

      // 배경 볼 — MotionPath 궤도 (한 번만 시작)
      if (orbits && !orbits[0].tween) {
        orbits.forEach(function (s, i) {
          s.tween = gsap.to(s.el, {
            duration: s.dur, repeat: -1, ease: 'none',
            motionPath: { path: s.path, autoRotate: false, alignOrigin: [.5, .5] }
          });
          gsap.to(s.el, { rotation: 360, duration: s.dur * .5, repeat: -1, ease: 'none' });
          s.tween.progress(i * .27);
        });
      }
      return tl;
    }
    return { enter: enter, replay: enter };
  }

  /* ======================================================================
     04 · anime.js — 스태거 라이브
     ====================================================================== */
  function animeFX() {
    const ROWS = 5;
    /* 셀 색: 골드 → 브릭. 밝은 무대 위라서 명도를 40%대로 내려야 형태가 남는다
       (다크 시절의 L 52~60% 는 크림 배경에서 그냥 사라진다). */
    const cellColor = t => 'hsl(' + (46 - t * 34) + ' 90% ' + (40 - t * 6) + '%)';
    let cols = 11, delay = 55, scaleFrom = 0, rotFrom = 0, from = 'center';
    let anim = null, grid = null;

    function buildGrid() {
      grid = $('#anime-grid');
      grid.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
      grid.innerHTML = '';
      for (let i = 0; i < cols * ROWS; i++) {
        const c = document.createElement('i');
        c.className = 'cell';
        // 그리드 위치에 따라 색을 살짝 굴린다 — 스태거 방향이 눈에 더 잘 띈다
        const t = i / (cols * ROWS);
        c.style.background = cellColor(t);
        grid.appendChild(c);
      }
    }

    function code() {
      $('#anime-code').innerHTML =
        '<span class="code-label">live</span>' +
        '<span class="kw">import</span> { animate, stagger } <span class="kw">from</span> <span class="st">\'animejs\'</span>;\n\n' +
        '<span class="fn">animate</span>(<span class="st">\'.cell\'</span>, {\n' +
        '  <span class="pr">scale</span>:   { <span class="pr">from</span>: <span class="nu">' + (scaleFrom / 100).toFixed(2) + '</span> },\n' +
        '  <span class="pr">rotate</span>:  { <span class="pr">from</span>: <span class="nu">' + rotFrom + '</span> },\n' +
        '  <span class="pr">opacity</span>: { <span class="pr">from</span>: <span class="nu">.15</span> },\n' +
        '  <span class="pr">delay</span>: <span class="fn">stagger</span>(<span class="nu">' + delay + '</span>, {\n' +
        '    <span class="pr">grid</span>: [<span class="nu">' + cols + '</span>, <span class="nu">' + ROWS + '</span>],\n' +
        '    <span class="pr">from</span>: <span class="st">\'' + from + '\'</span>\n' +
        '  }),\n' +
        '  <span class="pr">duration</span>: <span class="nu">700</span>,\n' +
        '  <span class="pr">ease</span>: <span class="st">\'outElastic(1, .65)\'</span>,\n' +
        '  <span class="pr">loop</span>: <span class="kw">true</span>, <span class="pr">alternate</span>: <span class="kw">true</span>\n' +
        '});';
    }

    function play() {
      if (!grid) buildGrid();
      if (anim && anim.pause) anim.pause();
      const cells = $$('.cell', grid);
      gsap.set(cells, { clearProps: 'all' });
      cells.forEach(function (c, i) {
        const t = i / cells.length;
        c.style.background = cellColor(t);
      });

      if (D.isReduced()) { code(); return; }

      anim = animate(cells, {
        scale:   { from: scaleFrom / 100 },
        rotate:  { from: rotFrom },
        opacity: { from: .15 },
        delay: stagger(delay, { grid: [cols, ROWS], from: from }),
        duration: 700,
        ease: 'outElastic(1, .65)',
        loop: true,
        alternate: true,
        loopDelay: 260
      });
      code();
    }

    function bind() {
      if (bind.done) return; bind.done = true;

      const on = function (id, fn) {
        const el = $(id);
        if (el) el.addEventListener('input', fn);
      };
      on('#an-cols', function () {
        cols = +this.value;
        $('#an-cols-o').textContent = cols + '×' + ROWS;
        buildGrid(); play();
      });
      on('#an-delay', function () {
        delay = +this.value;
        $('#an-delay-o').textContent = delay + 'ms';
        play();
      });
      on('#an-scale', function () {
        scaleFrom = +this.value;
        $('#an-scale-o').textContent = (scaleFrom / 100).toFixed(2);
        play();
      });
      on('#an-rot', function () {
        rotFrom = +this.value;
        $('#an-rot-o').textContent = rotFrom + '°';
        play();
      });
      $$('[data-an-from]').forEach(function (b) {
        b.addEventListener('click', function () {
          from = b.dataset.anFrom;
          $$('[data-an-from]').forEach(function (x) { x.classList.toggle('is-primary', x === b); });
          play();
        });
      });
    }

    return {
      enter: function () { bind(); buildGrid(); play(); },
      replay: function () { play(); },
      leave: function () { if (anim && anim.pause) anim.pause(); }
    };
  }

  /* ======================================================================
     05 · GSAP — 타임라인 스크러버 + 이징 비주얼라이저
     ====================================================================== */
  function gsapFX() {
    const EASES = [
      'power1.out', 'power2.out', 'power3.out',
      'power4.out', 'expo.out', 'circ.out',
      'back.out(1.7)', 'elastic.out(1,0.45)', 'bounce.out',
      'sine.inOut', 'power2.inOut', 'none'
    ];
    let current = 'power3.out';
    let tl = null, dragging = false, ticker = null;

    function curvePath(name) {
      const ease = gsap.parseEase(name) || (t => t);
      const W = 100, H = 46, N = 46;
      let d = '';
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const v = ease(t);
        const x = t * W;
        const y = H - v * H;
        d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
      }
      return d;
    }

    function buildEases() {
      const host = $('#ease-grid');
      if (host.childElementCount) return;
      EASES.forEach(function (name) {
        const cell = document.createElement('div');
        cell.className = 'ease-cell' + (name === current ? ' is-on' : '');
        cell.dataset.ease = name;
        cell.innerHTML =
          '<span class="nm">' + name + '</span>' +
          '<svg viewBox="-4 -10 108 66" preserveAspectRatio="none">' +
            '<path d="' + curvePath(name) + '"/>' +
          '</svg>';
        cell.addEventListener('click', function () {
          current = name;
          $$('.ease-cell').forEach(function (c) { c.classList.toggle('is-on', c === cell); });
          build(true);
        });
        host.appendChild(cell);
      });
    }

    function build(autoplay) {
      if (tl) tl.kill();
      gsap.set(['#gsap-box', '#gsap-ball', '#gsap-bar'], { clearProps: 'all' });
      $('#gsap-txt').textContent = 'TIMELINE';

      tl = gsap.timeline({ paused: true, defaults: { duration: .6, ease: current } });
      tl.to('#gsap-box',  { x: 420, rotate: 180, borderRadius: '50%' })
        .to('#gsap-ball', { x: 520, ease: 'bounce.out', duration: .9 }, '<0.1')
        .to('#gsap-bar',  { scaleX: 11, transformOrigin: 'left center', backgroundColor: token('--c-aqua-ink', '#0d7a70') }, '<')
        .to('#gsap-txt',  { text: 'SCRUBBABLE', duration: .7, ease: 'none' }, '-=0.35')
        .to('#gsap-box',  { x: 200, y: 120, rotate: 0, borderRadius: '14px', duration: .7 })
        .to('#gsap-ball', { y: 60, scale: 1.6, duration: .5 }, '<');

      buildMarks();
      if (autoplay !== false) tl.restart();
    }

    function buildMarks() {
      const host = $('#tl-marks');
      const total = tl.duration();
      host.innerHTML = '';
      for (let i = 0; i <= 4; i++) {
        const s = document.createElement('span');
        s.style.left = (i / 4 * 100) + '%';
        s.textContent = (total * i / 4).toFixed(1) + 's';
        host.appendChild(s);
      }
    }

    function paint() {
      if (!tl) return;
      const p = tl.progress();
      $('#tl-fill').style.width = (p * 100) + '%';
      $('#tl-head').style.left = (p * 100) + '%';
      $('#tl-readout').textContent = 'progress ' + p.toFixed(2);
    }

    function bind() {
      if (bind.done) return; bind.done = true;
      buildEases();

      const track = $('#tl-track');
      const seek = function (e) {
        const r = track.getBoundingClientRect();
        const x = ((e.touches ? e.touches[0].clientX : e.clientX) - r.left) / r.width;
        tl.pause().progress(Math.max(0, Math.min(1, x)));
        paint();
      };
      track.addEventListener('pointerdown', function (e) { dragging = true; track.setPointerCapture(e.pointerId); seek(e); });
      track.addEventListener('pointermove', function (e) { if (dragging) seek(e); });
      track.addEventListener('pointerup',   function () { dragging = false; });
      track.addEventListener('pointercancel', function () { dragging = false; });

      $('#tl-play').addEventListener('click', function () { tl.timeScale(1); tl.restart(); });
      $('#tl-rev').addEventListener('click',  function () { tl.timeScale(1); if (tl.progress() === 0) tl.progress(1); tl.reverse(); });
      $('#tl-slow').addEventListener('click', function () {
        const slow = tl.timeScale() !== .25;
        tl.timeScale(slow ? .25 : 1);
        this.classList.toggle('is-primary', slow);
        this.textContent = slow ? '1× 로' : '0.25×';
        tl.restart();
      });
    }

    return {
      enter: function () {
        bind();
        build(true);
        if (ticker) gsap.ticker.remove(ticker);
        ticker = paint;
        gsap.ticker.add(ticker);
      },
      replay: function () { build(true); },
      leave: function () {
        if (ticker) { gsap.ticker.remove(ticker); ticker = null; }
        if (tl) tl.pause();
      }
    };
  }

  /* ======================================================================
     06 · GSAP Flip — 그리드 ↔ 상세
     ====================================================================== */
  function flipFX() {
    // sheet/cell = assets/gen 의 2×2 스프라이트 시트 좌표. 굿즈샵과 같은 이미지를 쓴다.
    const ITEMS = [
      { sheet: 'a', cell: 0, kind: 'plush',    pal: 'volt',  name: '피카츄 플러시',   price: '32,000' },
      { sheet: 'a', cell: 1, kind: 'ball',     pal: 'ball',  name: '몬스터볼 라이트', price: '45,000' },
      { sheet: 'b', cell: 0, kind: 'figure',   pal: 'ember', name: '파이리 피규어',   price: '58,000' },
      { sheet: 'b', cell: 1, kind: 'tote',     pal: 'leaf',  name: '파이리 에코백',   price: '24,000' },
      { sheet: 'c', cell: 0, kind: 'notebook', pal: 'sky',   name: '꼬부기 노트',     price: '12,000' },
      { sheet: 'c', cell: 2, kind: 'plush',    pal: 'leaf',  name: '이상해씨 플러시', price: '34,000' },
      { sheet: 'd', cell: 0, kind: 'pouch',    pal: 'grape', name: '잠만보 쿠션',     price: '49,000' },
      { sheet: 'd', cell: 2, kind: 'figure',   pal: 'rose',  name: '이브이 피규어',   price: '52,000' }
    ];
    let built = false, heroEl = null, busy = false;

    function build() {
      if (built) return; built = true;
      const grid = $('#flip-grid');
      grid.innerHTML = '';
      ITEMS.forEach(function (it, i) {
        const d = document.createElement('div');
        d.className = 'flip-item';
        d.dataset.i = i;
        // 생성된 제품 시트를 스프라이트로 쓰되, 로드 실패 시 SVG로 폴백한다
        d.innerHTML = '<div class="g-sprite" data-sheet="' + it.sheet + '" data-cell="' + it.cell +
          '" role="img" aria-label="' + it.name + '"></div>' +
          // 제품컷이 크림 배경이라 검은 베일 대신 흰 베일 + 잉크 글자로 뒤집는다
          '<div class="fi-meta" style="position:absolute;left:0;right:0;bottom:0;padding:14px 16px;' +
          'background:linear-gradient(transparent,rgba(255,252,245,.96));opacity:0;transform:translateY(8px)">' +
          '<div style="font:700 var(--t-md)/1.3 var(--font-sans);color:var(--text)">' + it.name + '</div>' +
          '<div style="font:600 var(--t-sm)/1.6 var(--font-mono);color:var(--c-volt-ink)">₩' + it.price + '</div></div>';
        d.addEventListener('click', function () { toggle(d); });
        grid.appendChild(d);
      });
    }

    function toggle(el) {
      // Flip 이 도는 중에 다시 클릭하면 absolute:true 로 띄운 카드가
      // 원래 자리로 복귀하지 못하고 갇힌다. 애니메이션 중에는 무시한다.
      if (busy) return;
      const board = $('#flip-board');
      const items = $$('.flip-item');
      // 혹시 이전 전환이 비정상 종료됐다면 잔여 인라인 스타일을 먼저 걷어낸다
      gsap.set(items, { clearProps: 'position,top,left,width,height,transform' });
      const state = Flip.getState(items, { props: 'borderColor,boxShadow' });

      if (heroEl === el) {
        board.classList.remove('is-detail');
        items.forEach(function (i) { i.classList.remove('is-hero'); });
        heroEl = null;
      } else {
        board.classList.add('is-detail');
        items.forEach(function (i) { i.classList.remove('is-hero'); });
        el.classList.add('is-hero');
        // 히어로는 DOM 순서상 맨 앞으로 — grid 자동 배치가 자연스럽게 잡힌다
        el.parentNode.insertBefore(el, el.parentNode.firstChild);
        heroEl = el;
      }

      busy = true;
      Flip.from(state, {
        duration: D.isReduced() ? .001 : .62,
        ease: 'power2.inOut',
        absolute: true,
        stagger: .025,
        onInterrupt: function () { busy = false; },
        onComplete: function () {
          busy = false;
          gsap.to('.flip-item.is-hero .fi-meta', { opacity: 1, y: 0, duration: .3, ease: 'power2.out' });
        }
      });
      gsap.to('.flip-item:not(.is-hero) .fi-meta', { opacity: 0, y: 8, duration: .2 });
    }

    return {
      enter: function () {
        build();
        gsap.fromTo('.flip-item',
          { opacity: 0, scale: .9 },
          { opacity: 1, scale: 1, duration: .45, ease: 'back.out(1.4)', stagger: .04, clearProps: 'transform' });
      },
      replay: function () {
        const board = $('#flip-board');
        busy = false;
        board.classList.remove('is-detail');
        $$('.flip-item').forEach(function (i) { i.classList.remove('is-hero'); });
        gsap.set('.flip-item', { clearProps: 'position,top,left,width,height,transform' });
        gsap.set('.fi-meta', { opacity: 0, y: 8 });
        heroEl = null;
        gsap.fromTo('.flip-item', { opacity: 0, scale: .9 },
          { opacity: 1, scale: 1, duration: .45, ease: 'back.out(1.4)', stagger: .04, clearProps: 'transform' });
      }
    };
  }

  /* ======================================================================
     07 · manim 재현 — Create → Write → Transform
     ====================================================================== */
  function manimFX() {
    const W = 800, H = 470;
    const OX = 110, OY = 400, PW = 560, PH = 320;   // 플롯 영역
    let built = false, tl = null, expo = { v: 3 };

    const X = t => OX + t * PW;
    const Y = v => OY - v * PH;

    function plot(e) {
      let d = '';
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        d += (i ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(Math.pow(t, e)).toFixed(1) + ' ';
      }
      return d;
    }
    function areaPath(e) {
      return plot(e) + 'L' + X(1) + ' ' + OY + ' L' + OX + ' ' + OY + ' Z';
    }

    function build() {
      if (built) return; built = true;
      const host = $('#manim-canvas');
      const ticks = [0, .25, .5, .75, 1].map(function (t) {
        return '<line class="mn-axis" x1="' + X(t) + '" y1="' + OY + '" x2="' + X(t) + '" y2="' + (OY + 8) + '"/>' +
               '<text class="mn-label" x="' + X(t) + '" y="' + (OY + 30) + '" text-anchor="middle" font-size="15">' + t + '</text>';
      }).join('');

      host.innerHTML =
        '<svg viewBox="0 0 ' + W + ' ' + H + '">' +
          '<path id="mn-area" class="mn-area" d="' + areaPath(3) + '" opacity="0"/>' +
          '<line id="mn-ax" class="mn-axis" x1="' + OX + '" y1="' + OY + '" x2="' + (OX + PW + 30) + '" y2="' + OY + '"/>' +
          '<line id="mn-ay" class="mn-axis" x1="' + OX + '" y1="' + OY + '" x2="' + OX + '" y2="' + (OY - PH - 30) + '"/>' +
          ticks +
          '<text class="mn-label" x="' + (OX + PW + 34) + '" y="' + (OY + 6) + '" font-size="17">t</text>' +
          '<path id="mn-curve" class="mn-curve" d="' + plot(3) + '"/>' +
          '<circle id="mn-dot" class="mn-dot" cx="' + X(1) + '" cy="' + Y(1) + '" r="8" opacity="0"/>' +
          '<text id="mn-tex" class="mn-tex" x="' + (OX + 40) + '" y="70"></text>' +
          '<text id="mn-note" class="mn-label" x="' + (OX + 40) + '" y="104" font-size="16" opacity="0"></text>' +
        '</svg>';
    }

    function writeText(el, str, dur) {
      // manim 의 Write() 흉내 — 글자를 하나씩 나타나게
      el.textContent = '';
      const chars = str.split('');
      const t = { i: 0 };
      return gsap.to(t, {
        i: chars.length, duration: dur, ease: 'none',
        onUpdate: function () { el.textContent = chars.slice(0, Math.ceil(t.i)).join(''); }
      });
    }

    function drawIn(sel, dur) {
      const el = $(sel);
      const len = el.getTotalLength ? el.getTotalLength() : 600;
      gsap.set(el, { strokeDasharray: len, strokeDashoffset: len, opacity: 1 });
      return gsap.to(el, { strokeDashoffset: 0, duration: dur, ease: 'power1.inOut' });
    }

    function play() {
      build();
      if (tl) tl.kill();
      const curve = $('#mn-curve');
      const area = $('#mn-area');
      expo.v = 3;
      gsap.set('#mn-dot', { opacity: 0 });
      gsap.set(area, { opacity: 0, attr: { d: areaPath(3) } });
      gsap.set(curve, { attr: { d: plot(3) }, stroke: token('--c-aqua-ink', '#0d7a70') });
      $('#mn-tex').textContent = '';
      $('#mn-note').textContent = '';

      tl = gsap.timeline();
      // ① Create — 축을 그려낸다
      tl.add(drawIn('#mn-ax', .5), 0)
        .add(drawIn('#mn-ay', .5), .12)
        .add(function () { $('#mn-note').textContent = '① Create(axes)'; })
        .to('#mn-note', { opacity: 1, duration: .2 }, '<')
        // ② Create — 곡선
        .add(drawIn('#mn-curve', .9), '+=0.1')
        .add(function () { $('#mn-note').textContent = '② Write(MathTex)'; }, '<')
        // ③ Write — 수식
        .add(writeText($('#mn-tex'), 'f(t) = t³', .7), '-=0.4')
        .to(area, { opacity: 1, duration: .4 }, '-=0.3')
        .to('#mn-dot', { opacity: 1, duration: .3 }, '<')
        // ④ Transform — 지수를 3 → 0.4 로 연속 변형 (manim Transform 의 본질)
        .add(function () { $('#mn-note').textContent = '③ Transform(curve → target)'; })
        .to(expo, {
          v: .4, duration: 1.6, ease: 'power2.inOut',
          onUpdate: function () {
            curve.setAttribute('d', plot(expo.v));
            area.setAttribute('d', areaPath(expo.v));
          }
        })
        .to(curve, { stroke: token('--c-volt-ink', '#8a6100'), duration: 1.6 }, '<')
        .add(writeText($('#mn-tex'), 'f(t) = t⁰·⁴', .5), '<0.6')
        .add(function () { $('#mn-note').textContent = '완료 — manim 이라면 여기서 mp4 로 렌더링된다'; });

      if (D.isReduced()) tl.progress(1);
    }

    return {
      enter: function () {
        build();
        if (!bindOnce.done) {
          bindOnce.done = true;
          $('#mn-play').addEventListener('click', play);
        }
        play();
      },
      replay: play,
      leave: function () { if (tl) tl.pause(); }
    };
    function bindOnce() {}
  }

  /* ======================================================================
     08 · 디자인 토큰 — 팔레트 / 타입 스케일 / 스페이싱
     ====================================================================== */
  function tokensFX() {
    /* 이 견본은 tokens.css 의 실제 값을 보여주는 자리다 — 값이 어긋나면 거짓말이 된다.
       라이트 팔레트 기준으로 갱신했다. */
    const COLORS = [
      ['volt', '#ffcb05'], ['ball', '#ee1515'], ['deep', '#3b4cca'],
      ['aqua', '#35d2c4'], ['grape', '#8b5cf6'], ['leaf', '#4ade80'],
      ['n-050', '#f7f4ec'], ['n-150', '#f7f3ea'], ['n-300', '#e3ddcd'],
      ['n-500', '#857f70'], ['n-700', '#454138'], ['n-900', '#1b1a18']
    ];
    const TYPE = [
      ['7xl', 95], ['5xl', 61], ['3xl', 39], ['xl', 25], ['md', 16], ['sm', 14]
    ];
    const SPACE = [4, 8, 12, 16, 24, 32, 48, 64, 96];
    let built = false;

    function build() {
      if (built) return; built = true;

      $('#swatches').innerHTML = COLORS.map(function (c) {
        return '<div class="sw"><div class="chipc" style="background:' + c[1] + '"></div>' +
               '<div class="meta"><div class="nm">--c-' + c[0] + '</div><div class="hex">' + c[1] + '</div></div></div>';
      }).join('');

      $('#typescale').innerHTML = TYPE.map(function (t) {
        const size = Math.min(t[1], 40); // 슬라이드에 맞춰 시각적으로만 축소
        return '<div style="font-size:' + size + 'px">모션 Aa 123<span>--t-' + t[0] + ' · ' + t[1] + 'px</span></div>';
      }).join('');

      $('#spacing-row').innerHTML = SPACE.map(function (s) {
        return '<div><i style="height:' + Math.min(s, 72) + 'px"></i><b>' + s + '</b></div>';
      }).join('');
    }

    return {
      enter: function () {
        build();
        gsap.fromTo('#swatches .sw', { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: .4, stagger: .03, ease: 'power2.out', clearProps: 'all' });
        gsap.fromTo('#typescale div', { opacity: 0, x: -18 },
          { opacity: 1, x: 0, duration: .4, stagger: .05, ease: 'power2.out', delay: .15, clearProps: 'all' });
        gsap.fromTo('#spacing-row i', { scaleY: 0, transformOrigin: 'bottom' },
          { scaleY: 1, duration: .5, stagger: .04, ease: 'back.out(1.6)', delay: .25 });
      },
      replay: function () { this.enter(); }
    };
  }

  /* ======================================================================
     09 · 모션 원칙 A/B
     ====================================================================== */
  function motionFX() {
    const ROWS = [
      { t: 'duration',  good: { d: .28, e: 'power2.out' }, bad: { d: 1.25, e: 'power2.out' },
        gl: '260ms', bl: '1250ms' },
      { t: 'easing',    good: { d: .5, e: 'power3.out' },  bad: { d: .5, e: 'none' },
        gl: 'power3.out', bl: 'linear' },
      { t: 'overshoot', good: { d: .55, e: 'back.out(1.6)' }, bad: { d: 1.1, e: 'elastic.out(2.4,0.18)' },
        gl: 'back.out(1.6)', bl: 'elastic(2.4)' },
      { t: 'exit',      good: { d: .22, e: 'power2.in' },  bad: { d: .9, e: 'power2.out' },
        gl: 'in · 220ms', bl: 'out · 900ms' }
    ];
    let built = false;

    function build() {
      if (built) return; built = true;
      $('#ab-host').innerHTML = ROWS.map(function (r, i) {
        return '<div style="margin:0 0 2px;font:700 11px/1 var(--font-mono);color:var(--text-mute);letter-spacing:.12em">' +
                 (i + 1) + '. ' + r.t.toUpperCase() + '</div>' +
               '<div class="ab-row ab-good"><div class="ab-label">GOOD<br><span style="font-size:10px;color:var(--text-mute)">' + r.gl + '</span></div>' +
                 '<div class="ab-track"><i class="ab-puck" data-g="' + i + '"></i></div></div>' +
               '<div class="ab-row ab-bad" style="margin-bottom:10px"><div class="ab-label">BAD<br><span style="font-size:10px;color:var(--text-mute)">' + r.bl + '</span></div>' +
                 '<div class="ab-track"><i class="ab-puck" data-b="' + i + '"></i></div></div>';
      }).join('');
    }

    function play() {
      build();
      const dist = function (el) { return el.parentNode.clientWidth - 50; };
      ROWS.forEach(function (r, i) {
        const g = $('[data-g="' + i + '"]');
        const b = $('[data-b="' + i + '"]');
        [[g, r.good], [b, r.bad]].forEach(function (pair) {
          const el = pair[0], cfg = pair[1];
          gsap.killTweensOf(el);
          gsap.fromTo(el, { x: 0 },
            { x: dist(el), duration: cfg.d, ease: cfg.e, repeat: -1, repeatDelay: .9, yoyo: true });
        });
      });
    }

    return {
      enter: function () {
        build();
        if (!$('#ab-play').dataset.bound) {
          $('#ab-play').dataset.bound = '1';
          $('#ab-play').addEventListener('click', play);
        }
        play();
      },
      replay: play,
      leave: function () { gsap.killTweensOf('.ab-puck'); }
    };
  }

  /* ======================================================================
     10 · Claude in Chrome 파이프라인 다이어그램
     ====================================================================== */
  function chromeFlowFX() {
    // viewBox 는 900×540. 슬라이드 무대 비율에 가깝게 잡아야 여백이 덜 남는다.
    const NODES = [
      { x: 80,  y: 70,  w: 230, h: 96, t: '작업 지시', s: '"구매 플로우 검증"', k: 'is-key' },
      { x: 345, y: 70,  w: 230, h: 96, t: '탭 열기', s: 'navigate()' },
      { x: 610, y: 70,  w: 230, h: 96, t: '화면 읽기', s: 'read_page()' },
      { x: 610, y: 320, w: 230, h: 96, t: '조작', s: 'click · form_input' },
      { x: 345, y: 320, w: 230, h: 96, t: '증거 수집', s: 'console · network', k: 'is-live' },
      { x: 80,  y: 320, w: 230, h: 96, t: '판정 & GIF', s: 'assert → gif', k: 'is-key' }
    ];
    const EDGES = [
      'M310 118 H345', 'M575 118 H610', 'M725 166 V320',
      'M610 368 H575', 'M345 368 H310'
    ];
    let built = false, tl = null;

    function build() {
      if (built) return; built = true;
      const nodes = NODES.map(function (n, i) {
        return '<g class="fnode ' + (n.k || '') + '" data-n="' + i + '" opacity="0">' +
          '<rect x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + n.h + '" rx="16"/>' +
          '<text x="' + (n.x + n.w / 2) + '" y="' + (n.y + 42) + '" font-size="21">' + n.t + '</text>' +
          '<text class="sub" x="' + (n.x + n.w / 2) + '" y="' + (n.y + 70) + '" font-size="15">' + n.s + '</text></g>';
      }).join('');
      const edges = EDGES.map(function (d, i) {
        return '<path class="fedge" id="ce' + i + '" d="' + d + '"/>';
      }).join('');
      $('#chrome-flow').innerHTML =
        '<svg viewBox="0 0 900 540">' + edges + nodes +
        '<circle class="fpacket" id="cpk" r="8" opacity="0"/>' +
        '<text class="fcap" x="450" y="490" text-anchor="middle" font-size="17">' +
        '실패하면 그 자리에서 스크린샷 + 콘솔 로그가 함께 남는다</text></svg>';
    }

    function play() {
      build();
      if (tl) tl.kill();
      tl = gsap.timeline({ repeat: -1, repeatDelay: 1.2 });
      tl.fromTo('#chrome-flow .fnode',
        { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .4, stagger: .12, ease: 'power2.out' });
      EDGES.forEach(function (d, i) {
        tl.fromTo('#ce' + i, { opacity: 0 }, { opacity: 1, duration: .2 }, .3 + i * .12);
        tl.to('#cpk', {
          duration: .5, ease: 'power1.inOut', opacity: 1,
          motionPath: { path: d, align: false }
        }, .4 + i * .5);
      });
      tl.to('#cpk', { opacity: 0, duration: .2 });
      if (D.isReduced()) tl.progress(1).pause();
    }

    return { enter: play, replay: play, leave: function () { if (tl) tl.pause(); } };
  }

  /* ======================================================================
     11 · 아키텍처 다이어그램 (WebRTC P2P)
     ====================================================================== */
  function archFlowFX() {
    let built = false, tl = null;

    function build() {
      if (built) return; built = true;
      $('#arch-flow').innerHTML =
        '<svg viewBox="0 0 900 560">' +
        // 정적 호스팅
        '<g class="fnode is-key" opacity="0" data-n>' +
          '<rect x="320" y="20" width="260" height="88" rx="16"/>' +
          '<text x="450" y="58" font-size="21">GitHub Pages</text>' +
          '<text class="sub" x="450" y="86" font-size="15">정적 파일 (HTML/JS) 배포</text></g>' +
        // 중계 서버 (WS 폴백 경로)
        '<g class="fnode" opacity="0" data-n>' +
          '<rect x="320" y="205" width="260" height="88" rx="16"/>' +
          '<text x="450" y="243" font-size="21">중계 서버 (WSS)</text>' +
          '<text class="sub" x="450" y="271" font-size="15">UDP 가 막혔을 때의 우회로</text></g>' +
        // 폰
        '<g class="fnode is-live" opacity="0" data-n>' +
          '<rect x="30" y="390" width="270" height="98" rx="16"/>' +
          '<text x="165" y="428" font-size="21">📱 스마트폰 카메라</text>' +
          '<text class="sub" x="165" y="458" font-size="15">/live · getUserMedia</text></g>' +
        // 노트북
        '<g class="fnode is-live" opacity="0" data-n>' +
          '<rect x="600" y="390" width="270" height="98" rx="16"/>' +
          '<text x="735" y="428" font-size="21">💻 이 슬라이드</text>' +
          '<text class="sub" x="735" y="458" font-size="15">&lt;video&gt; 에 그대로</text></g>' +
        // 배포 화살표
        '<path class="fedge" id="ae0" d="M390 108 C330 150 240 300 165 390"/>' +
        '<path class="fedge" id="ae1" d="M510 108 C570 150 660 300 735 390"/>' +
        // 시그널링
        '<path class="fedge" id="ae2" d="M320 250 C230 250 170 320 160 390"/>' +
        '<path class="fedge" id="ae3" d="M580 250 C670 250 730 320 740 390"/>' +
        // P2P
        '<path class="fedge is-hot" id="ae4" d="M300 440 H600" stroke-dasharray="0" stroke-width="4"/>' +
        '<text class="fhot" x="450" y="424" text-anchor="middle" font-size="19" font-weight="700">① 영상 · P2P 직결</text>' +
        '<text class="fcap" x="450" y="472" text-anchor="middle" font-size="15">막히면 ② 위쪽 중계 서버로 우회 (JPEG over WSS · TCP 443)</text>' +
        '<circle class="fpacket" id="apk" r="9" opacity="0"/>' +
        '<circle class="fpacket is-aqua" id="apk2" r="6" opacity="0"/>' +
        '</svg>';
    }

    function play() {
      build();
      if (tl) tl.kill();
      tl = gsap.timeline();
      tl.fromTo('#arch-flow .fnode', { opacity: 0, y: 14 },
        { opacity: 1, y: 0, duration: .45, stagger: .13, ease: 'power2.out' })
        .fromTo(['#ae0', '#ae1'], { opacity: 0 }, { opacity: 1, duration: .3 }, .2)
        .fromTo(['#ae2', '#ae3'], { opacity: 0 }, { opacity: 1, duration: .3 }, .5)
        .fromTo('#ae4', { opacity: 0, drawSVG: 0 }, { opacity: 1, duration: .5 }, .8);

      // P2P 패킷이 계속 오간다
      gsap.killTweensOf(['#apk', '#apk2']);
      gsap.set(['#apk', '#apk2'], { opacity: 1 });
      gsap.to('#apk', {
        duration: 1.5, repeat: -1, ease: 'none', delay: 1,
        motionPath: { path: 'M300 440 H600', align: false }
      });
      gsap.to('#apk2', {
        duration: 1.9, repeat: -1, ease: 'none', delay: 1.4,
        motionPath: { path: 'M600 440 H300', align: false }
      });
      if (D.isReduced()) { tl.progress(1); gsap.killTweensOf(['#apk', '#apk2']); }
    }

    return {
      enter: play, replay: play,
      leave: function () { if (tl) tl.pause(); gsap.killTweensOf(['#apk', '#apk2']); }
    };
  }

  /* ======================================================================
     15 · 제작 워크플로우 다이어그램
     ====================================================================== */
  function workFlowFX() {
    const STEPS = [
      ['레퍼런스 수집', '무드보드 · 경쟁 서비스'],
      ['토큰 확정', 'tokens.css 한 파일'],
      ['컴포넌트', '정적 상태부터 완성'],
      ['모션 얹기', 'GSAP · anime.js'],
      ['자동 검증', 'Claude in Chrome'],
      ['배포', 'GitHub Pages']
    ];
    let built = false, tl = null;

    function build() {
      if (built) return; built = true;
      let g = '';
      STEPS.forEach(function (s, i) {
        const col = i % 3, row = (i / 3) | 0;
        const x = 40 + col * 290, y = 60 + row * 250;
        g += '<g class="fnode ' + (i === 5 ? 'is-key' : (i === 4 ? 'is-live' : '')) + '" opacity="0">' +
             '<rect x="' + x + '" y="' + y + '" width="245" height="104" rx="16"/>' +
             '<text x="' + (x + 122) + '" y="' + (y + 48) + '" font-size="21">' + s[0] + '</text>' +
             '<text class="sub" x="' + (x + 122) + '" y="' + (y + 78) + '" font-size="15">' + s[1] + '</text>' +
             '<circle class="fbadge" cx="' + (x + 24) + '" cy="' + (y + 20) + '" r="15"/>' +
             '<text class="fbadge-n" x="' + (x + 24) + '" y="' + (y + 26) + '" font-size="15" font-weight="800">' + (i + 1) + '</text>' +
             '</g>';
      });
      const edges = [
        'M285 112 H330', 'M575 112 H620',
        'M742 164 C742 220 210 230 162 310',   // 줄바꿈 연결
        'M285 362 H330', 'M575 362 H620'
      ];
      $('#work-flow').innerHTML = '<svg viewBox="0 0 900 500">' +
        edges.map(function (d, i) { return '<path class="fedge" id="we' + i + '" d="' + d + '" opacity="0"/>'; }).join('') +
        g +
        '<text class="fcap" x="450" y="470" text-anchor="middle" font-size="17">' +
        '시간의 70%는 1~3단계. 모션은 마지막에 얹는 10%다.</text></svg>';
    }

    function play() {
      build();
      if (tl) tl.kill();
      tl = gsap.timeline();
      tl.fromTo('#work-flow .fnode', { opacity: 0, scale: .92, transformOrigin: 'center' },
        { opacity: 1, scale: 1, duration: .4, stagger: .12, ease: 'back.out(1.4)' })
        .fromTo('#work-flow .fedge', { opacity: 0 }, { opacity: 1, duration: .25, stagger: .1 }, .3);
      if (D.isReduced()) tl.progress(1);
    }
    return { enter: play, replay: play };
  }

  /* ======================================================================
     12 · 굿즈샵 풀스크린 데모
     ====================================================================== */
  function shopFX() {
    function url() {
      const base = location.href.replace(/#.*$/, '').replace(/index\.html$/, '');
      return base + 'shop/';
    }
    return {
      enter: function () {
        const u = url();
        const bar = $('#shop-url');
        if (bar) bar.textContent = u.replace(/^https?:\/\//, '');
        if (!shopFX.bound) {
          shopFX.bound = true;
          $('#shop-reload').addEventListener('click', function () {
            const f = $('#shop-frame-full');
            f.src = f.src.split('#')[0];
          });
          $('#shop-open').addEventListener('click', function () { window.open(url(), '_blank', 'noopener'); });
        }
      }
    };
  }

  /* ======================================================================
     14 · 성능 — 실시간 프레임 타이밍
     ====================================================================== */
  function perfFX() {
    const N = 90;
    let bars = [], raf = null, last = 0, frames = [], acc = 0, cnt = 0;

    function build() {
      const host = $('#fps-meter');
      if (host.childElementCount) { bars = $$('i', host); return; }
      for (let i = 0; i < N; i++) host.appendChild(document.createElement('i'));
      bars = $$('i', host);
    }

    function loop(t) {
      if (last) {
        const dt = t - last;
        frames.push(dt);
        if (frames.length > N) frames.shift();
        acc += dt; cnt++;
        if (acc > 400) {
          $('#fps-now').textContent = Math.round(1000 / (acc / cnt)) + ' fps';
          acc = 0; cnt = 0;
        }
        for (let i = 0; i < bars.length; i++) {
          const d = frames[i] || 16.7;
          const h = Math.max(6, Math.min(100, (d / 33) * 100));
          bars[i].style.height = h + '%';
          bars[i].classList.toggle('is-drop', d > 17.5);
        }
      }
      last = t;
      raf = requestAnimationFrame(loop);
    }

    return {
      enter: function () {
        build();
        last = 0; frames = [];
        if (!raf) raf = requestAnimationFrame(loop);
        if (!perfFX.bound) {
          perfFX.bound = true;
          $('#rm-toggle').addEventListener('click', function () {
            const on = this.dataset.on !== '1';
            this.dataset.on = on ? '1' : '0';
            D.setForceReduce(on);
            this.classList.toggle('is-primary', on);
            $('#rm-state').textContent = on ? '현재: 모션 꺼짐' : '현재: 켜짐';
          });
        }
      },
      leave: function () { if (raf) { cancelAnimationFrame(raf); raf = null; } }
    };
  }

  /* ======================================================================
     16 · 아웃트로
     ====================================================================== */
  function outroFX() {
    let qrDone = false;
    return {
      enter: function () {
        gsap.fromTo('#s-outro .word', { yPercent: 118, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: .8, ease: 'power4.out', stagger: .05 });
        if (!qrDone && window.QRCode) {
          qrDone = true;
          const base = location.href.replace(/#.*$/, '');
          try {
            new QRCode($('#outro-qr'), {
              text: base, width: 186, height: 186,
              colorDark: '#1b1a18', colorLight: '#ffffff',
              correctLevel: QRCode.CorrectLevel.M
            });
          } catch (e) { console.warn('[deck] QR 생성 실패', e); }
        }
      },
      replay: function () { this.enter(); }
    };
  }

  /* ======================================================================
     설치
     ====================================================================== */
  function install(deck) {
    D = deck;
    D.on('s-cover',      coverFX());
    D.on('s-animejs',    animeFX());
    D.on('s-gsap',       gsapFX());
    D.on('s-flip',       flipFX());
    D.on('s-manim',      manimFX());
    D.on('s-tokens',     tokensFX());
    D.on('s-motion',     motionFX());
    D.on('s-chrome',     chromeFlowFX());
    D.on('s-arch',       archFlowFX());
    D.on('s-demo-shop',  shopFX());
    D.on('s-workflow',   workFlowFX());
    D.on('s-perf',       perfFX());
    D.on('s-outro',      outroFX());
  }

  return { install: install };
})();
