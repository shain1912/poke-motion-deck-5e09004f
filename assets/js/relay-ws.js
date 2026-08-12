/* ==========================================================================
   RelayWS — WebSocket 프레임 중계 전송 계층 (뷰어/폰 공용)
   ==========================================================================
   WebRTC 가 막힌 망을 위한 경로다. WSS 는 HTTPS 와 같은 TCP/443 을 타므로
   non-proxied UDP 를 차단하는 환경(사내망·VPN·백신)에서도 그대로 통과한다.

   상대적 특성:
     WebRTC  : 지연 최소, 서버 비용 0, 대신 UDP/NAT 통과가 필요
     WS 중계 : 지연 조금 더, 서버 1대 필요, 대신 HTTPS 가 되면 무조건 된다

   중계 주소를 정하는 순서:
     1) ?relay=wss://... 쿼리 파라미터 (localStorage 에 기억한다)
     2) 지금 페이지와 같은 오리진 (= 중계 서버가 이 사이트를 서빙 중)
     3) 없음 → 호출부가 WebRTC 로 폴백한다
   ========================================================================== */
window.RelayWS = (function () {
  'use strict';

  var LS_KEY = 'poke-relay-url';

  /* --- 중계 주소 해석 ---------------------------------------------------- */

  function fromQuery() {
    try {
      var v = new URL(location.href).searchParams.get('relay');
      if (!v) return '';
      v = v.trim();
      if (/^https?:\/\//i.test(v)) v = v.replace(/^http/i, 'ws');
      if (!/^wss?:\/\//i.test(v)) v = 'wss://' + v.replace(/^\/+/, '');
      if (!/\/ws$/.test(v)) v = v.replace(/\/+$/, '') + '/ws';
      try { localStorage.setItem(LS_KEY, v); } catch (e) { /* 사파리 프라이빗 */ }
      return v;
    } catch (e) { return ''; }
  }

  function remembered() {
    try { return localStorage.getItem(LS_KEY) || ''; } catch (e) { return ''; }
  }

  function sameOrigin() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return '';
    /* GitHub Pages 같은 정적 호스팅에는 중계 서버가 없다 */
    if (/\.github\.io$/i.test(location.hostname)) return '';
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  }

  var resolved = null;
  function url() {
    if (resolved === null) resolved = fromQuery() || remembered() || sameOrigin();
    return resolved;
  }
  function available() { return !!url(); }
  function forget() {
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    resolved = null;
  }

  /* --- 공통 소켓 --------------------------------------------------------- */

  function open(room, role, h) {
    var base = url();
    if (!base) return null;

    var api = {
      ws: null,
      closed: false,
      peer: false,          /* 상대가 방에 있는가 */
      retry: 0,
      send: function (obj) {
        if (api.ws && api.ws.readyState === 1) {
          try { api.ws.send(JSON.stringify(obj)); } catch (e) { /* noop */ }
        }
      },
      sendFrame: function (buf) {
        if (!api.ws || api.ws.readyState !== 1) return false;
        /* 밀리면 최신 프레임만 살린다 — 쌓으면 지연이 눈덩이가 된다 */
        if (api.ws.bufferedAmount > 384 * 1024) return false;
        try { api.ws.send(buf); return true; } catch (e) { return false; }
      },
      buffered: function () { return api.ws ? api.ws.bufferedAmount : 0; },
      close: function () {
        api.closed = true;
        if (api.ws) { try { api.ws.close(); } catch (e) {} }
      }
    };

    function connect() {
      if (api.closed) return;
      var ws;
      try {
        ws = new WebSocket(base + '?room=' + encodeURIComponent(room) + '&role=' + role);
      } catch (e) {
        if (h.onError) h.onError('소켓을 열 수 없습니다', e);
        return;
      }
      ws.binaryType = 'arraybuffer';
      api.ws = ws;

      ws.onopen = function () {
        api.retry = 0;
        if (h.onOpen) h.onOpen();
      };

      ws.onmessage = function (ev) {
        if (typeof ev.data === 'string') {
          var msg;
          try { msg = JSON.parse(ev.data); } catch (e) { return; }
          if (msg.type === 'peer') {
            api.peer = (msg.state === 'joined' || msg.state === 'present');
            if (h.onPeer) h.onPeer(api.peer, msg);
            return;
          }
          if (msg.type === 'ping') { api.send({ type: 'pong', t: msg.t }); return; }
          if (h.onMessage) h.onMessage(msg);
        } else if (h.onFrame) {
          h.onFrame(ev.data);
        }
      };

      ws.onerror = function () { /* onclose 에서 함께 처리한다 */ };

      ws.onclose = function () {
        api.peer = false;
        if (api.closed) return;
        if (h.onClose) h.onClose();
        /* 지수 백오프 재연결 — 발표 중 잠깐 끊겨도 알아서 붙어야 한다 */
        api.retry++;
        var wait = Math.min(8000, 400 * Math.pow(1.7, api.retry));
        setTimeout(connect, wait);
      };
    }

    connect();
    return api;
  }

  /* --- 뷰어 -------------------------------------------------------------- */

  /* opts: { room, canvas, onFirstFrame, onStats(fps,kbps), onMessage, onPeer, onError } */
  function viewer(opts) {
    var canvas = opts.canvas;
    var ctx = canvas.getContext('2d', { alpha: false });
    var frames = 0, bytes = 0, lastTick = 0, rtt = null, busy = false;
    var pingTimer = null, statTimer = null, first = true;

    var api = open(opts.room, 'viewer', {
      onOpen: function () {
        if (opts.onOpen) opts.onOpen();
        clearInterval(pingTimer);
        pingTimer = setInterval(function () { api.send({ type: 'ping', t: Date.now() }); }, 2000);
      },
      onPeer: opts.onPeer,
      onClose: opts.onClose,
      onError: opts.onError,
      onMessage: function (msg) {
        if (msg.type === 'pong') { rtt = Date.now() - msg.t; return; }
        if (opts.onMessage) opts.onMessage(msg);
      },
      onFrame: function (buf) {
        bytes += buf.byteLength;
        /* 디코딩이 밀리면 그 프레임은 버린다 (지연 누적 방지) */
        if (busy) return;
        busy = true;
        var blob = new Blob([buf], { type: 'image/jpeg' });
        createImageBitmap(blob).then(function (bmp) {
          if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
            canvas.width = bmp.width;
            canvas.height = bmp.height;
          }
          ctx.drawImage(bmp, 0, 0);
          if (bmp.close) bmp.close();
          frames++;
          busy = false;
          if (first) { first = false; if (opts.onFirstFrame) opts.onFirstFrame(canvas); }
        })['catch'](function () { busy = false; });
      }
    });

    if (!api) return null;

    statTimer = setInterval(function () {
      var now = Date.now();
      var dt = lastTick ? (now - lastTick) / 1000 : 1;
      lastTick = now;
      if (opts.onStats) {
        opts.onStats({
          fps: Math.round(frames / Math.max(0.2, dt)),
          kbps: Math.round(bytes * 8 / 1000 / Math.max(0.2, dt)),
          rtt: rtt,
          w: canvas.width, h: canvas.height
        });
      }
      frames = 0; bytes = 0;
    }, 1000);

    var origClose = api.close;
    api.close = function () { clearInterval(pingTimer); clearInterval(statTimer); origClose(); };
    return api;
  }

  /* --- 송신자 ------------------------------------------------------------ */

  /* opts: { room, video, fps, maxWidth, quality, onPeer, onOpen, onClose, onMessage, onSent } */
  function sender(opts) {
    var cv = document.createElement('canvas');
    var ctx = cv.getContext('2d', { alpha: false });
    var timer = null, encoding = false, sent = 0, bytes = 0, statTimer = null;
    var fps = opts.fps || 14;
    var maxW = opts.maxWidth || 640;
    var quality = opts.quality || 0.5;

    var api = open(opts.room, 'sender', {
      onOpen: opts.onOpen,
      onClose: function () { stop(); if (opts.onClose) opts.onClose(); },
      onError: opts.onError,
      onMessage: opts.onMessage,
      onPeer: function (present, msg) {
        if (present) start(); else stop();
        if (opts.onPeer) opts.onPeer(present, msg);
      }
    });

    if (!api) return null;

    function grab() {
      var v = opts.video;
      if (!v || encoding) return;
      var vw = v.videoWidth, vh = v.videoHeight;
      if (!vw || !vh) return;
      if (api.buffered() > 384 * 1024) return;      /* 회선이 밀린다 — 한 프레임 쉰다 */

      var scale = Math.min(1, maxW / vw);
      var w = Math.round(vw * scale), hgt = Math.round(vh * scale);
      if (cv.width !== w) { cv.width = w; cv.height = hgt; }
      ctx.drawImage(v, 0, 0, w, hgt);

      encoding = true;
      cv.toBlob(function (blob) {
        encoding = false;
        if (!blob) return;
        blob.arrayBuffer().then(function (buf) {
          if (api.sendFrame(buf)) { sent++; bytes += buf.byteLength; }
        })['catch'](function () { /* noop */ });
      }, 'image/jpeg', quality);
    }

    function start() {
      if (timer) return;
      timer = setInterval(grab, Math.round(1000 / fps));
    }
    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
    }

    statTimer = setInterval(function () {
      if (opts.onSent) opts.onSent({ fps: sent, kbps: Math.round(bytes * 8 / 1000) });
      sent = 0; bytes = 0;
    }, 1000);

    api.start = start;
    api.stop = stop;
    api.setQuality = function (q) { quality = q; };
    var origClose = api.close;
    api.close = function () { stop(); clearInterval(statTimer); origClose(); };
    return api;
  }

  return {
    url: url,
    available: available,
    forget: forget,
    viewer: viewer,
    sender: sender
  };
})();
