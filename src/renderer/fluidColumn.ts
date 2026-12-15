import { Color } from 'three';
import type { MixologyRegistry } from '../registry/MixologyRegistry';
import type { GlassAction, Ingredient } from '../registry/types';

export const FLUID_BINS = 128;
export interface FluidBin {
  r: number;
  g: number;
  b: number;
  a: number;
  density: number;
  viscosity: number;
  aeration: number;
  haze: number;
  oil: number;
}

export interface FluidTransitionMeta {
  kind: 'pour-light' | 'pour-heavy' | 'pour-mix' | 'stir' | 'shake' | 'instant';
  injectFluid?: FluidBin;
  settleBin: number;
  newCount: number;
}

// Linear-light premultiplied concentrations keep the result independent of
// whether a jigger was poured all at once or in several smaller measures.
export function mixOpticalFluid(x: FluidBin, y: FluidBin, fraction: number): FluidBin {
  const w = 1 - fraction;
  const a = x.a*w + y.a*fraction;
  const p = x.a*w / a;
  return {
    r: x.r*p + y.r*(1-p), g: x.g*p + y.g*(1-p), b: x.b*p + y.b*(1-p), a,
    density: x.density*w + y.density*fraction,
    viscosity: x.viscosity*w + y.viscosity*fraction,
    haze: x.haze*w + y.haze*fraction,
    oil: x.oil*w + y.oil*fraction,
    aeration: x.aeration*w + y.aeration*fraction
  };
}

function fluid(ing: Ingredient): FluidBin {
  const { r, g, b } = new Color(ing.color);
  const haze = (ing.cloudiness ?? 0) / 10;
  return {
    r, g, b, a: Math.min(.94, ing.opacity*.82 + .08 + haze*.3),
    density: ing.density, viscosity: Math.min(1, Math.max(.08, (ing.density-.92)*3 + haze*.5)),
    haze, oil: ing.id === 'chili-oil' ? 1 : 0, aeration: 0
  };
}

function mean(bins: FluidBin[], from = 0) {
  let value = bins[from];
  for (let i=from+1; i<bins.length; i++) value = mixOpticalFluid(value, bins[i], 1/(i-from+1));
  return value;
}

// Conservative finite-volume remap. Old cells may straddle output boundaries,
// including a dash smaller than one cell. Index zero is the glass floor.
function insert(bins: FluidBin[], incoming: FluidBin, at: number, fraction: number) {
  const out: FluidBin[] = [];
  let filled = 0;
  let cell = incoming;
  for (let i=0; i<=bins.length; i++) {
    const added = i === at;
    const source = added ? incoming : bins[i > at ? i-1 : i];
    let remaining = added ? fraction*FLUID_BINS : 1-fraction;
    while (remaining > 1e-10) {
      const take = Math.min(remaining, 1-filled);
      cell = filled ? mixOpticalFluid(cell, source, take/(filled+take)) : source;
      remaining -= take;
      filled += take;
      if (filled > 1-1e-9) {
        out.push(cell);
        filled = 0;
      }
    }
  }
  return out;
}

function pour(bins: FluidBin[], incoming: FluidBin, fraction: number, gentle: boolean) {
  const newCount = fraction*FLUID_BINS;
  if (!bins.length) return {
    bins: Array<FluidBin>(FLUID_BINS).fill(incoming),
    lastTransition: {kind:'instant', injectFluid:incoming, newCount, settleBin:0} as FluidTransitionMeta
  };
  const delta = incoming.density - bins[FLUID_BINS-1].density;
  const kind = delta > .025 ? 'pour-heavy' : delta < -.025 ? 'pour-light' : 'pour-mix';
  let at = FLUID_BINS;
  if (delta > 0) while (at && bins[at-1].density < incoming.density) at--;
  const out = insert(bins, incoming, at, fraction);
  const settleBin = at*(1-fraction);
  const first = Math.floor(settleBin);
  // Each pass exchanges equal volumes between neighbours. No flux crosses the
  // ends of the window. Keep the step below 1/2 to preserve density ordering.
  const impact = (gentle ? .28 : 1) * Math.min(1, fraction * 4);
  const end = Math.ceil(settleBin + newCount);
  const radius = Math.min(14, Math.max(2, Math.ceil(newCount * .35)));
  const lo = Math.max(0, first - radius);
  const hi = Math.min(out.length, end + radius);
  const rounds = 2 + Math.round(impact * (kind === 'pour-mix' ? 24 : kind === 'pour-heavy' ? 12 : 6));
  for (let pass = 0; pass < rounds; pass++) {
    for (let i = lo + pass % 2; i < hi - 1; i += 2) {
      const x = out[i], y = out[i+1];
      if (x === y) continue;
      const k = .38 / (1 + .9*(x.viscosity+y.viscosity) + 14*Math.abs(x.density-y.density));
      out[i] = mixOpticalFluid(x,y,k);
      out[i+1] = mixOpticalFluid(y,x,k);
    }
  }
  // A plunging stream entrains a small fraction of the liquid it crossed.
  // Limit this separately from diffusion so a dash cannot tint the whole glass.
  if (kind === 'pour-heavy' && end < out.length) {
    const wake = mean(out, first);
    const amount = impact * (.105 - .065*incoming.viscosity);
    for (let i=first;i<out.length;i++) out[i] = mixOpticalFluid(out[i],wake,amount);
  }
  const lastTransition: FluidTransitionMeta = {kind, injectFluid:incoming, newCount, settleBin};
  return {bins:out, lastTransition};
}

export function buildFluidColumn(actions: readonly GlassAction[], registry: MixologyRegistry) {
  let bins: FluidBin[] = [];
  let volume = 0;
  // Reconstruct the settled oil phase separately. Stirring can temporarily
  // disperse it visually, but must not permanently dye the aqueous phase.
  let oilMl = 0;
  let oil: FluidBin | undefined;
  let lastTransition: FluidTransitionMeta = {kind:'instant', newCount:0, settleBin:0};
  for (const action of actions) {
    if (action.type === 'stir') {
      if (!bins.length) continue;
      const uniform = mean(bins);
      uniform.aeration *= .25;
      bins = bins.map(b => mixOpticalFluid(b,uniform,.98));
      lastTransition = {kind:'stir', newCount:FLUID_BINS, settleBin:0};
      continue;
    }
    const shaken = action.type === 'shaker-pour';
    let incoming: FluidBin | undefined;
    let ml = 0;
    let gentle = false;
    for (const part of shaken ? action.pours : [action]) {
      const ing = registry.getIngredient(part.id);
      if (!ing || !(part.ml > 0)) continue;
      if (ing.id === 'chili-oil') {
        oil = fluid(ing);
        oilMl += part.ml;
        continue;
      }
      ml += part.ml;
      const next = fluid(ing);
      incoming = incoming ? mixOpticalFluid(incoming,next,part.ml/ml) : next;
      gentle = !shaken && ing.sparkle;
    }
    if (!incoming) continue;
    if (shaken) {
      incoming = {...incoming, aeration:1, a:Math.min(.94,incoming.a+.14)};
    }
    volume += ml;
    ({bins,lastTransition} = pour(bins,incoming,ml/volume,gentle));
    if (shaken && volume === ml) lastTransition.kind = 'shake';
  }
  if (oil) {
    const fraction = oilMl/(volume+oilMl);
    bins = volume ? insert(bins,oil,FLUID_BINS,fraction) : Array<FluidBin>(FLUID_BINS).fill(oil);
    const last = actions.at(-1);
    if (last?.type === 'pour' && last.id === 'chili-oil') {
      const count = FLUID_BINS*last.ml/(volume+oilMl);
      lastTransition = { kind:'pour-light', injectFluid:oil, newCount:count, settleBin:FLUID_BINS-count };
    } else if (last?.type === 'stir') {
      lastTransition = { kind:'stir', newCount:FLUID_BINS, settleBin:0 };
    } else {
      lastTransition.settleBin *= 1-fraction;
      lastTransition.newCount *= 1-fraction;
    }
  }
  return { bins, lastTransition };
}

// Delay filling until the jet hits the glass, then integrate the stream volume.
export function deliveredFraction(progress: number): number {
  const t = Math.max(0,Math.min(1,(progress-.18)/.82));
  return t*t*(3-2*t);
}
