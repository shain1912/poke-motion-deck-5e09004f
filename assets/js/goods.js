/* ==========================================================================
   Goods — 굿즈 일러스트 시스템 (SVG 생성기)
   덱의 FLIP 데모와 굿즈샵이 같은 파일을 쓴다.
   외부 이미지 0개 → 오프라인에서도 전부 렌더된다.
   ========================================================================== */
window.Goods = (function () {
  'use strict';

  /* 팔레트 — tokens.css 의 브랜드 색에서 파생 */
  const PALETTES = {
    volt:   { main: '#ffcb05', dark: '#e0a800', accent: '#3b4cca', ink: '#20242e', soft: '#fff3c4' },
    ember:  { main: '#ff7043', dark: '#e04f26', accent: '#ffd166', ink: '#2b1a14', soft: '#ffd9cb' },
    aqua:   { main: '#35d2c4', dark: '#17a99c', accent: '#3b4cca', ink: '#10262b', soft: '#c9f5f0' },
    grape:  { main: '#8b5cf6', dark: '#6d3fd6', accent: '#ffcb05', ink: '#1e1633', soft: '#e2d6ff' },
    leaf:   { main: '#4ade80', dark: '#22a95a', accent: '#ffcb05', ink: '#122a1c', soft: '#d3f8e0' },
    rose:   { main: '#ff8fb1', dark: '#e05c85', accent: '#fff', ink: '#33131f', soft: '#ffdfe8' },
    sky:    { main: '#5aa9ff', dark: '#2f7fe0', accent: '#ffcb05', ink: '#101f33', soft: '#d3e7ff' },
    ball:   { main: '#ee1515', dark: '#b80d0d', accent: '#ffffff', ink: '#14171f', soft: '#ffd4d4' }
  };

  const p = k => PALETTES[k] || PALETTES.volt;

  /* 공통 얼굴 모티브 */
  function face(cx, cy, r, c, opts) {
    opts = opts || {};
    const ey = cy - r * 0.12;
    const ex = r * 0.42;
    const cheek = opts.cheek === false ? '' :
      `<circle cx="${cx - ex - r * .28}" cy="${ey + r * .34}" r="${r * .19}" fill="#ff6b81" opacity=".85"/>
       <circle cx="${cx + ex + r * .28}" cy="${ey + r * .34}" r="${r * .19}" fill="#ff6b81" opacity=".85"/>`;
    return `
      <circle cx="${cx - ex}" cy="${ey}" r="${r * .16}" fill="${c.ink}"/>
      <circle cx="${cx + ex}" cy="${ey}" r="${r * .16}" fill="${c.ink}"/>
      <circle cx="${cx - ex + r * .06}" cy="${ey - r * .06}" r="${r * .06}" fill="#fff"/>
      <circle cx="${cx + ex + r * .06}" cy="${ey - r * .06}" r="${r * .06}" fill="#fff"/>
      ${cheek}
      <path d="M${cx - r * .22} ${ey + r * .38} q${r * .22} ${r * .22} ${r * .44} 0"
            stroke="${c.ink}" stroke-width="${Math.max(1.6, r * .09)}" fill="none" stroke-linecap="round"/>`;
  }

  /* 각 굿즈 실루엣 (viewBox 0 0 120 120) */
  const SHAPES = {
    plush(c) {
      return `
      <ellipse cx="60" cy="104" rx="34" ry="7" fill="${c.ink}" opacity=".22"/>
      <path d="M32 44 L22 16 L48 32 Z" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M88 44 L98 16 L72 32 Z" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M22 16 L28 30 L38 28 Z" fill="${c.ink}" opacity=".7"/>
      <path d="M98 16 L92 30 L82 28 Z" fill="${c.ink}" opacity=".7"/>
      <ellipse cx="60" cy="66" rx="34" ry="32" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5"/>
      <ellipse cx="26" cy="72" rx="10" ry="7" fill="${c.dark}" transform="rotate(-24 26 72)"/>
      <ellipse cx="94" cy="72" rx="10" ry="7" fill="${c.dark}" transform="rotate(24 94 72)"/>
      <ellipse cx="46" cy="97" rx="12" ry="7" fill="${c.dark}"/>
      <ellipse cx="74" cy="97" rx="12" ry="7" fill="${c.dark}"/>
      ${face(60, 62, 20, c)}`;
    },

    ball(c) {
      return `
      <ellipse cx="60" cy="106" rx="30" ry="6" fill="${c.ink}" opacity=".22"/>
      <circle cx="60" cy="60" r="40" fill="#f4f6fa" stroke="${c.ink}" stroke-width="4"/>
      <path d="M20 60a40 40 0 0 1 80 0z" fill="${c.main}"/>
      <path d="M20 60h80" stroke="${c.ink}" stroke-width="6"/>
      <circle cx="60" cy="60" r="13" fill="#fff" stroke="${c.ink}" stroke-width="5"/>
      <circle cx="60" cy="60" r="5" fill="${c.dark}"/>
      <path d="M38 36a30 30 0 0 1 16-10" stroke="#fff" stroke-width="4" fill="none" opacity=".6" stroke-linecap="round"/>`;
    },

    mug(c) {
      return `
      <ellipse cx="58" cy="104" rx="30" ry="6" fill="${c.ink}" opacity=".2"/>
      <path d="M88 46h10a12 12 0 0 1 0 24H88" fill="none" stroke="${c.dark}" stroke-width="8" stroke-linecap="round"/>
      <path d="M26 34h62v52a14 14 0 0 1-14 14H40a14 14 0 0 1-14-14z" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5"/>
      <path d="M26 34h62v10H26z" fill="${c.dark}" opacity=".35"/>
      <ellipse cx="57" cy="34" rx="31" ry="7" fill="${c.soft}" stroke="${c.dark}" stroke-width="2.5"/>
      ${face(57, 68, 16, c)}`;
    },

    tee(c) {
      return `
      <path d="M42 22 L28 30 L18 46 L32 56 L36 48 V100 h48 V48 l4 8 14-10 -10-16 -14-8 -8 8a10 10 0 0 1-20 0z"
            fill="${c.main}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M50 22a10 10 0 0 0 20 0" fill="none" stroke="${c.dark}" stroke-width="2.5"/>
      <circle cx="60" cy="66" r="19" fill="${c.soft}" opacity=".55"/>
      ${face(60, 64, 14, c)}`;
    },

    tote(c) {
      return `
      <path d="M42 40V30a18 18 0 0 1 36 0v10" fill="none" stroke="${c.dark}" stroke-width="5" stroke-linecap="round"/>
      <path d="M26 40h68l-6 62H32z" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M26 40h68l-1 10H27z" fill="${c.dark}" opacity=".28"/>
      ${face(60, 72, 17, c)}`;
    },

    cap(c) {
      return `
      <ellipse cx="60" cy="102" rx="34" ry="6" fill="${c.ink}" opacity=".18"/>
      <path d="M22 74a38 34 0 0 1 76 0z" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M60 40a38 34 0 0 0-38 34h18a26 30 0 0 1 20-34z" fill="${c.dark}" opacity=".3"/>
      <path d="M22 74h56a26 12 0 0 1-26 14H40a18 12 0 0 1-18-14z" fill="${c.dark}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="60" cy="40" r="5" fill="${c.accent}" stroke="${c.dark}" stroke-width="2"/>
      <circle cx="60" cy="60" r="12" fill="${c.soft}"/>
      ${face(60, 59, 9, c, { cheek: false })}`;
    },

    keyring(c) {
      return `
      <circle cx="60" cy="22" r="12" fill="none" stroke="${c.dark}" stroke-width="4"/>
      <path d="M60 34v12" stroke="${c.dark}" stroke-width="4" stroke-linecap="round"/>
      <path d="M40 40 L34 24 L50 34 Z" fill="${c.main}" stroke="${c.dark}" stroke-width="2"/>
      <path d="M80 40 L86 24 L70 34 Z" fill="${c.main}" stroke="${c.dark}" stroke-width="2"/>
      <circle cx="60" cy="72" r="28" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5"/>
      ${face(60, 70, 18, c)}`;
    },

    notebook(c) {
      return `
      <rect x="26" y="18" width="68" height="86" rx="7" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5"/>
      <rect x="26" y="18" width="14" height="86" rx="7" fill="${c.dark}" opacity=".35"/>
      <g fill="${c.soft}">
        <circle cx="33" cy="32" r="3"/><circle cx="33" cy="48" r="3"/>
        <circle cx="33" cy="64" r="3"/><circle cx="33" cy="80" r="3"/>
      </g>
      <circle cx="68" cy="58" r="20" fill="${c.soft}" opacity=".5"/>
      ${face(68, 56, 15, c)}`;
    },

    figure(c) {
      return `
      <ellipse cx="60" cy="100" rx="32" ry="8" fill="${c.ink}" opacity=".25"/>
      <path d="M30 96h60l-4 10H34z" fill="${c.accent}" stroke="${c.ink}" stroke-width="2"/>
      <ellipse cx="60" cy="92" rx="30" ry="7" fill="#c9d2e4" stroke="${c.ink}" stroke-width="2"/>
      <path d="M44 88V70h32v18z" fill="${c.dark}"/>
      <path d="M34 40 L26 14 L50 30 Z" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M86 40 L94 14 L70 30 Z" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="60" cy="56" r="26" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5"/>
      ${face(60, 54, 17, c)}`;
    },

    poster(c) {
      return `
      <rect x="20" y="14" width="80" height="92" rx="4" fill="#f7f9fd" stroke="${c.ink}" stroke-width="3"/>
      <rect x="27" y="21" width="66" height="60" rx="3" fill="${c.main}" opacity=".22"/>
      <g fill="${c.accent}">
        <path d="M34 30l2.4 5 5.6.6-4.2 3.8 1.2 5.6L34 42l-5 3 1.2-5.6-4.2-3.8 5.6-.6z"/>
        <path d="M92 66l1.6 3.4 3.8.4-2.9 2.6.8 3.8-3.3-2-3.3 2 .8-3.8-2.9-2.6 3.8-.4z"/>
      </g>
      <circle cx="60" cy="52" r="21" fill="${c.main}" stroke="${c.dark}" stroke-width="2.5"/>
      ${face(60, 50, 14, c)}
      <rect x="30" y="88" width="60" height="4" rx="2" fill="${c.ink}" opacity=".25"/>
      <rect x="30" y="96" width="38" height="4" rx="2" fill="${c.ink}" opacity=".18"/>`;
    },

    pouch(c) {
      return `
      <path d="M24 44h72a8 8 0 0 1 8 8v40a10 10 0 0 1-10 10H26a10 10 0 0 1-10-10V52a8 8 0 0 1 8-8z"
            fill="${c.main}" stroke="${c.dark}" stroke-width="2.5"/>
      <path d="M16 52h88" stroke="${c.dark}" stroke-width="4"/>
      <circle cx="96" cy="52" r="6" fill="${c.accent}" stroke="${c.dark}" stroke-width="2"/>
      <path d="M96 52v10" stroke="${c.dark}" stroke-width="3" stroke-linecap="round"/>
      ${face(58, 78, 16, c)}`;
    },

    sticker(c) {
      return `
      <rect x="16" y="20" width="88" height="80" rx="6" fill="#f7f9fd" stroke="${c.ink}" stroke-width="2.5" stroke-dasharray="7 5"/>
      <circle cx="42" cy="45" r="15" fill="${c.main}" stroke="#fff" stroke-width="3"/>
      ${face(42, 44, 10, c, { cheek: false })}
      <circle cx="78" cy="45" r="13" fill="${c.accent}" stroke="#fff" stroke-width="3"/>
      <path d="M65 45a13 13 0 0 1 26 0z" fill="${c.main}"/>
      <path d="M65 45h26" stroke="${c.ink}" stroke-width="3"/>
      <circle cx="78" cy="45" r="4.5" fill="#fff" stroke="${c.ink}" stroke-width="2.5"/>
      <path d="M34 88 L28 70 L46 80 Z" fill="${c.dark}" stroke="#fff" stroke-width="2.5"/>
      <rect x="56" y="70" width="34" height="20" rx="5" fill="${c.main}" stroke="#fff" stroke-width="3"/>
      ${face(73, 80, 7, c, { cheek: false })}`;
    }
  };

  function svg(kind, paletteKey, opts) {
    opts = opts || {};
    const c = p(paletteKey);
    const shape = SHAPES[kind] || SHAPES.plush;
    const bg = opts.bg === false ? '' :
      `<rect width="120" height="120" rx="${opts.radius || 0}" fill="url(#g-${kind}-${paletteKey})"/>
       <defs><radialGradient id="g-${kind}-${paletteKey}" cx="50%" cy="18%" r="90%">
         <stop offset="0%" stop-color="${c.soft}" stop-opacity=".38"/>
         <stop offset="100%" stop-color="${c.main}" stop-opacity=".07"/>
       </radialGradient></defs>`;
    return `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${opts.label || kind}">
      ${bg}${shape(c)}
    </svg>`;
  }

  return { svg: svg, palettes: PALETTES, kinds: Object.keys(SHAPES) };
})();
