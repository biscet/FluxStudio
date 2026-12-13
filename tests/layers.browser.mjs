import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { serveStudioAsset } from './helpers/static-server.mjs';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

// Solid colors make any unmasked replacement of the background visible in the exported pixels.
function fixtures() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  return ['#0000ff', '#ff0000', '#00ff00', '#ffff00', '#000000', '#ff00ff'].map((color) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL().split(',')[1];
  });
}

function layerServer(pngs, prompts, errors) {
  const files = new Map(pngs.map((png, i) => [`frame-${i}.png`, Buffer.from(png, 'base64')]));
  const history = new Map();
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith('/flux-api/')) return serveStudioAsset(req, res, process.env.FLUX_PUBLIC_DIR);
      const path = url.pathname.slice('/flux-api'.length);
      const json = (data) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(data));
      if (path === '/api/studio/models') return json({ available: ['noct'], defaultModel: 'noct' });
      if (path === '/upload/image') {
        const form = await new Response(req, { headers: req.headers }).formData();
        const file = form.get('image');
        files.set(file.name, Buffer.from(await file.arrayBuffer()));
        return json({ name: file.name, type: 'input' });
      }
      if (path === '/prompt') {
        const { prompt_id: id, prompt } = await new Response(req).json();
        const photo = { filename: `frame-${prompts.length}.png`, type: 'output', subfolder: 'Studio' };
        prompts.push(prompt);
        history.set(
          id,
          prompts.length === 5
            ? { status: { status_str: 'error' } }
            : { status: { status_str: 'success' }, outputs: { 13: { images: [photo] } } },
        );
        return json({ prompt_id: id });
      }
      if (path.startsWith('/history/')) {
        const id = path.split('/').pop();
        return json({ [id]: history.get(id) });
      }
      if (path === '/view') {
        const name = url.searchParams.get('filename');
        assert.ok(files.has(name), 'Unknown layer file ' + name);
        return res.writeHead(200, { 'content-type': 'image/png' }).end(files.get(name));
      }
      throw Error('Unexpected request ' + path);
    } catch (error) {
      errors.push(error.message);
      res.writeHead(500).end();
    }
  });
}

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  return readFile(await file.path());
}

async function pixels(page, source, checkOverlap = false) {
  const url = source.startsWith('#')
    ? 'data:image/png;base64,' + (await download(page, source)).toString('base64')
    : source;
  return page.evaluate(
    async ({ src, checkOverlap }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const read = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      const x = canvas.width / 2,
        y = canvas.height / 2;
      const samples = [read(4, 4), read(x, y)];
      if (checkOverlap) samples.push(read(x + 30, y));
      return samples;
    },
    { src: url, checkOverlap },
  );
}

function checkPsd(bytes, count) {
  assert.equal(bytes.toString('ascii', 0, 4), '8BPS');
  assert.equal(bytes.readUInt16BE(4), 1);
  let offset = 26;
  for (let i = 0; i < 2; i++) offset += 4 + bytes.readUInt32BE(offset);
  // Skip the layer and mask section length and the layer info length.
  assert.equal(Math.abs(bytes.readInt16BE(offset + 8)), count);
}

function conditioning(prompt) {
  return '/flux-api/view?filename=' + encodeURIComponent(prompt[20].inputs.image.replace(/ \[input\]$/, ''));
}

async function checkOverlap(page, prompts, generate) {
  const blue = [0, 0, 255, 255],
    green = [0, 255, 0, 255],
    yellow = [255, 255, 0, 255];
  // The brush is 90 px wide. The top copy covers the center but misses the sample 30 px to the right.
  await page.locator('#layer-opacity').fill('100');
  await page.locator('#layer-duplicate').click();
  await page.locator('#layer-scale').fill('35');
  const rows = page.locator('#layer-rows .layer-row');
  const lock = rows.first().locator('[aria-pressed]');
  await lock.click();
  await page.waitForFunction(() => window.layerState()[2]?.locked);
  for (const id of ['generate', 'delete', 'down', 'opacity', 'move'])
    assert.ok(await page.locator('#layer-' + id).isDisabled(), id);
  await rows.nth(1).locator('.layer-select').click();
  assert.ok(await page.locator('#layer-up').isDisabled());
  const before = await page.evaluate(() => window.layerState());
  await generate('A yellow balloon behind the smaller green one', 3);
  const after = await page.evaluate(() => window.layerState());
  assert.deepEqual(after[0], before[0]);
  assert.deepEqual(after[2], before[2]);
  assert.equal(after[1].id, before[1].id);
  assert.deepEqual(after[1].previous.image, before[1].image);
  assert.deepEqual(await pixels(page, conditioning(prompts[3]), true), [blue, green, blue]);
  const visible = [blue, green, yellow],
    covered = [blue, yellow, yellow];
  const scene = () => pixels(page, '#scene-png', true);
  assert.deepEqual(await scene(), visible);
  checkPsd(await download(page, '#layer-psd'), 3);
  await lock.click();
  const eye = rows.first().getByRole('button').first();
  await eye.click();
  assert.deepEqual(await scene(), covered);
  await eye.click();
  assert.deepEqual(await scene(), visible);
  await page.locator('#layer-up').click();
  assert.deepEqual(await scene(), covered);
  await page.locator('#layer-down').click();
  assert.deepEqual(await scene(), visible);
  assert.equal(prompts.length, 4);

  await page.locator('#layer-blend-button').click();
  await page.locator('#layer-blend-list [role=option]').nth(1).click();
  assert.match(await page.locator('#layer-blend-button').textContent(), /Multiply|Умножение/);
  assert.deepEqual(await scene(), [blue, green, [0, 0, 0, 255]]);
  await page.locator('#layer-blend-button').click();
  await page.locator('#layer-blend-list [role=option]').first().click();
  await page.locator('#layer-previous').click();
  assert.deepEqual(await scene(), [blue, green, green]);
  await page.locator('#layer-previous').click();
  assert.deepEqual(await scene(), visible);

  await page.locator('#layer-generate').click();
  await page.locator('#layer-status[data-error="true"]').waitFor();
  const failed = await page.evaluate(() => window.layerState());
  assert.deepEqual(failed[1].image, after[1].image);
  assert.deepEqual(await scene(), visible);
  assert.equal(prompts.length, 5, 'No automatic retry after a failed generation');
}

async function checkCopy(page, open, prompts) {
  const transparent = [0, 0, 0, 0],
    green = [0, 255, 0, 255],
    yellow = [255, 255, 0, 255];
  const canvas = page.locator('#layer-canvas');
  await page.locator('#layer-add').click();
  await page.waitForFunction(() => document.getElementById('layer-canvas').style.cursor === 'crosshair');
  await canvas.click();
  await page.locator('#layer-undo:enabled').waitFor();
  await page.reload();
  await open();
  await page.locator('#layer-copy:enabled').click();
  const png = await download(page, '#layer-png');
  const readLayer = () => pixels(page, '#layer-png', true);
  assert.deepEqual(await readLayer(), [transparent, green, yellow]);
  await page.waitForFunction(() => document.getElementById('layer-canvas').style.cursor === 'grab');
  for (let i = 0; i < 6; i++) await canvas.press('Shift+ArrowLeft');
  assert.deepEqual(await readLayer(), [transparent, transparent, transparent]);
  await page.locator('#layer-delete').click();
  await page.locator('#layer-file').setInputFiles({ name: 'Cutout.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => window.layerState().at(-1).name === 'Cutout');
  assert.deepEqual(await readLayer(), [transparent, green, yellow]);
  await page.locator('#layer-delete').click();
  assert.equal(prompts.length, 5, 'Copy and import must not trigger the generator');

  await page.locator('.layer-select').last().click();
  await page.locator('#layer-prompt').fill('Pink sky');
  await page.locator('#layer-generate').click();
  await page.waitForFunction(() => window.layerState()[0]?.image.filename === 'frame-5.png');
  assert.deepEqual(prompts[5][11].inputs.latent_image, ['7', 0]);
  assert.deepEqual(await pixels(page, conditioning(prompts[5]), true), [transparent, green, yellow]);
  assert.deepEqual(await pixels(page, '#scene-png', true), [[255, 0, 255, 255], green, yellow]);
}

async function checkStudio(page, url, prompts, mobile) {
  await page.addInitScript(() => {
    window.WebSocket = class extends EventTarget {
      static CLOSED = 3;
      readyState = 1;
      constructor() {
        super();
        setTimeout(() => this.dispatchEvent(new Event('open')), 0);
      }
    };
    window.layerState = () => {
      const state = JSON.parse(localStorage.getItem('flux-studio-v2'));
      return state.chats.find((chat) => chat.id === state.activeId)?.layerScene?.layers;
    };
  });
  const open = async () => {
    await page.locator('#app[data-connection="online"]').waitFor();
    await page.locator('#layers-open').click();
    await page.locator('#layers-dialog[open]').waitFor();
  };
  const generate = async (prompt, index) => {
    await page.locator('#layer-prompt').fill(prompt);
    await page.locator('#layer-generate').click();
    await page.waitForFunction(
      (i) => window.layerState()?.[i ? 1 : 0]?.image?.filename === `frame-${i}.png`,
      index,
    );
    assert.equal(prompts.length, index + 1);
  };
  await page.goto(url);
  await open();
  await generate('A blue backdrop', 0);
  assert.equal(prompts[0][54], undefined);
  await page.locator('#layer-add').click();
  const canvas = page.locator('#layer-canvas');
  await page.waitForFunction(() => document.getElementById('layer-canvas').style.cursor === 'crosshair');
  if (mobile) await canvas.tap();
  else await canvas.click();
  await generate('A red balloon', 1);
  assert.equal(prompts[1][54].class_type, 'SetLatentNoiseMask');
  assert.deepEqual(prompts[1][13].inputs.images, ['12', 0]);
  const blue = [0, 0, 255, 255];
  assert.deepEqual(await pixels(page, '#scene-png'), [blue, [255, 0, 0, 255]]);
  const first = await page.evaluate(() => window.layerState());
  await page.locator('#layer-seed').fill('0');
  await generate('A green balloon', 2);
  assert.equal(prompts[2][11].inputs.seed, 0);
  await page.locator('#layer-fix').click();
  assert.deepEqual(
    await pixels(page, conditioning(prompts[2])),
    [blue, blue],
    'Do not condition on the old red balloon',
  );
  const next = await page.evaluate(() => window.layerState());
  assert.equal(next.length, 2);
  assert.deepEqual(next[0], first[0]);
  assert.ok(next[1].mask);
  assert.equal(next[1].id, first[1].id);
  assert.deepEqual(await pixels(page, '#layer-png'), [
    [0, 0, 0, 0],
    [0, 255, 0, 255],
  ]);
  await page.locator('#layer-opacity').fill('50');
  await page.waitForFunction(() => window.layerState()?.[1]?.opacity === 0.5);
  checkPsd(await download(page, '#layer-psd'), 2);
  await page.locator('#layer-close').click();
  await page.locator('#layers-dialog').waitFor({ state: 'hidden' });
  await page.reload();
  await open();
  const [corner, center] = await pixels(page, '#scene-png');
  assert.deepEqual(corner, blue);
  assert.ok(Math.abs(center[1] - 127.5) <= 1.5 && Math.abs(center[2] - 127.5) <= 1.5 && center[3] === 255);
  assert.equal(prompts.length, 3, 'Editing opacity, exporting and reloading must never submit a job');
  await checkOverlap(page, prompts, generate);
  await checkCopy(page, open, prompts);
}

for (const engine of [chromium, webkit]) {
  const mobile = engine === webkit;
  const browser = await engine.launch({ headless: true });
  const prompts = [];
  const errors = [];
  let server;
  try {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      hasTouch: mobile,
      locale: mobile ? 'ru-RU' : 'en-US',
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10000);
    page.on('pageerror', (error) => errors.push(error.message));
    server = layerServer(await page.evaluate(fixtures), prompts, errors);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await checkStudio(page, `http://127.0.0.1:${server.address().port}/flux/`, prompts, mobile);
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      engine.name(),
      'layer creation, context, seed, version swap, blend, masking, import, failure recovery, PNG and PSD',
    );
  } finally {
    await browser.close();
    server?.closeAllConnections();
    server?.close();
  }
}
