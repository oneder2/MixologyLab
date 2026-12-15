import { it, expect } from 'vitest';
import { MixologyRegistry } from '../registry/MixologyRegistry';
import { MixologyEngine } from './MixologyEngine';
import { recipeUrl, extractRecipeCodeFromUrl } from '../ui/share';

const registry = new MixologyRegistry();
it.each(registry.getAllPresets())('restores $id from the exact shared URL', preset => {
  const engine = new MixologyEngine(registry);
  expect(engine.applyPreset(preset.id)).toBe(true);
  const snap = engine.getSnapshot();
  expect(snap.totalVol).toBeLessThanOrEqual(engine.maxVolumeMl);
  expect(snap.items.length).toBe(preset.pours.length);
  const url = recipeUrl('https://example.org/app/?ref=abc&recipe=old',engine.exportRecipeCode());
  const copy = new MixologyEngine(registry);
  expect(copy.importRecipeCode(extractRecipeCodeFromUrl(url)!)).toBe(true);
  expect(copy.getSnapshot()).toEqual(snap);
  expect(recipeUrl(url)).toBe('https://example.org/app/?ref=abc');
});
it('reads the original single-file format', () => {
  const engine = new MixologyEngine(registry);
  const old = 'MIX-' + btoa(encodeURIComponent(JSON.stringify({p:[['white_rum',30],['lime_juice',15]]})));
  expect(engine.importRecipeCode(old)).toBe(true);
  expect(engine.getTotalVolume()).toBe(45);
});
it('does not keep friend metadata on a new drink or mutate state on malformed import', () => {
  const engine = new MixologyEngine(registry);
  engine.setCreatorMeta('小王','月夜');
  const before = engine.getSnapshot();
  expect(engine.importRecipeCode('MIX-'+btoa('{"p":[["gin",45]],"a":2}'))).toBe(false);
  expect(engine.getSnapshot()).toEqual(before);
  engine.reset();
  expect(engine.getSnapshot().creatorName).toBe('');
});
it('matches hidden zero proof combinations', () => {
  const engine = new MixologyEngine(registry);
  engine.addPour('soda');
  expect(engine.analyze()?.title).toContain('气泡独奏');
  engine.reset();
  engine.addPour('lime-juice');
  expect(engine.analyze()?.title).toContain('柠檬警报');
  engine.reset();
  engine.addPour('matcha');
  engine.addPour('cream');
  expect(engine.analyze()?.title).toContain('苔庭初雪');
});

it('recognizes classic proportions independently of order, label or repeated pours', () => {
  const engine = new MixologyEngine(registry);
  engine.addPour('lime-juice',25);
  engine.addPour('tequila',30);
  engine.addPour('cointreau',20);
  engine.addPour('tequila',15);
  expect(engine.getSnapshot().liveMatchName).toBe('玛格丽特');
  expect(engine.analyze()?.bestMatchName).toBe('玛格丽特');
  engine.addPour('cola',120);
  expect(engine.getSnapshot().liveMatchName).not.toBe('玛格丽特');
});
