import type { Locale } from '../i18n';
export type IngredientCategory = 'spirits' | 'liqueurs' | 'mixers' | 'bitters' | 'dairy' | 'oddities';
export type MixMode = 'build' | 'stir' | 'shake';
export type IceType = 'none' | 'cubes' | 'block' | 'sphere' | 'crushed';
export type GlassPattern = 'smooth' | 'vertical-ribs' | 'diamond-cut' | 'hammered';
export const DEFAULT_GLASS_PATTERN: GlassPattern = 'vertical-ribs';
export type CraftStep = 'glass' | 'ice' | 'pour' | 'garnish';
export type VesselMode = 'glass' | 'shaker';
export type PosterTheme = 'obsidian' | 'receipt' | 'ticket';
export type FlavorVector = readonly [number, number, number, number, number];

export interface Ingredient {
  readonly id: string;
  readonly name: string;
  readonly category: IngredientCategory;
  readonly abv: number;
  readonly color: string;
  readonly opacity: number;
  readonly density: number;
  readonly sparkle: boolean;
  readonly desc: string;
  readonly flavor: FlavorVector;
  readonly measure?: 'ml' | 'dash';
  readonly foam?: number;
  readonly cloudiness?: number;
}

export interface Glassware {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly subtitle?: string;
  readonly outerPoints: readonly (readonly [number, number])[];
  readonly liquidBottomY: number;
  readonly liquidMaxHeight: number;
  readonly bottomRadius: number;
  readonly topRadius: number;
  readonly rimY: number;
  readonly rimRadius: number;
}

export interface GlassPatternSpec {
  readonly id: GlassPattern;
  readonly name: string;
  readonly desc: string;
}

export interface IceSpec {
  readonly id: IceType;
  readonly name: string;
  readonly icon: string;
  readonly dilution: number;
  readonly desc?: string;
}

export type GarnishKind =
  | 'lime'
  | 'mint'
  | 'cherry'
  | 'umbrella'
  | 'rim-salt'
  | 'rim-sugar'
  | 'orange-peel'
  | 'blood-orange'
  | 'rosemary'
  | 'cinnamon'
  | 'olive-pick'
  | 'edible-flower';

export interface Garnish {
  readonly id: GarnishKind;
  readonly name: string;
  readonly icon: string;
  readonly color?: string;
  readonly desc?: string;
}

export interface CocktailSpec {
  readonly id: string;
  readonly name: string;
  readonly flavor: FlavorVector;
  readonly desc: string;
}

export interface Pour {
  readonly id: string;
  readonly ml: number;
}

export type GlassAction =
  | { readonly type: 'pour'; readonly id: string; readonly ml: number }
  | { readonly type: 'stir' }
  | { readonly type: 'shaker-pour'; readonly pours: readonly Pour[]; readonly hasIce: boolean };

export interface UndoResult {
  readonly kind: 'pour' | 'stir' | 'shaker-pour' | 'shaker-item' | 'garnish';
  readonly label: string;
  readonly ingredient?: Ingredient;
  readonly ml?: number;
}

export interface Preset {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly tagline?: string;
  readonly badge?: string;
  readonly glass: string;
  readonly glassPattern?: GlassPattern;
  readonly ice: IceType;
  readonly garnish: readonly GarnishKind[];
  readonly mixMode: MixMode;
  readonly pours: readonly Pour[];
}

export interface RuleContext {
  readonly totalVolume: number;
  readonly abv: number;
  readonly flavor: FlavorVector;
  readonly pours: readonly Pour[];
  readonly ingredients: readonly Ingredient[];
  readonly mixMode: MixMode;
}

export interface CocktailRule {
  readonly id: string;
  readonly priority: number;
  readonly when: (context: RuleContext) => boolean;
  readonly title: string;
  readonly badge: string;
  readonly similar: string;
  readonly commentary: string;
}

// Camera relative to the drink. Angles in milliradians, distance in hundredths.
export type ServingView = readonly [yaw: number, polar: number, distance: number];

export interface EngineState {
  actions: GlassAction[];
  pours: Pour[];
  shakerPours: Pour[];
  shakerHasIce: boolean;
  vesselMode: VesselMode;
  glassType: string;
  glassPattern: GlassPattern;
  mixMode: MixMode;
  iceType: IceType;
  iceTempered: number; // 0 to 1 (fan tempering progress)
  garnishes: Set<GarnishKind>;
  garnishLayout: Map<GarnishKind, number>;
  view?: ServingView;
  pourStepMl: number;
  activeCategory: IngredientCategory;
  craftStep: CraftStep;
  techniqueDone: boolean;
  creatorName: string;
  customTitle: string;
}

export interface IngredientPourResult {
  readonly ok: boolean;
  readonly reason?: 'UNKNOWN_INGREDIENT' | 'GLASS_FULL' | 'INVALID_AMOUNT';
  readonly ingredient?: Ingredient;
  readonly ml?: number;
  readonly target?: VesselMode;
  readonly carbonatedShakerWarning?: boolean;
}

export interface EngineSnapshot {
  readonly actions: readonly GlassAction[];
  readonly pours: readonly Pour[];
  readonly items: readonly (Pour & { ing: Ingredient })[];
  readonly shakerPours: readonly Pour[];
  readonly shakerItems: readonly (Pour & { ing: Ingredient })[];
  readonly shakerVol: number;
  readonly shakerHasIce: boolean;
  readonly vesselMode: VesselMode;
  readonly totalVol: number;
  readonly maxVolumeMl: number;
  readonly fillRatio: number;
  readonly abv: number;
  readonly avgFlavor: FlavorVector;
  readonly glassType: string;
  readonly glassPattern: GlassPattern;
  readonly mixMode: MixMode;
  readonly iceType: IceType;
  readonly iceTempered: number;
  readonly garnishes: ReadonlySet<GarnishKind>;
  readonly garnishLayout: ReadonlyMap<GarnishKind, number>;
  readonly view?: ServingView;
  readonly pourStepMl: number;
  readonly activeCategory: IngredientCategory;
  readonly liveMatchName: string;
  readonly foam: number;
  readonly foamColor: string;
  readonly aeration: number;
  readonly hasSparkle: boolean;
  readonly canStir: boolean;
  readonly canUndo: boolean;
  readonly craftStep: CraftStep;
  readonly techniqueDone: boolean;
  readonly creatorName: string;
  readonly customTitle: string;
}

export interface AnalysisResult {
  locale?: Locale;
  readonly ticketId: string;
  readonly title: string;
  readonly badgeText: string;
  readonly similarText: string;
  readonly matchSubtitle: string;
  readonly bestMatchName: string;
  readonly similarityPct: number | null;
  readonly commentary: string;
  readonly humanNote: string;
  readonly moodTag: string;
  readonly seatLabel: string;
  readonly abv: string;
  readonly totalVol: number;
  readonly avgFlavor: FlavorVector;
  readonly recipeSummary: readonly { name: string; color: string; ml: number; pct: number }[];
  readonly shareCode: string;
  readonly glassName: string;
  readonly glassPatternName: string;
  readonly iceName: string;
  readonly iceTempered: boolean;
  readonly mixMode: MixMode;
  readonly mixModeName: string;
  readonly garnishNames: readonly string[];
  readonly dominantColor: string;
  readonly strengthTag: string;
  readonly flavorTag: string;
  readonly creatorName: string;
  readonly createdAt: string;
}

export type EngineEvent =
  | 'POUR_ADDED'
  | 'POUR_UNDONE'
  | 'RESET'
  | 'UI_UPDATED'
  | 'GLASS_CHANGED'
  | 'GLASS_PATTERN_CHANGED'
  | 'ICE_CHANGED'
  | 'ICE_TEMPERED'
  | 'GARNISH_CHANGED'
  | 'MIX_MODE_CHANGED'
  | 'VESSEL_MODE_CHANGED'
  | 'SHAKER_POURED_BACK'
  | 'PRESET_APPLIED'
  | 'STEP_CHANGED'
  | 'TECHNIQUE_PERFORMED'
  | 'META_UPDATED';

export type EngineListener = (event: EngineEvent, snapshot: EngineSnapshot, payload?: Record<string, unknown>) => void;
