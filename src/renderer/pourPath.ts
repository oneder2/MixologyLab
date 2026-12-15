import { MathUtils, QuadraticBezierCurve3, Vector3 } from 'three';

// Keep the source inside the aperture. Constant horizontal speed and positive
// downward acceleration produce an arc that stays clear of a tapered bowl.
export function pourPath(lip:Vector3, center:number, surface:number, offset=0) {
  const hit = new Vector3(center+offset,surface,0);
  const control = lip.clone().lerp(hit,.5);
  control.y = lip.y - .09*(lip.y-surface);
  return new QuadraticBezierCurve3(lip,control,hit);
}

export function strainPose(progress:number, rimY:number, rimRadius:number) {
  const lift = MathUtils.smoothstep(progress,0,.22);
  const tip = MathUtils.smoothstep(progress,.18,.39);
  const exit = MathUtils.smoothstep(progress,.8,1);
  const angle = 1.98*tip*(1-exit);
  // Local spout is at y=2.98. Raise the upright tin before rotating, then
  // rotate about the spout. The entire body stays above the rim during flow.
  const lipX = rimRadius*.48;

  const x = (1-tip)*1.75*lift + tip*lipX + Math.sin(angle)*2.98 + exit*6.5;
  const y = lift*(rimY+1.06) + Math.max(0,-Math.cos(angle)*2.98) - exit*(rimY+1.06);
  return {x,y:Math.max(0,y),angle};
}
