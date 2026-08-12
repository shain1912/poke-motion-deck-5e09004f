/* ==========================================================================
   Live — 스마트폰 → 슬라이드 실시간 중계 (뷰어 측 / WebRTC · PeerJS)
   · 4자리 방 코드를 만들고 QR로 표시한다
   · 폰이 걸어온 call 을 받아 #relay-video 에 물린다
   · 데이터 채널로 폰의 ◀ ▶ 리모컨 입력을 받고, 현재 슬라이드 상태를 되돌려 준다
   · 영상은 P2P. 시그널링(PeerJS 공개 클라우드)만 서버를 거친다.
   deck.js 계약:  Live.init(DeckAPI) / Live.broadcast({type:'state',...})
   ========================================================================== */
window.Live = (function () {
  'use strict';

  /* 사람이 보고 받아 적는 코드라 O/0/I/1 같은 혼동 문자는 뺀다 */
  var ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var PREFIX   = 'pokeslide-';
  var QR_PX    = 316;          /* 표시 178px의 약 2배 — 무대 스케일 업에도 안 뭉개지게 */
  var MAX_ID_RETRY = 4;

  var deck        = null;
  var peer        = null;
  var code        = '';
  var activeCall  = null;
  var conns       = [];        /* 열린 DataConnection 목록 */
  var lastState   = null;      /* 폰이 늦게 붙어도 바로 현재 위치를 알 수 있게 */
  var statsTimer  = null;
  var mirrored    = false;
  var hintDefault = '';
  var idRetry     = 0;
  var started     = false;
  var destroyed   = false;
  var mediaLive   = false;     /* 실제로 프레임이 도착했는가 */

  /* ICE 서버 — PeerJS 기본값에 의존하지 않고 직접 지정한다.
     폰(LTE/5G)과 노트북(사내·행사장 와이파이)은 서로 다른 NAT 뒤에 있어서
     STUN 만으로는 거의 붙지 않는다. 릴레이(TURN)를 반드시 끼워야 하고,
     UDP 가 막힌 망을 대비해 TCP/443 경로도 함께 넣는다. */
  var ICE_CONFIG = {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'turn:openrelay.metered.ca:80',                 username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443',                username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp',  username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:eu-0.turn.peerjs.com:3478', username: 'peerjs', credential: 'peerjsp' },
      { urls: 'turn:us-0.turn.peerjs.com:3478', username: 'peerjs', credential: 'peerjsp' }
    ],
    iceCandidatePoolSize: 4
  };

  function $(sel) { return document.querySelector(sel); }

  /* --- DOM 헬퍼 --------------------------------------------------------- */

  function setStatus(kind, label) {
    var el = $('#relay-status');
    if (!el) return;
    el.classList.remove('is-wait', 'is-live');
    el.classList.add(kind);
    var span = el.querySelector('span');
    if (span) span.textContent = label;
  }

  function setHint(html) {
    var el = $('#relay-hint');
    if (el) el.innerHTML = html;
  }

  function setMetric(id, text) {
    var el = $(id);
    if (el) el.textContent = text;
  }

  function resetMetrics() {
    setMetric('#m-res', '—');
    setMetric('#m-fps', '—');
    setMetric('#m-rtt', '—');
    setMetric('#m-mode', '—');
  }

  /* --- 방 코드 / QR ----------------------------------------------------- */

  function makeCode() {
    var s = '';
    for (var i = 0; i < 4; i++) {
      s += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
    }
    return s;
  }

  /* 덱 URL 을 기준으로 폰 페이지의 절대 URL 을 만든다.
     .../slide/           → .../slide/live/#CODE
     .../slide/index.html → .../slide/live/#CODE          */
  function phoneURL(c) {
    var href;
    try {
      href = String(location.href).split('#')[0].split('?')[0];
    } catch (e) {
      href = '';
    }
    var dir = href.replace(/[^\/]*$/, '');
    if (!dir) dir = './';
    /* 중계 주소를 따로 지정해 쓰는 중이라면(덱은 Pages, 중계는 터널) 폰도 같은
       중계를 봐야 한다. 오리진이 다를 때만 파라미터로 넘긴다. */
    var q = '';
    if (window.RelayWS && RelayWS.available()) {
      var r = RelayWS.url();
      var sameHost = r.indexOf('://' + location.host + '/') > 0;
      if (!sameHost) q = '?relay=' + encodeURIComponent(r);
    }
    return dir + 'live/' + q + '#' + c;
  }

  function paintCode(c) {
    var el = $('#relay-code');
    if (el) el.textContent = c;
  }

  function paintQR(c) {
    var box = $('#relay-qr');
    if (!box) return;
    box.innerHTML = '';
    if (!window.QRCode) {
      console.warn('[live] QRCode 라이브러리 없음 — QR 생략');
      return;
    }
    try {
      new QRCode(box, {
        text: phoneURL(c),
        width: QR_PX,
        height: QR_PX,
        colorDark: '#0b0d14',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M
      });
    } catch (e) {
      console.warn('[live] QR 생성 실패', e);
    }
  }

  function defaultHint() {
    if (location.protocol === 'file:') {
      return 'file:// 로 열려 있어 폰에서 접속할 수 없습니다.<br>' +
             'HTTPS(GitHub Pages)로 배포한 뒤 QR을 찍으세요.';
    }
    return hintDefault;
  }

  /* --- 대기 화면 복귀 --------------------------------------------------- */

  function showWaiting(label) {
    var video = $('#relay-video');
    var empty = $('#relay-empty');
    if (video) {
      try { video.srcObject = null; } catch (e) { /* noop */ }
      video.classList.add('is-hidden');
    }
    if (wsCanvas) wsCanvas.classList.add('is-hidden');
    if (empty) empty.classList.remove('is-hidden');
    mediaLive = false;
    setStatus('is-wait', label || '대기 중');
    stopStats();
    resetMetrics();
  }

  /* SDP 교환이 끝나면 stream 이벤트가 먼저 오지만, 그 시점엔 아직 ICE 협상 중이라
     프레임이 한 장도 안 온다. 여기서 LIVE 라고 띄우면 "검은 화면인데 LIVE" 가 된다.
     그래서 화면만 붙여 두고, 실제 프레임이 도착했을 때 markLive() 로 승격한다. */
  function attachStream(stream) {
    var video = $('#relay-video');
    var empty = $('#relay-empty');
    if (!video) return;
    mediaLive = false;
    video.srcObject = stream;
    video.classList.remove('is-hidden');
    applyMirror();
    var p = video.play();
    if (p && p.catch) p.catch(function () { /* 자동재생 차단은 muted 라 사실상 없음 */ });
    if (empty) empty.classList.add('is-hidden');
    setStatus('is-wait', '연결 중');
    setHint('영상 경로를 협상하고 있습니다…');
    startStats();
  }

  function markLive() {
    if (mediaLive) return;
    mediaLive = true;
    setStatus('is-live', 'LIVE');
    setHint(defaultHint());
  }

  /* ICE 상태를 지켜본다 — 실패하면 검은 화면으로 두지 않고 이유를 말해 준다 */
  function watchIce(call, tries) {
    var pc = call && call.peerConnection;
    if (!pc) {
      if ((tries || 0) > 20) return;
      setTimeout(function () { watchIce(call, (tries || 0) + 1); }, 250);
      return;
    }
    var onState = function () {
      if (activeCall !== call) return;
      var st = pc.iceConnectionState;
      if (st === 'failed') {
        showWaiting('연결 실패');
        setHint('영상 경로를 못 찾았습니다. 폰을 <b>LTE/5G</b>로 바꾸거나 ' +
                '노트북을 다른 네트워크에 붙인 뒤 폰에서 <b>↻ 재연결</b>을 눌러 주세요.');
      } else if (st === 'disconnected') {
        mediaLive = false;
        setStatus('is-wait', '재연결 중');
      }
    };
    pc.addEventListener('iceconnectionstatechange', onState);
    onState();
  }

  function applyMirror() {
    var t = mirrored ? 'scaleX(-1)' : '';
    var video = $('#relay-video');
    if (video) video.style.transform = t;
    if (wsCanvas) wsCanvas.style.transform = t;
  }

  /* --- 메트릭 (1초 주기) ------------------------------------------------ */

  function startStats() {
    stopStats();
    updateStats();
    statsTimer = setInterval(updateStats, 1000);
  }

  function stopStats() {
    if (statsTimer) { clearInterval(statsTimer); statsTimer = null; }
  }

  function modeLabel(local, remote) {
    var lt = local  ? local.candidateType  : '';
    var rt = remote ? remote.candidateType : '';
    if (lt === 'relay' || rt === 'relay') return 'TURN';
    if (lt === 'host'  && rt === 'host')  return 'LAN';
    if (!lt && !rt) return 'P2P';
    return 'P2P';
  }

  function updateStats() {
    /* 해상도는 video 엘리먼트가 가장 정확하다 */
    var video = $('#relay-video');
    if (video && video.videoWidth) {
      setMetric('#m-res', video.videoWidth + '×' + video.videoHeight);
    }

    var pc = activeCall && activeCall.peerConnection ? activeCall.peerConnection : null;
    if (!pc || typeof pc.getStats !== 'function') return;

    pc.getStats(null).then(function (report) {
      var byId = {};
      var fps = null, rtt = null, pair = null, pairScore = -1;

      report.forEach(function (r) { byId[r.id] = r; });

      report.forEach(function (r) {
        if (r.type === 'inbound-rtp' && (r.kind === 'video' || r.mediaType === 'video')) {
          if (typeof r.framesPerSecond === 'number') fps = r.framesPerSecond;
          if (!video || !video.videoWidth) {
            if (r.frameWidth) setMetric('#m-res', r.frameWidth + '×' + r.frameHeight);
          }
          /* 프레임이 실제로 디코딩되기 시작해야 LIVE 다 */
          if (r.framesDecoded > 0) markLive();
        }
        if (r.type === 'candidate-pair') {
          /* succeeded > nominated > 그 외 순으로 실제 쓰이는 경로를 고른다 */
          var score = (r.state === 'succeeded' ? 2 : 0) + (r.nominated ? 1 : 0);
          if (score > 0 && score > pairScore) { pair = r; pairScore = score; }
        }
      });

      if (fps !== null) setMetric('#m-fps', String(Math.round(fps)));

      if (pair) {
        if (typeof pair.currentRoundTripTime === 'number') {
          rtt = Math.round(pair.currentRoundTripTime * 1000);
          setMetric('#m-rtt', rtt + 'ms');
        }
        setMetric('#m-mode', modeLabel(byId[pair.localCandidateId], byId[pair.remoteCandidateId]));
      }
    })['catch'](function () { /* 통계는 실패해도 무시 — 값은 직전 상태 유지 */ });
  }

  /* --- 데이터 채널 ------------------------------------------------------ */

  function sendTo(conn, obj) {
    try { conn.send(obj); } catch (e) { /* 닫히는 중이면 무시 */ }
  }

  function broadcast(obj) {
    if (obj && obj.type === 'state') lastState = obj;
    for (var i = 0; i < conns.length; i++) {
      if (conns[i] && conns[i].open) sendTo(conns[i], obj);
    }
    if (wsRelay) wsRelay.send(obj);
  }

  function dropConn(conn) {
    var i = conns.indexOf(conn);
    if (i >= 0) conns.splice(i, 1);
  }

  function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || !deck) return;
    if (msg.type === 'nav') {
      if (msg.dir === 'next' && deck.next) deck.next();
      else if (msg.dir === 'prev' && deck.prev) deck.prev();
    } else if (msg.type === 'goto') {
      var i = parseInt(msg.index, 10);
      if (!isNaN(i) && deck.goTo) deck.goTo(i);
    }
    /* 어떤 입력이든 처리 후 현재 상태를 되돌려 준다 */
    if (deck.index && deck.total) {
      var cur = deck.current ? deck.current() : null;
      broadcast({
        type: 'state',
        index: deck.index(),
        total: deck.total(),
        title: cur && cur.dataset ? (cur.dataset.title || '') : ''
      });
    }
  }

  function bindConn(conn) {
    conns.push(conn);
    conn.on('open', function () {
      if (lastState) sendTo(conn, lastState);
      else sendTo(conn, { type: 'hello' });
    });
    conn.on('data', function (msg) { handleMessage(msg); });
    conn.on('close', function () { dropConn(conn); });
    conn.on('error', function (e) {
      console.warn('[live] 데이터 채널 오류', e);
      dropConn(conn);
    });
  }

  /* --- 통화(미디어) 수신 ------------------------------------------------ */

  function bindCall(call) {
    if (activeCall && activeCall !== call) {
      try { activeCall.close(); } catch (e) { /* noop */ }
    }
    activeCall = call;

    try {
      call.answer();                 /* 뷰어는 보내는 미디어가 없다 — 수신 전용 */
    } catch (e) {
      console.error('[live] call.answer 실패', e);
      return;
    }

    watchIce(call, 0);

    call.on('stream', function (stream) {
      attachStream(stream);
      var tracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
      for (var i = 0; i < tracks.length; i++) {
        tracks[i].onended = function () {
          if (activeCall === call) showWaiting('끊김');
        };
      }
    });

    call.on('close', function () {
      if (activeCall === call) {
        activeCall = null;
        showWaiting('대기 중');
        setHint(defaultHint());
      }
    });

    call.on('error', function (e) {
      console.warn('[live] 통화 오류', e);
      if (activeCall === call) {
        activeCall = null;
        showWaiting('끊김');
      }
    });
  }

  /* --- PeerJS 수명주기 -------------------------------------------------- */

  function teardownPeer() {
    stopStats();
    for (var i = 0; i < conns.length; i++) {
      try { conns[i].close(); } catch (e) { /* noop */ }
    }
    conns = [];
    if (activeCall) {
      try { activeCall.close(); } catch (e) { /* noop */ }
      activeCall = null;
    }
    if (peer) {
      try { peer.destroy(); } catch (e) { /* noop */ }
      peer = null;
    }
  }

  function errorText(type) {
    switch (type) {
      case 'browser-incompatible':
        return '이 브라우저는 WebRTC를 지원하지 않습니다.<br>Chrome / Safari 최신 버전으로 열어 주세요.';
      case 'ssl-unavailable':
        return '보안 연결(HTTPS)이 아니라 중계를 시작할 수 없습니다.';
      case 'network':
      case 'socket-error':
      case 'socket-closed':
        return '시그널링 서버에 연결하지 못했습니다.<br>네트워크를 확인하고 <b>↻ 새 코드</b>를 눌러 주세요.';
      case 'server-error':
        return '시그널링 서버가 응답하지 않습니다.<br><b>↻ 새 코드</b>로 다시 시도해 주세요.';
      case 'invalid-id':
      case 'invalid-key':
        return '방 코드가 서버에 거부됐습니다. <b>↻ 새 코드</b>를 눌러 주세요.';
      case 'unavailable-id':
        return '같은 방 코드가 이미 쓰이고 있습니다. 새 코드를 발급합니다…';
      case 'peer-unavailable':
        return null;   /* 폰이 잠깐 사라진 것 — 대기 화면 유지 */
      default:
        return '중계 연결에 문제가 생겼습니다. (' + type + ')<br><b>↻ 새 코드</b>로 다시 시도해 주세요.';
    }
  }

  function startPeer() {
    if (destroyed) return;

    if (!window.Peer) {
      console.error('[live] PeerJS 를 불러오지 못했습니다 (assets/vendor/peerjs.min.js)');
      setStatus('is-wait', '중계 불가');
      setHint('중계 라이브러리를 불러오지 못했습니다.<br><span class="mono">assets/vendor/peerjs.min.js</span> 를 확인하세요.');
      return;
    }

    try {
      peer = new Peer(PREFIX + code, { debug: 0, config: ICE_CONFIG });
    } catch (e) {
      console.error('[live] Peer 생성 실패', e);
      setStatus('is-wait', '중계 불가');
      setHint('중계를 시작하지 못했습니다. 콘솔을 확인하세요.');
      return;
    }

    peer.on('open', function () {
      idRetry = 0;
      setStatus('is-wait', '대기 중');
      setHint(defaultHint());
    });

    peer.on('connection', function (conn) { bindConn(conn); });
    peer.on('call', function (call) { bindCall(call); });

    peer.on('disconnected', function () {
      if (destroyed || !peer) return;
      setStatus('is-wait', '재연결 중');
      try { peer.reconnect(); } catch (e) { /* noop */ }
    });

    peer.on('close', function () {
      if (!destroyed) showWaiting('대기 중');
    });

    peer.on('error', function (err) {
      var type = err && err.type ? err.type : 'unknown';
      console.warn('[live] PeerJS 오류:', type, err);

      if (type === 'unavailable-id' && idRetry < MAX_ID_RETRY) {
        idRetry++;
        teardownPeer();
        code = makeCode();
        paintCode(code);
        paintQR(code);
        startPeer();
        return;
      }
      var msg = errorText(type);
      if (msg) {
        setHint(msg);
        setStatus('is-wait', '연결 실패');
      }
    });
  }

  /* --- 새 코드 발급 ----------------------------------------------------- */

  function newCode() {
    idRetry = 0;
    teardownPeer();
    teardownWS();
    code = makeCode();
    paintCode(code);
    paintQR(code);
    showWaiting('대기 중');
    setHint(defaultHint());
    var badge = $('#relay-transport');
    if (badge) badge.textContent = useWS() ? 'WSS 중계' : 'WebRTC P2P';
    if (useWS()) startWS(); else startPeer();
    return code;
  }

  /* --- 슬라이드 UI 버튼 ------------------------------------------------- */

  function bindUI() {
    var btnNew = $('#relay-new');
    if (btnNew) {
      btnNew.addEventListener('click', function (e) {
        e.preventDefault();
        newCode();
      });
    }

    var btnMirror = $('#relay-mirror');
    if (btnMirror) {
      btnMirror.addEventListener('click', function (e) {
        e.preventDefault();
        mirrored = !mirrored;
        applyMirror();
        btnMirror.classList.toggle('is-primary', mirrored);
      });
    }

    var btnReload = $('#split-reload');
    if (btnReload) {
      btnReload.addEventListener('click', function (e) {
        e.preventDefault();
        var f = $('#shop-frame-split');
        if (!f) return;
        var src = f.getAttribute('src') || f.getAttribute('data-src');
        if (!src) return;
        f.removeAttribute('data-src');
        f.src = src.split('#')[0];
      });
    }

    var video = $('#relay-video');
    if (video) {
      video.addEventListener('loadedmetadata', function () {
        if (video.videoWidth) setMetric('#m-res', video.videoWidth + '×' + video.videoHeight);
      });
    }

    window.addEventListener('beforeunload', function () {
      destroyed = true;
      teardownPeer();
    });
  }

  /* ======================================================================
     WS 중계 경로 (WebRTC 가 막힌 망용)
     ---------------------------------------------------------------------
     폰이 JPEG 프레임을 WSS 로 올리면 서버가 그대로 넘겨준다.
     <video> 대신 <canvas> 에 그리므로 캔버스를 필요할 때 만들어 끼운다.
     ====================================================================== */

  var wsRelay = null;
  var wsCanvas = null;

  function ensureCanvas() {
    if (wsCanvas) return wsCanvas;
    var wrap = $('#relay-wrap');
    if (!wrap) return null;
    wsCanvas = document.createElement('canvas');
    wsCanvas.id = 'relay-canvas';
    wsCanvas.width = 16; wsCanvas.height = 9;
    wsCanvas.className = 'is-hidden';
    /* video 와 같은 자리·같은 규칙으로 놓는다 */
    wsCanvas.style.width = '100%';
    wsCanvas.style.height = '100%';
    wsCanvas.style.objectFit = 'contain';
    wsCanvas.style.background = '#000';
    wrap.insertBefore(wsCanvas, wrap.firstChild);
    return wsCanvas;
  }

  function teardownWS() {
    if (wsRelay) { try { wsRelay.close(); } catch (e) {} wsRelay = null; }
    if (wsCanvas) wsCanvas.classList.add('is-hidden');
  }

  function startWS() {
    teardownPeer();
    var cv = ensureCanvas();
    if (!cv) return;

    setStatus('is-wait', '대기 중');
    setMetric('#m-mode', 'WS');

    wsRelay = RelayWS.viewer({
      room: code,
      canvas: cv,
      onOpen: function () {
        setHint(defaultHint());
      },
      onPeer: function (present) {
        if (!present) {
          mediaLive = false;
          cv.classList.add('is-hidden');
          var empty = $('#relay-empty');
          if (empty) empty.classList.remove('is-hidden');
          setStatus('is-wait', '대기 중');
          resetMetrics();
          setMetric('#m-mode', 'WS');
        } else {
          setStatus('is-wait', '연결 중');
          setHint('폰이 붙었습니다. 첫 프레임을 기다리는 중…');
        }
      },
      onFirstFrame: function () {
        var empty = $('#relay-empty');
        if (empty) empty.classList.add('is-hidden');
        cv.classList.remove('is-hidden');
        applyMirror();
        mediaLive = true;
        setStatus('is-live', 'LIVE');
        setHint(defaultHint());
      },
      onStats: function (s) {
        if (s.w > 16) setMetric('#m-res', s.w + '×' + s.h);
        setMetric('#m-fps', String(s.fps));
        if (s.rtt !== null && s.rtt !== undefined) setMetric('#m-rtt', s.rtt + 'ms');
        setMetric('#m-mode', 'WS');
      },
      onMessage: function (msg) {
        /* 폰 리모컨 — WebRTC 데이터채널과 같은 규약 */
        if (!deck) return;
        if (msg.type === 'nav') {
          if (msg.dir === 'next') deck.next();
          else if (msg.dir === 'prev') deck.prev();
        } else if (msg.type === 'goto' && typeof msg.index === 'number') {
          deck.goTo(msg.index);
        }
      },
      onClose: function () {
        mediaLive = false;
        setStatus('is-wait', '재연결 중');
      },
      onError: function (m) {
        setHint('중계 서버에 연결하지 못했습니다. ' + (m || ''));
      }
    });

    if (!wsRelay) { startPeer(); return; }

    /* 현재 슬라이드 위치를 폰에 계속 알려 준다 */
    if (lastState) wsRelay.send(lastState);
  }

  function useWS() {
    return !!(window.RelayWS && RelayWS.available());
  }

  /* --- 진입점 ----------------------------------------------------------- */

  function init(deckAPI) {
    if (started) return;
    deck = deckAPI || window.Deck || null;

    var wrap = $('#relay-wrap');
    if (!wrap) return;               /* 중계 슬라이드가 없는 문서 — 조용히 빠진다 */
    started = true;

    var hintEl = $('#relay-hint');
    hintDefault = hintEl ? hintEl.innerHTML : '';

    resetMetrics();
    bindUI();

    code = makeCode();
    paintCode(code);
    paintQR(code);
    showWaiting('대기 중');
    setHint(defaultHint());
    var badge = $('#relay-transport');
    if (badge) badge.textContent = useWS() ? 'WSS 중계' : 'WebRTC P2P';
    if (useWS()) startWS(); else startPeer();

    console.log('%c[live] room ' + code + ' → ' + phoneURL(code) +
      '  (' + (useWS() ? 'WS ' + RelayWS.url() : 'WebRTC') + ')',
      'color:#35d2c4;font-weight:700');
  }

  /* --- 공개 API (deck.js 가 부르는 이름 — 바꾸지 말 것) ------------------ */
  return {
    init: init,
    broadcast: broadcast,
    newCode: newCode,
    code: function () { return code; },
    url: function () { return phoneURL(code); },
    isLive: function () { return mediaLive || !!activeCall; },
    transport: function () { return useWS() ? 'ws' : 'webrtc'; },
    relayUrl: function () { return window.RelayWS ? RelayWS.url() : ''; }
  };
})();
