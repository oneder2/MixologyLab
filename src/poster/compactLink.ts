import { deflateSync, inflateSync } from 'fflate';

// Compress the original UTF-8 payload without dropping repeated pours or undo history.
export function compactLink(href:string):string {
  const url = new URL(href);
  const code = new URLSearchParams(url.hash.slice(1)).get('recipe');
  if (!code?.startsWith('MIX-')) return href;
  const raw = Uint8Array.from(atob(code.slice(4)),c=>c.charCodeAt(0));
  if (raw.length >= 65536) return href;
  const compressed = deflateSync(raw,{level:7});
  if (compressed.length > 3072) return href;
  url.hash = 'r='+btoa(String.fromCharCode(...compressed)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  return url.toString();
}

export function expandLink(hash:string):string|null {
  try {
    const encoded = new URLSearchParams(hash.slice(1)).get('r');
    if (!encoded || encoded.length>4096) return null;
    const bytes = atob(encoded.replaceAll('-','+').replaceAll('_','/'));
    const raw = inflateSync(Uint8Array.from(bytes,c=>c.charCodeAt(0)),{out:new Uint8Array(65536)});
    if (!raw.length || raw.length>=65536) return null;
    return 'MIX-'+btoa(String.fromCharCode(...raw));
  } catch {return null}
}
