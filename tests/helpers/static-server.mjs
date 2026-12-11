import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = fileURLToPath(new URL('../../public/', import.meta.url));
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };

export async function serveStudioAsset(req, res, root = defaultRoot) {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (!pathname.startsWith('/flux/')) return res.writeHead(404).end();
  const file = resolve(root, pathname.slice('/flux/'.length) || 'index.html');
  if (!file.startsWith(resolve(root) + sep) || !Object.hasOwn(types, extname(file)))
    return res.writeHead(404).end();
  try {
    const bytes = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] }).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
}
