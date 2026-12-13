import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { serveStudioAsset } from './helpers/static-server.mjs';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

function fixtures() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  function png(background, left, right) {
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.fillStyle = left || background;
    if (left) ctx.fillRect(128, 256, 256, 512);
    ctx.fillStyle = right || background;
    if (right) ctx.fillRect(640, 256, 256, 512);
    return canvas.toDataURL().split(',')[1];
  }
  return {
    source: png('#777777', '#f00', '#00f'),
    plate: png('#777777f0'),
    replacement: png('#777777', '#0f0', '#00f'),
    masks: [png('#000', '#fff'), png('#000', null, '#fff')],
  };
}

function mockStudio({ source, plate, replacement, masks }, calls, errors) {
  const files = new Map([
    ['source.png', Buffer.from(source, 'base64')],
    ['plate.png', Buffer.from(plate, 'base64')],
    ['replacement.png', Buffer.from(replacement, 'base64')],
  ]);
  const history = new Map();
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith('/flux-api/')) return serveStudioAsset(req, res, process.env.FLUX_PUBLIC_DIR);
      const path = url.pathname.slice('/flux-api'.length);
      const json = (data) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(data));
      if (path === '/api/studio/models') return json({ available: ['noct'], defaultModel: 'noct' });
      if (path === '/prompt') {
        assert.equal(req.method, 'POST');
        const job = await new Response(req).json();
        const id = job.prompt_id;
        assert.ok(id && !history.has(id), 'Each pass must have its own job ID');
        const filename = ['source.png', 'plate.png', 'replacement.png'][history.size];
        calls.push({ filename, job });
        const image = { filename, subfolder: 'Studio', type: 'output' };
        history.set(id, { status: { status_str: 'success' }, outputs: { 13: { images: [image] } } });
        return json({ prompt_id: id });
      }
      if (path.startsWith('/history/')) {
        const id = path.split('/').pop();
        return json({ [id]: history.get(id) });
      }
      if (path === '/api/studio/layers/masks') {
        assert.equal(req.method, 'POST');
        assert.equal(req.headers['content-type'], 'image/png');
        const png = Buffer.from(await new Response(req).arrayBuffer());
        assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1024, 1024]);
        calls.push({ filename: 'masks' });
        return json({ masks });
      }
      if (path === '/upload/image') {
        const form = await new Response(req, { headers: req.headers }).formData();
        const file = form.get('image');
        files.set(file.name, Buffer.from(await file.arrayBuffer()));
        return json({ name: file.name, type: 'input' });
      }
      if (path === '/view') {
        const name = url.searchParams.get('filename');
        assert.ok(files.has(name), 'Unknown file ' + name);
        return res.writeHead(200, { 'content-type': 'image/png' }).end(files.get(name));
      }
      throw Error('Unexpected request ' + path);
    } catch (error) {
      errors.push(error.message);
      res.writeHead(500).end();
    }
  });
}

function setupPage() {
  window.WebSocket = class extends EventTarget {
    static CLOSED = 3;
    readyState = 1;
    constructor() {
      super();
      setTimeout(() => this.dispatchEvent(new Event('open')), 0);
    }
  };
  window.activeChat = () => {
    const state = JSON.parse(localStorage.getItem('flux-studio-v2'));
    return state.chats.find((chat) => chat.id === state.activeId);
  };
}

async function checkStudio(page, url, calls) {
  await page.addInitScript(setupPage);
  await page.goto(url);
  const online = page.locator('#app[data-connection="online"]');
  const toggle = page.locator('#auto-layers');
  const count = page.locator('#variant-count-button');
  await online.waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.ok(
    await page.locator('.composer-toolbar').evaluate((toolbar) => toolbar.scrollWidth <= toolbar.clientWidth),
    'The layer toggle must fit next to the variant count',
  );
  await count.click();
  await page.locator('#variant-count-list [role=option]').nth(2).click();
  assert.equal(await page.locator('#variant-count').inputValue(), '3');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.ok(await count.isHidden());
  const text = 'A red box on the left and a blue box on the right';
  await page.locator('#prompt').fill(text);
  await page.locator('#send').click();
  await page.waitForFunction(() => ['done', 'error'].includes(window.activeChat().messages.at(-1)?.status));

  const chat = await page.evaluate(() => window.activeChat());
  assert.equal(chat.messages.length, 2, 'The clean background pass must not create another chat result');
  const [, message] = chat.messages;
  assert.equal(message.status, 'done', message.error);
  assert.equal(message.batchCount, 1);
  assert.equal(message.settings.count, 1);
  assert.equal(chat.settings.count, 3);
  assert.equal(chat.settings.autoLayers, undefined);
  assert.equal(chat.autoLayers, true);
  assert.deepEqual(
    calls.map((call) => call.filename),
    ['source.png', 'masks', 'plate.png'],
  );
  const source = calls[0].job.prompt;
  const plate = calls[2].job.prompt;
  assert.ok(source[6].inputs.prompt.includes(text));
  assert.equal(source[20], undefined);
  assert.match(plate[20].inputs.image, /^studio-layer-.+\.png \[input\]$/);
  assert.match(plate[6].inputs.prompt, /continuous empty background/);
  assert.equal(plate[54].class_type, 'SetLatentNoiseMask');

  await page.locator('#layers-open').click();
  await page.locator('#layers-dialog[open]').waitFor();
  const rows = page.locator('#layer-rows .layer-row');
  assert.equal(await rows.count(), 3);
  const pixels = () =>
    page.locator('#layer-canvas').evaluate((canvas) => {
      const ctx = canvas.getContext('2d');
      return [256, 512, 768].map((x) => Array.from(ctx.getImageData(x, 512, 1, 1).data));
    });
  const grey = [119, 119, 119, 255],
    red = [255, 0, 0, 255],
    blue = [0, 0, 255, 255];
  await page.waitForFunction(() => document.getElementById('layer-canvas').style.cursor === 'grab');
  assert.deepEqual(await pixels(), [red, grey, blue]);
  await page.locator('#layer-prompt').fill('A green box');
  await page.locator('#layer-generate').click();
  await page.waitForFunction(
    () => window.activeChat().layerScene?.layers[1]?.image.filename === 'replacement.png',
  );
  await page.locator('#layer-previous').waitFor();
  assert.deepEqual(
    calls.slice(3).map((call) => call.filename),
    ['replacement.png', 'masks'],
  );
  assert.equal(calls[3].job.prompt[56].class_type, 'ImageCrop');
  assert.equal(calls[3].job.prompt[59].class_type, 'ImageCompositeMasked');
  assert.deepEqual(await pixels(), [[0, 255, 0, 255], grey, blue], 'Only the chosen subject changes');
  const replaced = await page.evaluate(() => window.activeChat().layerScene.layers);
  assert.deepEqual(replaced[0], chat.layerScene.layers[0]);
  assert.deepEqual(replaced[2], chat.layerScene.layers[2]);
  assert.ok(replaced[1].generationMask && replaced[1].mask);
  await page.locator('#layer-previous').click();
  await page.waitForFunction(() => window.activeChat().layerScene.layers[1].image.filename === 'source.png');
  assert.deepEqual(await pixels(), [red, grey, blue]);
  await rows.first().getByRole('button').first().click();
  await page.waitForFunction(() => !window.activeChat().layerScene.layers.at(-1).visible);
  assert.deepEqual(await pixels(), [red, grey, grey], 'Hiding the upper layer reveals the clean background');
  await rows.nth(1).getByRole('button').first().click();
  await page.waitForFunction(() => !window.activeChat().layerScene.layers[1].visible);
  assert.deepEqual(await pixels(), [grey, grey, grey], 'Both foreground objects can be hidden independently');
  await page.locator('#layer-close').click();
  await page.locator('#layers-dialog').waitFor({ state: 'hidden' });
  await page.reload();
  await online.waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.ok(await count.isHidden());
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.ok(await count.isVisible());
  assert.equal(await page.locator('#variant-count').inputValue(), '3');
  assert.equal(calls.length, 5, 'Editing visibility, reloading and toggling must not start any new work');
}

for (const engine of [chromium, webkit]) {
  const mobile = engine === webkit;
  const browser = await engine.launch({ headless: true });
  const calls = [];
  const errors = [];
  let server;
  try {
    const page = await browser.newPage({
      viewport: mobile ? { width: 320, height: 680 } : { width: 1280, height: 900 },
      hasTouch: mobile,
      locale: mobile ? 'ru-RU' : 'en-US',
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => errors.push(error.message));
    server = mockStudio(await page.evaluate(fixtures), calls, errors);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await checkStudio(page, `http://127.0.0.1:${server.address().port}/flux/`, calls);
    assert.deepEqual(errors, []);
    console.log('PASS', engine.name(), 'auto layers, clean background, layer visibility and count restoration');
  } finally {
    await browser.close();
    server?.closeAllConnections();
    server?.close();
  }
}
