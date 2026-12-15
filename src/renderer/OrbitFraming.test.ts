import { it, expect } from 'vitest';
import { Vector3 } from 'three';
import { OrbitFraming } from './OrbitFraming';

function rig() {
  const pivot = new Vector3(0,.6,0);
  const eye = new Vector3(-2,1.4,5);
  const orbit = new OrbitFraming(eye,pivot);
  const ray = () => eye.clone().sub(pivot);
  return {orbit,ray,eye,pivot};
}

it.each([30,60,144])('keeps a user orbit while reframing at %i fps', fps => {
  const {orbit,ray,pivot} = rig();
  const before = ray();
  orbit.move({y:1.4,z:0,shift:.1},.5);
  for (let i=0;i<fps/2;i++) {
    orbit.step(1/fps);
    expect(ray().distanceTo(before)).toBeLessThan(1e-9);
  }
  expect(pivot.y).toBeCloseTo(1.4);
  expect(orbit.shift).toBeCloseTo(.1);
});

it('retargets smoothly when a glass change is interrupted by another tap and pinch',()=>{
  const {orbit,eye,pivot,ray} = rig();
  orbit.move({y:1.4,z:0,shift:.14,distance:3.2},.4);
  orbit.step(.2);
  const mid = eye.clone();
  orbit.move({y:.85,z:0,shift:.1,distance:orbit.destinationDistance},.4);
  expect(eye.equals(mid)).toBe(true);
  orbit.takeControl();
  eye.set(3,1,-4);
  const manual = ray();
  orbit.step(.5);
  expect(ray().distanceTo(manual)).toBeLessThan(1e-9);
  expect(pivot.y).toBeCloseTo(.85);
});

it('supports reduced motion without a pending animation',()=>{
  const {orbit,ray}=rig();
  orbit.move({y:1,z:0,shift:.1,distance:4},0);
  expect(ray().length()).toBeCloseTo(4);
  expect(orbit.step(.01)).toBe(false);
});
