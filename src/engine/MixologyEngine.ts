import { translator, type Locale } from '../i18n';
import { encodeLayout, decodeLayout, movable, validPlacement } from './garnishLayout';
import { DEFAULT_GLASS_PATTERN } from '../registry/types';
import { assess } from './assessment';
import type {
  AnalysisResult,
  CraftStep,
  EngineEvent,
  EngineListener,
  EngineSnapshot,
  EngineState,
  FlavorVector,
  GarnishKind,
  GlassAction,
  GlassPattern,
  IngredientPourResult,
  MixMode,
  Pour,
  ServingView,
  UndoResult,
  VesselMode
} from '../registry/types';
import { MixologyRegistry } from '../registry/MixologyRegistry';

type EncodedAction =
  | ['p', string, number]
  | ['s']
  | ['k', [string, number][], 0 | 1];

interface EncodedRecipe {
  g?: string;
  gp?: GlassPattern | 'frosted-mist';
  i?: string;
  it?: number;
  m?: string;
  a?: string[];
  l?: string;
  v?: ServingView;
  p?: [string, number][];
  ac?: EncodedAction[];
  n?: string;
  t?: string;
}

function validView(value: unknown): value is ServingView {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isInteger)
    && Math.abs(value[0]) <= 3142 && value[1] >= 690 && value[1] <= 1697
    && value[2] >= 260 && value[2] <= 1280;
}

const MODES: MixMode[] = ['build', 'stir', 'shake'];
const STEPS: CraftStep[] = ['glass', 'ice', 'pour', 'garnish'];
const CATEGORIES = ['spirits', 'liqueurs', 'mixers', 'bitters', 'dairy', 'oddities'] as const;
const MODE_NAMES: Record<MixMode, string> = {
  build: '直调分层',
  stir: '吧勺搅拌',
  shake: '雪克摇和'
};

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8Binary(value: string): string {
  const escaped = encodeURIComponent(value);
  return escaped.replace(/%([0-9A-F]{2})|./g, (match, hex: string | undefined) => (
    hex ? String.fromCharCode(parseInt(hex, 16)) : match
  ));
}

function encodeBase64(value: string): string {
  const bytes = utf8Binary(value);
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes.charCodeAt(index);
    const b = index + 1 < bytes.length ? bytes.charCodeAt(index + 1) : 0;
    const c = index + 2 < bytes.length ? bytes.charCodeAt(index + 2) : 0;
    output += BASE64_ALPHABET[a >> 2];
    output += BASE64_ALPHABET[((a & 3) << 4) | (b >> 4)];
    output += index + 1 < bytes.length ? BASE64_ALPHABET[((b & 15) << 2) | (c >> 6)] : '=';
    output += index + 2 < bytes.length ? BASE64_ALPHABET[c & 63] : '=';
  }
  return output;
}

function decodeBase64(value: string): string {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, '');
  let binary = '';
  for (let index = 0; index < clean.length; index += 4) {
    const a = BASE64_ALPHABET.indexOf(clean[index]);
    const b = BASE64_ALPHABET.indexOf(clean[index + 1]);
    const c = BASE64_ALPHABET.indexOf(clean[index + 2]);
    const d = BASE64_ALPHABET.indexOf(clean[index + 3]);
    binary += String.fromCharCode((a << 2) | (b >> 4));
    if (clean[index + 2] !== '=') binary += String.fromCharCode(((b & 15) << 4) | (c >> 2));
    if (clean[index + 3] !== '=') binary += String.fromCharCode(((c & 3) << 6) | d);
  }
  let encoded = '';
  for (let index = 0; index < binary.length; index++) {
    encoded += `%${binary.charCodeAt(index).toString(16).padStart(2, '0')}`;
  }
  return decodeURIComponent(encoded);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const value = parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export class MixologyEngine {
  readonly maxVolumeMl = 300;
  private state: EngineState = {
    actions: [],
    pours: [],
    shakerPours: [],
    shakerHasIce: true,
    vesselMode: 'glass',
    glassType: 'rocks',
    glassPattern: DEFAULT_GLASS_PATTERN,
    mixMode: 'build',
    iceType: 'cubes',
    iceTempered: 0,
    garnishes: new Set(),
    garnishLayout: new Map(),
    pourStepMl: 30,
    activeCategory: 'spirits',
    craftStep: 'glass',
    techniqueDone: false,
    creatorName: '',
    customTitle: ''
  };
  private readonly listeners = new Set<EngineListener>();

  constructor(readonly registry: MixologyRegistry) {}

  private syncDerivedFromActions(): void {
    const flatPours: Pour[] = [];
    let hasShake = false;
    let hasStir = false;
    for (const act of this.state.actions) {
      if (act.type === 'pour') {
        flatPours.push({ id: act.id, ml: act.ml });
      } else if (act.type === 'shaker-pour') {
        hasShake = true;
        act.pours.forEach((p) => flatPours.push({ id: p.id, ml: p.ml }));
      } else if (act.type === 'stir') {
        hasStir = true;
      }
    }
    this.state.pours = flatPours;
    this.state.mixMode = hasShake ? 'shake' : hasStir ? 'stir' : 'build';
  }

  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getTotalVolume(): number {
    return Number(this.state.pours.reduce((sum, pour) => sum + pour.ml, 0).toFixed(1));
  }

  getShakerVolume(): number {
    return Number(this.state.shakerPours.reduce((sum, pour) => sum + pour.ml, 0).toFixed(1));
  }

  getFillRatio(): number {
    return Math.min(1, this.getTotalVolume() / this.maxVolumeMl);
  }

  addPour(ingredientId: string, customMl?: number): IngredientPourResult {
    const ingredient = this.registry.getIngredient(ingredientId);
    if (!ingredient) return { ok: false, reason: 'UNKNOWN_INGREDIENT' };

    const target = this.state.vesselMode;
    const currentVol = this.getTotalVolume() + this.getShakerVolume();
    const remaining = this.maxVolumeMl - currentVol;
    if (remaining <= 0) return { ok: false, reason: 'GLASS_FULL' };

    const requested = customMl ?? (ingredient.measure === 'dash' ? 1 : this.state.pourStepMl);
    if (!Number.isFinite(requested) || requested <= 0) return { ok: false, reason: 'INVALID_AMOUNT' };
    const ml = Math.min(Math.max(0.1, requested), remaining);

    let carbonatedShakerWarning = false;
    if (target === 'shaker') {
      this.state.shakerPours.push({ id: ingredientId, ml });
      carbonatedShakerWarning = ingredient.sparkle;
    } else {
      this.state.actions.push({ type: 'pour', id: ingredientId, ml });
      this.syncDerivedFromActions();
    }
    this.state.techniqueDone = false;
    this.emit('POUR_ADDED', { ingredient, ml, target, carbonatedShakerWarning });
    return { ok: true, ingredient, ml, target, carbonatedShakerWarning };
  }

  undoLastAction(): UndoResult | null {
    if (this.state.craftStep === 'garnish' && this.layoutHistory.length) {
      Object.assign(this.state, this.layoutHistory.pop());
      this.emit('GARNISH_CHANGED');
      return { kind: 'garnish', label: '装饰调整' };
    }
    if (this.state.vesselMode === 'shaker' && this.state.shakerPours.length > 0) {
      const pour = this.state.shakerPours.pop()!;
      const ingredient = this.registry.getIngredient(pour.id);
      this.emit('POUR_UNDONE', { kind: 'shaker-item', ingredient, ml: pour.ml });
      return {
        kind: 'shaker-item',
        label: ingredient?.name ?? '雪克壶原料',
        ingredient,
        ml: pour.ml
      };
    }

    const last = this.state.actions.pop();
    if (!last) return null;
    this.syncDerivedFromActions();

    if (last.type === 'stir') {
      this.state.techniqueDone = false;
      this.emit('POUR_UNDONE', { kind: 'stir' });
      return { kind: 'stir', label: '吧勺调和' };
    }
    if (last.type === 'shaker-pour') {
      this.state.techniqueDone = false;
      const totalMl = last.pours.reduce((s, p) => s + p.ml, 0);
      this.emit('POUR_UNDONE', { kind: 'shaker-pour', ml: totalMl });
      return { kind: 'shaker-pour', label: '雪克摇和入杯', ml: totalMl };
    }

    const ingredient = this.registry.getIngredient(last.id);
    this.state.techniqueDone = false;
    this.emit('POUR_UNDONE', { kind: 'pour', ingredient, ml: last.ml });
    return {
      kind: 'pour',
      label: ingredient?.name ?? last.id,
      ingredient,
      ml: last.ml
    };
  }

  undoLastPour(): UndoResult | null {
    return this.undoLastAction();
  }

  reset(keepStep = false): void {
    this.state.actions = [];
    this.state.pours = [];
    this.state.shakerPours = [];
    this.state.vesselMode = 'glass';
    this.state.garnishes.clear();
    this.clearLayout();
    this.state.mixMode = 'build';
    this.state.iceTempered = 0;
    this.state.techniqueDone = false;
    this.state.customTitle = '';
    if (!keepStep) {
      this.state.craftStep = 'glass';
      this.state.creatorName = '';
      this.state.shakerHasIce = true;
    }
    this.emit('RESET');
  }

  setPourStepMl(ml: number): void {
    if ([5, 15, 30, 45, 60].includes(ml)) this.state.pourStepMl = ml;
    this.emit('UI_UPDATED');
  }

  setActiveCategory(category: string): void {
    if (CATEGORIES.includes(category as typeof CATEGORIES[number])) {
      this.state.activeCategory = category as typeof CATEGORIES[number];
    }
    this.emit('UI_UPDATED');
  }

  setCraftStep(step: CraftStep): void {
    if (!STEPS.includes(step)) return;
    if (step !== 'pour' && this.state.vesselMode === 'shaker') {
      // Auto-merge if user navigates away while shaker holds unstrained liquid
      if (this.state.shakerPours.length > 0) {
        this.pourShakerIntoGlass(false);
      } else {
        this.state.vesselMode = 'glass';
        this.emit('VESSEL_MODE_CHANGED', { mode: 'glass' });
      }
    }
    this.state.craftStep = step;
    this.emit('STEP_CHANGED', { step });
  }

  setGlassType(id: string): void {
    if (!this.registry.glassware.has(id)) return;
    this.state.glassType = id;
    this.emit('GLASS_CHANGED', { glassId: id });
  }

  setGlassPattern(pattern: GlassPattern): void {
    if (!this.registry.glassPatterns.has(pattern)) return;
    this.state.glassPattern = pattern;
    this.emit('GLASS_PATTERN_CHANGED', { pattern });
  }

  setIceType(id: string): void {
    if (!this.registry.iceTypes.has(id)) return;
    this.state.iceType = id as EngineState['iceType'];
    this.state.iceTempered = 0;
    this.emit('ICE_CHANGED', { iceId: id, animateDrop: true });
  }

  temperIce(delta = 0.34): number {
    if (this.state.iceType === 'none') return 0;
    if (!Number.isFinite(delta) || delta <= 0 || this.state.iceTempered === 1) return this.state.iceTempered;
    this.state.iceTempered = Math.min(1, Number((this.state.iceTempered + delta).toFixed(2)));
    this.emit('ICE_TEMPERED', { level: this.state.iceTempered });
    return this.state.iceTempered;
  }

  setVesselMode(mode: VesselMode): void {
    if (mode === this.state.vesselMode) return;
    this.state.vesselMode = mode;
    this.emit('VESSEL_MODE_CHANGED', { mode });
  }

  toggleShakerIce(): boolean {
    this.state.shakerHasIce = !this.state.shakerHasIce;
    this.emit('UI_UPDATED', { shakerHasIce: this.state.shakerHasIce });
    return this.state.shakerHasIce;
  }

  pourShakerIntoGlass(triggerAnim = true): boolean {
    if (!this.state.shakerPours.length) {
      this.state.vesselMode = 'glass';
      this.emit('VESSEL_MODE_CHANGED', { mode: 'glass' });
      return false;
    }
    const batch = this.state.shakerPours.map((p) => ({ ...p }));
    const pouredColor = this.computeDominantColor(batch);
    const hasCarbonated = batch.some((p) => this.registry.getIngredient(p.id)?.sparkle);
    const hasEgg = batch.some((p) => p.id === 'egg-white');
    const hasEspresso = batch.some((p) => p.id === 'coffee' || p.id === 'kahlua');
    const hasPineapple = batch.some((p) => p.id === 'pineapple');

    this.state.actions.push({
      type: 'shaker-pour',
      pours: batch,
      hasIce: this.state.shakerHasIce
    });
    this.state.shakerPours = [];
    this.syncDerivedFromActions();
    this.state.techniqueDone = true;
    this.state.vesselMode = 'glass';
    this.emit('SHAKER_POURED_BACK', {
      color: pouredColor,
      triggerAnim,
      hasCarbonated,
      hasEgg,
      hasEspresso,
      hasPineapple,
      dryShake: !this.state.shakerHasIce
    });
    return true;
  }

  // Layout edits use their own bounded history and never alter the liquid timeline.
  private readonly layoutHistory: Pick<EngineState,'garnishes' | 'garnishLayout'>[] = [];

  private clearLayout() {
    this.layoutHistory.length = 0;
    this.state.garnishLayout.clear();
    this.state.view = undefined;
  }

  private rememberLayout() {
    if (this.layoutHistory.length >= 48) this.layoutHistory.shift();
    this.layoutHistory.push({
      garnishes: new Set(this.state.garnishes),
      garnishLayout: new Map(this.state.garnishLayout)
    });
  }

  moveGarnish(kind: GarnishKind, placement: number, view?: ServingView): void {
    if (!this.state.garnishes.has(kind) || !movable(kind) || !validPlacement(placement)
        || this.state.garnishLayout.get(kind) === placement) return;
    this.rememberLayout();
    this.state.garnishLayout.set(kind, placement);
    if (validView(view)) this.state.view = [...view];
    this.emit('GARNISH_CHANGED', { garnishId: kind });
  }

  setServingView(view: ServingView): void {
    if (!validView(view)) return;
    this.state.view = [...view];
    this.emit('UI_UPDATED');
  }

  toggleGarnish(id: string): void {
    if (!this.registry.garnishes.has(id)) return;
    this.rememberLayout();
    const garnish = id as GarnishKind;
    if (this.state.garnishes.has(garnish)) {
      this.state.garnishes.delete(garnish);
      this.state.garnishLayout.delete(garnish);
    } else {
      if (garnish === 'rim-salt') this.state.garnishes.delete('rim-sugar');
      if (garnish === 'rim-sugar') this.state.garnishes.delete('rim-salt');
      this.state.garnishes.add(garnish);
    }
    this.emit('GARNISH_CHANGED', { garnishId: id });
  }

  /**
   * Action-based barspoon stirring: homogenizes ONLY the liquid currently in the glass.
   * Subsequent pours after this action naturally stratify or sink-mix on top of the stirred blend,
   * and Undo can cleanly revert this exact stir action!
   */
  stirGlass(): boolean {
    if (!this.getTotalVolume()) return false;
    const last = this.state.actions[this.state.actions.length - 1];
    if (last?.type === 'stir') {
      // Still allow playful re-stir visual without duplicating undo entries
      this.emit('TECHNIQUE_PERFORMED', { mode: 'stir', triggerAnim: true });
      return true;
    }
    this.state.actions.push({ type: 'stir' });
    this.syncDerivedFromActions();
    this.state.techniqueDone = true;
    this.emit('TECHNIQUE_PERFORMED', { mode: 'stir', triggerAnim: true });
    return true;
  }

  setMixMode(mode: MixMode, triggerAnim = false): void {
    if (!MODES.includes(mode)) return;
    if (mode === 'stir' && this.getTotalVolume() > 0) {
      this.stirGlass();
      return;
    }
    if (mode === 'shake' && this.getTotalVolume() > 0) {
      this.performTechnique('shake');
      return;
    }
    if (mode === 'build') {
      this.state.actions = this.state.pours.map((p) => ({ type: 'pour', id: p.id, ml: p.ml }));
      this.syncDerivedFromActions();
      this.state.techniqueDone = this.getTotalVolume() > 0;
      this.emit('MIX_MODE_CHANGED', { mode: 'build', triggerAnim });
    }
  }

  performTechnique(mode?: MixMode): boolean {
    if (!this.getTotalVolume()) return false;
    const targetMode = mode && MODES.includes(mode) ? mode : this.state.mixMode;
    if (targetMode === 'stir') {
      return this.stirGlass();
    }
    if (targetMode === 'shake') {
      const currentPours = this.state.pours.map((p) => ({ ...p }));
      this.state.actions = [{ type: 'shaker-pour', pours: currentPours, hasIce: this.state.iceType !== 'none' }];
      this.syncDerivedFromActions();
      this.state.techniqueDone = true;
      this.emit('TECHNIQUE_PERFORMED', { mode: 'shake', triggerAnim: true });
      return true;
    }
    this.state.techniqueDone = true;
    this.emit('TECHNIQUE_PERFORMED', { mode: 'build', triggerAnim: false });
    return true;
  }

  setCreatorMeta(creatorName: string, customTitle?: string): void {
    this.state.creatorName = creatorName.trim().slice(0, 18);
    if (customTitle !== undefined) {
      this.state.customTitle = customTitle.trim().slice(0, 18);
    }
    this.emit('META_UPDATED');
  }

  applyPreset(id: string): boolean {
    const preset = this.registry.presets.get(id);
    if (!preset) return false;
    const presetPours = preset.pours.map((pour) => ({ ...pour }));
    if (preset.mixMode === 'shake') {
      this.state.actions = [{ type: 'shaker-pour', pours: presetPours, hasIce: true }];
    } else if (preset.mixMode === 'stir') {
      this.state.actions = [
        ...presetPours.map((p): GlassAction => ({ type: 'pour', id: p.id, ml: p.ml })),
        { type: 'stir' }
      ];
    } else {
      this.state.actions = presetPours.map((p): GlassAction => ({ type: 'pour', id: p.id, ml: p.ml }));
    }
    this.syncDerivedFromActions();
    this.state.shakerPours = [];
    this.state.vesselMode = 'glass';
    this.state.glassType = preset.glass;
    this.state.glassPattern = preset.glassPattern ?? DEFAULT_GLASS_PATTERN;
    this.state.iceType = preset.ice;
    this.state.iceTempered = 0;
    this.state.garnishes = new Set(preset.garnish);
    this.clearLayout();
    this.state.techniqueDone = true;
    this.state.customTitle = '';
    this.state.creatorName = '';
    this.emit('PRESET_APPLIED', { preset });
    return true;
  }

  exportRecipeCode(): string {
    const encodedActions: EncodedAction[] = this.state.actions.map((act) => {
      if (act.type === 'stir') return ['s'];
      if (act.type === 'shaker-pour') {
        return ['k', act.pours.map(({ id, ml }) => [id, ml]), act.hasIce ? 1 : 0];
      }
      return ['p', act.id, act.ml];
    });
    const a = [...this.state.garnishes];
    const payload: EncodedRecipe = {
      g: this.state.glassType,
      ...(this.state.glassPattern !== 'smooth' ? { gp: this.state.glassPattern } : {}),
      i: this.state.iceType,
      ...(this.state.iceTempered > 0 ? { it: this.state.iceTempered } : {}),
      m: this.state.mixMode,
      a,
      ...(this.state.garnishLayout.size ? { l: encodeLayout(a, this.state.garnishLayout) } : {}),
      ...(this.state.view ? { v: this.state.view } : {}),
      p: this.state.pours.map(({ id, ml }) => [id, ml]),
      ...(encodedActions.some((a) => a[0] !== 'p') ? { ac: encodedActions } : {}),
      ...(this.state.creatorName ? { n: this.state.creatorName } : {}),
      ...(this.state.customTitle ? { t: this.state.customTitle } : {})
    };
    return `MIX-${encodeBase64(JSON.stringify(payload))}`;
  }

  importRecipeCode(code: string): boolean {
    try {
      const trimmed = code.trim();
      const extracted = trimmed.match(/MIX-[A-Za-z0-9+/=]+/i)?.[0] ?? trimmed;
      const raw = extracted.replace(/^MIX-/i, '');
      if (!raw) return false;
      const decoded = decodeBase64(raw);
      // The single-file prototype encoded URI-escaped JSON and used snake_case ids.
      const legacy = decoded.startsWith('%7B');
      const payload = JSON.parse(legacy ? decodeURIComponent(decoded) : decoded) as EncodedRecipe;
      if (payload?.a !== undefined && !Array.isArray(payload.a)) return false;
      if (!payload || !Array.isArray(payload.p)) return false;

      let volume = 0;
      const restoredActions: GlassAction[] = [];

      if (Array.isArray(payload.ac) && payload.ac.length > 0) {
        for (const item of payload.ac) {
          if (!Array.isArray(item)) continue;
          if (item[0] === 's') {
            restoredActions.push({ type: 'stir' });
          } else if (item[0] === 'p' && typeof item[1] === 'string' && typeof item[2] === 'number' && item[2] > 0) {
            if (!this.registry.getIngredient(item[1]) || volume >= this.maxVolumeMl) continue;
            const ml = Math.min(item[2], this.maxVolumeMl - volume);
            volume += ml;
            restoredActions.push({ type: 'pour', id: item[1], ml });
          } else if (item[0] === 'k' && Array.isArray(item[1])) {
            const batch: Pour[] = [];
            for (const sub of item[1]) {
              if (!Array.isArray(sub) || typeof sub[0] !== 'string' || typeof sub[1] !== 'number' || sub[1] <= 0) continue;
              if (!this.registry.getIngredient(sub[0]) || volume >= this.maxVolumeMl) continue;
              const ml = Math.min(sub[1], this.maxVolumeMl - volume);
              volume += ml;
              batch.push({ id: sub[0], ml });
            }
            if (batch.length) {
              restoredActions.push({ type: 'shaker-pour', pours: batch, hasIce: item[2] !== 0 });
            }
          }
        }
      } else {
        const pours: Pour[] = [];
        for (const item of payload.p) {
          if (!Array.isArray(item) || typeof item[0] !== 'string' || typeof item[1] !== 'number' || item[1] <= 0) continue;
          const id = legacy ? item[0].replaceAll('_', '-') : item[0];
          if (!this.registry.getIngredient(id) || volume >= this.maxVolumeMl) continue;
          const ml = Math.min(item[1], this.maxVolumeMl - volume);
          volume += ml;
          pours.push({ id, ml });
        }
        if (payload.m === 'shake' && pours.length) {
          restoredActions.push({ type: 'shaker-pour', pours, hasIce: payload.i !== 'none' });
        } else {
          pours.forEach((p) => restoredActions.push({ type: 'pour', id: p.id, ml: p.ml }));
          if (payload.m === 'stir' && pours.length) restoredActions.push({ type: 'stir' });
        }
      }

      if (!volume) return false;
      const ids = payload.a ?? [];
      const garnishes = new Set(ids.filter((id): id is GarnishKind => this.registry.garnishes.has(id)));
      const layout = decodeLayout(ids, garnishes, payload.l);
      if (!layout || (payload.v !== undefined && !validView(payload.v))) return false;
      this.clearLayout();
      this.state.garnishes = garnishes;
      this.state.garnishLayout = layout;
      this.state.view = payload.v;
      this.state.actions = restoredActions;
      this.syncDerivedFromActions();
      this.state.shakerPours = [];
      this.state.vesselMode = 'glass';
      this.state.glassType = payload.g && this.registry.glassware.has(payload.g) ? payload.g : 'rocks';
      // A missing pattern encoded clear glass before ribs became the default.
      const pattern = payload.gp === 'frosted-mist' ? DEFAULT_GLASS_PATTERN : payload.gp;
      this.state.glassPattern = pattern && this.registry.glassPatterns.has(pattern) ? pattern : 'smooth';
      this.state.iceType = payload.i && this.registry.iceTypes.has(payload.i) ? payload.i as EngineState['iceType'] : 'cubes';
      this.state.iceTempered = this.state.iceType !== 'none' && typeof payload.it === 'number' ? Math.min(1, Math.max(0, payload.it)) : 0;
      this.state.creatorName = typeof payload.n === 'string' ? payload.n.trim().slice(0, 18) : '';
      this.state.customTitle = typeof payload.t === 'string' ? payload.t.trim().slice(0, 18) : '';
      this.state.techniqueDone = true;
      this.emit('PRESET_APPLIED', { imported: true });
      return true;
    } catch {
      return false;
    }
  }

  computeFlavorVector(): FlavorVector {
    const allPours = [...this.state.pours, ...this.state.shakerPours];
    const volume = allPours.reduce((s, p) => s + p.ml, 0);
    if (!volume) return [0, 0, 0, 0, 0];
    const vector = [0, 0, 0, 0, 0];
    allPours.forEach((pour) => {
      const item = this.registry.getIngredient(pour.id);
      if (!item) return;
      item.flavor.forEach((value, index) => {
        vector[index] += (value * pour.ml) / volume;
      });
    });
    const [a, b, c, d, e] = vector.map((value) => Number(value.toFixed(1)));
    return [a, b, c, d, e];
  }

  computeABV(): number {
    const allPours = [...this.state.pours, ...this.state.shakerPours];
    const volume = allPours.reduce((s, p) => s + p.ml, 0);
    if (!volume) return 0;
    const alcohol = allPours.reduce(
      (sum, pour) => sum + ((this.registry.getIngredient(pour.id)?.abv ?? 0) * pour.ml) / 100,
      0
    );
    const baseDilution = this.registry.iceTypes.get(this.state.iceType)?.dilution ?? 1;
    // Approximate ice melt for the simulator.
    // Only the batch that contacted ice gains water. Ice in the serving glass
    // is independent of the ice strained out of a shaker.
    let mixedMl = 0;
    let meltMl = 0;
    for (const action of this.state.actions) {
      if (action.type === 'pour') mixedMl += action.ml;
      if (action.type === 'shaker-pour') {
        const batch = action.pours.reduce((sum,p) => sum+p.ml,0);
        mixedMl += batch;
        if (action.hasIce) meltMl += batch * (1/0.89 - 1);
      }
      if (action.type === 'stir' && this.state.iceType !== 'none') meltMl += mixedMl * (1/0.96 - 1);
    }
    const techniqueDilution = volume / (volume + meltMl);
    const temperFactor = this.state.iceTempered > 0 ? 1 - this.state.iceTempered * 0.01 : 1;
    return Number(((alcohol / volume) * 100 * baseDilution * techniqueDilution * temperFactor).toFixed(1));
  }

  /**
   * Computes realistic cocktail foam & foam color from actual shake/stir reactions:
   * - Egg white + shake -> thick ivory protein meringue foam (strongest on dry shake!)
   * - Espresso/Kahlua + shake -> velvety caramelized coffee crema
   * - Pineapple + shake -> pillowy golden bromelain froth
   * - Cream/Citrus + shake -> silky aerated micro-foam
   * - Pure Stir -> crystal-clear laminar flow, near-zero foam!
   */
  computeFoamProfile(): { foam: number; foamColor: string; aeration: number } {
    const volume = this.getTotalVolume();
    if (!volume) return { foam: 0, foamColor: '#fff9f0', aeration: 0 };

    let shakenVol = 0;
    let shakenFoamBoost = 0;
    let hasShakenEgg = false;
    let hasShakenEspresso = false;
    let hasShakenPineapple = false;
    let hasShakenCream = false;

    for (const act of this.state.actions) {
      if (act.type === 'shaker-pour') {
        const batchVol = act.pours.reduce((s, p) => s + p.ml, 0);
        shakenVol += batchVol;
        const dryBonus = act.hasIce ? 1.0 : 1.18;
        for (const p of act.pours) {
          if (p.id === 'egg-white') { hasShakenEgg = true; shakenFoamBoost += 0.52 * dryBonus * p.ml / 15 * Math.min(1, 100 / volume); }
          if (p.id === 'coffee' || p.id === 'kahlua') { hasShakenEspresso = true; shakenFoamBoost += 0.34 * p.ml / 30 * Math.min(1, 100 / volume); }
          if (p.id === 'pineapple') { hasShakenPineapple = true; shakenFoamBoost += 0.3 * p.ml / 45 * Math.min(1, 100 / volume); }
          if (p.id === 'cream') { hasShakenCream = true; shakenFoamBoost += 0.28 * p.ml / 30 * Math.min(1, 100 / volume); }
          if (['orange-juice', 'lime-juice', 'lemon-juice', 'grapefruit', 'cranberry'].includes(p.id)) {
            shakenFoamBoost += 0.14 * p.ml / 30 * Math.min(1, 100 / volume);
          }
        }
      } else if (act.type === 'stir') {
        // Gentle barspoon stirring folds & collapses coarse foam
        shakenFoamBoost *= 0.72;
      }
    }

    const aeration = Math.min(1, shakenVol / Math.max(1, volume));
    const rawFoam = this.state.pours.reduce((sum, pour) => {
      const item = this.registry.getIngredient(pour.id);
      return sum + ((item?.foam ?? 0) * pour.ml) / volume;
    }, 0);

    let foam = 0;
    if (shakenVol > 0) {
      foam = Math.min(1, 0.26 * aeration + shakenFoamBoost + rawFoam / 12);
    } else if (this.state.mixMode === 'stir') {
      foam = Math.min(0.06, rawFoam / 50);
    } else {
      const sparkleVol = this.state.pours
        .filter((p) => this.registry.getIngredient(p.id)?.sparkle)
        .reduce((s, p) => s + p.ml, 0);
      foam = Math.min(0.24, rawFoam / 18 + (sparkleVol / volume) * 0.14);
    }

    let foamColor = '#fff9f0';
    if (hasShakenEspresso && !hasShakenEgg) foamColor = '#d6ae82';
    else if (hasShakenPineapple && !hasShakenEgg) foamColor = '#fff4c8';
    else if (hasShakenEgg) foamColor = '#fffdf7';
    else if (hasShakenCream) foamColor = '#fff5e4';

    return {
      foam: Number(foam.toFixed(3)),
      foamColor,
      aeration: Number(aeration.toFixed(3))
    };
  }

  computeFoam(): number {
    return this.computeFoamProfile().foam;
  }

  computeDominantColor(source: readonly Pour[] = this.state.pours): string {
    const volume = source.reduce((sum, p) => sum + p.ml, 0);
    if (!volume) return '#ffbe00';
    let r = 0;
    let g = 0;
    let b = 0;
    source.forEach((pour) => {
      const item = this.registry.getIngredient(pour.id);
      if (!item) return;
      const [ir, ig, ib] = hexToRgb(item.color);
      const weight = pour.ml / volume;
      r += ir * weight;
      g += ig * weight;
      b += ib * weight;
    });
    return rgbToHex(r, g, b);
  }

  analyze(locale: Locale = 'zh-CN'): AnalysisResult | null {
    const t = translator(locale);
    const snapshot = this.getSnapshot();
    if (!snapshot.totalVol) return null;

    const verdict = assess(this.registry, this.state, locale);
    const context = {
      totalVolume: snapshot.totalVol,
      abv: snapshot.abv,
      flavor: snapshot.avgFlavor,
      pours: snapshot.pours,
      ingredients: snapshot.items.map((item) => item.ing),
      mixMode: snapshot.mixMode
    };
    const rule = this.registry.rules.find((candidate) => candidate.when(context));

    const groups = new Map<string, { name: string; color: string; ml: number }>();
    snapshot.items.forEach(({ id, ml, ing }) => {
      const current = groups.get(id) ?? { name: t(ing.name), color: ing.color, ml: 0 };
      current.ml = Number((current.ml + ml).toFixed(1));
      groups.set(id, current);
    });

    const sortedRecipe = [...groups.values()]
      .sort((a, b) => b.ml - a.ml)
      .map((item) => ({
        ...item,
        pct: Math.max(1, Math.round((item.ml / snapshot.totalVol) * 100))
      }));

    const glassName = this.registry.getGlassware(snapshot.glassType).name;
    const glassPatternName = this.registry.getGlassPattern(snapshot.glassPattern).name;
    const iceName = this.registry.iceTypes.get(snapshot.iceType)?.name ?? '冰块';
    const garnishNames = [...snapshot.garnishes]
      .map((id) => this.registry.garnishes.get(id)?.name)
      .filter((name): name is string => Boolean(name));

    // The unscored house special also needs a localized default, never a saved user title.
    const special = this.registry.presets.get('dark-abyss');
    const houseTitle = special && special.mixMode === snapshot.mixMode &&
      special.pours.length === snapshot.pours.length &&
      special.pours.every(({ id, ml }, i) => snapshot.pours[i].id === id && snapshot.pours[i].ml === ml)
      ? t(special.label) : '';
    const named = snapshot.customTitle || (verdict.kind === 'classic' ? verdict.name : houseTitle);
    const rawTitle = named
      ? (locale === 'zh-CN' ? `《${named.replace(/[《》]/g, '')}》` : named)
      : t(rule?.title ?? this.generateTitle(snapshot));

    const matched = verdict.score !== null;
    const subtitle = verdict.label;
    const commentary = matched ? verdict.advice
      : rule?.commentary && !['dangerous', 'wasabi-alert', 'chili-coffee', 'muddy'].includes(rule.id)
        ? rule.commentary : verdict.advice;

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const hour = now.getHours();
    const timeVibe = hour >= 22 || hour < 4 ? '深夜场' : hour >= 18 ? '微醺夜场' : hour >= 12 ? '午后松弛场' : '早C晚A预热场';
    const seatNum = ((Math.round(snapshot.totalVol) + snapshot.items.length * 3) % 7) + 1;
    const createdAt = `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())} ${pad(hour)}:${pad(now.getMinutes())}`;

    return {
      locale,
      ticketId: `#NO.${Math.floor(1000 + Math.random() * 9000)}`,
      title: rawTitle,
      badgeText: t(matched ? '本店酒谱复刻度' : rule?.badge ?? '调酒师手记'),
      similarText: subtitle,
      matchSubtitle: subtitle,
      bestMatchName: verdict.name,
      similarityPct: verdict.score,
      commentary: t(commentary),
      humanNote: verdict.note,
      moodTag: t(this.generateMoodTag(snapshot)),
      seatLabel: t('{0} · 吧台第 0{1} 席', t(timeVibe), seatNum),
      abv: `${snapshot.abv.toFixed(1)}% ABV`,
      totalVol: snapshot.totalVol,
      avgFlavor: snapshot.avgFlavor,
      recipeSummary: sortedRecipe,
      shareCode: this.exportRecipeCode(),
      glassName: t(glassName),
      glassPatternName: t(glassPatternName),
      iceName: t(iceName),
      iceTempered: snapshot.iceTempered >= 0.3,
      mixMode: snapshot.mixMode,
      mixModeName: t(MODE_NAMES[snapshot.mixMode]),
      garnishNames: garnishNames.map(name => t(name)),
      dominantColor: this.computeDominantColor(),
      strengthTag: t(this.getStrengthTag(snapshot.abv)),
      flavorTag: t(this.getFlavorTag(snapshot.avgFlavor)),
      creatorName: snapshot.creatorName,
      createdAt
    };
  }

  getSnapshot(): EngineSnapshot {
    const pours = this.state.pours.map((pour) => ({ ...pour }));
    const items = pours.flatMap((pour) => {
      const ing = this.registry.getIngredient(pour.id);
      return ing ? [{ ...pour, ing }] : [];
    });
    const shakerPours = this.state.shakerPours.map((pour) => ({ ...pour }));
    const shakerItems = shakerPours.flatMap((pour) => {
      const ing = this.registry.getIngredient(pour.id);
      return ing ? [{ ...pour, ing }] : [];
    });

    const totalVol = this.getTotalVolume();
    const shakerVol = this.getShakerVolume();
    const combinedVol = totalVol + shakerVol;
    const flavor = this.computeFlavorVector();
    let liveMatchName = '等待注入原料';
    if (combinedVol > 0) {
      const verdict = assess(this.registry, this.state);
      liveMatchName = verdict.name || verdict.label;
    }
    const foamProfile = this.computeFoamProfile();
    const unshakenSparkle = this.state.actions.some(
      (act) => act.type === 'pour' && Boolean(this.registry.getIngredient(act.id)?.sparkle)
    );
    const lastAction = this.state.actions[this.state.actions.length - 1];

    return {
      actions: this.state.actions.map((a) => (a.type === 'shaker-pour' ? { ...a, pours: a.pours.map((p) => ({ ...p })) } : { ...a })),
      pours,
      items,
      shakerPours,
      shakerItems,
      shakerVol,
      shakerHasIce: this.state.shakerHasIce,
      vesselMode: this.state.vesselMode,
      totalVol,
      maxVolumeMl: this.maxVolumeMl,
      fillRatio: this.getFillRatio(),
      abv: this.computeABV(),
      avgFlavor: flavor,
      glassType: this.state.glassType,
      glassPattern: this.state.glassPattern,
      mixMode: this.state.mixMode,
      iceType: this.state.iceType,
      iceTempered: this.state.iceTempered,
      garnishes: new Set(this.state.garnishes),
      garnishLayout: new Map(this.state.garnishLayout),
      view: this.state.view && [...this.state.view],
      pourStepMl: this.state.pourStepMl,
      activeCategory: this.state.activeCategory,
      liveMatchName,
      foam: foamProfile.foam,
      foamColor: foamProfile.foamColor,
      aeration: foamProfile.aeration,
      hasSparkle: unshakenSparkle,
      canStir: totalVol > 0 && lastAction?.type !== 'stir',
      canUndo: (this.state.craftStep === 'garnish' && this.layoutHistory.length > 0) || this.state.actions.length > 0 || this.state.shakerPours.length > 0,
      craftStep: this.state.craftStep,
      techniqueDone: this.state.techniqueDone,
      creatorName: this.state.creatorName,
      customTitle: this.state.customTitle
    };
  }

  private getStrengthTag(abv: number): string {
    if (abv === 0) return '零酒精轻饮';
    if (abv < 10) return '微醺晚风';
    if (abv < 22) return '黄金微醺';
    if (abv < 32) return '认真上头';
    return '高危深水炸弹';
  }

  private getFlavorTag(flavor: FlavorVector): string {
    const [strength, sour, sweet, herbal, sparkle] = flavor;
    if (sparkle >= 5.5) return '跃动气泡派';
    if (sour >= 5.5 && sweet >= 3.5) return '酸甜明亮派';
    if (herbal >= 5.5) return '草本幽苦派';
    if (sweet >= 6.5) return '柔甜果香派';
    if (strength >= 7) return '硬核烈酒派';
    return '多维平衡派';
  }

  private generateMoodTag(snapshot: EngineSnapshot): string {
    if (snapshot.abv === 0) return '适合发呆听歌 · 零负担微甜';
    if (snapshot.abv >= 28) return '适合深夜长谈 · 建议慢饮';
    if (snapshot.hasSparkle) return '适合拍照打卡 · 气泡解压';
    if (snapshot.mixMode === 'shake') return '适合闺蜜/好友碰杯 · 丝滑上头';
    return '适合下班放空 · 独酌刚刚好';
  }

  private generateTitle(snapshot: EngineSnapshot): string {
    const [strength, sour, sweet, herbal, sparkle] = snapshot.avgFlavor;
    const { abv, mixMode, items } = snapshot;

    // Deterministic recipe hash so the same recipe consistently picks a fitting, evocative title
    const seed = items.reduce(
      (acc, item, idx) => acc + item.id.charCodeAt(0) * 17 + item.id.length * 31 + Math.round(item.ml) * (idx + 3),
      mixMode.charCodeAt(0) * 13
    );
    const pick = (pool: readonly string[]) => pool[Math.abs(seed) % pool.length];

    const ids = new Set(items.map((item) => item.id));
    if (ids.has('coffee') || ids.has('kahlua')) {
      return pick(['《午夜黑胶浓缩》', '《凌晨两点的烘焙信》', '《暗夜丝绒清醒剂》', '《爵士深烘标本》', '《不眠夜的焦糖回声》']);
    }
    if (ids.has('blue-curacao')) {
      return pick(['《太平洋蓝调》', '《深海微醺信号》', '《午夜泻湖月光》', '《蔚蓝失重指南》', '《霓虹蓝莓海》']);
    }
    if (ids.has('matcha') || ids.has('mint-liqueur')) {
      return pick(['《翡翠森林晚风》', '《青苔爵士夜》', '《薄荷月蚀标本》', '《绿野微醺诗》', '《盛夏冷翠》']);
    }
    if (ids.has('grenadine') && (ids.has('orange-juice') || ids.has('pineapple'))) {
      return pick(['《珊瑚落日潮》', '《橘子海慢镜头》', '《晚霞比重仪》', '《赤道日落电台》', '《蜜桃红霞夜》']);
    }
    if (ids.has('egg-white') || ids.has('cream')) {
      return pick(['《云端白日梦》', '《丝绒月光泡》', '《奶油爵士慢板》', '《雪雾微醺信》', '《绵云失重夜》']);
    }
    if (abv === 0) {
      return pick(['《清醒浪漫指南》', '《零度晚风气泡》', '《果园月光特调》', '《不醉的夏夜》', '《无醇星河汽水》']);
    }
    if (sparkle >= 5.5) {
      return pick(['《霓虹气泡漂流》', '《银色碳酸电台》', '《微醺泡泡宇宙》', '《海风起泡诗》', '《气泡跳跳蓝调》', '《碎冰星辰汽水》']);
    }
    if (herbal >= 5.8 && abv >= 18) {
      return pick(['《杜松子午夜雨》', '《草本密室来信》', '《冷杉爵士夜》', '《暗香浮影》', '《旧酒廊秘语》', '《微苦月光曲》']);
    }
    if (sour >= 5.8) {
      return pick(['《青柠心跳频率》', '《酸度暗号 09》', '《柑橘闪电夜》', '《尖锐温柔标本》', '《柠檬月光吻》', '《微酸盛夏回响》']);
    }
    if (sweet >= 6.2) {
      return pick(['《琥珀甜梦》', '《蜜色失重感》', '《焦糖慢摇夜》', '《微甜红丝绒》', '《花蜜午夜信》', '《糖渍晚霞》']);
    }
    if (abv >= 24) {
      return pick(['《夜色烈焰》', '《橡木桶深潜》', '《孤勇者独酌》', '《威士忌蓝调慢板》', '《烈度温柔乡》', '《深夜老爵士》']);
    }
    if (mixMode === 'stir') {
      return pick(['《顺时针慢搅夜》', '《水晶澄澈标本》', '《暗光玻璃诗》', '《吧台第三席》', '《冰镇旧时光》']);
    }
    if (mixMode === 'shake') {
      return pick(['《手摇微醺电波》', '《碎光云朵杯》', '《摇曳蓝调夜》', '《起泡霓虹梦》', '《微醺星尘摇》']);
    }
    return pick(['《落日比重仪》', '《今夜微醺标本》', '《未命名的好奇心》', '《城市夜归人》', '《温柔失重时刻》', '《蓝调慢拍特调》']);
  }

  private emit(event: EngineEvent, payload: Record<string, unknown> = {}): void {
    const snapshot = this.getSnapshot();
    this.listeners.forEach((listener) => listener(event, snapshot, payload));
  }
}
