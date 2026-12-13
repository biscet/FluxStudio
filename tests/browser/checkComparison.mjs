import assert from 'node:assert/strict';

const file = (name, type = 'input') => ({ filename: `compare-${name}.png`, type, width: 640, height: 480 });
const main = { ...file('original'), role: 'main', editMask: file('mask') };
const secondary = { ...file('other'), role: 'reference', editMask: file('other-mask') };

// Keep the composer's current photo distinct from the original saved with these two variants.
function withEdits(saved) {
  const state = JSON.parse(saved);
  const chat = state.chats.find((item) => item.id === state.activeId);
  const result = (id, reference, batchId = id) => ({
    id,
    batchId,
    role: 'assistant',
    status: 'done',
    settings: chat.settings,
    text: 'Правка по маске',
    image: file(id, 'output'),
    reference,
  });
  chat.messages.push(
    result('edit-a', [main, secondary], 'edits'),
    result('edit-b', [main, secondary], 'edits'),
    result('orphan', [{ ...main, filename: 'compare-missing.png' }]),
  );
  return JSON.stringify(state);
}

function syncHistory(value) {
  const key = 'flux-studio-v2';
  localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
}

async function servePhoto(route) {
  const name = new URL(route.request().url()).searchParams.get('filename');
  if (name === 'compare-missing.png') return route.fulfill({ status: 404, body: '' });
  const selection =
    name === 'compare-mask.png' ? '<rect x="160" y="120" width="320" height="240" fill="white"/>' : '';
  const color = name.includes('mask') ? 'black' : name.includes('edit') ? '#326496' : '#976a3c';
  return route.fulfill({
    contentType: 'image/svg+xml',
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="${color}"/>${selection}</svg>`,
  });
}

async function drag(page, x, y, dx, touch = false) {
  if (!touch) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 4 });
    await page.mouse.up();
    return;
  }
  // The shared render fixture has no touch emulation. Enable it only for this Chromium gesture.
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await session.detach();
  }
}

async function alignedBounds(page) {
  const result = await page.locator('#full-image').boundingBox();
  for (const id of ['compare-source', 'compare-mask']) {
    const box = await page.locator('#' + id).boundingBox();
    for (const key of ['x', 'y', 'width', 'height'])
      assert.ok(Math.abs(box[key] - result[key]) <= 1, `${id} must share the result's ${key}`);
  }
  return result;
}

async function exerciseComparison(page, engine) {
  const divider = page.locator('#compare-divider');
  await divider.waitFor();
  assert.match(await page.locator('#compare-source').getAttribute('src'), /compare-original\.png/);
  assert.equal(await divider.getAttribute('aria-valuenow'), '50');
  await divider.press('ArrowLeft');
  assert.equal(await divider.getAttribute('aria-valuenow'), '49');
  const handle = await divider.boundingBox();
  await drag(page, handle.x + handle.width / 2, handle.y + handle.height / 2, 64, engine.name() === 'chromium');
  await page.waitForFunction(() => {
    const slider = document.querySelector('#compare-divider');
    return Number(slider.getAttribute('aria-valuenow')) > 50;
  });

  const mask = page.locator('#compare-mask');
  await page.locator('#compare-mask-toggle').click();
  await mask.waitFor();
  assert.ok(
    await mask.evaluate((canvas) => {
      const { width, height } = canvas;
      const row = canvas.getContext('2d').getImageData(0, Math.floor(height / 2), width, 1).data;
      const edge = row.some((value, i) => i % 4 === 3 && value && Math.abs(i / 4 - width / 4) < width / 20);
      return edge && row[Math.floor(width / 2) * 4 + 3] === 0;
    }),
    'Outline the main mask edge and leave its center transparent',
  );
  const original = await alignedBounds(page);
  await page.locator('#compare-zoom-in').click();
  const zoomed = await alignedBounds(page);
  assert.ok(zoomed.width > original.width);
  await drag(page, original.x + original.width / 4, original.y + original.height / 2, 30);
  assert.ok((await alignedBounds(page)).x > zoomed.x);
  await page.locator('#compare-mask-toggle').click();
  await mask.waitFor({ state: 'hidden' });
}

export async function checkComparison(page, engine) {
  const saved = await page.evaluate(() => localStorage.getItem('flux-studio-v2'));
  const photos = /\/flux-api\/view\?.*filename=compare-/;
  const toggle = page.locator('#compare-toggle');
  const close = async () => {
    await page.locator('#image-close').click();
    await page.locator('#image-dialog').waitFor({ state: 'hidden' });
  };
  await page.route(photos, servePhoto);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await page.evaluate(syncHistory, withEdits(saved));
    const gallery = page.locator('[data-series-id="edits"]');
    await gallery.locator('.film-thumb').nth(1).click();
    await gallery.locator('.image-frame').click();
    await toggle.click();
    await exerciseComparison(page, engine);
    assert.equal(await page.locator('#full-download').getAttribute('download'), 'compare-edit-b.png');
    await close();

    await page.locator('[data-series-id="orphan"] .image-frame').click();
    await toggle.click();
    await toggle.waitFor({ state: 'hidden' });
    await page.locator('#full-image').waitFor();
    assert.match(await page.locator('#full-image').getAttribute('src'), /compare-orphan\.png/);
    assert.match(await page.locator('#full-download').getAttribute('href'), /compare-orphan\.png.*download=1/);
    await close();

    await gallery.locator('.film-thumb').first().click();
    await gallery.locator('.image-frame').click();
    await toggle.click();
    await page.locator('#compare-divider').waitFor();
    assert.equal(await page.locator('#compare-divider').getAttribute('aria-valuenow'), '50');
    assert.equal(await page.locator('#full-download').getAttribute('download'), 'compare-edit-a.png');
    await close();

    await page.locator('[data-series-id="old"] .image-frame').click();
    await page.locator('#full-image').waitFor();
    assert.ok(await toggle.isHidden());
    assert.ok(await page.locator('#compare-divider').isHidden());
    await close();
  } finally {
    await page.evaluate(syncHistory, saved);
    await page.unroute(photos, servePhoto);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
}
