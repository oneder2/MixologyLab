// A tapered cup is a conical frustum. Volume grows with the cube of the radius.
export function liquidHeight(volume: number, bottom: number, top: number): number {
  if (Math.abs(top - bottom) < 1e-6) return volume;
  const radius = Math.cbrt(bottom ** 3 + volume * (top ** 3 - bottom ** 3));
  return (radius - bottom) / (top - bottom);
}
