/* ==========================================================================
   POKÉ GOODS SHOP — 카탈로그 데이터
   why: 백엔드가 없는 라이브 시연이므로 카탈로그를 정적 데이터로 고정한다.
        네트워크가 죽어도 발표는 절대 멈추지 않는다.

   이미지 전략 — 두 겹으로 간다.
   ① sheet + cell : assets/gen/sheet-{a|b|c|d}.jpg 는 각각 정사각 2×2 시트다.
                    cell 0=좌상 1=우상 2=좌하 3=우하.
                    why: 16장을 개별 요청하는 대신 4장으로 묶으면 룩이 흔들리지
                         않고 캐시도 4덩어리로 끝난다.
   ② kind / pal   : ①이 못 뜰 때(오프라인·파일 누락) 쓰는 Goods.svg 폴백.
                    why: 발표장 네트워크는 못 믿는다. 그림이 아예 없는 카드는
                         만들지 않는다.
   두 필드는 항상 같은 물건을 가리켜야 한다 (sheet-a cell 0 = 피카츄 인형 → kind 'plush').
   ========================================================================== */
window.SHOP_DATA = (function () {
  'use strict';

  /* 축 ① 종류 — key 는 product.cat 과 매칭, 'all' 은 필터 해제용 특수 키 */
  var CATEGORIES = [
    { key: 'all',        label: '전체' },
    { key: 'plush',      label: '인형' },
    { key: 'figure',     label: '피규어' },
    { key: 'apparel',    label: '의류' },
    { key: 'stationery', label: '문구' },
    { key: 'living',     label: '생활' }
  ];

  /* 축 ② 캐릭터 — 종류 축과 동시에 걸린다(AND).
     why: 축이 둘이면 조합이 많아져서 FLIP 리플로우를 계속 보여줄 수 있다.
     주의: 몬스터볼 굿즈처럼 캐릭터가 없는 상품은 char:null → '전체'에서만 나온다. */
  var CHARACTERS = [
    { key: 'all',        label: '전체' },
    { key: 'pikachu',    label: '피카츄' },
    { key: 'charmander', label: '파이리' },
    { key: 'squirtle',   label: '꼬부기' },
    { key: 'bulbasaur',  label: '이상해씨' },
    { key: 'snorlax',    label: '잠만보' },
    { key: 'eevee',      label: '이브이' }
  ];

  /* 태그 — 카드 배지. why: 코드에는 키만 두고 라벨/색은 한 곳에서 관리한다 */
  var TAGS = {
    'new':  { label: '신상',     tone: 'aqua' },
    'best': { label: '베스트',   tone: 'volt' },
    'low':  { label: '품절임박', tone: 'red'  }
  };

  /* 상품 16종 = 시트 4장 × 4칸.
     pop    = 인기 점수(정렬 기준). 서버 판매량 대신 쓰는 데모용 가중치.
     option = 상품별로 다른 선택지. 가격은 옵션과 무관하게 동일 —
              why: 데모에서 합산 버그를 만들 여지를 줄인다. */
  var PRODUCTS = [
    /* ── sheet-a · 피카츄 라인 ─────────────────────────────────────── */
    {
      id: 'a0', sheet: 'a', cell: 0, name: '피카츄 플러시 인형', cat: 'plush', char: 'pikachu',
      kind: 'plush', pal: 'volt', price: 32000, pop: 98, tags: ['best'],
      desc: '손끝이 파묻히는 초극세사. 앉은 자세와 볼 주머니까지 그대로 재현했습니다.',
      points: ['초극세사 기모 원단', '세탁망 사용 시 세탁기 가능', '정품 홀로그램 택 부착'],
      option: { label: '사이즈', values: ['S · 22cm', 'M · 32cm', 'L · 45cm'] }
    },
    {
      id: 'a1', sheet: 'a', cell: 1, name: '몬스터볼 무드등', cat: 'living', char: null,
      kind: 'ball', pal: 'ball', price: 45000, pop: 91, tags: ['best'],
      desc: '버튼을 누르면 열리면서 안쪽 조명이 켜집니다. 밝기 3단계 조절.',
      points: ['원터치 개폐 기믹', '밝기 3단계 · USB-C 충전', '전용 스탠드 동봉'],
      option: { label: '조명', values: ['웜 화이트', '쿨 화이트'] }
    },
    {
      id: 'a2', sheet: 'a', cell: 2, name: '피카츄 민트 머그컵', cat: 'living', char: 'pikachu',
      kind: 'mug', pal: 'aqua', price: 18000, pop: 66, tags: [],
      desc: '뜨거운 물을 부으면 표정이 활짝 열리는 열변색 머그입니다.',
      points: ['열변색 매직 프린트', '전자레인지 사용 가능', '용량 380ml'],
      option: { label: '컬러', values: ['민트', '아이보리'] }
    },
    {
      id: 'a3', sheet: 'a', cell: 3, name: '피카츄 그래픽 티셔츠', cat: 'apparel', char: 'pikachu',
      kind: 'tee', pal: 'volt', price: 39000, pop: 74, tags: ['new'],
      desc: '30수 코마사 오버핏. 가슴 그래픽은 갈라지지 않는 실리콘 전사입니다.',
      points: ['30수 코마사 100% 코튼', '오버핏 · 남녀공용', '실리콘 전사 프린트'],
      option: { label: '사이즈', values: ['S', 'M', 'L', 'XL'] }
    },

    /* ── sheet-b · 파이리 라인 ─────────────────────────────────────── */
    {
      id: 'b0', sheet: 'b', cell: 0, name: '파이리 소프비 피규어', cat: 'figure', char: 'charmander',
      kind: 'figure', pal: 'ember', price: 89000, pop: 87, tags: ['new'],
      desc: '손도색으로 마감한 하이엔드 소프비. 받침대에 각인 넘버가 들어갑니다.',
      points: ['소프트 비닐 도색 완성품', '전용 디스플레이 베이스', '전고 약 24cm'],
      option: { label: '컬러', values: ['오리지널', '샤이니'] }
    },
    {
      id: 'b1', sheet: 'b', cell: 1, name: '파이리 캔버스 에코백', cat: 'apparel', char: 'charmander',
      kind: 'tote', pal: 'ember', price: 24000, pop: 59, tags: [],
      desc: '15인치 노트북까지 들어가는 넉넉한 폭. 안쪽에 지퍼 포켓이 하나 있습니다.',
      points: ['16oz 두꺼운 캔버스', '15인치 노트북 수납', '내부 지퍼 포켓'],
      option: { label: '컬러', values: ['내추럴', '아이보리'] }
    },
    {
      id: 'b2', sheet: 'b', cell: 2, name: '파이리 자수 볼캡', cat: 'apparel', char: 'charmander',
      kind: 'cap', pal: 'ember', price: 34000, pop: 54, tags: ['low'],
      desc: '앞면 입체 자수, 뒷면 메탈 버클로 사이즈 조절. 챙 안쪽에도 포인트가 있습니다.',
      points: ['입체(3D) 자수', '메탈 버클 스트랩', '머리둘레 55~60cm'],
      option: { label: '컬러', values: ['오렌지', '블랙'] }
    },
    {
      id: 'b3', sheet: 'b', cell: 3, name: '파이리 아크릴 키링', cat: 'living', char: 'charmander',
      kind: 'keyring', pal: 'ember', price: 12000, pop: 82, tags: ['best'],
      desc: '두께 4mm 아크릴에 양면 인쇄. 가방에 달아도 잘 긁히지 않게 코팅했습니다.',
      points: ['4mm 양면 인쇄 아크릴', '스크래치 방지 코팅', '스테인리스 링·체인'],
      option: { label: '타입', values: ['스탠딩', '점핑'] }
    },

    /* ── sheet-c · 꼬부기 / 이상해씨 라인 ───────────────────────────── */
    {
      id: 'c0', sheet: 'c', cell: 0, name: '꼬부기 하드커버 노트', cat: 'stationery', char: 'squirtle',
      kind: 'notebook', pal: 'sky', price: 9500, pop: 45, tags: [],
      desc: '완전히 펼쳐지는 사철 제본. 뒷장에 체육관 배지 체크리스트가 인쇄돼 있습니다.',
      points: ['A5 · 120매 사철 제본', '만년필 번짐 적은 80g 내지', '180° 펼침'],
      option: { label: '내지', values: ['무지', '모눈', '줄'] }
    },
    {
      id: 'c1', sheet: 'c', cell: 1, name: '꼬부기 미니 파우치', cat: 'living', char: 'squirtle',
      kind: 'pouch', pal: 'sky', price: 21000, pop: 63, tags: ['new'],
      desc: '이어폰·립밤·케이블이 딱 맞게 들어가는 크기. 지퍼 손잡이가 포인트입니다.',
      points: ['방수 코팅 안감', '메탈 지퍼 풀', '가로 18 × 세로 12cm'],
      option: { label: '컬러', values: ['블루', '아이보리'] }
    },
    {
      id: 'c2', sheet: 'c', cell: 2, name: '이상해씨 플러시 인형', cat: 'plush', char: 'bulbasaur',
      kind: 'plush', pal: 'leaf', price: 34000, pop: 85, tags: ['best'],
      desc: '등껍질 구근까지 입체로 살린 인형. 앉혀두면 자세가 무너지지 않습니다.',
      points: ['구근 부분 입체 성형', '저반발 폼 충전재', '전고 약 30cm'],
      option: { label: '사이즈', values: ['S · 20cm', 'M · 30cm', 'L · 42cm'] }
    },
    {
      id: 'c3', sheet: 'c', cell: 3, name: '이상해씨 아트 포스터', cat: 'stationery', char: 'bulbasaur',
      kind: 'poster', pal: 'leaf', price: 15000, pop: 38, tags: [],
      desc: '두께감 있는 무광 아트지에 6색 인쇄. 프레임 포함 구성도 고를 수 있습니다.',
      points: ['250g 무광 아트지', '6색 고해상 인쇄', '원통 포장 발송'],
      option: { label: '구성', values: ['포스터만', '프레임 포함'] }
    },

    /* ── sheet-d · 잠만보 / 이브이 라인 ─────────────────────────────── */
    {
      id: 'd0', sheet: 'd', cell: 0, name: '잠만보 빅 쿠션', cat: 'plush', char: 'snorlax',
      kind: 'plush', pal: 'aqua', price: 54000, pop: 80, tags: ['new'],
      desc: '앉아도 되고 누워도 되는 대형 쿠션. 배 부분에 저반발 폼이 들어갔습니다.',
      points: ['저반발 폼 충전재', '커버 분리형', '최대 지름 60cm'],
      option: { label: '사이즈', values: ['M · 40cm', 'L · 60cm'] }
    },
    {
      id: 'd1', sheet: 'd', cell: 1, name: '잠만보 대용량 머그컵', cat: 'living', char: 'snorlax',
      kind: 'mug', pal: 'aqua', price: 19000, pop: 57, tags: [],
      desc: '한 번 채우면 오래 가는 500ml 대용량. 손잡이가 두툼해서 쥐기 편합니다.',
      points: ['용량 500ml', '전자레인지·식기세척기 가능', '이중 소성 도자기'],
      option: { label: '컬러', values: ['네이비', '아이보리'] }
    },
    {
      id: 'd2', sheet: 'd', cell: 2, name: '이브이 컬렉터 피규어', cat: 'figure', char: 'eevee',
      kind: 'figure', pal: 'rose', price: 62000, pop: 89, tags: ['best'],
      desc: '갈기 털을 한 올씩 식모한 하이엔드 피규어. 포즈는 고정형입니다.',
      points: ['식모 방식 갈기 마감', '전용 아크릴 케이스', '전고 약 18cm'],
      option: { label: '컬러', values: ['오리지널', '샤이니'] }
    },
    {
      id: 'd3', sheet: 'd', cell: 3, name: '이브이 스티커 시트', cat: 'stationery', char: 'eevee',
      kind: 'sticker', pal: 'rose', price: 7500, pop: 76, tags: ['low'],
      desc: '포즈가 다른 이브이 10종이 한 장에. 방수 코팅이라 텀블러에 붙여도 됩니다.',
      points: ['10종 1세트', '방수 코팅 · 스티커 시트', '노트북·텀블러 부착 가능'],
      option: { label: '타입', values: ['타입 A · 이브이즈', '타입 B · 미니'] }
    }
  ];

  /* 정렬 옵션 — key 는 shop.js 의 SORTERS 키와 매칭 */
  var SORTS = [
    { key: 'pop',       label: '인기순' },
    { key: 'priceAsc',  label: '낮은 가격순' },
    { key: 'priceDesc', label: '높은 가격순' }
  ];

  return {
    CATEGORIES: CATEGORIES,
    CHARACTERS: CHARACTERS,
    PRODUCTS: PRODUCTS,
    TAGS: TAGS,
    SORTS: SORTS,
    /* 생성 에셋 경로 — shop.js 프리로드/폴백 판정이 이걸 본다.
       why: 4장 중 하나라도 못 뜨면 룩이 뒤죽박죽이 되므로 통째로 SVG 폴백. */
    GEN: {
      sheets: {
        a: '../assets/gen/sheet-a.jpg',
        b: '../assets/gen/sheet-b.jpg',
        c: '../assets/gen/sheet-c.jpg',
        d: '../assets/gen/sheet-d.jpg'
      },
      heroStill: '../assets/gen/shop-hero.jpg',
      heroLoop: '../assets/gen/shop-hero.mp4'
    },
    /* 무료배송 기준선. why: 게이지·문구·계산이 전부 이 한 숫자를 본다 */
    FREE_SHIP: 50000,
    SHIP_FEE: 3000
  };
})();
