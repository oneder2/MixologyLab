import { expect, it } from 'vitest';
import { RenderBudget } from './RenderBudget';

it('caps touch DPR and reacts to sustained pressure but not a single pause', () => {
  const b = new RenderBudget();
  expect(b.resize(390,844,3,true)).toBe(1.5);
  expect(b.sample(1000)).toBeUndefined();
  for(let i=0;i<89;i++) expect(b.sample(30)).toBeUndefined();
  expect(b.sample(30)).toBeCloseTo(1.275);
  for(let i=0;i<89;i++) b.sample(16);
  expect(b.sample(16)).toBeCloseTo(1.35);
});

import { liquidHeight } from './liquidHeight';

it('converts volume into height for cylindrical and flared glasses', () => {
  expect(liquidHeight(0.3,1,1)).toBe(0.3);
  expect(liquidHeight(0.3,0.18,1.38)).toBeCloseTo(0.621,2);
  expect(liquidHeight(1,0.18,1.38)).toBeCloseTo(1);
});
