// Bespoke SVG brand mark + uniform 1.5px stroke Phosphor-inspired UI icons

export const BRAND_LOGO_SVG = `
<svg class="brand-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
  <path d="M15 19H49L34.4 34.8C33.5 35.8 33 37 33 38.4V49" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M15 19L29.6 34.8C30.5 35.8 31 37 31 38.4V49" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M22.5 49H41.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M21.5 25.8H42.5" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round"/>
  <polygon points="32,20.6 36.8,25.8 32,31 27.2,25.8" fill="var(--accent)" fill-opacity="0.22" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
  <path d="M44.5 12.5L35.8 22.4" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="45.8" cy="11.2" r="2.4" fill="var(--accent)"/>
</svg>`;

const svgIcon = (paths: string, size = 16) =>
  `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  zoomIn: svgIcon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4.35-4.35M11 8v6M8 11h6"/>'),
  zoomOut: svgIcon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4.35-4.35M8 11h6"/>'),
  music: svgIcon('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  soundOn: svgIcon('<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/>'),
  soundOff: svgIcon('<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>'),
  importCode: svgIcon('<path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>'),
  undo: svgIcon('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  arrowRight: svgIcon('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  arrowLeft: svgIcon('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  camera: svgIcon('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>'),
  download: svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>'),
  share: svgIcon('<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M16 6l-4-4-4 4M12 2v13"/>'),
  close: svgIcon('<path d="M18 6L6 18M6 6l12 12"/>'),
  fan: svgIcon('<path d="M12 20V10"/><path d="M12 10L4.5 6.5A9 9 0 0 1 19.5 6.5L12 10z"/><path d="M12 10L8 5M12 10l4-5"/>'),
  ice: svgIcon('<path d="M12 2l8.5 5v10L12 22l-8.5-5V7L12 2z"/><path d="M12 22V12M20.5 7L12 12 3.5 7"/>'),
  gyro: svgIcon('<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M10 18h4"/><path d="M3 9c-.8 1.8-.8 4.2 0 6M21 9c.8 1.8.8 4.2 0 6"/>'),
  layers: svgIcon('<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17l9 5 9-5"/>'),
  stir: svgIcon('<path d="M18 3l-8 14"/><circle cx="9" cy="19" r="2.2"/><path d="M6 11a6 6 0 0 1 11-2"/>'),
  sparkles: svgIcon('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/>'),
  reframe: svgIcon('<path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4"/><circle cx="12" cy="12" r="2.5"/>'),
  link: svgIcon('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  code: svgIcon('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>')
} as const;

/**
 * Draws the exact same geometric Mixology Bar brand monogram directly onto a 2D Canvas
 * so every exported poster carries unmistakable site identity.
 */
export function drawBrandMarkCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  primaryColor: string,
  accentColor: string
): void {
  const s = size / 64;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Subtle framed tile
  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(3, 3, 58, 58, 13);
  } else {
    ctx.rect(3, 3, 58, 58);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Coupe bowl & stem
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(15, 19);
  ctx.lineTo(49, 19);
  ctx.lineTo(34.2, 35);
  ctx.lineTo(33, 38);
  ctx.lineTo(33, 49);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(15, 19);
  ctx.lineTo(29.8, 35);
  ctx.lineTo(31, 38);
  ctx.lineTo(31, 49);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(22.5, 49);
  ctx.lineTo(41.5, 49);
  ctx.stroke();

  // Liquid line + faceted ice diamond
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(21.5, 25.8);
  ctx.lineTo(42.5, 25.8);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(32, 20.6);
  ctx.lineTo(36.8, 25.8);
  ctx.lineTo(32, 31);
  ctx.lineTo(27.2, 25.8);
  ctx.closePath();
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.22;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.stroke();

  // Cocktail pick + olive dot
  ctx.beginPath();
  ctx.moveTo(44.5, 12.5);
  ctx.lineTo(35.8, 22.4);
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(45.8, 11.2, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
