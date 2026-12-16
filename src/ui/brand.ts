export const BRAND_LOGO_SVG = '<svg class="brand-svg" viewBox="0 0 96 96" aria-hidden="true"><use href="#mixology-mark"/></svg>';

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
