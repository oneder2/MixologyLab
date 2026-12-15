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
const renderer = new MixologyRenderer3D(canvasMount, registry);
ui.attachRenderer(renderer);
// The namespace is useful for extensions and for debugging custom registry rules.
(window as Window & { MixologyApp?: unknown }).MixologyApp = { registry, engine, renderer, sound, ui };
