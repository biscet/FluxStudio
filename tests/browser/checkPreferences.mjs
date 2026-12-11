import assert from 'node:assert/strict';
import { join } from 'node:path';
export async function checkPreferences({ page, engine, viewport, errors }) {
  let posted = 0;
  await page.route('**/flux-api/prompt', (route) => {
    posted++;
    return route.fulfill({ json: { prompt_id: route.request().postDataJSON().prompt_id } });
  });
  if (viewport.width < 700) await page.locator('#header-new').click();
  else await page.locator('#new-chat').click();
  await page.evaluate(() => {
    window.entrances = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.matches('.message')) window.entrances.push(this.className);
      return animate.apply(this, args);
    };
  });
  await page.locator('#prompt').fill('Новый промпт');
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/flux-api/prompt')),
    page.locator('#send').click(),
  ]);
  await page.locator('.message.user').waitFor();
  await page.locator('.exposure-proof').waitFor();
  if (process.env.FLUX_SCREENSHOT_DIR)
    await page.screenshot({
      path: join(process.env.FLUX_SCREENSHOT_DIR, engine.name() + '-progress.png'),
      animations: 'disabled',
    });
  await page.waitForFunction(() => window.entrances.length === 2);
  assert.equal(posted, 1);
  assert.deepEqual(errors, []);
  const openPreferences = async () => {
    if (viewport.width < 700) await page.locator('#menu-button').click();
    await page.locator('#preferences-button').click();
    await page.locator('#preferences-dialog[open]').waitFor();
  };
  await openPreferences();
  const prefs = page.locator('#preferences-dialog');
  assert.ok(await prefs.getByRole('radio', { name: 'Тёмная' }).isChecked());
  if (process.env.FLUX_SCREENSHOT_DIR)
    await prefs.screenshot({
      path: join(process.env.FLUX_SCREENSHOT_DIR, engine.name() + '-preferences-dark.png'),
      animations: 'disabled',
    });
  await prefs.getByText('Светлая', { exact: true }).click();
  await prefs.getByRole('switch', { name: 'Уменьшить анимацию' }).check();
  await prefs.getByRole('switch', { name: /Отправлять по Enter/ }).uncheck();
  await prefs.getByRole('combobox', { name: /Уведомления/ }).click();
  await prefs.getByRole('option', { name: 'Выключены' }).click();
  assert.equal(await prefs.evaluate((node) => getComputedStyle(node).colorScheme), 'light');
  assert.ok(await prefs.locator('select').isHidden());
  if (process.env.FLUX_SCREENSHOT_DIR)
    await page.screenshot({
      path: join(process.env.FLUX_SCREENSHOT_DIR, engine.name() + '-preferences-light.png'),
      animations: 'disabled',
    });
  await prefs.getByRole('button', { name: 'Готово' }).click();
  await prefs.waitFor({ state: 'hidden' });
  await page.reload();
  await page.locator('#startup').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(
    await page.locator('.exposure-proof').evaluate((n) => getComputedStyle(n, '::after').animationName),
    'none',
  );
  await page.locator('#prompt').fill('Строка');
  await page.locator('#prompt').press('Enter');
  assert.equal(await page.locator('#prompt').inputValue(), 'Строка\n');
  await openPreferences();
  assert.ok(await prefs.getByRole('radio', { name: 'Светлая' }).isChecked());
  assert.equal(await prefs.locator('select').inputValue(), 'off');
  assert.ok(await prefs.getByRole('switch', { name: 'Уменьшить анимацию' }).isChecked());
  await prefs.press('Escape');
  await prefs.waitFor({ state: 'hidden' });
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    viewport.width < 700 ? 'menu-button' : 'preferences-button',
  );
  assert.deepEqual(errors, []);
  console.log(
    'PASS',
    engine.name(),
    'studio preferences, light theme, shortcuts, notifications, motion and persistence',
  );
  await openPreferences();
  const originalDraft = await page.locator('#prompt').inputValue();
  const chatName = await page.locator('#header-title').textContent();
  const requestsBeforeSwitch = posted;
  await prefs.getByText('English', { exact: true }).click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.ok(await prefs.getByRole('heading', { name: 'Settings' }).isVisible());
  assert.ok(await prefs.getByRole('combobox', { name: 'Notifications, Off' }).isVisible());
  await prefs.getByRole('button', { name: 'Done' }).click();
  await prefs.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#header-title').textContent(), chatName);
  assert.equal(await page.locator('#prompt').inputValue(), originalDraft);
  assert.equal(await page.locator('.progress-track').first().getAttribute('aria-label'), 'Generation progress');
  await page.reload();
  await page.locator('#startup').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await page.locator('#settings-button').click();
  const parameters = page.locator('#settings-dialog');
  await parameters.getByText('Model settings', { exact: true }).click();
  assert.ok(await parameters.getByRole('combobox', { name: /Sampling profile/ }).isVisible());
  await parameters.getByRole('button', { name: 'Done' }).click();
  await parameters.waitFor({ state: 'hidden' });
  await openPreferences();
  await prefs.getByText('Русский', { exact: true }).click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  assert.ok(await prefs.getByRole('button', { name: 'Готово' }).isVisible());
  assert.equal(posted, requestsBeforeSwitch);
  assert.deepEqual(errors, []);
  console.log('PASS', engine.name(), 'language switching, saved language, existing chat and pending generation');
}
