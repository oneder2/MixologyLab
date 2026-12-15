import { Vector3 } from 'three';

type Frame = { y: number; z: number; shift: number; distance?: number };
type Transition = {
  from: Frame; to: Frame; startRadius: number; elapsed: number; seconds: number;
};

/** Moves the pivot and radius while OrbitControls owns yaw and elevation. */
export class OrbitFraming {
  shift = 0;
  private transition?: Transition;
  private readonly offset = new Vector3();

  constructor(private readonly eye: Vector3, private readonly pivot: Vector3) {}

  get destinationDistance() {
    return this.transition?.to.distance ?? this.eye.distanceTo(this.pivot);
  }

  move(to: Frame, seconds: number) {
    this.transition = {
      from: { y: this.pivot.y, z: this.pivot.z, shift: this.shift },
      startRadius: this.eye.distanceTo(this.pivot), to, elapsed: 0, seconds
    };
    if (seconds <= 0) this.step(0);
  }

  // Let wheel, pinch and drag take over immediately, even mid-zoom.
  takeControl() {
    if (this.transition) this.transition.to.distance = undefined;
  }

  step(dt: number) {
    const task = this.transition;
    if (!task) return false;
    task.elapsed += dt;
    const { from, to, startRadius, seconds } = task;
    const t = seconds > 0 ? Math.min(1, task.elapsed / seconds) : 1;
    const w = t*t*(3-2*t);
    this.offset.subVectors(this.eye, this.pivot);
    if (to.distance !== undefined) this.offset.setLength(startRadius + w*(to.distance-startRadius));
    this.pivot.set(0, from.y+w*(to.y-from.y), from.z+w*(to.z-from.z));
    this.eye.copy(this.pivot).add(this.offset);
    this.shift = from.shift+w*(to.shift-from.shift);
    if (t === 1) this.transition = undefined;
    return true;
  }
}

export function studioDistance(portrait: boolean, compact: boolean) {
  return (compact ? 6.1 : 6.7) * (portrait ? 1.24 : 1.04);
}
