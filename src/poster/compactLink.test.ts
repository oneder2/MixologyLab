import {expect,it} from 'vitest';
import {MixologyEngine} from '../engine/MixologyEngine';
import {MixologyRegistry} from '../registry/MixologyRegistry';
import {recipeUrl,extractRecipeCodeFromUrl} from '../ui/share';
import {compactLink} from './compactLink';

it('keeps a full glass, repeated measures, shaker batch and Chinese title in a QR link',()=>{
  const e=new MixologyEngine(new MixologyRegistry());
  e.setGlassType('martini');
  e.setGlassPattern('diamond-cut');
  e.setIceType('sphere');
  e.temperIce(1);
  e.toggleGarnish('blood-orange');
  for(let i=0;i<6;i++)e.addPour('gin',30);
  for(let i=0;i<4;i++)e.addPour('chili-oil',15);
  e.setVesselMode('shaker');
  e.addPour('chili-oil',30);
  e.addPour('wasabi',30);
  e.pourShakerIntoGlass();
  e.setCreatorMeta('测试','夜间实验🍹');
  const url=recipeUrl('https://mixology-bar.pages.dev/',e.exportRecipeCode());
  const qr=compactLink(url);
  expect(qr.length).toBeLessThan(300);
  expect(extractRecipeCodeFromUrl(qr)).toEqual(e.exportRecipeCode());
  expect(extractRecipeCodeFromUrl('https://example.org/#r=broken')).toBeNull();
});
