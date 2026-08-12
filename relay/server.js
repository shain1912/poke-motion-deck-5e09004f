/* ==========================================================================
   Relay — 정적 파일 서버 + WebSocket 프레임 중계
   ==========================================================================
   왜 필요한가:
     원래는 WebRTC P2P 로 폰 카메라를 슬라이드에 띄웠다. 그런데 발표에 쓸
     노트북에서 WebRTC 의 UDP 경로가 막혀 있었다 — STUN/TURN 조회가 전부
     실패하고(에러 701) ICE 후보가 mDNS host 하나뿐이라, 폰이 찾아올 길이
     아예 없다. 사내망·VPN·백신이 non-proxied UDP 를 막을 때 나오는 증상이다.

     WebSocket 은 HTTPS 와 같은 TCP/443 을 타므로 그 차단을 그대로 통과한다.
     그래서 폰이 카메라 프레임을 JPEG 로 인코딩해 WSS 로 올리고,
     서버가 같은 방의 뷰어에게 그대로 넘긴다.

   실행:
     node relay/server.js            → http://localhost:8080
     tools/cloudflared.exe tunnel --url http://localhost:8080
       → 계정 없이 https://xxxx.trycloudflare.com 주소가 나온다.
         폰 카메라는 HTTPS 에서만 열리므로 이 주소로 접속해야 한다.

   프로토콜:
     WS   /ws?room=CODE&role=viewer|sender
     이진 메시지 = JPEG 프레임 (sender → viewer)
     텍스트 메시지 = JSON 제어 (nav / state / hello, 반대 역할에게 전달)
   ========================================================================== */
'use strict';

const http = require('http');
const fs   = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 8080);
const ROOT = path.resolve(__dirname, '..');

/* --- 정적 파일 ---------------------------------------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png':  'image/png',
  '.webp': 'image/webp',
  '.mp4':  'video/mp4',
  '.woff2':'font/woff2',
  '.md':   'text/markdown; charset=utf-8',
  '.txt':  'text/plain; charset=utf-8'
};

function send(res, code, body, type) {
  res.writeHead(code, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',            /* 발표 중 캐시 때문에 옛 코드가 뜨면 곤란하다 */
    'Access-Control-Allow-Origin': '*'      /* GitHub Pages 에서 열어도 /health 를 찍어볼 수 있게 */
  });
  res.end(body);
}

const server = http.createServer(function (req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch (e) {
    return send(res, 400, 'bad request');
  }

  if (urlPath === '/health') {
    return send(res, 200, JSON.stringify({ ok: true, rooms: rooms.size }), MIME['.json']);
  }

  if (urlPath.endsWith('/')) urlPath += 'index.html';

  /* 경로 탈출 차단 */
  const filePath = path.join(ROOT, urlPath);
  if (!filePath.startsWith(ROOT)) return send(res, 403, 'forbidden');

  fs.readFile(filePath, function (err, buf) {
    if (err) return send(res, 404, 'not found');
    send(res, 200, buf, MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
  });
});

/* --- 방 관리 ------------------------------------------------------------ */

/** code -> { viewers:Set<ws>, senders:Set<ws> } */
const rooms = new Map();

function room(code) {
  let r = rooms.get(code);
  if (!r) { r = { viewers: new Set(), senders: new Set() }; rooms.set(code, r); }
  return r;
}

function peersOf(r, role) {
  return role === 'sender' ? r.viewers : r.senders;
}

function tell(set, obj) {
  const msg = JSON.stringify(obj);
  set.forEach(function (ws) {
    if (ws.readyState === 1) { try { ws.send(msg); } catch (e) { /* 닫히는 중 */ } }
  });
}

/* --- WebSocket ---------------------------------------------------------- */

const wss = new WebSocketServer({ server, path: '/ws', perMessageDeflate: false });

wss.on('connection', function (ws, req) {
  let q;
  try { q = new URL(req.url, 'http://x').searchParams; } catch (e) { return ws.close(1008); }

  const code = (q.get('room') || '').toUpperCase().slice(0, 8);
  const role = q.get('role') === 'sender' ? 'sender' : 'viewer';
  if (!code) return ws.close(1008, 'room required');

  const r = room(code);
  const mine = role === 'sender' ? r.senders : r.viewers;
  mine.add(ws);
  ws.isAlive = true;
  ws.dropped = 0;

  log(code, role, 'joined', 'viewers=' + r.viewers.size, 'senders=' + r.senders.size);

  /* 서로에게 상대가 들어왔음을 알린다 (폰은 이걸 보고 송출을 시작한다) */
  tell(peersOf(r, role), { type: 'peer', role: role, state: 'joined' });
  if (peersOf(r, role).size) {
    try { ws.send(JSON.stringify({ type: 'peer', role: role === 'sender' ? 'viewer' : 'sender', state: 'present' })); } catch (e) {}
  }

  ws.on('pong', function () { ws.isAlive = true; });

  ws.on('message', function (data, isBinary) {
    const targets = peersOf(r, role);
    if (!targets.size) return;

    if (isBinary) {
      /* 프레임은 최신이 전부다. 수신 측이 밀리면 쌓지 말고 버린다.
         (쌓으면 지연이 눈덩이처럼 늘어나 "몇 초 전 화면"이 된다) */
      targets.forEach(function (t) {
        if (t.readyState !== 1) return;
        if (t.bufferedAmount > 512 * 1024) { ws.dropped++; return; }
        try { t.send(data, { binary: true }); } catch (e) { /* noop */ }
      });
    } else {
      const text = data.toString();
      targets.forEach(function (t) {
        if (t.readyState === 1) { try { t.send(text); } catch (e) { /* noop */ } }
      });
    }
  });

  ws.on('close', function () {
    mine.delete(ws);
    log(code, role, 'left', 'dropped=' + ws.dropped);
    tell(peersOf(r, role), { type: 'peer', role: role, state: 'left' });
    if (!r.viewers.size && !r.senders.size) rooms.delete(code);
  });

  ws.on('error', function () { try { ws.close(); } catch (e) {} });
});

/* cloudflared 는 유휴 연결을 끊는다. 25초마다 살아있는지 확인한다. */
setInterval(function () {
  wss.clients.forEach(function (ws) {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    try { ws.ping(); } catch (e) { /* noop */ }
  });
}, 25000);

function log() {
  const a = Array.prototype.slice.call(arguments);
  console.log('[relay]', new Date().toTimeString().slice(0, 8), a.join(' '));
}

server.listen(PORT, function () {
  console.log('');
  console.log('  중계 서버 준비됨');
  console.log('  ─────────────────────────────────────────────');
  console.log('  로컬:  http://localhost:' + PORT);
  console.log('  WS:    ws://localhost:' + PORT + '/ws');
  console.log('');
  console.log('  폰에서 쓰려면 HTTPS 주소가 필요하다:');
  console.log('    tools\\cloudflared.exe tunnel --url http://localhost:' + PORT);
  console.log('');
});
