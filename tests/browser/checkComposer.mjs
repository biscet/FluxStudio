import assert from 'node:assert/strict';
import { join } from 'node:path';
export async function checkComposer({ page, engine, viewport, errors, writes }) {
  // Long drafts must grow/shrink without overflowing the viewport; persist on reload.
  await page.locator('#prompt').fill('Строка\n'.repeat(50));
  await page.locator('#prompt').press('End');
  await page.locator('#prompt').pressSequentially('конец');
  assert.ok(
    await page.evaluate(() => {
      const prompt = document.getElementById('prompt'),
        rect = prompt.getBoundingClientRect();
      return (
        rect.height <= (innerWidth < 700 ? 116 : 161) &&
        rect.bottom < innerHeight &&
        document.documentElement.scrollWidth <= innerWidth
      );
    }),
  );
  await page.locator('#prompt').fill('Сохранённый черновик');
  await page.waitForTimeout(350);
  await page.reload();
  await page.waitForSelector('#app[data-connection="online"]');
  assert.equal(await page.locator('#prompt').inputValue(), 'Сохранённый черновик');
  if (viewport.width < 700) await page.locator('#menu-button').click();
  await page.getByRole('button', { name: 'Обновление другого чата', exact: true }).click();
  assert.equal(await page.locator('#prompt').inputValue(), 'Другой черновик');
  assert.equal(await page.locator('.empty').count(), 1);
  const model = page.locator('#composer #model-select-button');
  await model.click();
  const models = page.getByRole('listbox', { name: 'Модель', exact: true });
  assert.equal(await models.getByRole('option').count(), 3);
  assert.match(await models.getByRole('option', { name: /LTX/ }).innerText(), /Q8_0/);
  const modelBox = await model.boundingBox(),
    sendBox = await page.locator('#send').boundingBox();
  assert.ok(sendBox.x - modelBox.x - modelBox.width >= 0 && sendBox.x - modelBox.x - modelBox.width <= 10);
  assert.equal(await models.getByRole('option', { name: /Wan 2.2/ }).getAttribute('aria-disabled'), 'true');
  await model.press('End');
  await model.press('Enter');
  assert.equal(await page.locator('#model-select').inputValue(), 'ltx23');
  assert.equal(await page.locator('#empty-title').textContent(), 'Новое видео');
  assert.ok(await page.locator('#variant-count-button').isHidden());
  await page.locator('#settings-button').click();
  assert.ok(await page.locator('#count-field').isHidden());
  const fps = page.locator('#fps-button');
  await fps.click();
  await fps.press('Escape');
  assert.ok(await page.locator('#settings-dialog').isVisible());
  await page.locator('#fps-list').waitFor({ state: 'hidden' });
  await fps.click();
  await page.locator('#fps-list').getByRole('option', { name: '30 кадр/с' }).click();
  await page.locator('#duration-button').click();
  await page.locator('#duration-list').getByRole('option', { name: '9 с', exact: true }).click();
  await page.locator('#settings-done').click();
  await page.locator('#settings-dialog').waitFor({ state: 'hidden' });
  await model.click();
  await models.getByRole('option', { name: /Noct-Q V4/ }).click();
  assert.ok(await page.locator('#variant-count-button').isVisible());
  await page.locator('#variant-count-button').click();
  await page.locator('#variant-count-list').getByRole('option', { name: '3 кадра' }).click();
  await model.click();
  await models.getByRole('option', { name: /LTX/ }).click();
  await page.locator('#settings-button').click();
  assert.equal(await page.locator('#fps').inputValue(), '30');
  assert.equal(await page.locator('#duration').inputValue(), '9');
  await page.locator('#settings-done').click();
  await page.locator('#settings-dialog').waitFor({ state: 'hidden' });
  await model.click();
  await page.locator('#prompt').click();
  await models.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#prompt').inputValue(), 'Другой черновик');
  if (process.env.FLUX_SCREENSHOT_DIR) {
    const path = (name) => join(process.env.FLUX_SCREENSHOT_DIR, engine.name() + '-' + name + '.png');
    await page.screenshot({ path: path('composer') });
    await model.click();
    await page.screenshot({ path: path('models') });
    await model.press('Escape');
    await page.locator('#settings-button').click();
    await page.screenshot({ path: path('settings'), animations: 'disabled' });
    await page.locator('#settings-done').click();
    await page.locator('#settings-dialog').waitFor({ state: 'hidden' });
  }
  if (viewport.width < 700) await page.locator('#menu-button').click();
  await page.getByRole('button', { name: 'Проверка рендера', exact: true }).click();
  assert.equal(await page.locator('#prompt').inputValue(), 'Сохранённый черновик');
  assert.equal(await page.locator('.gallery').count(), 2);
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.result-image')].every((img) => img.complete && img.naturalWidth > 0),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  if (process.env.FLUX_SCREENSHOT_DIR)
    await page.screenshot({
      path: join(process.env.FLUX_SCREENSHOT_DIR, `${engine.name()}-${viewport.width}.png`),
      animations: 'disabled',
    });
  console.log(
    `PASS ${engine.name()} ${viewport.width}x${viewport.height}: typing, health, storage, completion, focus, scroll, selection, references, settings, reload; no API writes`,
  );
}
