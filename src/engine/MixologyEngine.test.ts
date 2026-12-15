import { describe, expect, it } from 'vitest';
import { MixologyEngine } from './MixologyEngine';
import { MixologyRegistry } from '../registry/MixologyRegistry';

describe('MixologyEngine', () => {
  it('keeps pour volume below the glass capacity', () => {
    const engine = new MixologyEngine(new MixologyRegistry());
    expect(engine.addPour('gin', 290).ok).toBe(true);
    const result = engine.addPour('lime-juice', 30);
    expect(result.ok).toBe(true);
    expect(result.ml).toBe(10);
    expect(engine.getTotalVolume()).toBe(300);
    expect(engine.addPour('soda', 1).reason).toBe('GLASS_FULL');
  });

  it('computes weighted flavor and ice-adjusted ABV', () => {
    const engine = new MixologyEngine(new MixologyRegistry());
    engine.addPour('gin', 30);
    engine.addPour('tonic', 30);
    expect(engine.computeFlavorVector()).toEqual([4.3, 1, 1.8, 5.8, 4.3]);
    expect(engine.computeABV()).toBe(17.6);
  });

  it('treats bitters as a single dash and round trips a share code', () => {
    const registry = new MixologyRegistry();
    const engine = new MixologyEngine(registry);
    const result = engine.addPour('bitters-angostura');
    expect(result.ml).toBe(1);
    engine.setGlassType('martini');
    engine.setGlassPattern('diamond-cut');
    engine.toggleGarnish('rim-salt');
    const code = engine.exportRecipeCode();
    const restored = new MixologyEngine(registry);
    expect(restored.importRecipeCode(code)).toBe(true);
    expect(restored.getSnapshot().glassType).toBe('martini');
    expect(restored.getSnapshot().glassPattern).toBe('diamond-cut');
    expect(restored.getSnapshot().garnishes.has('rim-salt')).toBe(true);
    expect(restored.getSnapshot().pours).toEqual([{ id: 'bitters-angostura', ml: 1 }]);
  });

  it('uses the highest priority custom rule first', () => {
    const registry = new MixologyRegistry();
    registry.registerRule({
      id: 'test',
      priority: 999,
      when: ({ pours }) => pours.some((pour) => pour.id === 'matcha'),
      title: '《抹茶月蚀》',
      badge: '测试彩蛋',
      similar: '茶室特调',
      commentary: '茶香上线。'
    });
    const engine = new MixologyEngine(registry);
    engine.addPour('matcha', 30);
    expect(engine.analyze()?.title).toBe('《抹茶月蚀》');
  });

  it('supports renamed ice cubes, full-glass block ice, fan tempering, and shaker pour-back', () => {
    const registry = new MixologyRegistry();
    expect(registry.iceTypes.get('cubes')?.name).toBe('冰块');
    expect(registry.iceTypes.get('block')?.name).toBe('方冰');
    expect(registry.iceTypes.get('sphere')?.name).toBe('冰球');

    const engine = new MixologyEngine(registry);
    expect(engine.getSnapshot().craftStep).toBe('glass');
    expect(engine.getSnapshot().liveMatchName).toBe('等待注入原料');

    engine.setCraftStep('ice');
    engine.setIceType('block');
    expect(engine.temperIce(0.5)).toBe(0.5);
    expect(engine.getSnapshot().iceTempered).toBe(0.5);

    engine.setCraftStep('pour');
    engine.setVesselMode('shaker');
    engine.addPour('whiskey', 45);
    engine.addPour('lemon-juice', 30);
    expect(engine.getShakerVolume()).toBe(75);
    expect(engine.getTotalVolume()).toBe(0);

    expect(engine.pourShakerIntoGlass(true)).toBe(true);
    expect(engine.getSnapshot().vesselMode).toBe('glass');
    expect(engine.getShakerVolume()).toBe(0);
    expect(engine.getTotalVolume()).toBe(75);
    expect(engine.getSnapshot().mixMode).toBe('shake');

    // Rim salt and rim sugar cannot coexist
    engine.toggleGarnish('rim-salt');
    engine.toggleGarnish('rim-sugar');
    expect(engine.getSnapshot().garnishes.has('rim-salt')).toBe(false);
    expect(engine.getSnapshot().garnishes.has('rim-sugar')).toBe(true);
  });

  it('includes glass pattern, tempered ice, and human warmth notes in analysis', () => {
    const registry = new MixologyRegistry();
    const engine = new MixologyEngine(registry);
    engine.setGlassType('highball');
    engine.setGlassPattern('vertical-ribs');
    engine.setIceType('sphere');
    engine.temperIce(0.6);
    engine.addPour('white-rum', 60);
    engine.addPour('lime-juice', 30);
    engine.addPour('soda', 60);
    engine.performTechnique('shake');
    engine.toggleGarnish('mint');
    engine.setCreatorMeta('蓝调常客', '午夜微风');

    const analysis = engine.analyze();
    expect(analysis).not.toBeNull();
    expect(analysis?.title).toBe('《午夜微风》');
    expect(analysis?.glassPatternName).toBe('竖棱光纹');
    expect(analysis?.iceName).toBe('冰球');
    expect(analysis?.iceTempered).toBe(true);
    expect(analysis?.humanNote).toContain('薄荷');
    expect(analysis?.seatLabel).toContain('吧台');
    expect(analysis?.moodTag.length).toBeGreaterThan(0);
    expect(analysis?.matchSubtitle).toContain('莫吉托');

    const restored = new MixologyEngine(registry);
    expect(restored.importRecipeCode(`https://example.com/#recipe=${analysis!.shareCode}`)).toBe(true);
    expect(restored.getSnapshot().glassPattern).toBe('vertical-ribs');
    expect(restored.getSnapshot().iceTempered).toBe(0.6);
  });

  it('distinguishes stir vs shake physically in dilution and foam, and produces diverse titles', () => {
    const registry = new MixologyRegistry();

    const stirred = new MixologyEngine(registry);
    stirred.setIceType('block');
    stirred.addPour('whiskey', 60);
    stirred.addPour('lemon-juice', 30);
    stirred.addPour('simple-syrup', 15);
    stirred.performTechnique('stir');

    const shaken = new MixologyEngine(registry);
    shaken.setIceType('block');
    shaken.addPour('whiskey', 60);
    shaken.addPour('lemon-juice', 30);
    shaken.addPour('simple-syrup', 15);
    shaken.performTechnique('shake');

    expect(shaken.computeFoam()).toBeGreaterThan(stirred.computeFoam() + 0.25);
    expect(stirred.computeABV()).toBeGreaterThan(shaken.computeABV());

    const stirAnalysis = stirred.analyze()!;
    const shakeAnalysis = shaken.analyze()!;
    expect(stirAnalysis.matchSubtitle).toContain('威士忌酸');
    expect(shakeAnalysis.similarityPct!).toBeGreaterThan(stirAnalysis.similarityPct!);

    const mocktail = new MixologyEngine(registry);
    mocktail.addPour('orange-juice', 90);
    mocktail.addPour('grenadine', 20);
    mocktail.addPour('soda', 60);
    const mocktailTitle = mocktail.analyze()!.title;
    expect(mocktailTitle).toMatch(/^《.+》$/);
    expect(mocktailTitle).not.toBe(stirAnalysis.title);
  });

  it('treats barspoon stir as a chronological undoable action and supports 12 garnishes + special shake reactions', () => {
    const registry = new MixologyRegistry();
    expect(registry.getAllGarnishes().length).toBe(12);

    const engine = new MixologyEngine(registry);
    engine.addPour('grenadine', 30);
    engine.addPour('orange-juice', 60);
    expect(engine.getSnapshot().actions.length).toBe(2);
    expect(engine.getSnapshot().canStir).toBe(true);

    // Stir ONLY existing liquid
    expect(engine.stirGlass()).toBe(true);
    expect(engine.getSnapshot().actions.length).toBe(3);
    expect(engine.getSnapshot().actions[2].type).toBe('stir');
    expect(engine.getSnapshot().canStir).toBe(false);

    // Subsequent pour sits AFTER the stir action (not retroactively mixed!)
    engine.addPour('dark-rum', 30);
    expect(engine.getSnapshot().actions.length).toBe(4);
    expect(engine.getSnapshot().canStir).toBe(true);

    // Undo pops dark-rum first, then pops the stir action itself!
    const undo1 = engine.undoLastAction();
    expect(undo1?.kind).toBe('pour');
    const undo2 = engine.undoLastAction();
    expect(undo2?.kind).toBe('stir');
    expect(engine.getSnapshot().mixMode).toBe('build');
    expect(engine.getSnapshot().totalVol).toBe(90);

    // Special shake reactions: espresso crema + carbonated shaker warning
    const shakerEng = new MixologyEngine(registry);
    shakerEng.setVesselMode('shaker');
    shakerEng.addPour('vodka', 45);
    shakerEng.addPour('coffee', 30);
    const fizzRes = shakerEng.addPour('soda', 15);
    expect(fizzRes.carbonatedShakerWarning).toBe(true);
    shakerEng.pourShakerIntoGlass(false);
    const snap = shakerEng.getSnapshot();
    expect(snap.foam).toBeGreaterThan(0.45);
    expect(snap.foamColor).toBe('#d6ae82');
    expect(snap.aeration).toBeGreaterThan(0.8);
  });
});
