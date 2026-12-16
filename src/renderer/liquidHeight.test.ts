import { expect, it } from 'vitest';
import { displacedVolume, submergedFraction, liquidHeight } from './liquidHeight';

it.each(['block','sphere','cubes','crushed'])('displaces continuously during %s entry', shape => {
  const level = (depth: number) => liquidHeight(displacedVolume(.4,shape,submergedFraction(depth,1,shape),1),.18,1.38);
  expect(level(-1)).toEqual(level(0));
  expect(level(0)).toBeCloseTo(liquidHeight(.4,.18,1.38));
  expect(level(.25)).toBeGreaterThan(level(0));
  expect(level(.25)).toBeLessThan(level(.5));
  expect(level(1)).toEqual(level(2));
  expect(displacedVolume(.94,shape,1,1)).toBeLessThanOrEqual(.96);
  expect(displacedVolume(0,shape,1,1)).toBe(0);
  expect(displacedVolume(.4,shape,1,.94)).toBeLessThan(displacedVolume(.4,shape,1,1));
});

it('uses the submerged cap of a sphere, not the cylinder enclosing it', () => {
  expect(submergedFraction(.25,1,'sphere')).toBeCloseTo(.15625);
  expect(submergedFraction(.25,1,'block')).toBeCloseTo(.25);
});

it('converts volume into height for cylindrical and flared glasses', () => {
  expect(liquidHeight(0.3,1,1)).toBe(0.3);
  expect(liquidHeight(0.3,0.18,1.38)).toBeCloseTo(0.621,2);
  expect(liquidHeight(1,0.18,1.38)).toBeCloseTo(1);
});
