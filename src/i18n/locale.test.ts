import { expect, it } from 'vitest';
import { MixologyEngine } from '../engine/MixologyEngine';
import { MixologyRegistry } from '../registry/MixologyRegistry';
import { flavorChart, recipeMenu } from '../ui/tasting';
import { resolveLocale, shortName, translator } from './index';

const registry = new MixologyRegistry();
const create = () => new MixologyEngine(registry);

it('respects explicit picks, then the browser preference list, then English', () => {
  expect(resolveLocale(['zh-Hant'], 'ja')).toBe('ja');
  expect(resolveLocale(['fr', 'ja-JP', 'en-US'], 'obsolete')).toBe('ja');
  expect(resolveLocale(['zh-TW'])).toBe('zh-CN');
  expect(resolveLocale(['pt-BR'])).toBe('en');
  expect(resolveLocale([])).toBe('en');
});

it('keeps full translated ingredient names and covers every menu entry', () => {
  expect(shortName(translator('en')('白朗姆 White Rum'))).toBe('White rum');
  expect(shortName('白朗姆 White Rum')).toBe('白朗姆');
  expect(recipeMenu(registry,'en')).not.toMatch(/[一-龥]/);
  for (const item of [...registry.ingredients.values(), ...registry.getAllGarnishes(),
    ...registry.getAllIceTypes(), ...registry.getAllGlassware(), ...registry.getAllGlassPatterns()]) {
    expect(translator('en')(item.name)).not.toMatch(/[一-龥]/);
    expect(translator('ja')(item.name)).not.toBe(item.name);
  }
});

it('shares one recipe and score across three languages for every house drink', () => {
  for (const preset of registry.getAllPresets()) {
    const e = create();
    e.applyPreset(preset.id);
    const zh = e.analyze()!;
    for (const language of ['en','ja'] as const) {
      const result = e.analyze(language)!;
      expect(result.similarityPct).toBe(zh.similarityPct);
      expect(result.shareCode).toBe(zh.shareCode);
      expect(result.humanNote).not.toBe(zh.humanNote);
      if (language === 'en') expect(JSON.stringify(result)).not.toMatch(/[一-龥]/);
    }
  }
});

it('localizes advice, Easter eggs and radar while preserving visitor text and layout', () => {
  const e = create();
  e.applyPreset('negroni');
  e.undoLastAction();
  e.addPour('gin',15);
  expect(e.analyze('en')!.commentary).toContain('House measures');
  expect(e.analyze('ja')!.commentary).toContain('当店の分量');
  e.addPour('chili-oil',5);
  e.addPour('coffee',15);
  expect(e.analyze('ja')!.title).toBe('眠らない火山');
  expect(e.analyze('en')!.title).toBe('Wide Awake Volcano');
  e.setCraftStep('garnish');
  e.toggleGarnish('mint');
  e.moveGarnish('mint', 1254);
  e.setServingView([-3090,983,529]);
  e.setCreatorMeta('白朗姆 White Rum','调酒');
  const copy = create();
  expect(copy.importRecipeCode(e.exportRecipeCode())).toBe(true);
  expect(copy.getSnapshot().garnishLayout).toEqual(e.getSnapshot().garnishLayout);
  expect(copy.getSnapshot().view).toEqual(e.getSnapshot().view);
  expect(copy.analyze('en')).toMatchObject({ title:'调酒', creatorName:'白朗姆 White Rum' });
  expect(flavorChart(copy.getSnapshot(),'ja')).toContain('甘味');
});
