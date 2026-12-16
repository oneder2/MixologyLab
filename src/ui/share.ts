import { compactLink, expandLink } from '../poster/compactLink';
import type { MixologyEngine } from '../engine/MixologyEngine';

export function recipeUrl(href: string, code?: string): string {
  const url = new URL(href);
  url.searchParams.delete('recipe');
  url.hash = code ? `recipe=${encodeURIComponent(code)}` : '';
  return url.toString();
}

export function buildShareUrl(code: string): string {
  return compactLink(recipeUrl(window.location.href, code));
}

export function syncRecipeToUrl(engine: MixologyEngine): void {
  const url = engine.getTotalVolume() ? buildShareUrl(engine.exportRecipeCode()) : recipeUrl(location.href);
  if (url !== location.href) history.replaceState(history.state, '', url);
}

export function extractRecipeCodeFromUrl(href = location.href): string | null {
  const url = new URL(href);
  const code = new URLSearchParams(url.hash.slice(1)).get('recipe') ?? url.searchParams.get('recipe');
  return code?.replaceAll(' ', '+') ?? expandLink(url.hash);
}

export function restoreRecipeFromUrl(engine: MixologyEngine): boolean {
  const code = extractRecipeCodeFromUrl();
  return code ? engine.importRecipeCode(code) : false;
}
