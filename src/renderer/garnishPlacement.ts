import * as THREE from 'three';
import type { GarnishKind, Glassware } from '../registry/types';
import { packPlacement, unpackPlacement } from '../engine/garnishLayout';

export interface Mount {
  kind: GarnishKind;
  anchor: THREE.Vector3;
  tilt: THREE.Quaternion;
  targetPos: THREE.Vector3;
  targetRot: THREE.Euler;
}

function track(node: Mount, glass: Glassware) {
  const fixed = ['lime','blood-orange','orange-peel','olive-pick'].includes(node.kind)
    || (node.kind === 'cherry' && glass.id === 'martini');
  return fixed ? Math.hypot(node.anchor.x,node.anchor.z) : undefined;
}

export function positionGarnish(node: Mount, glass: Glassware, code?: number) {
  if (code === undefined) {
    node.targetPos.copy(node.anchor);
    node.targetRot.setFromQuaternion(node.tilt);
    return;
  }
  const { angle, radius } = unpackPlacement(code);
  const r = track(node,glass) ?? radius * glass.rimRadius;
  node.targetPos.x = r*Math.cos(angle);
  node.targetPos.z = r*Math.sin(angle);
  const offset = Math.atan2(node.anchor.z,node.anchor.x) - angle;
  node.targetRot.setFromQuaternion(new THREE.Quaternion()
    .setFromAxisAngle(THREE.Object3D.DEFAULT_UP,offset).multiply(node.tilt));
}

// Interpret screen displacement in the glass's horizontal plane. At eye level
// ray-plane intersections become singular, so give the rim a minimum projected
// depth for touch input. Keep the original grab offset even on a tall umbrella.
export class GarnishDrag {
  private readonly start: THREE.Vector3;
  private readonly right: THREE.Vector3;
  private readonly near: THREE.Vector3;
  private readonly unit: number;
  private readonly depth: number;
  placement?: number;

  constructor(readonly node: Mount, readonly pointer: PointerEvent, camera: THREE.PerspectiveCamera,
              group: THREE.Group, height: number, readonly glass: Glassware) {
    this.start = node.targetPos.clone();
    const inverse = group.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.right = new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion).applyQuaternion(inverse);
    this.right.y = 0;
    this.right.normalize();
    this.near = new THREE.Vector3(-this.right.z,0,this.right.x);
    const up = new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion).applyQuaternion(inverse);
    this.depth = Math.max(.36, -up.dot(this.near));
    const distance = -group.localToWorld(this.start.clone()).applyMatrix4(camera.matrixWorldInverse).z;
    this.unit = 2*distance / (camera.projectionMatrix.elements[5]*height*group.getWorldScale(new THREE.Vector3()).x);
  }

  move(event: PointerEvent) {
    const dx = event.clientX-this.pointer.clientX, dy = event.clientY-this.pointer.clientY;
    if (this.placement === undefined && Math.hypot(dx,dy) < 4) return;
    const pos = this.start.clone().addScaledVector(this.right,dx*this.unit).addScaledVector(this.near,dy*this.unit/this.depth);
    const fixed = track(this.node,this.glass);
    // The pick rotates about the centre. A swipe anywhere on its shaft turns it.
    const angle = fixed !== undefined && fixed < this.glass.rimRadius*.3
      ? Math.atan2(this.start.z,this.start.x) + (dx+dy)*this.unit/this.glass.rimRadius*2
      : Math.atan2(pos.z,pos.x);
    const r = fixed === undefined ? Math.min(.9,Math.hypot(pos.x,pos.z)/this.glass.rimRadius) : 1;
    this.placement = packPlacement(angle,r);
    positionGarnish(this.node,this.glass,this.placement);
  }
}
