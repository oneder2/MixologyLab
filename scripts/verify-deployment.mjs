import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const site = new URL(process.argv[2] || 'https://mixology-bar.pages.dev/');
const files = await readdir('dist', { recursive: true, withFileTypes: true });
await Promise.all(files.filter(file => file.isFile() && file.name !== '_headers').map(async file => {
  const path = join(file.parentPath,file.name);
  const url = new URL(path === 'dist/index.html' ? '.' : path.slice(5),site);
  const response = await fetch(url,{signal:AbortSignal.timeout(30000)});
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!response.ok || !(await readFile(path)).equals(bytes)) throw Error('Unexpected deployment at ' + url);
  console.log(response.status, url.pathname, bytes.length);
}));
