// 系列课程默认封面：按课程 id 确定性生成一张精美的 16:9 几何插画 SVG（不依赖外部图片链接，离线秒开）
const PALETTES = [
  { bg1: '#1E2A52', bg2: '#35498C', ink: '#F5F1E6', accent: '#E8B86D', soft: 'rgba(255,255,255,.14)' },
  { bg1: '#233D36', bg2: '#3E6659', ink: '#F4F1E8', accent: '#D7A86E', soft: 'rgba(255,255,255,.13)' },
  { bg1: '#F3ECE0', bg2: '#E7DCC8', ink: '#2C2620', accent: '#B85C3E', soft: 'rgba(44,38,32,.10)' },
  { bg1: '#2B223C', bg2: '#4A3866', ink: '#F5EFE7', accent: '#E3A98E', soft: 'rgba(255,255,255,.12)' },
  { bg1: '#16313D', bg2: '#28556B', ink: '#F2F5F4', accent: '#8FD3C4', soft: 'rgba(255,255,255,.13)' },
  { bg1: '#4A2B26', bg2: '#7A4A3B', ink: '#FBF3E8', accent: '#F0C987', soft: 'rgba(255,255,255,.12)' },
  { bg1: '#EEF1F6', bg2: '#D9E1EF', ink: '#1E2B45', accent: '#3C64B4', soft: 'rgba(30,43,69,.08)' },
  { bg1: '#20242B', bg2: '#3A414E', ink: '#F6F3EC', accent: '#C9B38C', soft: 'rgba(255,255,255,.11)' },
];

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function courseCoverSvg(id, name = '') {
  const seed = hash(String(id || name || 'course'));
  const p = PALETTES[seed % PALETTES.length];
  const motif = (seed >> 3) % 6;
  const uid = 'g' + (seed % 100000);
  let art = '';
  if (motif === 0) {
    // 山峦层叠
    art = `<circle cx="1050" cy="150" r="92" fill="${p.accent}" opacity=".92"/>
      <path d="M0 390 Q240 220 480 350 T980 290 T1280 250 V560 H0 Z" fill="${p.ink}" opacity=".14"/>
      <path d="M0 440 Q300 290 620 420 T1280 360 V560 H0 Z" fill="${p.ink}" opacity=".24"/>
      <path d="M0 495 Q360 390 760 495 T1280 450 V560 H0 Z" fill="${p.ink}" opacity=".36"/>`;
  } else if (motif === 1) {
    // 轨道星环
    art = `<circle cx="960" cy="280" r="180" fill="none" stroke="${p.accent}" stroke-width="2.5" opacity=".85"/>
      <circle cx="960" cy="280" r="125" fill="none" stroke="${p.ink}" stroke-width="1.6" opacity=".45"/>
      <circle cx="960" cy="280" r="64" fill="${p.accent}"/>
      <ellipse cx="960" cy="280" rx="290" ry="78" fill="none" stroke="${p.ink}" stroke-width="2" opacity=".6" transform="rotate(-24 960 280)"/>
      <circle cx="1180" cy="170" r="11" fill="${p.ink}"/>`;
  } else if (motif === 2) {
    // 拱门与光影
    art = `<rect x="760" y="96" width="300" height="464" rx="150" fill="${p.ink}" opacity=".16"/>
      <rect x="850" y="160" width="220" height="400" rx="110" fill="${p.accent}" opacity=".88"/>
      <rect x="920" y="230" width="90" height="330" rx="45" fill="${p.bg1}"/>
      <circle cx="250" cy="160" r="52" fill="${p.accent}" opacity=".7"/>`;
  } else if (motif === 3) {
    // 知识节点网络
    art = `<g stroke="${p.ink}" stroke-width="1.5" opacity=".4"><path d="M780 180 L960 120 L1140 210 L1060 380 L840 390 L780 180 M960 120 L1060 380 M780 180 L1060 380"/></g>
      <circle cx="780" cy="180" r="26" fill="${p.accent}"/><circle cx="960" cy="120" r="18" fill="${p.ink}"/>
      <circle cx="1140" cy="210" r="32" fill="${p.ink}" opacity=".85"/><circle cx="1060" cy="380" r="24" fill="${p.accent}"/>
      <circle cx="840" cy="390" r="15" fill="${p.ink}"/><circle cx="1010" cy="275" r="9" fill="${p.ink}" opacity=".7"/>`;
  } else if (motif === 4) {
    // 流动曲线
    art = `<path d="M0 220 C320 80, 560 360, 900 200 S1200 60, 1280 150" fill="none" stroke="${p.accent}" stroke-width="4" opacity=".9"/>
      <path d="M0 290 C320 150, 560 430, 900 270 S1200 130, 1280 220" fill="none" stroke="${p.ink}" stroke-width="2" opacity=".45"/>
      <path d="M0 360 C320 220, 560 500, 900 340 S1200 200, 1280 290" fill="none" stroke="${p.ink}" stroke-width="2" opacity=".3"/>
      <circle cx="900" cy="200" r="12" fill="${p.accent}"/>`;
  } else {
    // 书页层叠
    art = `<g transform="translate(840 130) rotate(-6)"><rect x="0" y="0" width="250" height="310" rx="12" fill="${p.ink}" opacity=".18"/><rect x="34" y="22" width="250" height="310" rx="12" fill="${p.accent}"/><rect x="68" y="44" width="250" height="310" rx="12" fill="${p.ink}" opacity=".88"/>
      <line x1="110" y1="120" x2="270" y2="120" stroke="${p.bg1}" stroke-width="7" stroke-linecap="round" opacity=".6"/><line x1="110" y1="158" x2="245" y2="158" stroke="${p.bg1}" stroke-width="7" stroke-linecap="round" opacity=".4"/><line x1="110" y1="196" x2="260" y2="196" stroke="${p.bg1}" stroke-width="7" stroke-linecap="round" opacity=".4"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 560" width="1280" height="560">
  <defs><linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg1}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient></defs>
  <rect width="1280" height="560" fill="url(#${uid})"/>
  <circle cx="64" cy="76" r="6" fill="${p.accent}" opacity=".9"/>
  <rect x="80" y="73" width="54" height="6" rx="3" fill="${p.ink}" opacity=".32"/>
  ${art}
</svg>`;
}
