import type { GarnishKind, GlassPattern, IceType, Ingredient } from '../registry/types';

function toDataUri(svg: string): string {
  const encoded = encodeURIComponent(svg.replace(/\s+/g, ' ').trim()).replaceAll("'", '%27');
  return `url('data:image/svg+xml,${encoded}')`;
}

export function getGlassAsset(id: string): string {
  const shapes: Record<string, string> = {
    rocks: `
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffbe00" stop-opacity=".35"/><stop offset="100%" stop-color="#38bdf8" stop-opacity=".08"/></linearGradient></defs>
      <path d="M52 24 L108 24 L102 98 C101 104 96 108 88 108 L72 108 C64 108 59 104 58 98 Z" fill="url(#g)" stroke="rgba(255,255,255,.45)" stroke-width="2"/>
      <path d="M57 58 L103 58 L99 95 L61 95 Z" fill="#d97706" fill-opacity=".35"/>
      <rect x="68" y="48" width="24" height="24" rx="4" transform="rotate(14 80 60)" fill="#e0f2fe" fill-opacity=".3" stroke="rgba(255,255,255,.4)"/>
    `,
    highball: `
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity=".28"/><stop offset="100%" stop-color="#f97316" stop-opacity=".24"/></linearGradient></defs>
      <path d="M58 14 L102 14 L97 108 L63 108 Z" fill="url(#g)" stroke="rgba(255,255,255,.45)" stroke-width="2"/>
      <path d="M61 48 L99 48 L95 104 L65 104 Z" fill="#fb923c" fill-opacity=".34"/>
      <circle cx="74" cy="68" r="2.2" fill="#fff" fill-opacity=".6"/><circle cx="85" cy="82" r="1.8" fill="#fff" fill-opacity=".55"/><circle cx="78" cy="92" r="2.5" fill="#fff" fill-opacity=".5"/>
    `,
    martini: `
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#10ea60" stop-opacity=".28"/><stop offset="100%" stop-color="#ffbe00" stop-opacity=".18"/></linearGradient></defs>
      <path d="M38 22 L122 22 L82 68 L82 104 L100 108 L60 108 L78 104 L78 68 Z" fill="url(#g)" stroke="rgba(255,255,255,.48)" stroke-width="2" stroke-linejoin="round"/>
      <path d="M52 36 L108 36 L80 66 Z" fill="#38bdf8" fill-opacity=".36"/>
      <line x1="56" y1="16" x2="96" y2="44" stroke="#fde68a" stroke-width="1.8"/><circle cx="84" cy="35" r="5" fill="#ef4444" fill-opacity=".8"/>
    `
  };
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120">${shapes[id] ?? shapes.rocks}</svg>`);
}

export function getPatternAsset(pattern: GlassPattern): string {
  const art: Record<GlassPattern, string> = {
    smooth: `
      <defs><linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffffff" stop-opacity=".24"/><stop offset="50%" stop-color="#ffffff" stop-opacity=".03"/><stop offset="100%" stop-color="#ffbe00" stop-opacity=".16"/></linearGradient></defs>
      <rect x="0" y="0" width="160" height="100" fill="url(#p)"/>
      <path d="M18 0 L52 0 L28 100 L-4 100 Z" fill="#fff" fill-opacity=".11"/>
    `,
    'vertical-ribs': `
      <g stroke="rgba(255,255,255,.26)" stroke-width="4">
        ${Array.from({ length: 12 }, (_, i) => `<line x1="${12 + i * 13}" y1="0" x2="${12 + i * 13}" y2="100"/>`).join('')}
      </g>
      <g stroke="rgba(255,190,0,.18)" stroke-width="1.5">
        ${Array.from({ length: 12 }, (_, i) => `<line x1="${16 + i * 13}" y1="0" x2="${16 + i * 13}" y2="100"/>`).join('')}
      </g>
    `,
    'diamond-cut': `
      <g stroke="rgba(255,214,110,.34)" stroke-width="1.4" fill="none">
        ${Array.from({ length: 10 }, (_, i) => `<line x1="${-40 + i * 24}" y1="0" x2="${60 + i * 24}" y2="100"/><line x1="${60 + i * 24}" y1="0" x2="${-40 + i * 24}" y2="100"/>`).join('')}
      </g>
      <circle cx="80" cy="50" r="3" fill="#fff" fill-opacity=".55"/>
    `,
    hammered: `
      <g fill="rgba(255,255,255,.09)" stroke="rgba(255,255,255,.22)" stroke-width="1">
        ${Array.from({ length: 18 }, (_, i) => {
          const x = 16 + (i % 6) * 26 + (Math.floor(i / 6) % 2) * 12;
          const y = 18 + Math.floor(i / 6) * 30;
          return `<ellipse cx="${x}" cy="${y}" rx="12" ry="10"/>`;
        }).join('')}
      </g>
    `,
    'frosted-mist': `
      <defs><radialGradient id="f" cx="50%" cy="45%" r="65%"><stop offset="0%" stop-color="#e0f2fe" stop-opacity=".35"/><stop offset="100%" stop-color="#94a3b8" stop-opacity=".06"/></radialGradient></defs>
      <rect width="160" height="100" fill="url(#f)"/>
      <circle cx="42" cy="36" r="24" fill="#fff" fill-opacity=".1"/><circle cx="112" cy="64" r="30" fill="#bae6fd" fill-opacity=".12"/>
    `
  };
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">${art[pattern]}</svg>`);
}

export function getIceAsset(id: IceType): string {
  const art: Record<IceType, string> = {
    none: `<circle cx="115" cy="52" r="24" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="2" stroke-dasharray="5 5"/>`,
    cubes: `
      <rect x="78" y="18" width="28" height="28" rx="6" transform="rotate(-14 92 32)" fill="#bae6fd" fill-opacity=".26" stroke="#e0f2fe" stroke-opacity=".55" stroke-width="1.5"/>
      <rect x="104" y="34" width="30" height="30" rx="6" transform="rotate(16 119 49)" fill="#e0f2fe" fill-opacity=".32" stroke="#ffffff" stroke-opacity=".6" stroke-width="1.5"/>
      <rect x="86" y="54" width="26" height="26" rx="5" transform="rotate(-6 99 67)" fill="#7dd3fc" fill-opacity=".22" stroke="#e0f2fe" stroke-opacity=".45" stroke-width="1.5"/>
    `,
    block: `
      <rect x="72" y="14" width="64" height="72" rx="10" fill="#bae6fd" fill-opacity=".28" stroke="#e0f2fe" stroke-opacity=".68" stroke-width="2"/>
      <path d="M82 24 L124 24 L124 38" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
      <path d="M84 52 L120 74" stroke="#ffffff" stroke-opacity=".22" stroke-width="1.5"/>
    `,
    sphere: `
      <defs><radialGradient id="sp" cx="35%" cy="32%" r="65%"><stop offset="0%" stop-color="#ffffff" stop-opacity=".65"/><stop offset="55%" stop-color="#bae6fd" stop-opacity=".28"/><stop offset="100%" stop-color="#0284c7" stop-opacity=".18"/></radialGradient></defs>
      <circle cx="106" cy="50" r="35" fill="url(#sp)" stroke="#e0f2fe" stroke-opacity=".62" stroke-width="1.8"/>
      <ellipse cx="94" cy="36" rx="10" ry="6" transform="rotate(-28 94 36)" fill="#fff" fill-opacity=".45"/>
    `,
    crushed: `
      <g fill="#e0f2fe" fill-opacity=".3" stroke="#bae6fd" stroke-opacity=".55" stroke-width="1.2">
        <polygon points="82,78 96,54 112,76"/>
        <polygon points="104,76 118,48 134,74"/>
        <polygon points="90,56 108,34 122,54"/>
        <polygon points="74,64 88,44 100,64"/>
        <polygon points="116,58 130,38 142,60"/>
      </g>
    `
  };
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">${art[id] ?? art.cubes}</svg>`);
}

export function getIngredientAsset(item: Ingredient): string {
  const c = item.color;
  let motif = '';

  if (item.category === 'spirits') {
    motif = `
      <path d="M112 10 L124 10 L124 26 L136 38 L136 92 L100 92 L100 38 L112 26 Z" fill="${c}" fill-opacity=".38" stroke="rgba(255,255,255,.45)" stroke-width="1.6"/>
      <rect x="106" y="48" width="24" height="22" rx="3" fill="rgba(255,255,255,.16)"/>
      <rect x="113" y="6" width="10" height="5" rx="1" fill="#d97706"/>
    `;
  } else if (item.category === 'liqueurs') {
    motif = `
      <path d="M114 14 L122 14 L122 28 C136 34 140 50 138 90 L98 90 C96 50 100 34 114 28 Z" fill="${c}" fill-opacity=".45" stroke="rgba(255,255,255,.42)" stroke-width="1.6"/>
      <circle cx="118" cy="58" r="10" fill="rgba(255,255,255,.16)"/>
    `;
  } else if (item.category === 'mixers' && item.sparkle) {
    motif = `
      <circle cx="118" cy="54" r="32" fill="${c}" fill-opacity=".28"/>
      <circle cx="106" cy="40" r="6" fill="#fff" fill-opacity=".42"/>
      <circle cx="126" cy="34" r="4" fill="#fff" fill-opacity=".5"/>
      <circle cx="116" cy="58" r="8" fill="#fff" fill-opacity=".25"/>
      <circle cx="130" cy="66" r="5" fill="#fff" fill-opacity=".35"/>
      <circle cx="102" cy="70" r="3.5" fill="#fff" fill-opacity=".45"/>
    `;
  } else if (item.category === 'mixers') {
    motif = `
      <circle cx="118" cy="52" r="32" fill="${c}" fill-opacity=".36" stroke="rgba(255,255,255,.4)" stroke-width="1.6"/>
      <path d="M118 22 L118 82 M88 52 L148 52 M97 31 L139 73 M139 31 L97 73" stroke="rgba(255,255,255,.28)" stroke-width="1.2"/>
    `;
  } else if (item.category === 'bitters') {
    motif = `
      <path d="M115 10 L121 10 L122 28 L132 40 L132 90 L104 90 L104 40 L114 28 Z" fill="${c}" fill-opacity=".52" stroke="rgba(255,215,120,.5)" stroke-width="1.6"/>
      <path d="M84 36 C84 36 92 48 92 54 C92 59 88 62 84 62 C80 62 76 59 76 54 C76 48 84 36 84 36 Z" fill="${c}" fill-opacity=".75"/>
    `;
  } else if (item.category === 'dairy') {
    motif = `
      <path d="M80 76 C92 38 118 26 144 48 C134 74 106 88 80 76 Z" fill="${c}" fill-opacity=".45" stroke="rgba(255,255,255,.4)" stroke-width="1.5"/>
      <circle cx="120" cy="52" r="14" fill="#ffffff" fill-opacity=".25"/>
    `;
  } else {
    motif = `
      <path d="M112 16 L124 16 L124 34 L140 84 C141 88 138 92 132 92 L104 92 C98 92 95 88 96 84 L112 34 Z" fill="${c}" fill-opacity=".48" stroke="rgba(255,255,255,.45)" stroke-width="1.6"/>
      <circle cx="118" cy="64" r="5" fill="#fff" fill-opacity=".35"/>
      <circle cx="112" cy="76" r="3" fill="#fff" fill-opacity=".3"/>
    `;
  }

  return toDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">
      <defs>
        <radialGradient id="glow" cx="76%" cy="50%" r="58%">
          <stop offset="0%" stop-color="${c}" stop-opacity=".32"/>
          <stop offset="100%" stop-color="${c}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="160" height="100" fill="url(#glow)"/>
      ${motif}
    </svg>
  `);
}

export function getGarnishAsset(id: GarnishKind): string {
  const art: Record<GarnishKind, string> = {
    lime: `
      <path d="M82 76 A36 36 0 0 1 146 56 L114 56 Z" fill="#166534" stroke="#ecfccb" stroke-width="2"/>
      <path d="M88 72 A30 30 0 0 1 140 56 L114 56 Z" fill="#a3e635" fill-opacity=".75"/>
    `,
    'orange-peel': `
      <path d="M84 74 C96 34 114 28 124 44 C132 58 144 48 142 32" fill="none" stroke="#ea580c" stroke-width="11" stroke-linecap="round"/>
      <path d="M86 74 C98 38 114 32 123 46 C130 58 140 50 140 36" fill="none" stroke="#fef3c7" stroke-width="3" stroke-linecap="round" stroke-opacity=".75"/>
    `,
    'blood-orange': `
      <circle cx="116" cy="52" r="30" fill="#7c2d12" stroke="#fde68a" stroke-width="2.5"/>
      <circle cx="116" cy="52" r="24" fill="#dc2626" fill-opacity=".82"/>
      <path d="M116 28 L116 76 M92 52 L140 52 M99 35 L133 69 M133 35 L99 69" stroke="#fde68a" stroke-opacity=".55" stroke-width="1.4"/>
    `,
    mint: `
      <ellipse cx="106" cy="52" rx="22" ry="11" transform="rotate(-32 106 52)" fill="#10b981" fill-opacity=".55" stroke="#6ee7b7" stroke-width="1.4"/>
      <ellipse cx="126" cy="56" rx="20" ry="10" transform="rotate(24 126 56)" fill="#059669" fill-opacity=".6" stroke="#6ee7b7" stroke-width="1.4"/>
      <ellipse cx="116" cy="38" rx="16" ry="8" transform="rotate(-8 116 38)" fill="#34d399" fill-opacity=".55" stroke="#a7f3d0" stroke-width="1.2"/>
    `,
    rosemary: `
      <line x1="94" y1="84" x2="132" y2="20" stroke="#78350f" stroke-width="2.4" stroke-linecap="round"/>
      <g stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-opacity=".85">
        <line x1="102" y1="70" x2="88" y2="58"/><line x1="106" y1="64" x2="120" y2="66"/>
        <line x1="110" y1="56" x2="96" y2="44"/><line x1="114" y1="50" x2="128" y2="52"/>
        <line x1="118" y1="42" x2="104" y2="30"/><line x1="122" y1="36" x2="136" y2="38"/>
        <line x1="126" y1="28" x2="115" y2="18"/>
      </g>
    `,
    cherry: `
      <line x1="88" y1="22" x2="136" y2="78" stroke="#fbbf24" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="88" cy="22" r="4.5" fill="none" stroke="#fbbf24" stroke-width="2"/>
      <circle cx="114" cy="52" r="17" fill="#b91c1c" fill-opacity=".88" stroke="#fca5a5" stroke-width="1.4"/>
      <ellipse cx="108" cy="46" rx="4.5" ry="2.6" transform="rotate(-30 108 46)" fill="#fff" fill-opacity=".58"/>
    `,
    'olive-pick': `
      <line x1="82" y1="24" x2="144" y2="78" stroke="#eab308" stroke-width="2.2" stroke-linecap="round"/>
      <ellipse cx="106" cy="45" rx="13" ry="10" transform="rotate(40 106 45)" fill="#65a30d" stroke="#bef264" stroke-width="1.3"/>
      <circle cx="102" cy="42" r="3" fill="#dc2626"/>
      <ellipse cx="124" cy="61" rx="13" ry="10" transform="rotate(40 124 61)" fill="#65a30d" stroke="#bef264" stroke-width="1.3"/>
      <circle cx="120" cy="58" r="3" fill="#dc2626"/>
    `,
    cinnamon: `
      <rect x="104" y="18" width="12" height="68" rx="5" transform="rotate(24 110 52)" fill="#9a3412" stroke="#fdba74" stroke-opacity=".55" stroke-width="1.4"/>
      <rect x="114" y="20" width="10" height="66" rx="4" transform="rotate(24 119 52)" fill="#7c2d12" stroke="#fed7aa" stroke-opacity=".4" stroke-width="1.2"/>
    `,
    'edible-flower': `
      <g transform="translate(116 52)">
        <ellipse cx="0" cy="-16" rx="11" ry="13" fill="#a855f7" fill-opacity=".75"/>
        <ellipse cx="16" cy="-4" rx="12" ry="10" fill="#fef08a" fill-opacity=".78"/>
        <ellipse cx="10" cy="14" rx="11" ry="12" fill="#a855f7" fill-opacity=".72"/>
        <ellipse cx="-10" cy="14" rx="11" ry="12" fill="#fef08a" fill-opacity=".76"/>
        <ellipse cx="-16" cy="-4" rx="12" ry="10" fill="#a855f7" fill-opacity=".78"/>
        <circle cx="0" cy="0" r="6" fill="#f59e0b"/>
      </g>
    `,
    umbrella: `
      <line x1="126" y1="24" x2="96" y2="86" stroke="#fde68a" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M90 38 Q122 8 150 48 Z" fill="#f43f5e" fill-opacity=".75" stroke="#fda4af" stroke-width="1.4"/>
      <line x1="124" y1="26" x2="112" y2="42" stroke="#fde68a" stroke-width="1.2"/>
      <line x1="124" y1="26" x2="134" y2="45" stroke="#fde68a" stroke-width="1.2"/>
    `,
    'rim-salt': `
      <ellipse cx="116" cy="56" rx="34" ry="12" fill="none" stroke="#f8fafc" stroke-width="5" stroke-dasharray="4 3" stroke-opacity=".75"/>
      <circle cx="94" cy="64" r="2" fill="#fff"/><circle cx="110" cy="69" r="2.2" fill="#fff"/><circle cx="132" cy="66" r="1.8" fill="#fff"/>
    `,
    'rim-sugar': `
      <ellipse cx="116" cy="56" rx="34" ry="12" fill="none" stroke="#fde68a" stroke-width="5" stroke-dasharray="3 3" stroke-opacity=".8"/>
      <circle cx="96" cy="65" r="2" fill="#fef08a"/><circle cx="114" cy="69" r="2.2" fill="#fef08a"/><circle cx="134" cy="65" r="1.8" fill="#fde68a"/>
    `
  };
  return toDataUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">${art[id]}</svg>`);
}
