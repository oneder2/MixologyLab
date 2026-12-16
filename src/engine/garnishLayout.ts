import type { GarnishKind } from '../registry/types';

const turn = Math.PI * 2;

export function movable(kind: GarnishKind) {
  return kind !== 'rim-salt' && kind !== 'rim-sugar';
}

// Ten bits around the rim and eight bits across the bowl. The integer is also
// the canonical editor value, so repeated edits and shares never drift.
export function packPlacement(angle: number, radius: number) {
  if (!Number.isFinite(angle) || !Number.isFinite(radius)) return undefined;
  const a = Math.round(angle / turn * 1024) & 1023;
  const r = Math.round(Math.min(1, Math.max(0, radius)) * 255);
  return (r << 10) | a;
}

export function unpackPlacement(value: number) {
  return { angle: (value & 1023) * turn / 1024, radius: (value >> 10) / 255 };
}

export function validPlacement(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 262144;
}

// Three base64url digits per moved garnish, indexed by the recipe's own list.
// '.' means the original glass-specific mount. Trim unused suffixes.
const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function encodeLayout(kinds: readonly GarnishKind[], layout: ReadonlyMap<GarnishKind,number>) {
  let result = '';
  for (const kind of kinds) {
    const n = layout.get(kind);
    result += n === undefined ? '.' : digits[n >> 12] + digits[(n >> 6) & 63] + digits[n & 63];
  }
  return result.replace(/\.+$/, '');
}

export function decodeLayout(ids: readonly string[], active: ReadonlySet<GarnishKind>, data: unknown) {
  const layout = new Map<GarnishKind, number>();
  if (data == null) return layout;
  if (typeof data !== 'string' || data.length > ids.length*3) return null;
  for (let i=0, j=0; j<data.length; i++) {
    if (i >= ids.length) return null;
    const kind = ids[i] as GarnishKind;
    if (data[j] === '.') { j++; continue; }
    if (j+3 > data.length) return null;
    const a = digits.indexOf(data[j++]), b = digits.indexOf(data[j++]), c = digits.indexOf(data[j++]);
    if (Math.min(a,b,c) < 0) return null;
    if (active.has(kind) && movable(kind)) layout.set(kind, (a << 12) | (b << 6) | c);
  }
  return layout;
}
