import { expect, it } from 'vitest';
import { MixologyRegistry } from '../registry/MixologyRegistry';
import type { GlassAction } from '../registry/types';
import { buildFluidColumn, deliveredFraction, FLUID_BINS, type FluidBin } from './fluidColumn';

const registry = new MixologyRegistry();
const pour = (id:string, ml:number) => ({type:'pour',id,ml} as const);
const column = (...actions: GlassAction[]) => buildFluidColumn(actions,registry).bins;
const stir = {type:'stir'} as const;
const mean = (bins:FluidBin[], f:(b:FluidBin)=>number) => bins.reduce((sum,b)=>sum+f(b),0)/bins.length;
const span = (bins:FluidBin[]) => bins[0].density-bins.at(-1)!.density;

it.each([1, 17.3, 150, 299])('conserves density and pigment for %s ml in either order', ml => {
  const a = pour('bitters-angostura',ml);
  const b = pour('gin',300-ml);
  const [x,y] = [column(a)[0],column(b)[0]];
  for (const bins of [column(a,b),column(b,a),column(b,a,stir)]) {
    expect(bins).toHaveLength(FLUID_BINS);
    for (const f of [(p:FluidBin)=>p.density,(p:FluidBin)=>p.a,...(['r','g','b'] as const).map(k=>(p:FluidBin)=>p[k]*p.a)]) {
      expect(mean(bins,f)).toBeCloseTo((f(x)*ml+f(y)*(300-ml))/300,9);
    }
    for (let i=1;i<bins.length;i++) expect(bins[i].density).toBeLessThanOrEqual(bins[i-1].density+1e-10);
  }
});

it('distinguishes settling, falling wakes, stirring and later additions', () => {
  const a = pour('grenadine',30);
  const b = pour('gin',60);
  expect(span(column(a,b))).toBeGreaterThan(span(column(b,a)));
  expect(span(column(b,a,stir))).toBeLessThan(.01);
  expect(span(column(b,stir,a))).toBeGreaterThan(.15);
  const batch = column({type:'shaker-pour',hasIce:true,pours:[a,b]});
  expect(span(batch)).toBeCloseTo(0);
  expect(batch[0].aeration).toBe(1);
});

it('allows oil to resurface after stirring and shaking', () => {
  const pours = [pour('chili-oil',30),pour('gin',90)];
  for(const bins of [column(...pours,stir),column({type:'shaker-pour',hasIce:true,pours})]) {
    expect(bins.at(-1)?.density).toBeCloseTo(.91);
    expect(bins[0].density).toBeCloseTo(.94);
    expect(mean(bins,p=>p.density)).toBeCloseTo(.9325);
  }
});

it('delays the level rise until the jet hits and never overshoots', () => {
  expect(deliveredFraction(.18)).toBe(0);
  expect(deliveredFraction(.59)).toBeCloseTo(.5);
  expect(deliveredFraction(1.1)).toBe(1);
});

it('keeps similar juices distinct outside the interface even after split measures', () => {
  const orange = pour('orange-juice',60);
  const berry = pour('cranberry',60);
  const half = pour('cranberry',30);
  for (const bins of [column(orange,berry),column(berry,orange),column(orange,half,half)]) {
    expect(bins[24].density-bins[103].density).toBeGreaterThan(.008);
    expect(bins[63].density).toBeGreaterThan(1.041);
    expect(bins[63].density).toBeLessThan(1.049);
  }
});

it('keeps previously stirred ingredients together under a fresh float', () => {
  const a = pour('grenadine',50), b = pour('orange-juice',50);
  const bins = column(a,b,stir,pour('gin',40));
  expect(bins[0].density-bins[70].density).toBeLessThan(.005);
  expect(bins.at(-1)?.density).toBeCloseTo(.94);
});
