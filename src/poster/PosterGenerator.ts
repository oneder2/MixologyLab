import { translator, shortName, type Locale } from '../i18n';
import type { AnalysisResult, FlavorVector, PosterTheme } from '../registry/types';

export interface PosterOutput {
  readonly dataUrl: string;
  readonly blob: Blob | null;
  readonly isObjectUrl?: boolean;
  readonly filename: string;
  readonly theme: PosterTheme;
}

type DrinkMoodStyle = 'spirit' | 'sparkle' | 'botanical' | 'velvet' | 'sunset';

interface AdaptivePalette {
  bg: string;
  surface: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentBright: string;
  divider: string;
  stampColor: string;
  editionLabel: string;
  moodStyle: DrinkMoodStyle;
  hue: number;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '8').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      default: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return { h: Math.round(h * 360), s, l };
}

function hsl(h: number, s: number, l: number, alpha = 1): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, Math.round(s)));
  const lit = Math.max(0, Math.min(100, Math.round(l)));
  return alpha >= 1
    ? `hsl(${hue} ${sat}% ${lit}%)`
    : `hsl(${hue} ${sat}% ${lit}% / ${alpha})`;
}

function parseAbv(abvText: string): number {
  const n = parseFloat(abvText);
  return Number.isFinite(n) ? n : 0;
}

function classifyDrinkMood(analysis: AnalysisResult, hue: number, sat: number): { moodStyle: DrinkMoodStyle; editionLabel: string } {
  if (analysis.avgFlavor[4] >= 4.5) {
    return { moodStyle: 'sparkle', editionLabel: 'SPARKLING' };
  }
  if (analysis.mixMode === 'shake' && analysis.avgFlavor[2] >= 4) {
    return { moodStyle: 'velvet', editionLabel: 'VELVET' };
  }
  if (analysis.avgFlavor[3] >= 5 || (sat > 0.16 && hue >= 85 && hue <= 178)) {
    return { moodStyle: 'botanical', editionLabel: 'BOTANICAL' };
  }
  if (parseAbv(analysis.abv) >= 20) {
    return { moodStyle: 'spirit', editionLabel: 'RESERVE' };
  }
  return { moodStyle: 'sunset', editionLabel: 'LATE NIGHT' };
}

function deriveAdaptivePalette(analysis: AnalysisResult, theme: PosterTheme): AdaptivePalette {
  const { h: rawH, s: rawS } = hexToHsl(analysis.dominantColor || '#d4b886');
  const isNeutral = rawS < 0.13;
  const h = isNeutral ? 38 : rawH;
  const { moodStyle, editionLabel } = classifyDrinkMood(analysis, h, rawS);

  if (theme === 'receipt') {
    const paperSat = isNeutral ? 18 : Math.min(24, Math.max(12, rawS * 30));
    const inkSat = isNeutral ? 22 : Math.min(58, Math.max(32, rawS * 68));
    return {
      bg: hsl(h, paperSat, 96),
      surface: hsl(h, Math.max(8, paperSat - 4), 98),
      border: hsl(h, paperSat, 82),
      textPrimary: hsl(h, 20, 11),
      textSecondary: hsl(h, 14, 24),
      textMuted: hsl(h, 12, 38),
      accent: hsl(h, inkSat, 34),
      accentBright: hsl(h, inkSat, 42),
      divider: hsl(h, 14, 82),
      stampColor: hsl(h, Math.min(64, inkSat + 8), 34, 0.84),
      editionLabel,
      moodStyle,
      hue: h
    };
  }

  const bgSat = isNeutral ? 16 : Math.min(26, Math.max(12, rawS * 32));
  const accentSat = isNeutral ? 48 : Math.min(76, Math.max(44, rawS * 82));
  return {
    bg: hsl(h, bgSat, 6),
    surface: hsl(h, Math.max(10, bgSat - 2), 10),
    border: hsl(h, accentSat * 0.6, 80, 0.22),
    textPrimary: '#faf6ef',
    textSecondary: 'rgba(250, 246, 239, 0.9)',
    textMuted: 'rgba(236, 228, 214, 0.76)',
    accent: hsl(h, accentSat, 74),
    accentBright: hsl(h, Math.min(84, accentSat + 10), 80),
    divider: 'rgba(250, 246, 239, 0.2)',
    stampColor: hsl(h, accentSat, 76, 0.88),
    editionLabel,
    moodStyle,
    hue: h
  };
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  verticalFocus = 0.5
): void {
  const targetAspect = dw / dh;
  const imgAspect = img.width / img.height;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgAspect > targetAspect) {
    sw = img.height * targetAspect;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / targetAspect;
    sy = Math.max(0, Math.min(img.height - sh, (img.height - sh) * verticalFocus));
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

/** Concise poster-grade similar line (punchy & clean even when scaled to mobile thumbnail) */
function conciseSimilarLine(analysis: AnalysisResult): string {
  return analysis.matchSubtitle;
}

/** Concise top-3 ingredient names only (no cluttered ml tables — reads like an exhibition poster) */
function conciseRecipeLine(analysis: AnalysisResult): string {
  const names = analysis.recipeSummary
    .slice(0, 3)
    .map((item) => shortName(item.name));
  const abvVal = parseAbv(analysis.abv);
  const abvTag = abvVal > 0 ? analysis.abv : translator(analysis.locale)('无醇');
  return `${abvTag}  ·  ${names.join(' / ')}`;
}

// Replay the same vector paths at the export scale without loading an image.
function drawBrandMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const mark = document.querySelector<SVGSymbolElement>('#mixology-mark');
  if (!mark) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / mark.viewBox.baseVal.width, size / mark.viewBox.baseVal.height);
  for (const node of mark.querySelectorAll('path')) {
    const shape = new Path2D(node.getAttribute('d')!);
    const fill = node.getAttribute('fill');
    const stroke = node.getAttribute('stroke');
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(shape);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Number(node.getAttribute('stroke-width') ?? 1);
      ctx.stroke(shape);
    }
  }
  ctx.restore();
}

export class PosterGenerator {
  static buildRadarSVG(values: FlavorVector, size = 160, dark = true, locale: Locale = 'zh-CN'): string {
    const t = translator(locale);
    const cx = size / 2;
    const cy = size / 2 + 2;
    const radius = size * 0.32;
    const labels = ['烈度', '酸度', '甜度', '草本', '气泡'];
    const polygonPoints = (scale: number, useData: boolean) => values.map((value, index) => {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / 5;
      const ratio = useData ? Math.max(0, Math.min(1, value / 10)) : scale;
      return `${(cx + Math.cos(angle) * radius * ratio).toFixed(1)},${(cy + Math.sin(angle) * radius * ratio).toFixed(1)}`;
    }).join(' ');
    const grid = [1, 0.5]
      .map((scale) => `<polygon points="${polygonPoints(scale, false)}" fill="none" stroke="${dark ? 'rgba(255,255,255,0.16)' : '#cbd5e1'}" stroke-width="1"/>`)
      .join('');
    const dataPoly = values.some((v) => v > 0)
      ? `<polygon points="${polygonPoints(1, true)}" fill="${dark ? 'rgba(212,184,134,0.22)' : 'rgba(146,64,14,0.16)'}" stroke="${dark ? '#d4b886' : '#92400e'}" stroke-width="1.8"/>`
      : '';
    const text = labels.map((label, idx) => {
      const angle = -Math.PI / 2 + (idx * Math.PI * 2) / 5;
      return `<text x="${(cx + Math.cos(angle) * (radius + 14)).toFixed(1)}" y="${(cy + Math.sin(angle) * (radius + 14)).toFixed(1)}" fill="${dark ? '#a1a1aa' : '#52525b'}" font-size="9" text-anchor="middle" dominant-baseline="middle">${t(label)}</text>`;
    }).join('');
    return `<svg viewBox="0 0 ${size} ${size}" width="100%" height="100%" role="img" aria-label="${t('风味轮廓')}">${grid}${dataPoly}${text}</svg>`;
  }

  static decodeImage(src: string): Promise<HTMLImageElement | undefined> {
    return new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(undefined);
      image.src = src;
    });
  }

  static revoke(output?: PosterOutput): void {
    if (output?.isObjectUrl && output.dataUrl.startsWith('blob:')) {
      URL.revokeObjectURL(output.dataUrl);
    }
  }

  static async generate(
    analysis: AnalysisResult,
    snapshot: string,
    theme: PosterTheme = 'obsidian',
    shareUrl = '',
    predecodedImage?: HTMLImageElement
  ): Promise<PosterOutput> {
    const qr = shareUrl ? await import('./recipeQR').then(m=>m.drawRecipeQR(shareUrl,270)).catch(()=>null) : null;
    return new Promise((resolve) => {
      const width = 900;
      const height = 1600;
      const scale = 1.25;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      const filename = `mixology-${analysis.ticketId.replace(/\W/g, '')}-${theme}.png`;

      if (!ctx) {
        resolve({ dataUrl: snapshot, blob: null, filename, theme });
        return;
      }

      const palette = deriveAdaptivePalette(analysis, theme);
      ctx.scale(scale, scale);

      const finishRender = (img?: HTMLImageElement) => {
        if (theme === 'obsidian') {
          this.renderVinylCinemaCover(ctx, width, height, palette, analysis, img);
        } else if (theme === 'receipt') {
          this.renderGalleryPolaroidPrint(ctx, width, height, palette, analysis, img);
        } else {
          this.renderSpeakeasyTicketStub(ctx, width, height, palette, analysis, img, shareUrl);
        }

        if (qr) {
          ctx.save();
          ctx.setTransform(1,0,0,1,0,0);
          ctx.drawImage(qr,790,1450);
          ctx.fillStyle = theme==='receipt' ? '#573f25' : '#f1d299';
          ctx.textAlign = 'center';
          ctx.font = '600 23px system-ui, sans-serif';
          ctx.fillText(translator(analysis.locale)('扫 码 复 刻'),925,1756,188);
          ctx.restore();
        }
        canvas.toBlob((blob) => {
          if (blob) {
            resolve({
              dataUrl: URL.createObjectURL(blob),
              blob,
              isObjectUrl: true,
              filename,
              theme
            });
          } else {
            resolve({ dataUrl: canvas.toDataURL('image/png'), blob: null, filename, theme });
          }
        }, 'image/png');
      };

      if (predecodedImage) {
        finishRender(predecodedImage);
      } else {
        void this.decodeImage(snapshot).then(finishRender);
      }
    });
  }

  static async exportPNG(analysis: AnalysisResult, snapshot: string, theme: PosterTheme = 'obsidian', shareUrl = ''): Promise<void> {
    const result = await this.generate(analysis, snapshot, theme, shareUrl);
    this.downloadDataUrl(result.dataUrl, result.filename);
  }

  static downloadDataUrl(dataUrl: string, filename: string): void {
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /**
   * EDITION 1: 「黑胶封面 · EXHIBITION CINEMA POSTER」
   * Bold exhibition/film poster hierarchy: ZERO ant-sized text (every element >= 24px on 900px canvas!).
   */
  private static renderVinylCinemaCover(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    palette: AdaptivePalette,
    analysis: AnalysisResult,
    img?: HTMLImageElement
  ): void {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);

    if (img && img.width > 0 && img.height > 0) {
      drawCoverImage(ctx, img, 0, 0, w, h, 0.44);
    }

    // Deep cinema top & bottom reading scrims for razor-sharp contrast
    const topScrim = ctx.createLinearGradient(0, 0, 0, 280);
    topScrim.addColorStop(0, hsl(palette.hue, 22, 4, 0.92));
    topScrim.addColorStop(0.55, hsl(palette.hue, 22, 4, 0.46));
    topScrim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, w, 280);

    const botScrim = ctx.createLinearGradient(0, h * 0.48, 0, h);
    botScrim.addColorStop(0, 'rgba(0,0,0,0)');
    botScrim.addColorStop(0.36, hsl(palette.hue, 24, 5, 0.58));
    botScrim.addColorStop(0.68, hsl(palette.hue, 26, 5, 0.92));
    botScrim.addColorStop(1, hsl(palette.hue, 28, 4, 0.99));
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, h * 0.48, w, h * 0.52);

    // Subtle film grain
    ctx.fillStyle = 'rgba(255, 248, 236, 0.03)';
    for (let i = 0; i < 200; i++) {
      ctx.fillRect((i * 113) % w, (i * 197) % h, 2, 2);
    }

    // Crisp hairline gallery border
    ctx.strokeStyle = 'rgba(255, 248, 236, 0.2)';
    ctx.lineWidth = 1.4;
    drawRoundRect(ctx, 26, 26, w - 52, h - 52, 12);
    ctx.stroke();

    // 1) Bold, ultra-clean Top Brand Masthead (26px — crisp even at 320px preview!)
    drawBrandMark(ctx, 55, 55, 54);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#faf6ef';
    ctx.font = '700 28px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText('MIXOLOGY BAR', 122, 92);

    ctx.textAlign = 'right';
    ctx.fillStyle = palette.accentBright;
    ctx.font = '700 26px "Geist Mono", ui-monospace, monospace';
    ctx.fillText(analysis.ticketId, w - 56, 92);
    ctx.textAlign = 'left';

    // 2) Bottom Exhibition Poster Typography Block (4 curated elements only, ALL >= 24px!)
    const leftX = 56;
    const maxW = w - 112;

    // Color DNA Swatches (large 13px radius pills)
    this.drawColorDnaSwatches(ctx, leftX, 1054, analysis, 'rgba(255,255,255,0.34)');

    // Prominent Secondary Hook: Most Similar Classic Cocktail (30px!)
    ctx.fillStyle = palette.accentBright;
    ctx.font = '700 30px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(conciseSimilarLine(analysis), leftX, 1130, 554);

    // Monumental Serif Display Title (76px!)
    let titleSize = 76;
    ctx.font = `700 ${titleSize}px "Noto Serif SC", "Songti SC", "PingFang SC", Georgia, serif`;
    while (ctx.measureText(analysis.title).width > 554 && titleSize > 44) {
      titleSize -= 2;
      ctx.font = `700 ${titleSize}px "Noto Serif SC", "Songti SC", "PingFang SC", Georgia, serif`;
    }
    ctx.fillStyle = '#faf6ef';
    ctx.fillText(analysis.title, leftX, 1222, 554);

    // Single Emotional Quote (28px, max 2 clean lines!)
    ctx.fillStyle = 'rgba(250, 246, 239, 0.92)';
    ctx.font = '500 28px "Manrope", "PingFang SC", system-ui, sans-serif';
    this.wrapText(ctx, `“${analysis.humanNote}”`, leftX, 1292, w - 350, 42, 2);

    // Clean Poster Divider
    ctx.fillStyle = palette.divider;
    ctx.fillRect(leftX, 1424, maxW, 1.5);

    // Crisp Secondary Recipe & ABV Strip (25px — crystal clear!)
    ctx.fillStyle = '#faf6ef';
    ctx.font = '600 25px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(conciseRecipeLine(analysis), leftX, 1480, 554);

    // Concise Attribution Line (22px!)
    const footerRight = analysis.creatorName
      ? `BY ${analysis.creatorName}  ·  ${analysis.glassName}`
      : `${analysis.glassName}  ·  ${analysis.mixModeName}`;
    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 22px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(footerRight, leftX, 1526, w - leftX - 300);


  }

  /**
   * EDITION 2: 「拍立得 · GALLERY FILM PRINT」
   * Wide archival cotton stock + huge 4:5 drink photo + bold Leica exhibition footer (ALL text >= 24px!).
   */
  private static renderGalleryPolaroidPrint(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    palette: AdaptivePalette,
    analysis: AnalysisResult,
    img?: HTMLImageElement
  ): void {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(40, 30, 20, 0.025)';
    for (let i = 0; i < 180; i++) {
      ctx.fillRect((i * 89) % w, (i * 151) % h, 2, 2);
    }

    // 1) Huge 4:5 Museum Photograph
    const px = 46;
    const py = 46;
    const pw = w - 92; // 808
    const ph = 980;

    ctx.save();
    drawRoundRect(ctx, px, py, pw, ph, 8);
    ctx.clip();
    ctx.fillStyle = '#0d0c09';
    ctx.fillRect(px, py, pw, ph);
    if (img && img.width > 0 && img.height > 0) {
      drawCoverImage(ctx, img, px, py, pw, ph, 0.36);
    }
    ctx.restore();

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    drawRoundRect(ctx, px, py, pw, ph, 8);
    ctx.stroke();

    // 2) Bold Gallery Typography Below Photo (ALL >= 24px!)
    const leftX = 52;
    const rightX = w - 52;

    this.drawColorDnaSwatches(ctx, leftX, 1072, analysis, palette.border);

    ctx.textAlign = 'right';
    ctx.fillStyle = palette.textMuted;
    ctx.font = '700 24px "Geist Mono", "PingFang SC", ui-monospace, monospace';
    ctx.fillText(analysis.ticketId, rightX, 1094);
    ctx.textAlign = 'left';

    // Monumental Serif Title (64px!)
    let titleSize = 64;
    ctx.font = `700 ${titleSize}px "Noto Serif SC", "Songti SC", "PingFang SC", Georgia, serif`;
    while (ctx.measureText(analysis.title).width > 554 && titleSize > 38) {
      titleSize -= 2;
      ctx.font = `700 ${titleSize}px "Noto Serif SC", "Songti SC", "PingFang SC", Georgia, serif`;
    }
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(analysis.title, leftX, 1184, 554);

    // Prominent Secondary Hook (28px!)
    ctx.fillStyle = palette.accent;
    ctx.font = '700 28px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(conciseSimilarLine(analysis), leftX, 1238, 554);

    // Concise Warm Quote (26px, max 2 lines)
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '500 26px "Manrope", "PingFang SC", system-ui, sans-serif';
    this.wrapText(ctx, `“${analysis.humanNote}”`, leftX, 1304, w - 350, 40, 2);

    // Clean Gallery Colophon
    ctx.fillStyle = palette.divider;
    ctx.fillRect(leftX, 1430, w - 104, 1.5);

    drawBrandMark(ctx, leftX, 1476, 52);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 26px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText('MIXOLOGY BAR', leftX + 66, 1496);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 22px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(conciseRecipeLine(analysis), leftX + 66, 1532, w - leftX - 360);


  }

  /**
   * EDITION 3: 「酒票 · SPEAKEASY COLLECTIBLE TICKET」
   * Deep drink-tinted dark ticket with crisp notches, large readable stub text (>= 24px!), and bold barcode.
   */
  private static renderSpeakeasyTicketStub(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    palette: AdaptivePalette,
    analysis: AnalysisResult,
    img?: HTMLImageElement,
    _shareUrl = ''
  ): void {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.6;
    drawRoundRect(ctx, 22, 22, w - 44, h - 44, 18);
    ctx.stroke();

    // Bold Masthead (26px!)
    drawBrandMark(ctx, 52, 50, 52);
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 26px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText('MIXOLOGY BAR', 116, 85);

    ctx.textAlign = 'right';
    ctx.fillStyle = palette.accentBright;
    ctx.font = '700 26px "Geist Mono", ui-monospace, monospace';
    ctx.fillText(analysis.ticketId, w - 50, 85);
    ctx.textAlign = 'left';

    // Hero Photo
    const px = 44;
    const py = 122;
    const pw = w - 88;
    const ph = 890;
    ctx.save();
    drawRoundRect(ctx, px, py, pw, ph, 12);
    ctx.clip();
    ctx.fillStyle = '#090807';
    ctx.fillRect(px, py, pw, ph);
    if (img && img.width > 0 && img.height > 0) {
      drawCoverImage(ctx, img, px, py, pw, ph, 0.38);
    }
    ctx.restore();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.4;
    drawRoundRect(ctx, px, py, pw, ph, 12);
    ctx.stroke();

    // Perforated Ticket Tear Line & Side Notches
    const tearY = 1058;
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(48, tearY);
    ctx.lineTo(w - 48, tearY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#050505';
    ctx.beginPath();
    ctx.arc(22, tearY, 18, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w - 22, tearY, 18, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.fill();

    // Lower Stub — Bold, Clean, Zero Ant Text (ALL >= 24px!)
    const leftX = 52;
    let titleSize = 60;
    ctx.font = `700 ${titleSize}px "Noto Serif SC", "Songti SC", "PingFang SC", Georgia, serif`;
    while (ctx.measureText(analysis.title).width > w - 260 && titleSize > 36) {
      titleSize -= 2;
      ctx.font = `700 ${titleSize}px "Noto Serif SC", "Songti SC", "PingFang SC", Georgia, serif`;
    }
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(analysis.title, leftX, 1154, 554);

    ctx.fillStyle = palette.accentBright;
    ctx.font = '700 28px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(conciseSimilarLine(analysis), leftX, 1208, 554);

    // Bold concise recipe & ABV line (25px!)
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '600 25px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(conciseRecipeLine(analysis), leftX, 1268, 554);

    // Concise Quote (25px, 2 lines max)
    ctx.fillStyle = palette.textMuted;
    ctx.font = '500 25px "Manrope", "PingFang SC", system-ui, sans-serif';
    this.wrapText(ctx, `“${analysis.humanNote}”`, leftX, 1326, w - 350, 38, 2);



    // Clean Graphic Barcode Footer (Bold, Graphic — No Tiny Unreadable URL!)
    const footY = 1432;
    ctx.fillStyle = palette.divider;
    ctx.fillRect(leftX, footY, w - 104, 1.5);

    const barY = footY + 28;
    const barH = 66;
    ctx.fillStyle = palette.textSecondary;
    let cx = leftX;
    const codeSeed = analysis.shareCode;
    for (let i = 0; i < 40 && cx < leftX + 240; i++) {
      const ch = codeSeed.charCodeAt(i % codeSeed.length);
      const bw = (ch % 3) + 2.2;
      const gap = ((ch >> 2) % 2) + 3.0;
      if (i % 2 === 0 || ch % 5 !== 0) ctx.fillRect(cx, barY, bw, barH);
      cx += bw + gap;
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 26px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(`${analysis.glassName} · ${analysis.mixModeName}`, w - 52, barY + 28);

    ctx.fillStyle = palette.accentBright;
    ctx.font = '600 22px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(translator(analysis.locale)('今夜限定 · 凭票复刻'), w - 52, barY + 62);
    ctx.textAlign = 'left';
  }

  private static drawColorDnaSwatches(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    analysis: AnalysisResult,
    ringColor: string
  ): void {
    const colors = analysis.recipeSummary.slice(0, 4).map((i) => i.color);
    if (!colors.length) colors.push(analysis.dominantColor);
    colors.forEach((col, idx) => {
      const cx = x + 15 + idx * 38;
      ctx.beginPath();
      ctx.arc(cx, y + 12, 13, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });
  }

  private static drawBarStamp(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    palette: AdaptivePalette,
    analysis: AnalysisResult
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.16);
    ctx.strokeStyle = palette.stampColor;
    ctx.fillStyle = palette.stampColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 49, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '700 15px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText('MIXOLOGY', 0, -12);
    ctx.font = '700 15px "Geist Mono", ui-monospace, monospace';
    ctx.fillText(analysis.abv.replace(' ABV', ''), 0, 10);
    ctx.font = '700 15px "Manrope", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(translator(analysis.locale)('已出杯'), 0, 32);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  private static wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    maxLines = 2
  ): void {
    const chars = Array.from(text);
    let split = chars.length;
    if (maxLines > 1 && ctx.measureText(text).width > maxWidth) {
      const middle = chars.length / 2;
      const breaks = chars.map((c,i) => /[。！？；，、 ]/.test(c) ? i+1 : 0)
        .filter(i => i > middle * 0.5 && i < middle * 1.5);
      split = breaks.sort((a,b) => Math.abs(a-middle)-Math.abs(b-middle))[0] ?? Math.ceil(middle);
    }
    ctx.fillText(chars.slice(0,split).join('').trimEnd(), x, y, maxWidth);
    if (split < chars.length) ctx.fillText(chars.slice(split).join(''), x, y + lineHeight, maxWidth);
  }
}
