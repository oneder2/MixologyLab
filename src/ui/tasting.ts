import type { EngineSnapshot } from '../registry/types';
import { PosterGenerator } from '../poster/PosterGenerator';
import type { MixologyRegistry } from '../registry/MixologyRegistry';

export function flavorChart(snapshot: EngineSnapshot): string {
  const values = snapshot.avgFlavor;
  return `<div class="flavor-plot">${PosterGenerator.buildRadarSVG(values)}
    <div class="flavor-values">${['烈度','酸度','甜度','草本','气泡'].map((label, i) =>
      `<div><span>${label}</span><meter min="0" max="10" value="${values[i]}" aria-label="${label}"></meter>
        <b>${values[i].toFixed(1)}</b></div>`).join('')}
    </div></div>`;
}

export function recipeMenu(registry: MixologyRegistry): string {
  return registry.getAllPresets().map((p) => {
    const liquids = p.pours.map(({ id }) => registry.getIngredient(id)!);
    const volume = p.pours.reduce((sum, part) => sum + part.ml, 0);
    const mode = { build: '直调', stir: '搅拌', shake: '摇和' }[p.mixMode];
    return `<button type="button" data-preset="${p.id}">
      <i aria-hidden="true">${liquids.map((liquid,i) => `<span style="background:${liquid.color};flex:${p.pours[i].ml}"></span>`).join('')}</i>
      <span><strong>${p.label}</strong><small>${liquids.map(liquid => liquid.name.split(' ')[0]).join(' · ')}</small></span>
      <span>${mode}<small>${volume} ml</small></span></button>`;
  }).join('');
}
