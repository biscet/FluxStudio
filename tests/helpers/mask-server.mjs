import { createServer } from 'node:http';
import { serveStudioAsset } from './static-server.mjs';
export function createMaskServer() {
  const uploads = [],
    submissions = [];
  let releasePhoto;
  const failures = { photo: false, nextMask: false, lastPhoto: true };
  const photoGate = new Promise((resolve) => {
    releasePhoto = resolve;
  });

  function gate() {
    let resolve;
    const promise = new Promise((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }
  const slowPhotos = [gate(), gate()];
  const slowSave = gate();

  async function serveApi(req, res, url) {
    function json(data, status = 200) {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    }
    if (url.pathname === '/flux-api/upload/image' && req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const form = await new Request(url, {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] },
        body: Buffer.concat(chunks),
      }).formData();
      const file = form.get('image');
      if (!file.name.startsWith('studio-mask-')) {
        await photoGate;
        if (failures.photo) {
          failures.photo = false;
          return json({}, 503);
        }
        return json({ name: file.name, type: 'input' });
      }
      await slowSave.promise;
      if (failures.nextMask && uploads.length === 1) {
        failures.nextMask = false;
        return json({ error: 'Ошибка сохранения маски' }, 503);
      }
      uploads.push(Buffer.from(await file.arrayBuffer()));
      return json({ name: 'mask-' + uploads.length + '.png', type: 'input', subfolder: '' });
    }
    if (url.pathname === '/flux-api/prompt' && req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      submissions.push(JSON.parse(Buffer.concat(chunks).toString()));
      return json({ prompt_id: submissions.at(-1).prompt_id });
    }
    if (req.method !== 'GET') return json({}, 405);
    if (url.pathname === '/flux-api/view') {
      const filename = url.searchParams.get('filename') || '';
      const match = /^mask-(\d+)\.png$/.exec(filename);
      if (match) return res.writeHead(200, { 'content-type': 'image/png' }).end(uploads[Number(match[1]) - 1]);
      const colors = ['#326496', '#976a3c', '#568064', '#866084'];
      const n = Number(filename.match(/reference(\d+)/)?.[1]);
      if (slowPhotos[n]) await slowPhotos[n].promise;
      if (n === 3 && failures.lastPhoto) return res.writeHead(503, { 'cache-control': 'no-store' }).end();
      const [w, h] = n === 1 ? [180, 640] : [320, 192];
      const color = colors[n] || colors[0];
      return res
        .writeHead(200, { 'content-type': 'image/svg+xml' })
        .end(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/></svg>`,
        );
    }
    if (url.pathname === '/flux-api/api/studio/models') return json({ available: ['noct'], defaultModel: 'noct' });
    return json({});
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/flux-api/'))
      return serveApi(req, res, url).catch((error) => res.writeHead(500).end(error.message));
    return serveStudioAsset(req, res);
  });

  return { server, uploads, submissions, slowSave, slowPhotos, releasePhoto, failures };
}
