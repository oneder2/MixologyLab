// A tapered cup is a conical frustum. Volume grows with the cube of the radius.
export function liquidHeight(volume: number, bottom: number, top: number): number {
  if (Math.abs(top - bottom) < 1e-6) return volume;
  const radius = Math.cbrt(bottom ** 3 + volume * (top ** 3 - bottom ** 3));
  return (radius - bottom) / (top - bottom);
}

// A sphere's submerged cap grows slowly at contact. A flat-ended spear
// displaces liquid linearly. Use rounded caps for tumbling chips and cubes.
export function submergedFraction(depth: number, height: number, shape: string) {
  const t = Math.max(0, Math.min(1, depth / height));
  if (shape === 'block') return t;
  const cap = t*t*(3-2*t);
  return shape === 'sphere' ? cap : (cap + t)*.5;
}

// Volume fractions are calibrated to the app's 300 ml serving scale.
// Bound the rise for shallow pours, and reserve headroom under the lip.
export function displacedVolume(fill: number, shape: string, immersion: number, scale: number) {
  const capacity = shape === 'none' ? 0 : shape === 'block' ? .15 : shape === 'sphere' ? .12 : .07;
  return Math.min(.96,fill + capacity * immersion * scale**3 * Math.min(1,fill*2.5));
}
