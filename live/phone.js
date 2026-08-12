/* ==========================================================================
   Phone — 슬라이드 중계 송출 (폰 측)
   · URL 해시(#A7K2)에서 방 코드를 읽는다. 없으면 코드 입력 UI.
   · "송출 시작"(사용자 제스처) 후에 getUserMedia — iOS 정책 대응
   · 카메라 실패/거부 시 canvas 테스트 패턴으로 자동 폴백 (데스크톱 검증용 경로이기도 하다)
   · 데이터 채널로 ◀ ▶ 리모컨 전송, 슬라이드 상태 수신
   ========================================================================== */
(function () {
  'use strict';

  var PREFIX   = 'pokeslide-';
  var ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  /* ICE 서버 — 뷰어(assets/js/live.js)와 반드시 같은 목록을 쓴다.
     폰 LTE ↔ 노트북 와이파이는 서로 다른 NAT 뒤라 STUN 만으로는 거의 안 붙는다.
     TURN 릴레이와 UDP 차단망용 TCP/443 경로를 함께 넣는다. */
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

  /* --- DOM -------------------------------------------------------------- */
  var el = {
    status:    document.getElementById('p-status'),
    join:      document.getElementById('p-join'),
    joinInput: document.getElementById('p-code-input'),
    joinGo:    document.getElementById('p-join-go'),
    joinMsg:   document.getElementById('p-join-msg'),
    live:      document.getElementById('p-live'),
    preview:   document.getElementById('p-preview'),
    prevEmpty: document.getElementById('p-preview-empty'),
    fallback:  document.getElementById('p-fallback'),
    room:      document.getElementById('p-room'),
    msg:       document.getElementById('p-msg'),
    start:     document.getElementById('p-start'),
    flip:      document.getElementById('p-flip'),
    retry:     document.getElementById('p-retry'),
    stop:      document.getElementById('p-stop'),
    slide:     document.getElementById('p-slide'),
    prev:      document.getElementById('p-prev'),
    next:      document.getElementById('p-next'),
    canvas:    document.getElementById('p-canvas')
  };

  /* --- 상태 ------------------------------------------------------------- */
  var S = {
    code: '',
    stream: null,
    facing: 'environment',
    fallback: false,
    peer: null,
    conn: null,
    call: null,
    ws: null,          /* WS 중계 핸들 (WebRTC 대신 쓰는 경로) */
    pcWatched: false,
    rafId: 0,
    tickId: 0,
    wakeLock: null,
    starting: false,
    live: false
  };

  /* ======================================================================
     UI 헬퍼
     ====================================================================== */

  function setStatus(kind, label) {
    if (!el.status) return;
    el.status.className = 'badge ' + kind;
    var span = el.status.querySelector('span');
    if (span) span.textContent = label;
  }

  function say(text, isErr) {
    if (!el.msg) return;
    el.msg.innerHTML = text;
    el.msg.classList.toggle('is-err', !!isErr);
  }

  function enable(node, on) {
    if (node) node.disabled = !on;
  }

  function setNavEnabled(on) {
    enable(el.prev, on);
    enable(el.next, on);
  }

  /* 코드는 ALPHABET(O·0·I·1 제외) 안의 4글자만 남긴다 */
  function normalizeCode(raw) {
    var s = String(raw || '').toUpperCase();
    var out = '';
    for (var i = 0; i < s.length && out.length < 4; i++) {
      if (ALPHABET.indexOf(s.charAt(i)) >= 0) out += s.charAt(i);
    }
    return out;
  }

  function readHashCode() {
    var h = String(location.hash || '').replace(/^#/, '');
    return normalizeCode(h);
  }

  /* ======================================================================
     테스트 패턴 (카메라 없이도 전체 파이프라인이 돌아가야 한다)
     ====================================================================== */

  function drawBall(ctx, x, y, r, spin) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI, 0);
    ctx.fillStyle = '#ee1515'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI);
    ctx.fillStyle = '#f5f7fb'; ctx.fill();
    ctx.fillStyle = '#05060b';
    ctx.fillRect(-r, -r * 0.13, r * 2, r * 0.26);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#05060b'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = '#f5f7fb'; ctx.fill();
    ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.strokeStyle = '#05060b';
    ctx.beginPath(); ctx.arc(0, 0, r - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function drawPattern(ctx, w, h, t) {
    /* 배경 */
    ctx.fillStyle = '#05060b';
    ctx.fillRect(0, 0, w, h);

    /* 컬러바 */
    var bars = ['#f5f7fb', '#ffcb05', '#35d2c4', '#4ade80', '#8b5cf6', '#ee1515', '#3b4cca', '#11141e'];
    var bw = w / bars.length;
    var bh = h * 0.40;
    for (var i = 0; i < bars.length; i++) {
      ctx.fillStyle = bars[i];
      ctx.fillRect(i * bw, 0, bw + 1, bh);
    }

    /* 그레이 램프 */
    var gh = h * 0.07;
    var grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#000'); grad.addColorStop(1, '#fff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, bh, w, gh);

    /* 방 코드 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffcb05';
    ctx.font = '800 104px "Cascadia Code", ui-monospace, Consolas, monospace';
    ctx.fillText(S.code || '····', w / 2, h * 0.62);

    ctx.fillStyle = '#8792a5';
    ctx.font = '700 22px ui-monospace, Consolas, monospace';
    ctx.fillText('TEST PATTERN — 카메라를 사용할 수 없어 대체 송출 중', w / 2, h * 0.735);

    /* 시계 + 프레임 카운터 */
    var d = new Date();
    ctx.fillStyle = '#f5f7fb';
    ctx.font = '700 30px ui-monospace, Consolas, monospace';
    ctx.fillText(
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) +
      '.' + String(Math.floor(d.getMilliseconds() / 100)),
      w / 2, h * 0.815
    );

    /* 스윕 라인 — 프레임이 실제로 갱신되는지 눈으로 확인 */
    var sx = ((t * 0.35) % 1) * w;
    ctx.fillStyle = 'rgba(53,210,196,.85)';
    ctx.fillRect(sx - 2, 0, 4, h);

    /* 움직이는 포켓볼 */
    var bx = w / 2 + Math.cos(t * 1.25) * (w * 0.36);
    var by = h * 0.925 + Math.sin(t * 2.6) * (h * 0.022);
    drawBall(ctx, bx, by, 26, t * 2.2);

    /* 테두리 */
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  }

  function nowMs() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function startPattern() {
    stopPattern();                    /* 중복 루프 방지 */
    var cv = el.canvas;
    if (!cv || !cv.getContext) return null;
    var ctx = cv.getContext('2d');
    if (!ctx) return null;

    var t0 = nowMs();
    var last = 0;

    function paint() {
      var now = nowMs();
      last = now;
      drawPattern(ctx, cv.width, cv.height, (now - t0) / 1000);
    }

    function frame() {
      paint();
      S.rafId = window.requestAnimationFrame(frame);
    }

    /* captureStream 은 첫 프레임이 그려진 뒤에 잡아야 안전하다 */
    paint();
    if (!cv.captureStream) return null;
    var stream = cv.captureStream(30);

    S.rafId = window.requestAnimationFrame(frame);
    /* rAF 는 탭이 가려지면 멈춘다 — 타이머로 최소 프레임을 계속 밀어 넣어
       송출이 완전히 얼어붙지 않게 한다(데스크톱 2탭 검증에서 특히 중요). */
    S.tickId = window.setInterval(function () {
      if (nowMs() - last > 120) paint();
    }, 100);

    return stream;
  }

  function stopPattern() {
    if (S.rafId)  { window.cancelAnimationFrame(S.rafId); S.rafId = 0; }
    if (S.tickId) { window.clearInterval(S.tickId); S.tickId = 0; }
  }

  /* ======================================================================
     미디어
     ====================================================================== */

  function stopStream() {
    if (!S.stream) return;
    var tracks = S.stream.getTracks ? S.stream.getTracks() : [];
    for (var i = 0; i < tracks.length; i++) {
      try { tracks[i].stop(); } catch (e) { /* noop */ }
    }
    S.stream = null;
  }

  function attachPreview(stream) {
    if (!el.preview) return;
    el.preview.srcObject = stream;
    var p = el.preview.play();
    if (p && p['catch']) p['catch'](function () { /* muted 라 사실상 통과 */ });
    if (el.prevEmpty) el.prevEmpty.hidden = true;
  }

  function getCamera(facing) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error('getUserMedia 미지원'));
    }
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width:  { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 }
      }
    });
  }

  function camErrorText(err) {
    var name = err && err.name ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return '카메라 권한이 거부됐습니다.';
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
      return '사용 가능한 카메라를 찾지 못했습니다.';
    }
    if (name === 'NotReadableError') {
      return '다른 앱이 카메라를 쓰고 있습니다.';
    }
    if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
      return 'HTTPS가 아니라 카메라를 열 수 없습니다.';
    }
    return '카메라를 열지 못했습니다.';
  }

  /* 카메라 → 실패하면 테스트 패턴. 항상 스트림을 돌려주는 것이 계약이다. */
  function acquireStream(facing) {
    return getCamera(facing).then(function (stream) {
      stopPattern();
      S.fallback = false;
      if (el.fallback) el.fallback.hidden = true;
      return stream;
    })['catch'](function (err) {
      console.warn('[phone] 카메라 사용 불가 → 테스트 패턴', err);
      var pattern = startPattern();
      if (!pattern) {
        throw new Error('테스트 패턴 폴백도 실패했습니다 (canvas.captureStream 미지원)');
      }
      S.fallback = true;
      if (el.fallback) el.fallback.hidden = false;
      say(camErrorText(err) + ' <b>테스트 패턴</b>으로 대신 송출합니다.');
      return pattern;
    });
  }

  /* ======================================================================
     PeerJS
     ====================================================================== */

  function cleanupPeer() {
    S.pcWatched = false;
    if (S.conn) { try { S.conn.close(); } catch (e) { /* noop */ } S.conn = null; }
    if (S.call) { try { S.call.close(); } catch (e) { /* noop */ } S.call = null; }
    if (S.peer) { try { S.peer.destroy(); } catch (e) { /* noop */ } S.peer = null; }
    setNavEnabled(false);
  }

  function peerErrorText(type) {
    switch (type) {
      case 'peer-unavailable':
        return '방 <b>' + S.code + '</b> 을(를) 찾지 못했습니다.<br>슬라이드가 13번 중계 화면에 있는지, 코드가 맞는지 확인하세요.';
      case 'browser-incompatible':
        return '이 브라우저는 WebRTC를 지원하지 않습니다.';
      case 'ssl-unavailable':
        return 'HTTPS로 접속해야 중계할 수 있습니다.';
      case 'network':
      case 'socket-error':
      case 'socket-closed':
        return '시그널링 서버에 연결하지 못했습니다. 네트워크를 확인하고 <b>↻ 재연결</b>을 누르세요.';
      case 'server-error':
        return '시그널링 서버가 응답하지 않습니다. 잠시 뒤 <b>↻ 재연결</b>을 누르세요.';
      case 'unavailable-id':
        return '연결 ID가 충돌했습니다. <b>↻ 재연결</b>을 눌러 주세요.';
      default:
        return '연결 오류가 발생했습니다. (' + type + ')';
    }
  }

  function onData(msg) {
    if (!msg || typeof msg !== 'object' || !el.slide) return;
    if (msg.type === 'state') {
      var n = (parseInt(msg.index, 10) || 0) + 1;
      var total = parseInt(msg.total, 10) || 0;
      var title = msg.title ? String(msg.title) : '';
      el.slide.textContent = n + ' / ' + total + (title ? ' · ' + title : '');
    } else if (msg.type === 'hello') {
      el.slide.textContent = '슬라이드 연결됨';
    }
  }

  function bindConn(conn) {
    S.conn = conn;
    conn.on('open', function () {
      setNavEnabled(true);
      enable(el.retry, true);
      if (!S.live) setStatus('is-wait', '연결됨');
      say(S.fallback
        ? '<b>테스트 패턴</b>을 슬라이드로 보내는 중입니다. 아래 버튼으로 슬라이드를 넘길 수 있습니다.'
        : '슬라이드에 연결됐습니다. 카메라 영상이 슬라이드에 표시됩니다.');
    });
    conn.on('data', onData);
    conn.on('close', function () {
      setNavEnabled(false);
      if (S.conn === conn) S.conn = null;
    });
    conn.on('error', function (e) { console.warn('[phone] 데이터 채널 오류', e); });
  }

  function watchCall(call, tries) {
    if (S.call !== call) return;
    var pc = call.peerConnection;
    if (!pc) {
      if ((tries || 0) > 20) return;
      setTimeout(function () { watchCall(call, (tries || 0) + 1); }, 250);
      return;
    }
    if (S.pcWatched) return;
    S.pcWatched = true;

    /* 'checking' 에서 오래 머무르면 ICE 가 조용히 실패하는 중일 때가 많다.
       WebRTC 가 'failed' 를 내기까지 30초 넘게 걸리므로 먼저 상황을 알려 준다. */
    var stuck = setTimeout(function () {
      if (S.call === call && !S.live) {
        say('경로를 찾는 중입니다. 20초 넘게 이 상태면 폰을 <b>LTE/5G</b>로 바꾸고 ' +
            '<b>↻ 재연결</b>을 눌러 보세요.');
      }
    }, 12000);

    var onState = function () {
      if (S.call !== call) return;
      var st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        clearTimeout(stuck);
        S.live = true;
        setStatus('is-live', '송출 중');
      } else if (st === 'failed') {
        clearTimeout(stuck);
        S.live = false;
        setStatus('is-err', '연결 실패');
        say('P2P 연결에 실패했습니다. 폰을 <b>LTE/5G</b>로 바꾸고 <b>↻ 재연결</b>을 눌러 보세요.', true);
      } else if (st === 'disconnected') {
        S.live = false;
        setStatus('is-wait', '재연결 중');
      }
    };
    pc.addEventListener('iceconnectionstatechange', onState);
    onState();
  }

  function bindCall(call) {
    S.call = call;
    S.pcWatched = false;
    call.on('close', function () {
      if (S.call !== call) return;
      S.live = false;
      setStatus('is-wait', '끊김');
      say('슬라이드와의 연결이 끊어졌습니다. <b>↻ 재연결</b>을 눌러 주세요.');
    });
    call.on('error', function (e) {
      console.warn('[phone] 통화 오류', e);
      if (S.call !== call) return;
      S.live = false;
      setStatus('is-err', '오류');
    });
    watchCall(call, 0);
  }

  /* 전송 경로 선택: 중계 서버 주소를 알면 WS, 아니면 기존 WebRTC */
  function connect() {
    if (useWS()) connectWS(); else connectPeer();
  }

  function connectPeer() {
    if (!window.Peer) {
      console.error('[phone] PeerJS 로드 실패 (../assets/vendor/peerjs.min.js)');
      setStatus('is-err', '중계 불가');
      say('중계 라이브러리를 불러오지 못했습니다. 페이지를 새로고침해 주세요.', true);
      return;
    }
    if (!S.stream) return;

    cleanupPeer();
    S.live = false;
    setStatus('is-wait', '연결 중');

    var peer;
    try {
      peer = new Peer(null, { debug: 0, config: ICE_CONFIG });
    } catch (e) {
      console.error('[phone] Peer 생성 실패', e);
      setStatus('is-err', '중계 불가');
      say('중계를 시작하지 못했습니다.', true);
      return;
    }
    S.peer = peer;

    peer.on('open', function () {
      if (S.peer !== peer) return;
      var target = PREFIX + S.code;
      try {
        bindConn(peer.connect(target, { reliable: true, metadata: { role: 'phone' } }));
      } catch (e) {
        console.warn('[phone] 데이터 채널 연결 실패', e);
      }
      try {
        bindCall(peer.call(target, S.stream));
      } catch (e) {
        console.error('[phone] 영상 송출 실패', e);
        setStatus('is-err', '오류');
        say('영상 송출을 시작하지 못했습니다. <b>↻ 재연결</b>을 눌러 주세요.', true);
      }
    });

    peer.on('disconnected', function () {
      if (S.peer !== peer) return;
      setStatus('is-wait', '재연결 중');
      try { peer.reconnect(); } catch (e) { /* noop */ }
    });

    peer.on('error', function (err) {
      var type = err && err.type ? err.type : 'unknown';
      console.warn('[phone] PeerJS 오류:', type, err);
      if (S.peer !== peer) return;
      setStatus('is-err', '연결 실패');
      say(peerErrorText(type), true);
      enable(el.retry, true);
    });
  }

  /* ======================================================================
     동작
     ====================================================================== */

  function start() {
    if (S.starting) return;
    S.starting = true;
    enable(el.start, false);
    setStatus('is-wait', '카메라 여는 중');
    say('카메라 권한을 확인하는 중입니다…');

    acquireStream(S.facing).then(function (stream) {
      S.starting = false;
      S.stream = stream;
      attachPreview(stream);
      enable(el.flip, !S.fallback);
      enable(el.retry, true);
      enable(el.stop, true);
      if (el.start) el.start.textContent = '▶ 송출 중';
      connect();
      requestWakeLock();
    })['catch'](function (err) {
      S.starting = false;
      console.error('[phone] 송출 시작 실패', err);
      setStatus('is-err', '실패');
      say('송출을 시작하지 못했습니다. ' + (err && err.message ? err.message : ''), true);
      enable(el.start, true);
      if (el.start) el.start.textContent = '▶ 다시 시도';
    });
  }

  function stopAll() {
    cleanupPeer();
    cleanupWS();
    stopPattern();
    stopStream();
    S.live = false;
    S.fallback = false;
    if (el.fallback) el.fallback.hidden = true;
    if (el.preview) el.preview.srcObject = null;
    if (el.prevEmpty) el.prevEmpty.hidden = false;
    if (el.start) { el.start.textContent = '▶ 송출 시작'; }
    enable(el.start, true);
    enable(el.flip, false);
    enable(el.retry, false);
    enable(el.stop, false);
    setNavEnabled(false);
    setStatus('is-idle', '대기');
    say('송출을 중지했습니다.');
    releaseWakeLock();
    if (el.slide) el.slide.textContent = '— / — · 연결 대기';
  }

  function flipCamera() {
    if (S.fallback || !S.stream) return;
    enable(el.flip, false);
    var want = S.facing === 'environment' ? 'user' : 'environment';

    getCamera(want).then(function (stream) {
      var oldStream = S.stream;
      S.facing = want;
      S.stream = stream;
      attachPreview(stream);

      var newTrack = stream.getVideoTracks()[0];
      var replaced = false;
      if (S.call && S.call.peerConnection && newTrack) {
        var senders = S.call.peerConnection.getSenders ? S.call.peerConnection.getSenders() : [];
        for (var i = 0; i < senders.length; i++) {
          if (senders[i].track && senders[i].track.kind === 'video' && senders[i].replaceTrack) {
            senders[i].replaceTrack(newTrack);
            replaced = true;
          }
        }
      }
      /* 이전 트랙 정리 */
      if (oldStream && oldStream.getTracks) {
        var old = oldStream.getTracks();
        for (var j = 0; j < old.length; j++) { try { old[j].stop(); } catch (e) { /* noop */ } }
      }
      if (!replaced) connect();   /* replaceTrack 미지원이면 통째로 다시 건다 */
      say((want === 'user' ? '전면' : '후면') + ' 카메라로 전환했습니다.');
      enable(el.flip, true);
    })['catch'](function (err) {
      console.warn('[phone] 카메라 전환 실패', err);
      say('카메라를 전환하지 못했습니다. ' + camErrorText(err));
      enable(el.flip, true);
    });
  }

  function sendNav(dir) {
    if (S.ws) { S.ws.send({ type: 'nav', dir: dir }); return; }
    if (S.conn && S.conn.open) {
      try { S.conn.send({ type: 'nav', dir: dir }); } catch (e) { console.warn('[phone] nav 전송 실패', e); }
    }
  }

  /* ======================================================================
     WS 중계 송출 (WebRTC 가 막힌 망용)
     ---------------------------------------------------------------------
     카메라 프레임을 JPEG 로 인코딩해 WSS 로 올린다. HTTPS 와 같은 TCP/443
     이라 UDP 를 막는 방화벽·VPN 뒤에서도 그대로 통과한다.
     ====================================================================== */

  function useWS() {
    return !!(window.RelayWS && RelayWS.available());
  }

  function cleanupWS() {
    if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; }
  }

  function connectWS() {
    cleanupPeer();
    cleanupWS();
    S.live = false;
    setStatus('is-wait', '연결 중');
    say('중계 서버에 접속하는 중입니다…');

    S.ws = RelayWS.sender({
      room: S.code,
      video: el.preview,
      fps: 14,
      maxWidth: 640,
      quality: 0.5,
      onOpen: function () {
        setNavEnabled(true);
        enable(el.retry, true);
        say('슬라이드가 방에 들어오면 자동으로 송출을 시작합니다.');
      },
      onPeer: function (present) {
        if (present) {
          S.live = true;
          setStatus('is-live', '송출 중');
          say('슬라이드와 연결되었습니다.');
        } else {
          S.live = false;
          setStatus('is-wait', '슬라이드 대기');
          say('슬라이드 쪽 13번 화면을 열어 두세요. 코드는 <b>' + S.code + '</b> 입니다.');
          if (el.slide) el.slide.textContent = '— / — · 연결 대기';
        }
      },
      onMessage: onData,
      onClose: function () {
        S.live = false;
        setNavEnabled(false);
        setStatus('is-wait', '재연결 중');
      },
      onError: function (m) {
        setStatus('is-err', '중계 불가');
        say('중계 서버에 접속하지 못했습니다. ' + (m || ''), true);
      }
    });

    if (!S.ws) { connectPeer(); return; }
  }

  /* --- 화면 꺼짐 방지 ---------------------------------------------------- */

  function requestWakeLock() {
    if (!navigator.wakeLock || !navigator.wakeLock.request) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      S.wakeLock = lock;
      lock.addEventListener('release', function () { S.wakeLock = null; });
    })['catch'](function () { /* 지원 안 하거나 거부됨 — 무시 */ });
  }

  function releaseWakeLock() {
    if (S.wakeLock && S.wakeLock.release) {
      try { S.wakeLock.release(); } catch (e) { /* noop */ }
    }
    S.wakeLock = null;
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && S.stream && !S.wakeLock) requestWakeLock();
  });

  /* ======================================================================
     부팅
     ====================================================================== */

  function enterRoom(codeStr) {
    S.code = codeStr;
    if (el.room) el.room.textContent = codeStr;
    if (el.join) el.join.hidden = true;
    if (el.live) el.live.hidden = false;
    setStatus('is-idle', '대기');
    say('방 <b>' + codeStr + '</b> 준비됨. <b>송출 시작</b>을 누르면 카메라가 켜집니다.');
    try {
      if (location.hash.replace(/^#/, '') !== codeStr) {
        history.replaceState(null, '', '#' + codeStr);
      }
    } catch (e) { /* file:// 등에서 실패할 수 있다 */ }
  }

  function showJoin(message) {
    if (el.join) el.join.hidden = false;
    if (el.live) el.live.hidden = true;
    if (el.joinMsg) el.joinMsg.textContent = message || '';
    setStatus('is-idle', '코드 대기');
  }

  function bind() {
    if (el.joinGo) {
      el.joinGo.addEventListener('click', function () {
        var c = normalizeCode(el.joinInput ? el.joinInput.value : '');
        if (c.length !== 4) {
          if (el.joinMsg) el.joinMsg.textContent = '4자리 코드를 정확히 입력해 주세요.';
          return;
        }
        enterRoom(c);
      });
    }
    if (el.joinInput) {
      el.joinInput.addEventListener('input', function () {
        var c = normalizeCode(el.joinInput.value);
        if (el.joinInput.value !== c) el.joinInput.value = c;
        if (el.joinMsg) el.joinMsg.textContent = '';
      });
      el.joinInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && el.joinGo) el.joinGo.click();
      });
    }

    if (el.start) el.start.addEventListener('click', start);
    if (el.flip)  el.flip.addEventListener('click', flipCamera);
    if (el.stop)  el.stop.addEventListener('click', stopAll);
    if (el.retry) el.retry.addEventListener('click', function () {
      say('다시 연결하는 중입니다…');
      if (S.stream) connect();
      else start();
    });

    if (el.prev) el.prev.addEventListener('click', function () { sendNav('prev'); });
    if (el.next) el.next.addEventListener('click', function () { sendNav('next'); });

    window.addEventListener('hashchange', function () {
      var c = readHashCode();
      if (c.length === 4 && c !== S.code) {
        stopAll();
        enterRoom(c);
      }
    });

    window.addEventListener('pagehide', function () {
      cleanupPeer();
      stopPattern();
      stopStream();
    });
  }

  function boot() {
    setNavEnabled(false);
    bind();

    var c = readHashCode();
    if (c.length === 4) enterRoom(c);
    else showJoin(location.hash ? '코드를 다시 확인해 주세요.' : '');

    if (location.protocol !== 'https:' &&
        location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      console.warn('[phone] HTTPS 가 아닙니다 — 카메라는 테스트 패턴으로 폴백됩니다.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
