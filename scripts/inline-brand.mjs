import { readFileSync } from 'node:fs';

// Keep the downloadable SVG as the single source for HTML, favicon and posters.
export function inlineBrand(html) {
  const svg = readFileSync(new URL('../public/logo.svg', import.meta.url), 'utf8').trim();
  const paths = svg.slice(svg.indexOf('<path'), svg.lastIndexOf('</svg>')).trim();
  const favicon = 'data:image/svg+xml,' + encodeURIComponent(svg);
  return html.replace('<!-- brand-paths -->', paths).replace('href="/logo.svg"', 'href="' + favicon + '"');
}
