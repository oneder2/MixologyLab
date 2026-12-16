import { translator, type Locale } from './i18n';
import { MixologyEngine } from './engine/MixologyEngine';
import { MixologyRegistry } from './registry/MixologyRegistry';
import { MixologyRenderer3D } from './renderer/MixologyRenderer3D';
import { MixologySoundFX } from './audio/MixologySoundFX';
import { MixologyUI } from './ui/MixologyUI';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Mixology Lab mount point is missing');
const registry = new MixologyRegistry();
const engine = new MixologyEngine(registry);
const sound = new MixologySoundFX();
const ui = new MixologyUI(root, registry, engine, sound);
const canvasMount = document.querySelector<HTMLElement>('#canvas-container');
if (!canvasMount) throw new Error('Mixology Lab canvas mount is missing');
const boot = document.querySelector<HTMLElement>('#boot')!;
function showScene() {
  boot.classList.add('ready');
  window.setTimeout(()=>{if(boot.classList.contains('ready')) boot.remove()},500);
}
function recover(message:string) {
  if(!boot.isConnected) document.body.append(boot);
  boot.classList.remove('ready');
  const t = translator(document.documentElement.lang as Locale);
  boot.innerHTML = `<span></span><button type="button">${t('重新载入')}</button>`;
  boot.querySelector('span')!.textContent = t(message);
  boot.querySelector('button')!.onclick = ()=>location.reload();
}

try {
  const renderer = new MixologyRenderer3D(canvasMount, registry);
  ui.attachRenderer(renderer);
  let lost = false;
  const reveal = () => requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!lost) showScene()}));
  renderer.onEnvironmentReady(reveal);
  // The procedural bar is already usable if either optional model is slow.
  const fallback = window.setTimeout(reveal,1800);
  const canvas = canvasMount.querySelector('canvas')!;
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    lost = true;
    window.clearTimeout(fallback);
    recover('3D 画面已暂停，正在恢复');
  });
  canvas.addEventListener('webglcontextrestored',()=>{ lost=false; reveal(); });
  (window as Window & { MixologyApp?: unknown }).MixologyApp = { registry, engine, renderer, sound, ui };
} catch (error) {
  console.error(error);
  recover('3D 画面无法启动，请在支持 WebGL 2 的浏览器打开');
}
