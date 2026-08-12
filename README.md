# 코드로 만드는 모션 — 라이브 시연 프레젠테이션 덱

anime.js · GSAP · manim · 디자인 토큰 · Claude in Chrome 을 다루는 발표 덱.
슬라이드 안에서 **직접 만든 포켓몬 굿즈샵**과 **스마트폰 카메라 실시간 중계**가 함께 돈다.

> 슬라이드별 상세 개요와 시연 대본은 [`docs/OUTLINE.md`](docs/OUTLINE.md) 참고.

## 배포 주소

| | URL |
|---|---|
| 덱 | https://shain1912.github.io/poke-motion-deck-5e09004f/ |
| 굿즈샵 | https://shain1912.github.io/poke-motion-deck-5e09004f/shop/ |
| 폰 송출 | https://shain1912.github.io/poke-motion-deck-5e09004f/live/ |

검색엔진에는 노출되지 않는다(`robots.txt` + `noindex`). 발표가 끝나면 저장소를 지우면 된다.

---

## 구성

```
slide/
├─ index.html              덱 (16장)
├─ assets/
│  ├─ css/tokens.css       디자인 토큰 — 덱과 굿즈샵이 공유
│  ├─ css/deck.css         덱 전용 스타일
│  ├─ js/deck.js           슬라이드 엔진 (전환·오버뷰·노트·리모컨 API)
│  ├─ js/slides.js         슬라이드별 모션
│  ├─ js/goods.js          굿즈 SVG 생성기 (오프라인 폴백)
│  ├─ js/live.js           WebRTC 수신 (뷰어)
│  ├─ gen/                 AI 생성 에셋 (제품 시트 · 히어로 이미지/영상)
│  └─ vendor/              gsap · anime.js · peerjs · qrcode (로컬 고정)
├─ shop/                   포켓몬 굿즈샵 (독립 웹앱, iframe 임베드)
├─ live/                   스마트폰 카메라 송출 페이지
└─ docs/OUTLINE.md         슬라이드별 개요 + 발표 대본
```

**빌드 단계 없음.** 정적 파일만으로 동작한다. 라이브러리는 전부 `assets/vendor/` 에
고정해 두었으므로 발표장에서 CDN이 막혀도 덱은 뜬다.

---

## 로컬 실행

```bash
cd slide
python -m http.server 8000
# http://localhost:8000
```

`file://` 로 열어도 덱은 뜨지만 iframe 데모와 카메라 권한이 막히므로 **서버로 열 것.**

---

## 키보드

| 키 | 동작 |
|---|---|
| `→` `Space` | 다음 |
| `←` | 이전 |
| `O` | 전체 슬라이드 보기 |
| `N` | 발표자 노트 |
| `R` | 현재 슬라이드 애니메이션 재생 |
| `F` | 전체화면 |
| `B` | 블랙아웃 |
| `?` | 도움말 |

무대 좌우 가장자리 클릭과 스와이프도 동작한다.

---

## 스마트폰 중계 — 두 가지 경로

영상 경로를 **둘** 준비해 두었다. 상황에 따라 자동으로 갈린다.

| | WebRTC P2P | WSS 중계 |
|---|---|---|
| 경로 | 폰 ↔ 노트북 직결 | 폰 → 중계 서버 → 노트북 |
| 전송 | UDP (STUN/TURN 필요) | **TCP 443** (HTTPS와 같은 길) |
| 지연 | 수십 ms | 100~200 ms |
| 서버 | 0대 | 1대 (로컬 + 터널) |
| 언제 | 기본값 | **UDP가 막힌 망** |

`RelayWS`가 중계 주소를 찾으면 WSS를, 못 찾으면 WebRTC를 쓴다.
13번 슬라이드 우측 상단 칩에 지금 어느 경로인지 표시된다.

### UDP가 막힌 망에서 (권장 — 확실하게 되는 쪽)

```
relay\start.cmd
```

정적 서버 + WSS 중계 + 공개 HTTPS 터널이 한 번에 뜬다.
출력된 `https://....trycloudflare.com` 주소로 **덱을 열고**, 13번 슬라이드의
QR을 폰으로 찍으면 끝이다. 창은 발표 내내 켜 둔다.

> 터널 주소는 실행할 때마다 바뀐다. 발표 직전에 한 번 켜고 그대로 두는 게 안전하다.
> `--protocol http2` 를 쓰는 이유는 cloudflared의 기본 QUIC(UDP)도 같은 방화벽에
> 막히기 때문이다.

덱은 GitHub Pages에 두고 중계만 터널로 쓰고 싶다면 덱 URL에
`?relay=wss://....trycloudflare.com/ws` 를 붙이면 된다. 폰에게도 자동으로 전달된다.

### 내 진단 결과 (참고)

이 노트북에서는 WebRTC가 붙지 않았다. 브라우저에서 ICE 후보를 찍어보니:

- 후보가 **mDNS host 하나뿐**, `network-cost 999`
- 모든 STUN/TURN이 **error 701 (STUN host lookup received error)** — 구글 STUN 포함
- 같은 호스트로 HTTPS는 정상

→ 보안 정책/VPN이 **non-proxied UDP**를 차단하는 전형적 증상. 이 경우 TURN을
추가해도 소용없다(TURN 서버에 UDP로 붙는 것부터 막힌다). WSS 중계가 정답이다.

같은 증상인지 확인하려면 브라우저 콘솔에서:

```js
const pc = new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
pc.onicecandidate = e => e.candidate && console.log(e.candidate.candidate);
pc.onicecandidateerror = e => console.warn(e.errorCode, e.errorText);
pc.createDataChannel('x'); pc.createOffer().then(o => pc.setLocalDescription(o));
```

`typ srflx` 후보가 하나도 안 나오면 UDP가 막힌 것이다.

## 스마트폰 중계 사용법

1. 덱 **13번 슬라이드**로 이동 → 오른쪽에 QR과 4자리 방 코드가 뜬다.
2. 폰 카메라로 QR 촬영 → `/live/` 페이지가 열린다.
3. **송출 시작** → 카메라 권한 허용 → 수 초 내 슬라이드에 영상이 뜬다.
4. 폰 하단 `◀ ▶` 버튼이 **슬라이드 리모컨**으로 동작한다.

- 영상은 **P2P 직결**이라 서버를 거치지 않는다. 시그널링(연결 협상)에만 PeerJS 공개 서버를 쓴다.
- 폰은 **LTE/5G** 권장. 행사장 와이파이를 신뢰하지 않는다.
- 카메라를 못 쓰면 폰이 자동으로 **테스트 패턴**을 송출하므로 시연은 멈추지 않는다.
- HTTPS가 아니면 카메라 권한이 거부된다 → GitHub Pages 배포본을 쓸 것.

---

## 에셋

`assets/gen/` 의 이미지·영상은 **Google Flow (Nano Banana 2 / Omni Flash)** 로 생성했다.

| 파일 | 내용 | 용도 |
|---|---|---|
| `sheet-a.jpg` | 피카츄 플러시 · 몬스터볼 · 피카츄 머그 · 피카츄 티셔츠 | 2×2 스프라이트 |
| `sheet-b.jpg` | 파이리 피규어 · 에코백 · 볼캡 · 아크릴 키링 | 2×2 스프라이트 |
| `sheet-c.jpg` | 꼬부기 노트 · 꼬부기 파우치 · 이상해씨 플러시 · 이상해씨 포스터 | 2×2 스프라이트 |
| `sheet-d.jpg` | 잠만보 쿠션 · 잠만보 머그 · 이브이 피규어 · 이브이 스티커 | 2×2 스프라이트 |
| `shop-hero.jpg` | 굿즈 클러스터 히어로 배너 (오른쪽 1/3 비움) | 영상 poster · 저사양 폴백 |
| `shop-hero.mp4` | 위 배너의 루프 영상 | 굿즈샵 히어로 배경 |

각 시트는 정사각 이미지 안의 **2×2 = 4칸**이고, CSS 스프라이트(`background-size: 200% 200%`)로
16개 상품에 분배된다. 이미지 12~16번 요청 대신 **4번**으로 끝나고, 시트 안에서 조명·배경·스케일이
자동으로 일치한다.

이미지 로드에 실패하면 `assets/js/goods.js` 의 SVG 일러스트로 자동 대체된다 —
**완전 오프라인에서도 화면이 비지 않는다.**

> ⚠️ 생성된 캐릭터 이미지는 포켓몬 IP를 포함한다. **로컬 시연·학습 목적의 테스트 자산**이며
> 공개 배포·상업적 사용에는 쓸 수 없다. 공개가 필요하면 `goods.js` 의 오리지널 SVG 폴백으로
> 전환하면 된다(코드 수정 없이 `assets/gen/*.jpg` 만 지우면 자동 전환).

---

## 접근성

- CSS와 JS 양쪽에서 `prefers-reduced-motion` 을 분기한다.
- 14번 슬라이드의 `모션 감소 시뮬레이션` 버튼으로 덱 전체 모션을 즉시 끌 수 있다.
