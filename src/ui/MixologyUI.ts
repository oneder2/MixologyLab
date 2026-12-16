import { drops, shortName, translator } from '../i18n';
import { bindLanguage, browserLocale, initialPreference } from './language';
import { DEFAULT_GLASS_PATTERN } from '../registry/types';
import { openSaveSheet, saveSheet } from './savePoster';
import { flavorChart, recipeMenu } from './tasting';
import { MixologyEngine } from '../engine/MixologyEngine';
import { MixologyRegistry } from '../registry/MixologyRegistry';
import type {
  AnalysisResult,
  CraftStep,
  EngineSnapshot,
  GarnishKind,
  GlassPattern,
  IngredientCategory,
  PosterTheme
} from '../registry/types';
import { MixologyRenderer3D } from '../renderer/MixologyRenderer3D';
import { MixologySoundFX } from '../audio/MixologySoundFX';
import { PosterGenerator, type PosterOutput } from '../poster/PosterGenerator';
import {
  getGarnishAsset,
  getGlassAsset,
  getIceAsset,
  getIngredientAsset,
  getPatternAsset
} from './assets';
import { BRAND_LOGO_SVG, ICONS } from './brand';
import { extractRecipeCodeFromUrl, buildShareUrl, restoreRecipeFromUrl, syncRecipeToUrl } from './share';
import './styles.css';

type AppView = 'start' | 'studio' | 'reveal' | 'delivery';

const CRAFT_STEPS: readonly { id: CraftStep; short: string; title: string; tip: string }[] = [
  { id: 'glass', short: '选杯', title: '01 选杯与杯壁纹样', tip: '挑选杯型与雕花纹路' },
  { id: 'ice', short: '选冰', title: '02 落冰与折扇醒冰', tip: '加冰后轻扇，杯壁会逐渐凝霜' },
  { id: 'pour', short: '调酒', title: '03 量杯注酒与摇和', tip: '支持直调入杯或雪克壶摇和' },
  { id: 'garnish', short: '装饰', title: '04 杯口点缀与拍摄', tip: '点缀杯沿，自由取景拍出画报' }
];

const CATEGORY_SHORT: Record<IngredientCategory, string> = {
  spirits: '基酒',
  liqueurs: '利口酒',
  mixers: '果汁气泡',
  bitters: '苦精',
  dairy: '奶与蛋清',
  oddities: '风味彩蛋'
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export class MixologyUI {
  private view: AppView = 'start';
  private isSharedArrival = false;
  private posterTheme: PosterTheme = 'obsidian';

  private lastAnalysis?: AnalysisResult;
  private lastSnapshot?: string;
  private lastDecodedSnapshot?: HTMLImageElement;
  private lastPoster?: PosterOutput;
  private readonly posterCache = new Map<PosterTheme, PosterOutput>();
  private readonly posterInflight = new Map<PosterTheme, Promise<PosterOutput>>();
  private toastTimer?: number;
  private renderer?: MixologyRenderer3D;

  // Interactive Shake state (Long-Press + Gyroscope)
  private shakeProgress = 0;
  private shakeHolding = false;
  private shakeTickTimer?: number;
  private gyroEnabled = false;
  private lastGyroTick = 0;
  private readonly boundMotionHandler: (e: DeviceMotionEvent) => void;

  private readonly copyTimers = new WeakMap<HTMLElement, number>();
  private lastCopyAnnouncement = '';

  private readonly preference = initialPreference();
  private locale = browserLocale(this.preference);
  private t = translator(this.locale);

  constructor(
    private readonly root: HTMLElement,
    private readonly registry: MixologyRegistry,
    private readonly engine: MixologyEngine,
    private readonly sound: MixologySoundFX
  ) {
    this.boundMotionHandler = (e) => this.onDeviceMotion(e);
    this.renderShell();
    bindLanguage(this.root, this.preference, locale => {
      this.locale = locale;
      this.t = translator(locale);
      this.root.querySelector('.recipe-menu')!.innerHTML = recipeMenu(this.registry, locale);
      this.root.querySelector('#toast')!.classList.remove('visible');
      this.root.querySelector('#zoom-txt')!.textContent = this.t(this.renderer?.isCloseUpZoom ? '全景' : '特写');
      this.update(this.engine.getSnapshot());
    });
    this.root.querySelector('.recipe-menu')!.innerHTML = recipeMenu(this.registry, this.locale);
    this.setupDialogFallbacks();
    this.setupCopyCommands();
    this.setupProfileCardTilt();
    this.bindEvents();

    this.engine.subscribe((event, snapshot, payload) => this.onEngineEvent(event, snapshot, payload));

    window.addEventListener('hashchange', () => {
      const code = extractRecipeCodeFromUrl();
      if (code && code !== this.engine.exportRecipeCode()) this.openSharedRecipe(code);
    });
    const restored = restoreRecipeFromUrl(this.engine);
    if (restored) {
      this.isSharedArrival = true;
    } else {
      this.engine.reset(false);
    }

    if (restored) syncRecipeToUrl(this.engine);
    this.applyView('start');
    this.update(this.engine.getSnapshot());
  }

  attachRenderer(renderer: MixologyRenderer3D): void {
    this.renderer = renderer;
    renderer.onGarnishMove = (kind, code) => this.engine.moveGarnish(kind, code, renderer.getServingView());
    renderer.onPourContact = (sparkle, ml) => this.sound.playPour(sparkle, ml);
    renderer.onPourEnd = () => this.sound.stopPour();
    this.renderer.onIceLand((iceType, hasLiquid) => {
      this.sound.playIceImpact(iceType, hasLiquid);
    });
    this.renderer.setSharedPreview(this.isSharedArrival);
    if (this.isSharedArrival) this.renderer.presentServing(this.engine.getSnapshot());
    else this.renderer.syncFromSnapshot(this.engine.getSnapshot());
    this.renderer.setDrinkVisible(this.isSharedArrival, false);
    this.renderer.resetCamera(true);
  }

  private renderShell(): void {
    this.root.className = 'app-root';
    this.root.dataset.view = 'start';
    this.root.innerHTML = `
      <div class="stage-backdrop">
        <div id="canvas-container" class="canvas-container"></div>
      </div>

      <div id="camera-flash" class="camera-flash" aria-hidden="true"></div>

      <header class="topbar">
        <div class="topbar-bar">
          <button id="brand-home" class="brand-pill" type="button" title="返回吧台首页">
            <span class="brand-mark">${BRAND_LOGO_SVG}</span>
            <span class="brand-label">Mixology Bar</span>
          </button>

          <nav id="step-dots" class="step-dots" aria-label="调酒工序" hidden></nav>

          <div class="top-actions">
            <label class="air-btn language-picker">
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4">
                <circle cx="10" cy="10" r="8"/><ellipse cx="10" cy="10" rx="3.6" ry="8"/><path d="M2 10h16"/>
              </svg>
              <span id="language-code" aria-hidden="true"></span>
              <select id="language" aria-label="语言">
                <option value="">跟随浏览器</option>
                <option value="zh-CN" lang="zh-CN">简体中文</option>
                <option value="en" lang="en">English</option>
                <option value="ja" lang="ja">日本語</option>
              </select>
            </label>
            <button id="zoom-toggle" class="air-btn" type="button" aria-pressed="false" title="切换吧台全景与酒杯特写" hidden>
              <span id="zoom-icon">${ICONS.zoomIn}</span>
              <span class="btn-txt" id="zoom-txt">特写</span>
            </button>
            <button id="music-toggle" class="air-btn active" type="button" aria-pressed="true" title="开关蓝调背景音乐">
              ${ICONS.music}<span class="btn-txt">蓝调</span>
            </button>
            <button id="sound-toggle" class="air-btn active" type="button" aria-pressed="true" title="开关交互音效">
              <span id="sound-icon">${ICONS.soundOn}</span><span class="btn-txt">音效</span>
            </button>
            <button id="import-button" class="air-btn" type="button" title="导入好友酒谱">
              ${ICONS.importCode}<span class="btn-txt">导入</span>
            </button>
          </div>
        </div>
      </header>

      <div id="studio-hud-pill" class="studio-hud-pill" hidden>
        <span class="dot" aria-hidden="true"></span>
        <span class="hud-metric"><b id="hud-vol">0</b> ml</span>
        <span class="hud-sep" aria-hidden="true">/</span>
        <span class="hud-metric"><b id="hud-abv">0.0</b>%</span>
        <span class="hud-sep" aria-hidden="true">/</span>
        <button id="hud-match" data-taste class="hud-match" type="button" aria-label="查看风味与配方">待注酒</button>
        <button id="hud-undo-btn" class="hud-undo" type="button" hidden>${ICONS.undo}<span>撤销</span></button>
      </div>

      <main class="start-overlay" aria-labelledby="start-heading">
        <div class="start-card" id="normal-start-card">
          <div class="start-logo-wrap" aria-hidden="true">${BRAND_LOGO_SVG}</div>
          <h1 id="start-heading" class="hero-heading" tabindex="-1">坐上蓝调吧台<br />调一杯今夜专属</h1>
          <p class="body-5 start-sub">点原料倒酒，拖杯身旋转，双指缩放。第一次来？从灵感酒谱挑一杯试试。</p>
          <div class="start-actions">
            <button id="start-enter-btn" class="primary-cta button-md" type="button">
              <span>入座开始调酒</span>${ICONS.arrowRight}
            </button>
            <div class="shared-row">
              <button id="menu-btn" class="ghost-cta button-sm" type="button">${ICONS.layers}灵感酒谱</button>
              <button id="start-import-btn" class="ghost-cta button-sm" type="button">${ICONS.importCode}导入酒谱</button>
            </div>
          </div>
        </div>

        <div class="start-card" id="shared-start-card" hidden>
          <h1 id="shared-title" class="hero-heading" tabindex="-1">《特调名称》</h1>
          <div id="shared-pills" class="shared-pills"></div>
          <button id="shared-chart" data-taste type="button" aria-label="查看好友配方"></button>
          <p id="shared-quote" class="body-5 start-sub"></p>
          <div class="start-actions">
            <button id="shared-poster-btn" class="primary-cta button-md" type="button">
              ${ICONS.camera}<span>查看收藏画报</span>
            </button>
            <div class="shared-row">
              <button id="shared-remix-btn" class="ghost-cta button-sm" type="button">微调复刻</button>
              <button id="shared-fresh-btn" class="ghost-cta button-sm" type="button">我来调一杯</button>
            </div>
          </div>
        </div>
      </main>

      <div class="studio-dock-wrap">
        <section class="studio-dock" aria-labelledby="dock-title">
          <h1 id="dock-title" class="sr-only" tabindex="-1">选杯</h1>
          <div id="dock-body" class="dock-body"></div>
          <div class="dock-footer">
            <button id="step-prev-btn" class="ghost-cta button-sm" type="button">${ICONS.arrowLeft}<span>首页</span></button>
            <button id="step-next-btn" class="primary-cta button-sm" type="button"><span>下一步 · 选冰</span>${ICONS.arrowRight}</button>
          </div>
        </section>
      </div>

      <section id="reveal-overlay" class="reveal-overlay" aria-label="成品赏杯与自由取景拍摄">
        <div class="viewfinder-hud" aria-hidden="true">
          <span class="vf-corner tl"></span>
          <span class="vf-corner tr"></span>
          <span class="vf-corner bl"></span>
          <span class="vf-corner br"></span>
          <span id="vf-status-pill" class="vf-status-pill">拖动构图 · 缩放取景</span>
        </div>

        <div id="reveal-caption-card" class="reveal-caption">
          <div class="reveal-meta-row">
            <div class="reveal-title-stack">
              <h1 id="reveal-title" class="title-2" tabindex="-1">《今夜微醺》</h1>
              <div id="reveal-subtitle" class="caption-4 reveal-subtitle"></div>
            </div>
            <button data-taste type="button" class="mini-pill-btn caption-4">风味鉴定</button>
            <button id="reveal-rotate-toggle" class="mini-pill-btn caption-4" type="button" aria-pressed="true">暂停旋转</button>
          </div>
          <div class="reveal-actions">
            <button id="reveal-shoot-btn" class="primary-cta button-sm" type="button">
              ${ICONS.camera}<span>拍下此刻</span>
            </button>
            <button id="reveal-open-delivery-btn" class="ghost-cta button-sm" type="button">
              <span>看海报</span>${ICONS.arrowRight}
            </button>
          </div>
        </div>
      </section>

      <section class="delivery-overlay" aria-labelledby="delivery-heading">
        <h1 id="delivery-heading" class="sr-only" tabindex="-1">《特调》</h1>
        <code id="share-url-text" class="sr-only"></code>
        <code id="share-code-text" class="sr-only"></code>

        <div class="delivery-top-bar">
          <button id="delivery-tweak-btn" class="delivery-icon-pill button-Xsm" type="button" title="返回调酒台微调">
            ${ICONS.arrowLeft}<span class="pill-lbl">微调</span>
          </button>

          <div class="theme-tabs" role="group" aria-label="选择收藏卡版本">
            <button data-poster-theme="obsidian" class="active button-Xsm" type="button">黑胶封面</button>
            <button data-poster-theme="receipt" class="button-Xsm" type="button">拍立得</button>
            <button data-poster-theme="ticket" class="button-Xsm" type="button">酒票</button>
          </div>

          <div class="delivery-top-actions">
            <button id="delivery-reshoot-btn" class="delivery-icon-pill button-Xsm" type="button" title="自由调整镜头角度，重新拍摄封面照">
              ${ICONS.camera}<span class="pill-lbl">重拍</span>
            </button>
            <button id="delivery-collapse-btn" class="delivery-icon-pill button-Xsm" type="button" title="收起分享窗口，回到旋转赏杯状态">
              ${ICONS.reframe}<span class="pill-lbl">赏杯</span>
            </button>
          </div>
        </div>

        <div class="pc-stage">
          <div id="pc-card-wrapper" class="pc-card-wrapper">
            <div class="pc-behind-glow" aria-hidden="true"></div>
            <div id="pc-card" class="pc-card">
              <div class="pc-card-inner">
                <img id="final-poster-image" alt="Mixology Bar 限定收藏画报" />
                <div class="pc-shine" aria-hidden="true"></div>
                <div class="pc-glare" aria-hidden="true"></div>
              </div>
            </div>
          </div>
        </div>

        <button id="show-qr" type="button" class="mini-pill-btn caption-4">▦　放大复刻码</button>
        <div class="delivery-bottom-bar">
          <button id="download-poster-btn" class="primary-cta button-sm" type="button">
            ${ICONS.download}<span>保存原图</span>
          </button>
          <button id="native-share-btn" class="ghost-cta button-sm" type="button">
            ${ICONS.share}<span>邀好友复刻</span>
          </button>
          <span class="copy-control">
            <button type="button" class="copy-icon-btn" command="--copy" commandfor="share-url-text" aria-label="复制直达试喝链接" title="复制直达链接">
              ${ICONS.link}
            </button>
            <span class="copy-tip caption-4" role="status"></span>
          </span>
          <span class="copy-control">
            <button type="button" class="copy-icon-btn" command="--copy" commandfor="share-code-text" aria-label="复制酒谱密文码" title="复制酒谱密文">
              ${ICONS.code}
            </button>
            <span class="copy-tip caption-4" role="status"></span>
          </span>
          <button id="delivery-new-btn" class="copy-icon-btn" type="button" aria-label="再调一杯" title="再调一杯">
            ${ICONS.sparkles}
          </button>
        </div>
      </section>

      ${saveSheet}
      <dialog class="modal-dialog" id="menu-dialog" closedby="any" aria-labelledby="menu-title">
        <div class="modal-inner">
          <form method="dialog"><button class="modal-close" aria-label="关闭酒谱">${ICONS.close}</button></form>
          <h2 class="title-2" id="menu-title">灵感酒谱</h2>
          <p class="caption-4 modal-desc">选一杯带到吧台，继续加料或直接装饰。</p>
          <div class="recipe-menu"></div>
        </div>
      </dialog>
      <dialog class="modal-dialog" id="qr-dialog" closedby="any" aria-label="扫码复刻">
        <form method="dialog"><button class="modal-close" aria-label="关闭">×</button></form>
        <p class="caption-4">MIXOLOGY BAR　·　扫码复刻</p>
        <div id="qr-art"></div>
        <strong id="qr-caption"></strong>
      </dialog>
      <dialog class="modal-dialog" id="taste-dialog" closedby="any" aria-labelledby="taste-title">
        <div class="modal-inner">
          <form method="dialog"><button class="modal-close" aria-label="关闭风味鉴定">${ICONS.close}</button></form>
          <h2 id="taste-title" class="title-2">风味鉴定</h2>
          <div id="taste-body"></div>
        </div>
      </dialog>
      <dialog id="import-dialog" class="modal-dialog" closedby="any" aria-labelledby="import-dialog-title">
        <div class="modal-inner">
          <form method="dialog">
            <button class="modal-close" type="submit" value="cancel" aria-label="关闭导入窗口">${ICONS.close}</button>
          </form>
          <h1 id="import-dialog-title" class="title-2">导入好友酒谱或链接</h1>
          <p class="body-6 modal-desc">粘贴 MIX 酒谱码或完整分享链接，按原配方还原杯型、雕纹、冰块与酒液。</p>
          <textarea id="import-input" rows="3" placeholder="MIX-eyJ... 或分享链接" spellcheck="false" autofocus></textarea>
          <div class="modal-actions">
            <form method="dialog">
              <button class="ghost-cta button-sm" type="submit" value="cancel">取消</button>
            </form>
            <button id="confirm-import" class="primary-cta button-sm" type="button">立即还原</button>
          </div>
        </div>
      </dialog>

      <div id="toast" class="toast caption-3" role="status" aria-live="polite"></div>
    `;
  }

  private setupDialogFallbacks(): void {
    this.root.querySelectorAll<HTMLDialogElement>('dialog').forEach((dialog) => {
      dialog.addEventListener('close', () => {
        dialog.returnValue = '';
      });
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
        const rect = dialog.getBoundingClientRect();
        return e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
      };
      this.root.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]').forEach((dialog) => {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
        dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
      });
    }
  }

  private setupCopyCommands(): void {
    const performCopy = async (button: HTMLButtonElement, target: HTMLElement) => {
      const text = target.matches('input, textarea')
        ? (target as HTMLInputElement).value
        : target.innerText.trim();
      if (!text) return;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else if (!legacyCopy(text)) {
          throw new Error('Clipboard unavailable');
        }
        this.reportCopy(button, true);
      } catch {
        this.reportCopy(button, legacyCopy(text));
      }
    };

    if ('CommandEvent' in window) {
      document.addEventListener('command', (event) => {
        const cmdEvent = event as Event & { command?: string; source?: HTMLElement };
        if (cmdEvent.command === '--copy' && cmdEvent.source instanceof HTMLButtonElement && event.target instanceof HTMLElement) {
          void performCopy(cmdEvent.source, event.target);
        }
      }, true);
    } else {
      document.addEventListener('click', (event) => {
        if (event.defaultPrevented) return;
        const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[command="--copy"]');
        if (!button) return;
        const targetId = button.getAttribute('commandfor');
        const target = targetId ? document.getElementById(targetId) : null;
        if (target) void performCopy(button, target);
      });
    }
  }

  private reportCopy(button: HTMLButtonElement, ok: boolean): void {
    const tip = button.nextElementSibling as HTMLElement | null;
    window.clearTimeout(this.copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = ok ? this.t('已复制') : this.t('复制失败');
    if (message === this.lastCopyAnnouncement) message += '\u00A0';
    this.lastCopyAnnouncement = message;

    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    if (tip) requestAnimationFrame(() => { tip.textContent = message; });

    this.copyTimers.set(button, window.setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 2000));
  }

  private bindEvents(): void {
    const unlockOnce = () => {
      this.sound.unlockAudio();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });

    // Long-press handlers for Shake button + pause rotation when visitor composes a shot
    const pauseFraming = () => {
      if (this.view !== 'reveal') return;
      this.setRevealRotateState(false);
      this.root.querySelector('#vf-status-pill')!.textContent = this.t('取景微调中 · 满意后点击拍下此刻');
    };
    const canvas = this.root.querySelector('#canvas-container')!;
    canvas.addEventListener('wheel', pauseFraming, { passive:true });
    canvas.addEventListener('pointerdown', pauseFraming);
    this.root.addEventListener('pointerdown', (event) => {
      const targetEl = event.target as HTMLElement | null;
      const btn = targetEl?.closest<HTMLButtonElement>('#shake-hold-btn');
      if (btn) {
        event.preventDefault();
        this.startHoldShake();
      }
    });
    const endHold = () => this.stopHoldShake();
    window.addEventListener('pointerup', endHold);
    window.addEventListener('pointercancel', endHold);
    window.addEventListener('blur',endHold);
    document.addEventListener('visibilitychange',()=>{
      if (document.hidden) {
        this.sound.stopPour();
        this.stopHoldShake();
        this.stopGyroscope();
      }
    });
    this.root.addEventListener('keydown',event=>{
      if ((event.target as HTMLElement).id==='shake-hold-btn' && [' ','Enter'].includes(event.key)) {
        event.preventDefault();
        if (!event.repeat) this.startHoldShake();
      }
    });
    this.root.addEventListener('keyup',event=>{if ([' ','Enter'].includes(event.key)) endHold()});

    this.root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const button = target.closest('button');
      if (!button) return;

      if (button.id === 'menu-btn') {
        this.root.querySelector<HTMLDialogElement>('#menu-dialog')!.showModal();
      } else if (button.dataset.preset) {
        this.root.querySelector<HTMLDialogElement>('#menu-dialog')!.close();
        this.isSharedArrival = false;
        this.engine.reset();
        this.engine.applyPreset(button.dataset.preset);
        this.engine.setCraftStep('pour');
        syncRecipeToUrl(this.engine);
        this.renderer?.setDrinkVisible(true, true);
        this.goToView('studio');
      } else if (button.hasAttribute('data-taste')) {
        this.root.querySelector<HTMLDialogElement>('#taste-dialog')!.showModal();
      } else if (button.id === 'brand-home') {
        this.returnToStartBar();
      } else if (button.id === 'zoom-toggle') {
        const closeUp = this.renderer?.toggleCloseUpZoom() ?? false;
        button.classList.toggle('active', closeUp);
        button.setAttribute('aria-pressed', String(closeUp));
        const txt = this.root.querySelector('#zoom-txt');
        const icon = this.root.querySelector('#zoom-icon');
        if (txt) txt.textContent = closeUp ? this.t('全景') : this.t('特写');
        if (icon) icon.innerHTML = closeUp ? ICONS.zoomOut : ICONS.zoomIn;
      } else if (button.id === 'music-toggle') {
        const on = this.sound.toggleMusic();
        button.classList.toggle('active', on);
        button.setAttribute('aria-pressed', String(on));
        this.toast(on ? this.t('蓝调背景音乐已开启') : this.t('蓝调背景音乐已暂停'));
      } else if (button.id === 'sound-toggle') {
        const on = this.sound.toggle();
        button.classList.toggle('active', on);
        button.setAttribute('aria-pressed', String(on));
        const icon = this.root.querySelector('#sound-icon');
        if (icon) icon.innerHTML = on ? ICONS.soundOn : ICONS.soundOff;
      } else if (button.id === 'import-button' || button.id === 'start-import-btn') {
        this.openImportDialog();
      } else if (button.id === 'confirm-import') {
        this.handleImportSubmit();
      } else if (button.id === 'start-enter-btn' || button.id === 'shared-fresh-btn' || button.id === 'delivery-new-btn') {
        this.beginFreshSession();
      } else if (button.id === 'shared-poster-btn') {
        void this.startGrandReveal(true);
      } else if (button.id === 'reveal-shoot-btn') {
        if (!button.disabled) {
          button.disabled = true;
          void this.shootCustomPhotoAndOpenDelivery().catch(() => {
            this.renderer?.setPosterOpen(false);
            this.toast(this.t('拍摄未完成，请再试一次'));
          }).finally(() => { button.disabled = false; });
        }
      } else if (button.id === 'reveal-open-delivery-btn') {
        this.finishRevealToDelivery();
      } else if (button.id === 'reveal-rotate-toggle') {
        const isPressed = button.getAttribute('aria-pressed') === 'true';
        this.setRevealRotateState(!isPressed);
      } else if (button.id === 'delivery-reshoot-btn') {
        this.openPhotoStudioMode(false);
      } else if (button.id === 'delivery-collapse-btn') {
        this.openPhotoStudioMode(true);
      } else if (button.id === 'shared-remix-btn' || button.id === 'delivery-tweak-btn') {
        this.renderer?.setRevealMode(false);
        this.renderer?.setDrinkVisible(true, false);
        this.engine.setCraftStep('pour');
        this.goToView('studio');
      } else if (button.dataset.stepNav) {
        const step = button.dataset.stepNav as CraftStep;
        if (step === 'garnish' && !this.engine.getTotalVolume() && !this.engine.getShakerVolume()) {
          this.toast(this.t('请先倒入至少一种酒液原料'));
          this.engine.setCraftStep('pour');
          return;
        }
        this.engine.setCraftStep(step);
      } else if (button.id === 'step-prev-btn') {
        this.moveCraftStep(-1);
      } else if (button.id === 'step-next-btn') {
        this.handleNextStepOrReveal();
      } else if (button.dataset.glass) {
        if (button.classList.contains('active')) return;
        this.engine.setGlassType(button.dataset.glass);
        this.sound.playGlassSlide();
      } else if (button.dataset.pattern) {
        if (button.classList.contains('active')) return;
        this.engine.setGlassPattern(button.dataset.pattern as GlassPattern);
        this.sound.playIceClink();
      } else if (button.dataset.ice) {
        if (!button.classList.contains('active')) this.engine.setIceType(button.dataset.ice);
      } else if (button.id === 'fan-temper-btn') {
        const level = this.engine.temperIce(0.34);
        this.sound.playFanWhoosh();
        if (level >= 1) this.toast(this.t('醒冰完成，杯壁凝起薄霜'));
      } else if (button.dataset.vesselMode) {
        const mode = button.dataset.vesselMode as 'glass' | 'shaker';
        this.engine.setVesselMode(mode);
        this.sound.playGlassSlide();
      } else if (button.id === 'shaker-ice-toggle') {
        const on = this.engine.toggleShakerIce();
        if (on) this.sound.playIceDrop(3);
      } else if (button.id === 'gyro-toggle-btn') {
        void this.toggleGyroscope();
      } else if (button.id === 'quick-stir-btn') {
        if (!this.engine.getTotalVolume()) {
          this.toast(this.t('请先倒入酒液再搅拌'));
        } else {
          this.engine.stirGlass();
          this.sound.playStir();
          this.toast(this.t('吧勺已将当前酒液顺滑调匀，可继续叠加分层'));
        }
      } else if (button.dataset.stepMl) {
        this.engine.setPourStepMl(Number(button.dataset.stepMl));
      } else if (button.dataset.category) {
        this.engine.setActiveCategory(button.dataset.category);
      } else if (button.dataset.ingredient) {
        const result = this.engine.addPour(button.dataset.ingredient);
        if (!result.ok) {
          this.toast(this.t('杯内容量已达上限 300 ml'));
        } else if (result.carbonatedShakerWarning) {
          this.toast(this.t('气泡饮品进雪克壶易喷气消泡，建议先摇基酒再吧勺引流加气泡'));
        }
      } else if (button.id === 'hud-undo-btn') {
        const undone = this.engine.undoLastAction();
        if (undone) this.toast(`${this.t('已撤销')} ${this.t(undone.label)}`);
      } else if (button.dataset.garnish) {
        this.engine.toggleGarnish(button.dataset.garnish);
        this.sound.playGarnish();
        if (!button.dataset.garnish.startsWith('rim-') && this.engine.getSnapshot().garnishes.has(button.dataset.garnish as GarnishKind)) {
          this.toast(this.t('拖动杯上的装饰调整位置，拖动杯身旋转'));
        }
      } else if (button.dataset.posterTheme) {
        const theme = button.dataset.posterTheme as PosterTheme;
        if (theme !== this.posterTheme) {
          this.posterTheme = theme;
          void this.refreshPosterImage();
        }
      } else if (button.id === 'show-qr' && this.lastAnalysis) {
        const {shareCode,title} = this.lastAnalysis;
        void import('../poster/recipeQR').then(({drawRecipeQR})=>{
          const art = drawRecipeQR(buildShareUrl(shareCode),720);
          if(!art) return this.toast(this.t('配方过长，请复制链接分享'));
          this.root.querySelector('#qr-art')!.replaceChildren(art);
          this.root.querySelector('#qr-caption')!.textContent = title;
          this.root.querySelector<HTMLDialogElement>('#qr-dialog')!.showModal();
        }).catch(()=>this.toast(this.t('复刻码未能加载，请复制链接分享')));
      } else if (button.id === 'download-poster-btn') {
        if (this.lastPoster) {
          if (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse), (max-width: 720px)').matches) {
            openSaveSheet(this.root, this.lastPoster, this.locale);
          } else {
            PosterGenerator.downloadDataUrl(this.lastPoster.dataUrl, this.lastPoster.filename);
            this.toast(this.t('已请求下载 PNG，可在浏览器下载记录中查看'));
          }
        }
      } else if (button.id === 'native-share-btn') {
        void this.handleNativeShare();
      }
    });

    this.root.addEventListener('input', (event) => {
      const target = event.target as HTMLElement;
      if (target.id === 'creator-name-input' || target.id === 'custom-title-input') {
        const creator = (this.root.querySelector('#creator-name-input') as HTMLInputElement | null)?.value ?? '';
        const customTitle = (this.root.querySelector('#custom-title-input') as HTMLInputElement | null)?.value ?? '';
        this.engine.setCreatorMeta(creator, customTitle);
      }
    });
  }

  private setRevealRotateState(rotating: boolean): void {
    this.renderer?.setAutoRotate(rotating);
    const btn = this.root.querySelector<HTMLButtonElement>('#reveal-rotate-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', String(rotating));
      btn.classList.toggle('active', rotating);
      btn.textContent = rotating ? this.t('暂停旋转') : this.t('继续旋转');
    }
  }

  private beginFreshSession(): void {
    this.sound.unlockAudio();
    this.stopGyroscope();
    this.shakeProgress = 0;
    this.isSharedArrival = false;
    this.renderer?.setRevealMode(false);
    this.engine.reset(false);
    syncRecipeToUrl(this.engine);
    this.engine.setGlassType('rocks');
    this.engine.setGlassPattern(DEFAULT_GLASS_PATTERN);
    this.engine.setIceType('none');
    this.renderer?.setDrinkVisible(true, true);
    this.sound.playGlassSlide();
    this.goToView('studio');
  }

  private returnToStartBar(): void {
    this.stopGyroscope();
    this.renderer?.setRevealMode(false);
    if (!this.isSharedArrival) {
      this.renderer?.setDrinkVisible(false, false);
    }
    this.goToView('start');
  }

  private startHoldShake(): void {
    if (this.engine.getShakerVolume() <= 0) {
      this.toast(this.t('请先往雪克壶中加入原料'));
      return;
    }
    if (this.shakeHolding) return;
    this.shakeHolding = true;
    this.renderer?.setShakingActive(true, 1.15);
    this.sound.playShakeTick();
    if ('vibrate' in navigator) {
      try { navigator.vibrate?.(18); } catch { /* ignore */ }
    }

    window.clearInterval(this.shakeTickTimer);
    this.shakeTickTimer = window.setInterval(() => {
      if (!this.shakeHolding) return;
      this.advanceShakeProgress(9);
      this.sound.playShakeTick();
      if ('vibrate' in navigator) {
        try { navigator.vibrate?.(12); } catch { /* ignore */ }
      }
    }, 115);
  }

  private stopHoldShake(): void {
    if (!this.shakeHolding) return;
    this.shakeHolding = false;
    const label = this.root.querySelector('#shake-hold-label');
    if (label && this.shakeProgress>0) label.textContent = this.t('继续长按 · ')+this.shakeProgress+'%';
    window.clearInterval(this.shakeTickTimer);
    this.renderer?.setShakingActive(false);
  }

  private async toggleGyroscope(): Promise<void> {
    if (this.gyroEnabled) {
      this.stopGyroscope();
      this.toast(this.t('已关闭陀螺仪摇晃'));
      this.update(this.engine.getSnapshot());
      return;
    }

    const DM = window.DeviceMotionEvent as (typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    }) | undefined;

    if (!DM) {
      this.toast(this.t('当前设备不支持陀螺仪，请使用长按摇晃'));
      return;
    }

    if (typeof DM.requestPermission === 'function') {
      try {
        const res = await DM.requestPermission();
        if (res !== 'granted') {
          this.toast(this.t('未授权运动传感器，可继续长按摇晃'));
          return;
        }
      } catch {
        this.toast(this.t('传感器授权失败，请使用长按摇晃'));
        return;
      }
    }

    this.gyroEnabled = true;
    window.addEventListener('devicemotion', this.boundMotionHandler);
    this.toast(this.t('晃动手机即可摇晃雪克壶'));
    this.update(this.engine.getSnapshot());
  }

  private stopGyroscope(): void {
    if (!this.gyroEnabled) return;
    this.gyroEnabled = false;
    window.removeEventListener('devicemotion', this.boundMotionHandler);
    this.renderer?.setShakingActive(false);
  }

  private onDeviceMotion(event: DeviceMotionEvent): void {
    if (this.view !== 'studio' || this.engine.getSnapshot().vesselMode !== 'shaker') return;
    if (this.engine.getShakerVolume() <= 0) return;

    const acc = event.accelerationIncludingGravity ?? event.acceleration;
    if (!acc) return;
    const mag = Math.sqrt((acc.x ?? 0) ** 2 + (acc.y ?? 0) ** 2 + (acc.z ?? 0) ** 2);
    const delta = Math.abs(mag - 9.8);
    if (delta > 3.6) {
      const now = performance.now();
      this.renderer?.setShakingActive(true, Math.min(2, delta / 5));
      if (now - this.lastGyroTick > 110) {
        this.lastGyroTick = now;
        this.sound.playShakeTick();
        this.advanceShakeProgress(Math.min(18, Math.round(delta * 2.2)));
      }
    } else if (!this.shakeHolding) {
      this.renderer?.setShakingActive(false);
    }
  }

  private advanceShakeProgress(delta: number): void {
    this.shakeProgress = Math.min(100, this.shakeProgress + delta);
    const fill = this.root.querySelector<HTMLElement>('#shake-progress-fill');
    const label = this.root.querySelector<HTMLElement>('#shake-hold-label');
    if (fill) fill.style.transform = `scaleX(${this.shakeProgress / 100})`;
    if (label) label.textContent = this.shakeProgress >= 100 ? this.t('摇和完成 · 滤冰回杯') : `${this.t('持续摇晃中')} ${this.shakeProgress}%`;

    if (this.shakeProgress >= 100) {
      this.stopHoldShake();
      this.stopGyroscope();
      this.shakeProgress = 0;
      this.engine.pourShakerIntoGlass(true);
      this.toast(this.t('摇和起泡完成，已滤冰倒入杯中'));
    }
  }

  private moveCraftStep(delta: number): void {
    const current = this.engine.getSnapshot().craftStep;
    const idx = CRAFT_STEPS.findIndex((s) => s.id === current);
    const nextIdx = idx + delta;
    if (nextIdx < 0) {
      this.returnToStartBar();
      return;
    }
    if (nextIdx < CRAFT_STEPS.length) {
      this.engine.setCraftStep(CRAFT_STEPS[nextIdx].id);
    }
  }

  private handleNextStepOrReveal(): void {
    const snap = this.engine.getSnapshot();
    if (snap.craftStep === 'glass') {
      this.engine.setCraftStep('ice');
    } else if (snap.craftStep === 'ice') {
      this.engine.setCraftStep('pour');
    } else if (snap.craftStep === 'pour') {
      if (snap.vesselMode === 'shaker' && snap.shakerVol > 0) {
        this.engine.pourShakerIntoGlass(true);
      } else if (!snap.totalVol) {
        this.toast(this.t('请先倒入至少一种酒液或原料'));
        return;
      }
      this.engine.setCraftStep('garnish');
    } else {
      void this.startGrandReveal(false);
    }
  }

  private async startGrandReveal(skipDelay: boolean): Promise<void> {
    if (!skipDelay && this.renderer) this.engine.setServingView(this.renderer.getServingView());
    const analysis = this.engine.analyze(this.locale);
    if (!analysis) {
      this.toast(this.t('杯内暂无酒液，请先注入原料'));
      return;
    }
    this.stopGyroscope();
    this.lastAnalysis = analysis;
    syncRecipeToUrl(this.engine);

    this.clearPosterCache();
    this.lastSnapshot = this.renderer?.captureStudioSnapshot(900, 1600) ?? '';
    this.lastDecodedSnapshot = await PosterGenerator.decodeImage(this.lastSnapshot);
    this.renderDeliveryMeta(analysis);
    const posterPromise = this.refreshPosterImage();

    if (skipDelay) {
      await posterPromise;
      this.goToView('delivery');
      return;
    }

    this.populateRevealMeta(analysis, this.t('拖动构图 · 缩放取景'));
    this.renderer?.setDrinkVisible(true, false);
    const rotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer?.setRevealMode(true, rotate);
    this.setRevealRotateState(rotate);
    this.sound.playGrandReveal();
    this.goToView('reveal');

  }

  /**
   * Visitor shoots their exact current 3D camera angle & glass rotation as the hero poster photo!
   */
  private async shootCustomPhotoAndOpenDelivery(): Promise<void> {
    if (!this.lastAnalysis || !this.renderer) return;

    // Tactile rangefinder shutter sound + brief crisp white flash
    this.setRevealRotateState(false);
    this.renderer.setPosterOpen(true);
    this.sound.playCameraShutter();
    const flash = this.root.querySelector<HTMLElement>('#camera-flash');
    if (flash) {
      flash.classList.remove('active');
      void flash.offsetWidth;
      flash.classList.add('active');
    }

    // Capture EXACT live camera perspective & glass rotation in full 9:16 cinema ratio
    this.engine.setServingView(this.renderer.getServingView());
    this.lastAnalysis = this.engine.analyze(this.locale)!;
    this.renderDeliveryMeta(this.lastAnalysis);
    this.lastSnapshot = this.renderer.captureLiveSnapshot(900, 1600);
    this.clearPosterCache();
    this.lastDecodedSnapshot = await PosterGenerator.decodeImage(this.lastSnapshot);
    await this.refreshPosterImage();

    this.goToView('delivery');
    this.toast(this.t('已采用你拍摄的视角生成画报'));
  }

  private openPhotoStudioMode(autoRotate: boolean): void {
    if (this.lastAnalysis) {
      this.populateRevealMeta(
        this.lastAnalysis,
        autoRotate ? this.t('自动赏杯中 · 拖动可调整构图并拍摄') : this.t('自由取景模式 · 调好角度后点击拍下此刻')
      );
    }
    this.renderer?.setDrinkVisible(true, false);
    this.renderer?.setRevealMode(true, autoRotate);
    this.setRevealRotateState(autoRotate);
    this.goToView('reveal');
  }

  private populateRevealMeta(analysis: AnalysisResult, vfHint: string): void {
    this.root.querySelector('#reveal-title')!.textContent = analysis.title;
    this.root.querySelector('#reveal-subtitle')!.textContent = analysis.matchSubtitle;
    const status = this.root.querySelector('#vf-status-pill');
    if (status) status.textContent = vfHint;
  }

  private finishRevealToDelivery(): void {
    this.goToView('delivery');
  }

  private clearPosterCache(): void {
    this.lastPoster = undefined;
    this.posterCache.forEach((cached) => PosterGenerator.revoke(cached));
    this.posterCache.clear();
    this.posterInflight.clear();
  }

  private setupProfileCardTilt(): void {
    if (matchMedia('(pointer: coarse), (prefers-reduced-motion: reduce)').matches) return;
    const wrapper = this.root.querySelector<HTMLElement>('#pc-card-wrapper');
    const card = this.root.querySelector<HTMLElement>('#pc-card');
    if (!wrapper || !card) return;

    let curX = 50;
    let curY = 50;
    let targetX = 50;
    let targetY = 50;
    let hovering = false;

    const applyVars = () => {
      const dx = curX - 50;
      const dy = curY - 50;
      const maxAngle = hovering ? 12 : 4.2;
      const rotY = (dx / 50) * maxAngle;
      const rotX = -(dy / 50) * maxAngle;
      const distFromCenter = Math.min(1, Math.hypot(dx, dy) / 50);

      wrapper.style.setProperty('--pointer-x', `${curX.toFixed(2)}%`);
      wrapper.style.setProperty('--pointer-y', `${curY.toFixed(2)}%`);
      wrapper.style.setProperty('--background-x', `${(28 + curX * 0.44).toFixed(2)}%`);
      wrapper.style.setProperty('--background-y', `${(28 + curY * 0.44).toFixed(2)}%`);
      wrapper.style.setProperty('--pointer-from-center', distFromCenter.toFixed(3));
      wrapper.style.setProperty('--rotate-x', `${rotX.toFixed(2)}deg`);
      wrapper.style.setProperty('--rotate-y', `${rotY.toFixed(2)}deg`);
    };

    // Living ambient breathing loop while Delivery is open — makes the holographic collectible feel tactile immediately!
    const tick = (now: number) => {
      if (this.view === 'delivery') {
        if (!hovering) {
          const t = now * 0.00085;
          targetX = 50 + Math.sin(t) * 32;
          targetY = 50 + Math.cos(t * 0.72) * 24;
        }
        curX += (targetX - curX) * (hovering ? 0.16 : 0.045);
        curY += (targetY - curY) * (hovering ? 0.16 : 0.045);
        applyVars();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const updateFromPointer = (clientX: number, clientY: number) => {
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetX = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      targetY = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    };

    card.addEventListener('pointerenter', (e) => {
      hovering = true;
      wrapper.classList.add('pc-active');
      updateFromPointer(e.clientX, e.clientY);
    });
    card.addEventListener('pointermove', (e) => {
      hovering = true;
      wrapper.classList.add('pc-active');
      updateFromPointer(e.clientX, e.clientY);
    });
    const resetTilt = () => {
      hovering = false;
      wrapper.classList.remove('pc-active');
    };
    card.addEventListener('pointerleave', resetTilt);
    card.addEventListener('pointercancel', resetTilt);
  }

  private renderDeliveryMeta(analysis: AnalysisResult): void {
    const shareUrl = buildShareUrl(analysis.shareCode);
    this.root.querySelector('#delivery-heading')!.textContent = analysis.title;
    this.root.querySelector('#share-url-text')!.textContent = shareUrl;
    this.root.querySelector('#share-code-text')!.textContent = analysis.shareCode;

    const wrapper = this.root.querySelector<HTMLElement>('#pc-card-wrapper');
    if (wrapper) {
      wrapper.style.setProperty('--card-glow-color', analysis.dominantColor);
    }
  }

  private async refreshPosterImage(): Promise<void> {
    if (!this.lastAnalysis || !this.lastSnapshot) return;
    const requestedTheme = this.posterTheme;
    const actions = this.root.querySelectorAll<HTMLButtonElement>('#download-poster-btn,#native-share-btn');
    actions.forEach(button => button.disabled = true);
    this.lastPoster = undefined;
    this.root.querySelectorAll<HTMLButtonElement>('[data-poster-theme]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.posterTheme === requestedTheme);
    });

    const img = this.root.querySelector<HTMLImageElement>('#final-poster-image');
    const cached = this.posterCache.get(requestedTheme);
    if (cached) {
      this.lastPoster = cached;
      actions.forEach(button => button.disabled = false);
      if (img) {
        img.src = cached.dataUrl;
        img.classList.add('loaded');
        img.alt = `${this.lastAnalysis.title} ${this.t('成品高清画报')}`;
      }
      return;
    }

    const getOrRenderTheme = (theme: PosterTheme): Promise<PosterOutput> => {
      const hit = this.posterCache.get(theme);
      if (hit) return Promise.resolve(hit);
      const pending = this.posterInflight.get(theme);
      if (pending) return pending;

      const analysisRef = this.lastAnalysis!;
      const snapshotRef = this.lastSnapshot!;
      const decodedRef = this.lastDecodedSnapshot;
      const shareUrl = buildShareUrl(analysisRef.shareCode);
      const task = PosterGenerator.generate(analysisRef, snapshotRef, theme, shareUrl, decodedRef).then((result) => {
        if (this.posterInflight.get(theme) === task) this.posterInflight.delete(theme);
        if (this.lastAnalysis === analysisRef && this.lastSnapshot === snapshotRef) {
          this.posterCache.set(theme, result);
        } else {
          PosterGenerator.revoke(result);
        }
        return result;
      });
      this.posterInflight.set(theme, task);
      return task;
    };

    img?.classList.remove('loaded');
    let poster: PosterOutput;
    try {
      poster = await getOrRenderTheme(requestedTheme);
    } catch {
      this.posterInflight.delete(requestedTheme);
      this.toast(this.t('画报生成失败，请切换样式或重新拍摄'));
      return;
    }
    if (this.posterCache.get(requestedTheme) !== poster) return;

    if (this.posterTheme === requestedTheme) {
      this.lastPoster = poster;
      actions.forEach(button => button.disabled = false);
      if (img) {
        img.onload = () => img.classList.add('loaded');
        img.src = poster.dataUrl;
        if (img.complete) img.classList.add('loaded');
        img.alt = `${this.lastAnalysis.title} ${this.t('成品高清画报')}`;
      }
    }

  }

  private async handleNativeShare(): Promise<void> {
    if (!this.lastAnalysis || !this.lastPoster) return;
    const shareUrl = buildShareUrl(this.lastAnalysis.shareCode);
    const shareText = this.t('我在 Mixology Bar 调了一杯{0}（{1}），点开链接上吧台试喝或复刻：',
      this.lastAnalysis.title, this.lastAnalysis.matchSubtitle);
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };

    try {
      if (nav.share) {
        const files = this.lastPoster.blob
          ? [new File([this.lastPoster.blob], this.lastPoster.filename, { type: 'image/png' })]
          : [];
        if (files.length && nav.canShare?.({ files })) {
          await nav.share({ title: `Mixology Bar · ${this.lastAnalysis.title}`, text: `${shareText} ${shareUrl}`, files });
          return;
        }
        await nav.share({ title: `Mixology Bar · ${this.lastAnalysis.title}`, text: shareText, url: shareUrl });
        return;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }

    const fullCopy = `${shareText}\n${shareUrl}`;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(fullCopy);
      else legacyCopy(fullCopy);
      this.toast(this.t('已复制分享文案与直达链接'));
    } catch {
      this.toast(this.t('可长按图片存图，或点击下方按钮复制链接'));
    }
  }

  private openImportDialog(): void {
    const dialog = this.root.querySelector<HTMLDialogElement>('#import-dialog');
    const input = this.root.querySelector<HTMLTextAreaElement>('#import-input');
    if (!dialog || !input) return;
    input.value = '';
    dialog.showModal();
  }

  private handleImportSubmit(): void {
    const dialog = this.root.querySelector<HTMLDialogElement>('#import-dialog');
    const input = this.root.querySelector<HTMLTextAreaElement>('#import-input');
    if (!dialog || !input) return;
    const rawValue = input.value.trim();
    if (!rawValue) {
      this.toast(this.t('请先粘贴酒谱码或分享链接'));
      return;
    }
    let candidate = rawValue;
    try {
      if (rawValue.includes('#r=')) candidate = extractRecipeCodeFromUrl(rawValue) ?? '';
      else if (rawValue.includes('recipe=')) {
        const match = rawValue.match(/recipe=([^&\s]+)/);
        if (match?.[1]) candidate = decodeURIComponent(match[1]);
      }
    } catch { /* ignore */ }

    if (this.openSharedRecipe(candidate)) dialog.close();
    else this.toast(this.t('酒谱码无效，请确认粘贴完整'));
  }

  private openSharedRecipe(code: string) {
    if (!this.engine.importRecipeCode(code)) return false;
    this.isSharedArrival = true;
    syncRecipeToUrl(this.engine);
    this.renderer?.setSharedPreview(true);
    this.renderer?.setDrinkVisible(true, false);
    this.renderer?.resetCamera(true);
    this.goToView('start');
    this.toast(this.t('已按原配方还原好友特调'));
    return true;
  }

  private goToView(nextView: AppView): void {
    if (this.view === nextView) return;
    const focusId = nextView === 'start'
      ? (this.isSharedArrival ? 'shared-title' : 'start-heading')
      : nextView === 'studio'
        ? 'dock-title'
        : nextView === 'reveal'
          ? 'reveal-title'
          : 'delivery-heading';

    const updateDom = () => this.applyView(nextView);
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready?: Promise<void>; finished: Promise<void> };
    };

    if (typeof doc.startViewTransition === 'function' && nextView === 'start' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const t = doc.startViewTransition(updateDom);
      t.ready?.catch(() => undefined);
      t.finished.catch(() => undefined).finally(() => {
        (this.root.querySelector(`#${focusId}`) as HTMLElement | null)?.focus({ preventScroll: true });
      });
    } else {
      updateDom();
      (this.root.querySelector(`#${focusId}`) as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }

  private applyView(nextView: AppView): void {
    if (nextView!=='studio') this.stopHoldShake();
    this.view = nextView;
    this.renderer?.setSharedPreview(nextView==='start' && this.isSharedArrival);
    this.renderer?.setPosterOpen(nextView === 'delivery');
    this.root.dataset.view = nextView;
    this.root.querySelector<HTMLElement>('.topbar')!.inert = nextView === 'delivery' || nextView === 'reveal';

    const stepDots = this.root.querySelector<HTMLElement>('#step-dots')!;
    const hudPill = this.root.querySelector<HTMLElement>('#studio-hud-pill')!;
    const zoomBtn = this.root.querySelector<HTMLElement>('#zoom-toggle')!;

    stepDots.hidden = nextView !== 'studio';
    hudPill.hidden = nextView !== 'studio';
    zoomBtn.hidden = nextView !== 'studio';

    if (nextView === 'start') {
      this.renderer?.setDrinkVisible(this.isSharedArrival, false);
      this.renderer?.resetCamera();
    } else if (nextView === 'studio') {
      const close = this.renderer?.isCloseUpZoom ?? false;
      zoomBtn.classList.toggle('active',close);
      zoomBtn.setAttribute('aria-pressed',String(close));
      this.root.querySelector('#zoom-txt')!.textContent = close ? this.t('全景') : this.t('特写');
      this.root.querySelector('#zoom-icon')!.innerHTML = close ? ICONS.zoomOut : ICONS.zoomIn;
    }

    this.update(this.engine.getSnapshot());
  }

  private onEngineEvent(event: string, snapshot: EngineSnapshot, payload?: Record<string, unknown>): void {
    if (event === 'RESET' || event === 'POUR_UNDONE' || event === 'PRESET_APPLIED') {
      this.sound.stopPour();
      this.renderer?.cancelPourEffects(snapshot.vesselMode);
    }
    if (snapshot.vesselMode!=='shaker' || !snapshot.shakerVol) {
      this.stopHoldShake();
      if(snapshot.vesselMode!=='shaker') this.stopGyroscope();
      this.shakeProgress = 0;
    }
    if (event === 'POUR_ADDED' && payload?.ingredient) {
      const ing = payload.ingredient as { color: string; sparkle: boolean };
      const ml = (payload.ml as number) ?? 30;
      const target = (payload.target as 'glass' | 'shaker') ?? 'glass';
      this.renderer?.triggerPourEffect(ing.color, ml, target, ing.sparkle);
    }
    if (event === 'ICE_TEMPERED') this.renderer?.triggerFanTemper();
    if (event === 'VESSEL_MODE_CHANGED') {
      this.shakeProgress = 0;
      this.renderer?.setVesselMode(snapshot.vesselMode);
    }
    if (event === 'SHAKER_POURED_BACK') {
      const color = (payload?.color as string) ?? '#d4b886';
      if (payload?.triggerAnim) {
        const batch = snapshot.actions.at(-1);
        if (batch?.type === 'shaker-pour') this.renderer?.triggerShakerPourBack(color, batch.pours.reduce((v,p) => v+p.ml,0));
        if (payload?.hasEgg) {
          this.toast(payload.dryShake ? this.t('无冰干摇激发蛋白绵密云顶泡沫') : this.t('蛋清摇和充分起泡，丝绒奶盖已成型'));
        } else if (payload?.hasEspresso) {
          this.toast(this.t('浓缩咖啡油脂乳化，绵密焦糖 Crema 已成型'));
        } else if (payload?.hasPineapple) {
          this.toast(this.t('菠萝汁充气摇和，绵密热带泡沫已入杯'));
        } else if (payload?.hasCarbonated) {
          this.toast(this.t('气泡摇晃释放气体并轻度消泡，已滤冰入杯'));
        }
      } else {
        this.renderer?.setVesselMode('glass');
      }
    }
    if ((event === 'MIX_MODE_CHANGED' || event === 'TECHNIQUE_PERFORMED') && payload?.triggerAnim) {
      if (payload.mode === 'stir' || payload.mode === 'shake') {
        this.renderer?.triggerMixAnimation(payload.mode);
      }
    }
    if (event === 'PRESET_APPLIED') {
      this.renderer?.setRevealMode(false);
    }

    if (event === 'PRESET_APPLIED') this.renderer?.presentServing(snapshot);
    else this.renderer?.syncFromSnapshot(snapshot);
    this.update(snapshot);
    if (this.view !== 'start' || this.isSharedArrival) {
      syncRecipeToUrl(this.engine);
    }
  }

  private update(snapshot: EngineSnapshot): void {
    const normalStart = this.root.querySelector<HTMLElement>('#normal-start-card')!;
    const sharedStart = this.root.querySelector<HTMLElement>('#shared-start-card')!;
    const analysis = snapshot.totalVol > 0 && !snapshot.shakerVol ? this.engine.analyze(this.locale) : null;
    const chart = flavorChart(snapshot, this.locale);
    if (snapshot.totalVol || snapshot.shakerVol) {
      const parts = new Map<string, number>();
      for (const part of [...snapshot.items, ...snapshot.shakerItems]) {
        parts.set(part.id, (parts.get(part.id) ?? 0) + part.ml);
      }
      const list = [...parts].map(([id, ml]) => {
        const item = this.registry.getIngredient(id)!;
        return `<li>${escapeHtml(this.t(item.name))} <b>${item.measure === 'dash' ? drops(this.locale, ml) : ml + ' ml'}</b></li>`;
      }).join('');
      this.root.querySelector('#taste-body')!.innerHTML = `
        <strong>${escapeHtml(analysis?.title ?? this.t('调制中'))} · ${snapshot.abv.toFixed(1)}% ABV</strong>
        ${chart}<p>${escapeHtml(analysis?.matchSubtitle ?? this.t('含雪克壶内的原料'))}</p>
        ${analysis ? `<p class="bartender-note">${escapeHtml(analysis.humanNote)}</p>` : ''}
        ${analysis?.similarityPct != null ? `<small>${this.t('复刻度依据本店酒谱的用量、手法、杯型、用冰和装饰计算。')}</small>` : ''}
        <p>${escapeHtml(analysis?.commentary ?? this.t('滤冰回杯后查看调酒师点评。'))}</p>
        <ul>${list}</ul>`;
    }
    if (this.isSharedArrival && snapshot.totalVol > 0) {
      if (analysis) {
        normalStart.hidden = true;
        sharedStart.hidden = false;
        this.root.querySelector('#shared-title')!.textContent = analysis.title;
        this.root.querySelector('#shared-pills')!.innerHTML = [
          analysis.abv,
          `${Math.round(analysis.totalVol)} ml`,
          analysis.glassName,
          analysis.mixModeName
        ].map((item) => `<span class="caption-4">${escapeHtml(item)}</span>`).join('');
        this.root.querySelector('#shared-chart')!.innerHTML = chart;
        this.root.querySelector('#shared-quote')!.textContent = analysis.matchSubtitle + '　' + analysis.humanNote;
      }
    } else {
      normalStart.hidden = false;
      sharedStart.hidden = true;
    }

    const combinedVol = Math.round(snapshot.totalVol + snapshot.shakerVol);
    const hudPill = this.root.querySelector<HTMLElement>('#studio-hud-pill')!;
    hudPill.hidden = this.view !== 'studio' || combinedVol <= 0;
    this.root.querySelector('#hud-vol')!.textContent = String(combinedVol);
    this.root.querySelector('#hud-abv')!.textContent = snapshot.abv.toFixed(1);
    this.root.querySelector('#hud-match')!.textContent = snapshot.vesselMode === 'shaker'
      ? `${this.t('雪克壶')} ${Math.round(snapshot.shakerVol)} ml`
      : `${analysis?.similarityPct != null ? this.t(snapshot.liveMatchName) + ' ' + analysis.similarityPct + '%' : this.t(snapshot.liveMatchName)} ›`;
    const undoBtn = this.root.querySelector<HTMLElement>('#hud-undo-btn')!;
    undoBtn.hidden = !snapshot.canUndo;

    const activeIdx = CRAFT_STEPS.findIndex((s) => s.id === snapshot.craftStep);
    this.root.querySelector('#step-dots')!.innerHTML = CRAFT_STEPS.map((s, idx) => `
      <button class="step-dot caption-4 ${s.id === snapshot.craftStep ? 'active' : ''} ${idx < activeIdx ? 'done' : ''}" data-step-nav="${s.id}" type="button" ${s.id === snapshot.craftStep ? 'aria-current="step"' : ''}>
        ${this.t(s.short)}
      </button>
    `).join('');

    if (this.view === 'studio') {
      const strips = [...this.root.querySelectorAll<HTMLElement>('.cat-strip, .h-strip')];
      const offsets = strips.map(strip => strip.scrollLeft);
      const dock = this.root.querySelector<HTMLElement>('#dock-body')!;
      const sameStep = dock.dataset.step === snapshot.craftStep;
      const sameCategory = dock.dataset.category === snapshot.activeCategory;
      dock.dataset.step = snapshot.craftStep;
      dock.dataset.category = snapshot.activeCategory;
      this.renderStudioDock(snapshot);
      if (sameStep) this.root.querySelectorAll<HTMLElement>('.cat-strip, .h-strip').forEach((strip, i) => {
        if (sameCategory || strip.matches('.cat-strip')) strip.scrollLeft = offsets[i] ?? 0;
      });
    }
  }

  private renderStudioDock(snapshot: EngineSnapshot): void {
    const meta = CRAFT_STEPS.find((s) => s.id === snapshot.craftStep) ?? CRAFT_STEPS[0];
    this.root.querySelector('#dock-title')!.textContent = this.t(meta.short);

    const body = this.root.querySelector('#dock-body')!;
    const prevBtn = this.root.querySelector<HTMLButtonElement>('#step-prev-btn')!;
    const nextBtn = this.root.querySelector<HTMLButtonElement>('#step-next-btn')!;

    if (snapshot.craftStep === 'glass') {
      prevBtn.innerHTML = `${ICONS.arrowLeft}<span>${this.t('首页')}</span>`;
      nextBtn.innerHTML = `<span>${this.t('下一步 · 选冰')}</span>${ICONS.arrowRight}`;
      nextBtn.disabled = false;

      body.innerHTML = `
        <div class="grid-3">
          ${this.registry.getAllGlassware().map((glass) => `
            <button
              class="visual-card ${glass.id === snapshot.glassType ? 'active' : ''}"
              data-glass="${glass.id}"
              type="button"
              style="background-image:${getGlassAsset(glass.id)}"
            >
              <strong class="title-5">${escapeHtml(this.t(glass.name))}</strong>
            </button>
          `).join('')}
        </div>
        <div class="h-strip pattern-options" aria-label="${this.t('杯壁纹样选择')}">
          ${this.registry.getAllGlassPatterns().map((pat) => `
            <button
              class="visual-card chip-wide ${pat.id === snapshot.glassPattern ? 'active' : ''}"
              data-pattern="${pat.id}" aria-pressed="${pat.id === snapshot.glassPattern}"
              type="button"
              style="background-image:${getPatternAsset(pat.id)}"
            >
              <strong class="title-5">${escapeHtml(this.t(pat.name))}</strong>
            </button>
          `).join('')}
        </div>
      `;
      return;
    }

    if (snapshot.craftStep === 'ice') {
      prevBtn.innerHTML = `${ICONS.arrowLeft}<span>${this.t('选杯')}</span>`;
      nextBtn.innerHTML = `<span>${this.t('下一步 · 调酒')}</span>${ICONS.arrowRight}`;
      nextBtn.disabled = false;
      const temperPct = Math.round(snapshot.iceTempered * 100);

      body.innerHTML = `
        <div class="h-strip" aria-label="${this.t('选择冰型')}">
          ${this.registry.getAllIceTypes().map((ice) => `
            <button
              class="visual-card chip-wide ${ice.id === snapshot.iceType ? 'active' : ''}"
              data-ice="${ice.id}"
              type="button"
              style="background-image:${getIceAsset(ice.id)}"
            >
              <strong class="title-5">${escapeHtml(this.t(ice.name))}</strong>
            </button>
          `).join('')}
        </div>
        ${snapshot.iceType !== 'none' ? `
          <div class="action-strip">
            <div class="action-strip-info">
              <strong class="title-5">${this.t('杯壁凝霜')} <span class="mono">${temperPct}%</span></strong>
              <div class="temper-bar"><i style="transform:scaleX(${snapshot.iceTempered})"></i></div>
            </div>
            <button id="fan-temper-btn" ${temperPct >= 100 ? 'disabled' : ''} class="mini-pill-btn caption-3 ${temperPct >= 100 ? 'active' : ''}" type="button">
              ${ICONS.fan}<span>${temperPct >= 100 ? this.t('已凝霜') : this.t('轻扇醒冰')}</span>
            </button>
          </div>
        ` : ''}
      `;
      return;
    }

    if (snapshot.craftStep === 'pour') {
      prevBtn.innerHTML = `${ICONS.arrowLeft}<span>${this.t('选冰')}</span>`;
      const hasAnyLiquid = snapshot.totalVol > 0 || snapshot.shakerVol > 0;
      nextBtn.innerHTML = snapshot.vesselMode === 'shaker' && snapshot.shakerVol > 0
        ? `<span>${this.t('滤冰入杯 · 去装饰')}</span>${ICONS.arrowRight}`
        : hasAnyLiquid
          ? `<span>${this.t('下一步 · 装饰')}</span>${ICONS.arrowRight}`
          : `<span>${this.t('请先倒入酒液')}</span>`;
      nextBtn.disabled = !hasAnyLiquid;

      const pouredMap = new Map<string, number>();
      const activePours = snapshot.vesselMode === 'shaker' ? snapshot.shakerPours : snapshot.pours;
      activePours.forEach((pour) => pouredMap.set(pour.id, (pouredMap.get(pour.id) ?? 0) + pour.ml));
      const categories = [...new Set([...this.registry.ingredients.values()].map((item) => item.category))];

      body.innerHTML = `
        <div class="toolbar-row">
          <div class="seg-switch" role="group" aria-label="${this.t('调配容器')}">
            <button data-vessel-mode="glass" class="caption-3 ${snapshot.vesselMode === 'glass' ? 'active' : ''}" type="button">${this.t('直调入杯')}</button>
            <button data-vessel-mode="shaker" class="caption-3 ${snapshot.vesselMode === 'shaker' ? 'active' : ''}" type="button">${this.t('雪克壶摇和')}</button>
          </div>
          <div class="seg-switch" role="group" aria-label="${this.t('量杯容积')}">
            ${[5, 15, 30, 45, 60].map((ml) => `<button data-step-ml="${ml}" class="caption-3 mono ${snapshot.pourStepMl === ml ? 'active' : ''}" type="button">${ml}ml</button>`).join('')}
          </div>
        </div>

        ${snapshot.vesselMode === 'shaker' ? `
          <div class="shake-hold-row">
            <button id="shaker-ice-toggle" class="mini-pill-btn caption-3 ${snapshot.shakerHasIce ? 'active' : ''}" type="button">
              ${ICONS.ice}<span>${snapshot.shakerHasIce ? this.t('已加冰') : this.t('加冰')}</span>
            </button>
            <button id="shake-hold-btn" class="shake-hold-btn caption-3" type="button">
              <i id="shake-progress-fill" class="fill" style="transform:scaleX(${this.shakeProgress / 100})"></i>
              <span id="shake-hold-label">${snapshot.shakerVol > 0 ? this.t('长按摇晃雪克壶') : this.t('先加入原料')}</span>
            </button>
            <button id="gyro-toggle-btn" class="mini-pill-btn caption-3 ${this.gyroEnabled ? 'active' : ''}" type="button" title="${this.t('启用手机晃动摇和')}">
              ${ICONS.gyro}<span>${this.gyroEnabled ? this.t('感应中') : this.t('陀螺仪')}</span>
            </button>
          </div>
        ` : snapshot.totalVol > 0 ? `
          <div class="toolbar-row toolbar-end">
            <button id="quick-stir-btn" class="mini-pill-btn caption-3 ${snapshot.canStir ? '' : 'active'}" type="button" title="${this.t('用吧勺将杯中现有酒液顺滑调匀')}">
              ${ICONS.stir}<span>${snapshot.canStir ? this.t('吧勺调和现有酒液') : this.t('已调匀 · 可继续注酒')}</span>
            </button>
          </div>
        ` : ''}

        <div class="cat-strip" role="tablist" aria-label="${this.t('原料分类')}">
          ${categories.map((cat) => `<button data-category="${cat}" class="caption-4 ${cat === snapshot.activeCategory ? 'active' : ''}" type="button">${this.t(CATEGORY_SHORT[cat])}</button>`).join('')}
        </div>

        <div class="h-strip" aria-label="${this.t('选择酒品原料')}">
          ${this.registry.getIngredientsByCategory(snapshot.activeCategory).map((item) => {
            const pouredMl = pouredMap.get(item.id) ?? 0;
            return `
              <button
                class="visual-card ing-card ${pouredMl > 0 ? 'active' : ''}"
                data-ingredient="${item.id}"
                type="button"
                style="background-image:${getIngredientAsset(item)}"
              >
                ${pouredMl > 0 ? `<span class="poured-tag caption-3 mono">+${item.measure === 'dash' ? drops(this.locale, pouredMl, true) : pouredMl + 'ml'}</span>` : ''}
                <span class="ing-abv caption-5 mono">${item.measure === 'dash' ? drops(this.locale, 1, true) : item.abv ? `${item.abv}%` : '0%'}</span>
                <strong class="title-5">${escapeHtml(shortName(this.t(item.name)))}</strong>
              </button>
            `;
          }).join('')}
        </div>
      `;
      return;
    }

    // Step 04: Garnish & Serve
    prevBtn.innerHTML = `${ICONS.arrowLeft}<span>${this.t('调酒')}</span>`;
    nextBtn.innerHTML = `${ICONS.camera}<span>${this.t('亮相拍摄')}</span>`;
    nextBtn.disabled = snapshot.totalVol <= 0;

    const activeInputId = document.activeElement?.id;
    if (activeInputId === 'creator-name-input' || activeInputId === 'custom-title-input') return;

    body.innerHTML = `
      <div class="h-strip" aria-label="${this.t('选择装饰与点缀')}">
        ${this.registry.getAllGarnishes().map((g) => `
          <button
            class="visual-card chip-wide ${snapshot.garnishes.has(g.id) ? 'active' : ''}"
            data-garnish="${g.id}" aria-pressed="${snapshot.garnishes.has(g.id)}"
            type="button"
            style="background-image:${getGarnishAsset(g.id)}"
          >
            <strong class="title-5">${escapeHtml(this.t(g.name))}</strong>
          </button>
        `).join('')}
      </div>
      <div class="inline-inputs">
        <input id="custom-title-input" class="caption-4" type="text" maxlength="16" placeholder="${this.t('酒名（选填）')}" value="${escapeHtml(snapshot.customTitle)}" />
        <input id="creator-name-input" class="caption-4" type="text" maxlength="14" placeholder="${this.t('署名（选填）')}" value="${escapeHtml(snapshot.creatorName)}" />
      </div>
    `;
  }

  private toast(message: string): void {
    const toast = this.root.querySelector('#toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 2200);
  }
}
