import qrcode from 'qrcode-generator';
import { compactLink } from './compactLink';

export function drawRecipeQR(href:string, size:number): HTMLCanvasElement | null {
  try {
    const qr = qrcode(0,'M');
    qr.addData(compactLink(href),'Byte');
    qr.make();
    const n = qr.getModuleCount();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff5de';
    ctx.fillRect(0,0,size,size);
    // Round each edge to a device pixel, preserving a full four-module quiet zone.
    const edge = (i:number)=>Math.round(size*(i+5)/(n+10));
    for (let row=0;row<n;row++) for(let col=0;col<n;col++) {
      if (!qr.isDark(row,col)) continue;
      ctx.fillStyle = (row<7 && (col<7 || col>=n-7)) || (col<7 && row>=n-7) ? '#713911' : '#21160f';
      ctx.fillRect(edge(col),edge(row),edge(col+1)-edge(col),edge(row+1)-edge(row));
    }
    ctx.strokeStyle = '#bb8947';
    ctx.lineWidth = Math.max(1,Math.round(size/180));
    ctx.strokeRect(3,3,size-6,size-6);
    return canvas;
  } catch {return null}
}
