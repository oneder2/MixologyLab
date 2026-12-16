import { expect, it } from 'vitest';
import { MixologyRegistry } from '../registry/MixologyRegistry';
import { MixologyEngine } from './MixologyEngine';
import { encodeLayout, movable, packPlacement, unpackPlacement } from './garnishLayout';
import { compactLink } from '../poster/compactLink';
import { recipeUrl, extractRecipeCodeFromUrl } from '../ui/share';

const registry = new MixologyRegistry();
function drink() {
  const e = new MixologyEngine(registry);
  e.addPour('gin',45);
  e.setCraftStep('garnish');
  return e;
}

it('keeps placement stable across the seam and at the centre', () => {
  expect(packPlacement(NaN, 1)).toBeUndefined();
  expect(packPlacement(2*Math.PI, -1)).toBe(0);
  expect(packPlacement(-Math.PI/2, 2)).toBe(packPlacement(1.5*Math.PI,1));
  for (const n of [0,1,1023,1024,78139,262143]) {
    const { angle, radius } = unpackPlacement(n);
    expect(packPlacement(angle,radius)).toBe(n);
  }
});

it('preserves every moved garnish and photo angle through code, legacy URL and compact link', () => {
  const e = drink();
  e.toggleGarnish('rim-sugar');
  for (const [i,g] of registry.getAllGarnishes().entries()) {
    if (movable(g.id)) e.toggleGarnish(g.id);
    e.moveGarnish(g.id,packPlacement(i*1.331,i/12)!);
  }
  e.setServingView([-3090,983,529]);
  e.setCreatorMeta('海风','夜航');
  e.setGlassType('martini');
  const before = e.getSnapshot();
  expect(before.garnishLayout.size).toBe(10);
  expect(encodeLayout([...before.garnishes],before.garnishLayout)).toHaveLength(31);
  const code = e.exportRecipeCode();
  const url = recipeUrl('https://example.com/',code);
  for (const link of [url,compactLink(url)]) {
    const copy = drink();
    expect(copy.importRecipeCode(extractRecipeCodeFromUrl(link)!)).toBe(true);
    expect(copy.getSnapshot().garnishLayout).toEqual(before.garnishLayout);
    expect(copy.getSnapshot().view).toEqual(before.view);
    expect(copy.exportRecipeCode()).toEqual(code);
  }
});

it('undoes completed gestures without changing pours and clears stale positions', () => {
  const e = drink();
  e.toggleGarnish('lime');
  e.moveGarnish('lime',0);
  const before = e.getSnapshot();
  e.moveGarnish('lime',262144);
  e.moveGarnish('lime',2134);
  e.moveGarnish('lime',2134);
  expect(e.undoLastAction()?.kind).toBe('garnish');
  expect(e.getSnapshot()).toEqual(before);
  e.toggleGarnish('lime');
  expect(e.getSnapshot().garnishLayout.size).toBe(0);
  e.undoLastAction();
  expect(e.getSnapshot()).toEqual(before);
  e.setServingView([0,1400,600]);
  e.reset();
  expect(e.undoLastAction()).toBeNull();
  expect(e.getSnapshot().view).toBeUndefined();
  expect(e.getSnapshot().garnishLayout.size).toBe(0);
});

it('rejects corrupt layout and camera fields atomically and retains legacy mounts', () => {
  const e = drink();
  e.toggleGarnish('mint');
  e.moveGarnish('mint',11234);
  const before = e.getSnapshot();
  const code = (extra: object) => 'MIX-'+btoa(JSON.stringify({p:[['gin',30]],a:['mint'],...extra}));
  for (const extra of [{l:'abc.'},{l:'ab'},{l:'/aa'},{v:[0,0,0]},{v:{}}]) {
    expect(e.importRecipeCode(code(extra))).toBe(false);
    expect(e.getSnapshot()).toEqual(before);
  }
  expect(e.importRecipeCode(code({}))).toBe(true);
  expect(e.getSnapshot().garnishLayout.size).toBe(0);
  expect(e.undoLastAction()?.kind).toBe('pour');
});
