import { expect, it } from 'vitest';
import { MixologyRegistry } from '../registry/MixologyRegistry';
import { buildFluidColumn, type FluidBin } from './fluidColumn';
import { opticalProfile, interfaceMotion } from './fluidOptics';
import { liquidHeight } from './liquidHeight';

const registry = new MixologyRegistry();
const profile = (...parts: [string,number][]) =>
  buildFluidColumn(parts.map(([id,ml]) => ({type:'pour',id,ml})),registry).bins;

// Width between 10% and 90% of the opacity-weighted red channel change.
function width(bins: FluidBin[], bottom = 1, top = 1) {
  const red = (b: FluidBin) => b.r*b.a;
  const low = red(bins[0]);
  const scale = red(bins.at(-1)!) - low;
  const at = (v: number) => liquidHeight(bins.findIndex(b => (red(b)-low)/scale >= v)/bins.length,bottom,top);
  return at(.9)-at(.1);
}

it('softens only the display profile, with broader shoulders for similar juices than syrup', () => {
  const juices = profile(['orange-juice',60],['cranberry',60]);
  const raw = structuredClone(juices);
  const soft = opticalProfile(juices,1,1);
  const syrup = opticalProfile(profile(['grenadine',60],['gin',60]),1,1);
  expect(juices).toEqual(raw);
  expect(width(soft)).toBeGreaterThan(.15);
  expect(width(soft)).toBeLessThan(.26);
  expect(width(syrup)).toBeGreaterThan(.05);
  expect(width(syrup)).toBeLessThan(.11);
  expect(soft[20]).toEqual(juices[20]);
  expect(soft[107]).toEqual(juices[107]);
});

it('preserves the centre of a narrow blue float between two stronger colours', () => {
  const bins = profile(['kahlua',95],['blue-curacao',18],['grapefruit',97]);
  const soft = opticalProfile(bins,.87,.96);
  expect(soft[63].b).toBeGreaterThan(.48);
  expect(soft[63].r).toBeLessThan(.05);
  expect(soft[20]).toEqual(bins[20]);
  expect(soft[104]).toEqual(bins[104]);
});

it('limits oil diffusion even against a clear base', () => {
  const oil = opticalProfile(profile(['gin',100],['chili-oil',20]),1,1);
  expect(oil.filter(b=>b.oil>.01 && b.oil<.99).length).toBeLessThanOrEqual(5);
  expect(oil[100].oil).toBe(0);
  expect(oil[114].oil).toBe(1);
});

it('keeps a similar visible transition width in straight and tapered glasses', () => {
  const bins = profile(['grenadine',40],['gin',100]);
  const straight = width(opticalProfile(bins,1,1));
  const cone = width(opticalProfile(bins,.18,1.2),.18,1.2);
  expect(Math.abs(cone-straight)).toBeLessThan(.02);
});

it('keeps cream wisps near the coffee boundary and excludes oil', () => {
  const cup = opticalProfile(profile(['coffee',90],['cream',90],['chili-oil',20]),1,1);
  const at = (i: number) => interfaceMotion(cup,i);
  expect(at(58).cloud).toBeGreaterThan(.35);
  expect(at(16).cloud).toBe(0);
  expect(at(96).cloud).toBe(0);
  expect(at(115).travel).toBe(0);
});
