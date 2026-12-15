import { expect, it } from 'vitest';
import { MixologyRegistry } from '../registry/MixologyRegistry';
import { MixologyEngine } from './MixologyEngine';

const registry = new MixologyRegistry();
const create = () => new MixologyEngine(registry);

it.each([
  { ids: ['matcha','gin','white-rum'], phrase: '茶园' },
  { ids: ['wasabi','dark-rum','whiskey','brandy'], phrase: '山葵' },
  { ids: ['vodka','grapefruit','blue-curacao','cola'], phrase: '西柚' },
  { ids: ['chili-oil','coffee'], phrase: '辣椒' },
  { ids: ['gin'], phrase: '独奏' }
])('does not force a classic onto $ids, even after tempering', ({ids,phrase}) => {
  const engine = create();
  engine.temperIce();
  ids.forEach(id => engine.addPour(id, 30));
  const result = engine.analyze()!;
  expect(result.similarityPct).toBeNull();
  expect(result.bestMatchName).toBe('');
  expect(result.matchSubtitle).not.toContain('%');
  expect(result.humanNote).toContain(phrase);
  expect(result.humanNote).not.toContain('折扇');
  const copy = create();
  expect(copy.importRecipeCode(result.shareCode)).toBe(true);
  expect(copy.analyze()?.humanNote).toEqual(result.humanNote);
});

it.each(registry.getAllPresets().filter(p => p.id !== 'dark-abyss'))('only awards full points to the complete $id recipe', preset => {
  const engine = create();
  engine.applyPreset(preset.id);
  expect(engine.analyze()?.similarityPct).toBe(100);
  engine.addPour('chili-oil', 1);
  expect(engine.analyze()?.similarityPct).toBeNull();
  expect(engine.analyze()?.title).toContain(preset.id === 'espresso-martini' ? '清醒火山' : '火苗');
  engine.undoLastAction();
  expect(engine.analyze()?.similarityPct).toBe(100);
});

it('distinguishes a missing stir, extra garnish and wrong ratios', () => {
  const engine = create();
  engine.applyPreset('negroni');
  engine.undoLastAction();
  expect(engine.analyze()?.commentary).toContain('搅拌');
  expect(engine.analyze()?.similarityPct).toBeLessThan(100);
  engine.addPour('gin',15);
  engine.stirGlass();
  engine.toggleGarnish('mint');
  expect(engine.analyze()?.commentary).toContain('金酒占');
  expect(engine.analyze()?.commentary).toContain('薄荷');
  expect(engine.analyze()?.similarityPct).toBeLessThan(90);
});

it('refuses tiny token ingredients and unrelated spirits', () => {
  const engine = create();
  engine.addPour('tonic',150);
  engine.addPour('gin',1);
  expect(engine.analyze()?.similarityPct).toBeNull();
  engine.addPour('gin',44);
  expect(engine.analyze()?.bestMatchName).toBe('金汤力');
  engine.addPour('whiskey',5);
  expect(engine.analyze()?.similarityPct).toBeNull();
});

it('checks dry shaking separately from the ice in the serving glass', () => {
  const engine = create();
  engine.applyPreset('margarita');
  const chilled = engine.computeABV();
  engine.performTechnique('shake');
  expect(engine.analyze()?.commentary).toContain('干摇');
  expect(engine.computeABV()).toBeGreaterThan(chilled);
  engine.reset();
  engine.setIceType('none');
  engine.setPourStepMl(5);
  expect(engine.addPour('gin').ml).toBe(5);
  engine.stirGlass();
  expect(engine.computeABV()).toBe(40);
  expect(engine.addPour('gin',NaN).ok).toBe(false);
});

it('scales egg foam by dose', () => {
  const foam = (ml:number) => {
    const engine = create();
    engine.addPour('gin',90);
    engine.addPour('egg-white',ml);
    engine.performTechnique('shake');
    return engine.computeFoam();
  };
  expect(foam(15)).toBeGreaterThan(foam(1));
});
