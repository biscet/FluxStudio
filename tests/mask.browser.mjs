// Isolated browser storage and mocked APIs: no requests reach the GPU server.
import assert from 'node:assert/strict';
import { createMaskServer } from './helpers/mask-server.mjs';
import { DEFAULTS, makePrompt } from '../public/core.js';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { server, uploads, submissions, slowSave, slowPhotos, releasePhoto, failures } = createMaskServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  const engine = process.env.MASK_BROWSER === 'webkit' ? webkit : chromium;
  browser = await engine.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  });
  const context = await browser.newContext({
    locale: 'ru-RU',
    viewport: engine === webkit ? { width: 390, height: 844 } : { width: 1280, height: 900 },
  });
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  const refs = Array.from({ length: 4 }, (_, i) => ({
    filename: `reference${i}.png`,
    type: 'input',
    width: 320,
    height: 192,
  }));
  await context.addInitScript(
    ({ refs, defaults }) => {
      if (!localStorage.getItem('flux-studio-v2'))
        localStorage.setItem(
          'flux-studio-v2',
          JSON.stringify({
            version: 1,
            clientId: 'mask-test',
            activeId: 'mask',
            chats: [
              {
                id: 'mask',
                title: 'Mask test',
                created: 1,
                updated: 1,
                settings: defaults,
                draft: '',
                referenceMode: 'picked',
                reference: refs,
                messages: [],
              },
            ],
          }),
        );
      window.WebSocket = class extends EventTarget {
        static CLOSED = 3;
        readyState = 1;
        constructor() {
          super();
          setTimeout(() => this.dispatchEvent(new Event('open')), 0);
        }
        close() {
          this.readyState = 3;
        }
      };
    },
    { refs, defaults: DEFAULTS },
  );
  await page.goto(`http://127.0.0.1:${server.address().port}/flux/`, { waitUntil: 'domcontentloaded' });
  const viewport = page.viewportSize();
  for (const width of new Set([viewport.width, 320])) {
    await page.setViewportSize({ width, height: viewport.height });
    const row = page.locator('#context-row');
    const strip = row.locator('.attachment-strip');
    const masks = row.getByRole('button', { name: 'Маски', exact: true });
    const clear = row.getByRole('button', { name: 'С нуля', exact: true });
    await masks.waitFor();
    const [panel, top, bottom, rail] = await Promise.all(
      [row, masks, clear, strip].map((item) => item.boundingBox()),
    );
    assert.ok(Math.abs(top.x + top.width - panel.x - panel.width) <= 1, 'actions sit at the right edge');
    assert.ok(Math.abs(top.x - bottom.x) <= 1 && Math.abs(top.width - bottom.width) <= 1);
    assert.ok(top.y + top.height <= bottom.y && rail.x + rail.width <= top.x);
    assert.equal(await strip.locator('.context-thumb').count(), 4);
    await strip.evaluate((node) => {
      node.scrollLeft = node.scrollWidth;
    });
    assert.equal((await masks.boundingBox()).x, top.x, 'actions stay fixed as photos scroll');
    await strip.evaluate((node) => {
      node.scrollLeft = 0;
    });
  }
  await page.setViewportSize(viewport);
  const dialog = page.locator('#mask-dialog'),
    canvas = page.locator('#mask-canvas');
  const ready = page.locator('#mask-stage[data-state="ready"]');
  const dialogBoxes = () =>
    page.evaluate(() =>
      ['#mask-dialog', '.mask-stage', '#mask-tools', '.mask-dialog .dialog-footer'].map((selector) => {
        const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      }),
    );
  const open = async () => {
    await page.getByRole('button', { name: 'Маски', exact: true }).click();
    await ready.waitFor();
  };
  const select = async (index) => {
    await page.locator('.mask-photo').nth(index).click();
    await ready.waitFor();
  };
  const stroke = async (fraction) => {
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width * fraction, box.y + box.height / 2);
  };
  await page.getByRole('button', { name: 'Маски', exact: true }).click();
  const feedback = page.locator('#mask-stage[data-feedback] .mask-notice');
  await feedback.waitFor();
  await dialog.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
  const geometry = await dialogBoxes();
  assert.ok(await canvas.isHidden());
  slowPhotos[0].resolve();
  await ready.waitFor();
  assert.deepEqual(await dialogBoxes(), geometry, 'first image leaves the dialog and tools in place');

  await page.locator('.mask-photo').nth(1).click();
  await feedback.waitFor();
  assert.equal(await canvas.evaluate((node) => node.inert && node.width === 320), true);
  assert.deepEqual(await dialogBoxes(), geometry);
  await select(2);
  slowPhotos[1].resolve();
  await select(1);
  assert.deepEqual(await canvas.evaluate((node) => [node.width, node.height]), [180, 640]);
  const portrait = await canvas.boundingBox();
  assert.ok(
    Math.abs(portrait.width / portrait.height - 180 / 640) < 0.01,
    'canvas keeps the aspect ratio used by brush coordinates',
  );
  assert.deepEqual(await dialogBoxes(), geometry, 'portrait and landscape share the frame');

  await page.locator('.mask-photo').nth(3).click();
  await page.locator('#mask-retry').waitFor();
  assert.deepEqual(await dialogBoxes(), geometry);
  failures.lastPhoto = false;
  await page.locator('#mask-retry').click();
  await ready.waitFor();
  assert.deepEqual(await dialogBoxes(), geometry);
  await select(0);
  assert.equal(await page.locator('#mask-stage[data-feedback]').count(), 0, 'cached photo switches immediately');
  assert.equal(await page.locator('.mask-photo').count(), 4);
  await stroke(0.5);
  await select(2);
  await stroke(0.75);
  if (process.env.FLUX_SCREENSHOT_DIR)
    await page.screenshot({ path: process.env.FLUX_SCREENSHOT_DIR + '/masks-' + engine.name() + '.png' });
  await select(0);
  assert.ok(await page.locator('#mask-undo').isEnabled());
  failures.nextMask = true;
  await page.locator('#mask-save').click();
  await page.locator('#mask-stage[data-state="saving"][data-feedback]').waitFor();
  assert.deepEqual(await dialogBoxes(), geometry);
  if (process.env.FLUX_SCREENSHOT_DIR)
    await page.screenshot({ path: process.env.FLUX_SCREENSHOT_DIR + '/mask-saving-' + engine.name() + '.png' });
  slowSave.resolve();
  await page.getByText('Ошибка сохранения маски', { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('flux-studio-v2')).chats[0].reference.filter((r) => r.editMask).length,
    ),
    0,
  );
  await page.locator('#mask-save').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(uploads.length, 2, 'retry reuses the already uploaded first mask');
  const pixels = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return {
      size: [image.width, image.height],
      selected: [...ctx.getImageData(160, 96, 1, 1).data],
      outside: [...ctx.getImageData(4, 4, 1, 1).data],
    };
  }, uploads[0].toString('base64'));
  assert.deepEqual(pixels, { size: [320, 192], selected: [255, 255, 255, 255], outside: [0, 0, 0, 255] });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('flux-studio-v2')).chats[0]);
  assert.equal(saved.reference.length, 4);
  assert.equal(saved.reference[0].filename, refs[0].filename);
  assert.deepEqual(
    saved.reference.map((r) => r.editMask?.filename),
    ['mask-1.png', undefined, 'mask-2.png', undefined],
  );
  const graph = makePrompt('Make the selected object red', saved.settings, saved.reference, 42).prompt;
  assert.equal(graph[graph['11'].inputs.latent_image[0]].class_type, 'SetLatentNoiseMask');
  assert.equal(graph[graph['6'].inputs.image_3[0]].class_type, 'ImageCompositeMasked');
  await page.reload();
  await open();
  await select(2);
  const at = async (x) => canvas.evaluate((el, x) => [...el.getContext('2d').getImageData(x, 96, 1, 1).data], x);
  assert.notDeepEqual(await at(240), await at(160));
  await page.locator('#mask-clear').click();
  await select(0);
  await select(2);
  assert.deepEqual(await at(240), await at(160));
  await page.locator('#mask-save').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(uploads.length, 2, 'clearing a reference mask uploads nothing');
  const remaining = await page.evaluate(
    () => JSON.parse(localStorage.getItem('flux-studio-v2')).chats[0].reference,
  );
  assert.deepEqual(
    remaining.map((r) => r.editMask?.filename),
    ['mask-1.png', undefined, undefined, undefined],
  );
  await page.getByRole('button', { name: 'Убрать фото 4', exact: true }).click();
  await page.getByRole('button', { name: 'Убрать фото 3', exact: true }).click();
  await page
    .locator('#file-input')
    .setInputFiles(['one.png', 'two.png'].map((name) => ({ name, mimeType: 'image/png', buffer: uploads[0] })));
  await page.locator('#composer .upload-card').first().waitFor();
  assert.equal(await page.locator('.upload-card img').count(), 2);
  assert.equal(await page.locator('.context-thumb').count(), 2);
  assert.match(await page.locator('#upload-list').innerText(), /one.png/);
  assert.equal(await page.locator('.upload-meter').count(), 2);
  failures.photo = true;
  releasePhoto();
  await page.locator('.upload-error').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.context-thumb').length === 3);
  await page.locator('.upload-retry').click();
  await page.locator('#upload-list').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.context-thumb').count(), 4);
  const tiles = page.locator('.attachment-tile');
  const roleAction = async (index, label) => {
    await tiles.nth(index).locator('.photo-role').click();
    await tiles.nth(index).getByRole('button', { name: label, exact: true }).click();
  };
  const photos = () => page.evaluate(() => JSON.parse(localStorage.getItem('flux-studio-v2')).chats[0].reference);
  await page.locator('#prompt').fill('Лицо @Image1, свет @Image2');
  await roleAction(1, 'Сделать основным');
  assert.equal((await photos())[0].filename, refs[1].filename);
  assert.equal((await photos())[1].editMask.filename, 'mask-1.png');
  assert.equal(await page.locator('#prompt').inputValue(), 'Лицо @Image2, свет @Image1');

  if (engine === chromium) {
    await tiles.nth(1).locator('.attachment-preview').dragTo(tiles.nth(0).locator('.attachment-preview'));
  } else {
    await roleAction(1, 'Сдвинуть влево');
  }
  assert.equal((await photos())[0].filename, refs[0].filename);
  assert.equal(await page.locator('#prompt').inputValue(), 'Лицо @Image1, свет @Image2');
  await roleAction(0, 'Только референсы');
  await roleAction(0, 'Сдвинуть вправо');
  await page.reload();
  await tiles.first().waitFor();
  assert.ok((await photos()).every((ref) => ref.role === 'reference'));
  assert.ok((await tiles.locator('.photo-role').allTextContents()).every((label) => label === 'Референс'));
  await tiles.first().locator('.photo-role').click();
  await page.locator('#prompt').click();
  assert.equal(await page.locator('.photo-menu:popover-open').count(), 0);
  await open();
  await select(1);
  assert.equal(await page.locator('.mask-photo small').first().textContent(), 'Референс');
  assert.match(await page.locator('#mask-status').textContent(), /референс/);
  await page.locator('#mask-close').click();
  await dialog.waitFor({ state: 'hidden' });
  if (process.env.FLUX_SCREENSHOT_DIR)
    await page.screenshot({ path: process.env.FLUX_SCREENSHOT_DIR + '/roles-' + engine.name() + '.png' });
  const queued = page.waitForResponse((resp) => new URL(resp.url()).pathname === '/flux-api/prompt');
  await page.locator('#send').click();
  await queued;
  assert.equal(submissions.length, 1);
  const generated = submissions[0].prompt;
  assert.equal(generated[generated['11'].inputs.latent_image[0]].class_type, 'NoctEmptyLatent');
  assert.equal(generated[generated['6'].inputs.image_2[0]].class_type, 'ImageCompositeMasked');
  assert.match(generated['6'].inputs.prompt, /Лицо image 2, свет image 1/);
  assert.deepEqual(errors, []);
  console.log(
    'PASS ' +
      engine.name() +
      ': stable editor during loading, errors, retry and save, per-photo drafts and undo, atomic retry, reload, targeted removal, attachment uploads, photo roles, reorder and references-only submission.',
  );
} finally {
  slowPhotos.forEach((gate) => gate.resolve());
  slowSave.resolve();
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
