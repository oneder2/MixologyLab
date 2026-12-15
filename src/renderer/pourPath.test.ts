import {expect,it} from 'vitest';
import {Vector3} from 'three';
import {MixologyRegistry} from '../registry/MixologyRegistry';
import {pourPath,strainPose} from './pourPath';

it.each(new MixologyRegistry().getAllGlassware())('clears the rim of $id throughout straining',glass=>{
  const {rimY,rimRadius,liquidBottomY,liquidMaxHeight,bottomRadius,topRadius}=glass;
  for(let frame=22;frame<=80;frame++){
    const {x,y,angle}=strainPose(frame/100,rimY,rimRadius);
    const outlet=new Vector3(x-2.98*Math.sin(angle),y+2.98*Math.cos(angle),0);
    expect(y-.96*Math.sin(angle)).toBeGreaterThan(rimY);
    expect(outlet.y).toBeGreaterThan(rimY);
    if(frame<39) continue;
    expect(outlet.x).toBeLessThan(rimRadius-.1);
    for(const fill of [0,.15,.6,.96]){
      const target = liquidBottomY+liquidMaxHeight*fill;
      const arc = pourPath(outlet,0,target);
      for (const pt of arc.getPoints(24)){
        if(pt.y>rimY)continue;
        const wall = bottomRadius+(topRadius-bottomRadius)*(pt.y-liquidBottomY)/liquidMaxHeight;
        expect(Math.abs(pt.x)+.065).toBeLessThan(wall);
      }
    }
  }
});
