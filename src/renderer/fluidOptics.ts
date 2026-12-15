import { mixOpticalFluid, type FluidBin } from './fluidColumn';
import { liquidHeight } from './liquidHeight';

// Find the centre of each diffuse boundary, not every step of the
// alternating-pair transport solver. Include clear liquids and oil.
function interfaces(bins: readonly FluidBin[]) {
  const n = bins.length;
  const slope = new Float64Array(n + 1);
  for (let i = 1; i < n; i++) {
    const a = bins[Math.max(0, i-2)], b = bins[Math.min(n-1, i+1)];
    slope[i] = Math.hypot(a.r-b.r, a.g-b.g, a.b-b.b, a.a-b.a, a.oil-b.oil, a.density-b.density);
  }
  const peaks: number[] = [];
  for (let i = 1; i < n; i++) {
    if (slope[i] < .012 || slope[i] < slope[i-1] || slope[i] <= slope[i+1]) continue;
    const last = peaks.at(-1);
    if (last && i-last < 4) {
      if (slope[i] > slope[last]) peaks[peaks.length-1] = i;
    } else peaks.push(i);
  }
  return peaks;
}

function spread(a: FluidBin, b: FluidBin) {
  if (Math.max(a.oil,b.oil) > .02) return .016;
  const contrast = Math.min(1, Math.abs(a.density-b.density)/.23);
  const viscous = Math.max(a.viscosity,b.viscosity);
  return .205 - .098*contrast - .036*viscous + .035*Math.max(a.haze,b.haze);
}

// Display-only smoothing in actual height. The centres of adjacent layers
// are protected. This buffer never feeds the next pour or ice simulation.
export function opticalProfile(bins: readonly FluidBin[], bottom: number, surface: number) {
  const result = bins.slice();
  const n = bins.length;
  const peaks = interfaces(bins);
  if (!peaks.length) return result;
  const height = (i: number) => liquidHeight(i/n,bottom,surface);
  const centres = bins.map((_,i) => height(i+.5));
  for (const [k, edge] of peaks.entries()) {
    const left = peaks[k-1] ?? 0, right = peaks[k+1] ?? n;
    const lower = bins[Math.floor((left+edge)/2)];
    const upper = bins[Math.floor((edge+right)/2)];
    const width = spread(lower,upper);
    const mid = height(edge);
    const below = Math.min(width,(mid-height(left))*.48);
    const above = Math.min(width,(height(right)-mid)*.48);
    const low = mid-below, high = mid+above;
    let first = edge, end = edge;
    while (first > 0 && centres[first-1] > low) first--;
    while (end < n && centres[end] < high) end++;
    // Soft cubic transition with independent shoulders. Crossfade back to
    // the physical profile at its ends, preserving fine entrainment tails.
    const a = bins[Math.max(0, first-1)], b = bins[Math.min(n-1, end)];
    for (let i = first; i < end; i++) {
      const x = centres[i]-mid;
      const t = .5 + .5*x/(x<0 ? below : above);
      const s = t*t*(3-2*t);
      const fade = Math.min(1, Math.min(t,1-t)*8);
      result[i] = mixOpticalFluid(bins[i],mixOpticalFluid(a,b,s),fade*fade*(3-2*fade));
    }
  }
  return result;
}

// Scale travel down at steep boundaries. A narrow layer must not move farther
// than its own thickness. No disturbance is baked into the concentration data.
export function interfaceMotion(bins: readonly FluidBin[], i: number) {
  const a = bins[Math.max(0, i-4)], b = bins[Math.min(bins.length-1, i+4)];
  if (a.oil > 0 || b.oil > 0) return { travel: 0, cloud: 0 };
  const contrast = Math.max(Math.abs(a.r-b.r), Math.abs(a.g-b.g), Math.abs(a.b-b.b), Math.abs(a.a-b.a));
  const travel = Math.min(1, contrast*6, .38/Math.max(.01,contrast));
  return { travel, cloud: travel*Math.min(1, 3*Math.abs(a.haze-b.haze)) };
}
