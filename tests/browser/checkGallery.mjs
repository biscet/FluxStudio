import assert from 'node:assert/strict';
import { checkComparison } from './checkComparison.mjs';
export async function checkGallery({ page, engine, finished, errors }) {
  const gallery = page.locator('[data-series-id="series"]');
  assert.ok(await page.locator('#model-select-button').isDisabled());
  const track = gallery.getByRole('progressbar');
  await track.waitFor();
  assert.equal(await track.getAttribute('aria-valuenow'), null);
  await page.evaluate(() =>
    window.testSocket.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ type: 'progress', data: { prompt_id: 'prompt-second', value: 3, max: 8 } }),
      }),
    ),
  );
  await page.waitForSelector('[role="progressbar"][aria-valuenow="38"]');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await track.locator('span').evaluate((node) => getComputedStyle(node).animationName), 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await gallery.getByRole('button', { name: 'Вариант 1', exact: true }).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('img:not([loading="lazy"])')].every((img) => img.complete),
  );
  await gallery.locator('summary').click();
  await gallery.locator('.image-meta').waitFor();
  assert.match(await gallery.locator('.image-meta').innerText(), /Noct-Q V4 fixture/);
  await page.locator('.masthead').click({ position: { x: 2, y: 2 } });
  await gallery.locator('.image-meta').waitFor({ state: 'hidden' });
  await gallery.locator('summary').click();
  await gallery.locator('summary').press('Escape');
  await gallery.locator('.image-meta').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Вставить @Image1', exact: true }).click();
  assert.match(await page.locator('#prompt').inputValue(), /@Image1/);
  await page.locator('#prompt').fill('');
  await page.locator('#prompt').focus();
  await page.evaluate(() => {
    window.kept = {
      attachment: document.querySelector('.context-thumb'),
      send: document.querySelector('#send svg'),
      old: document.querySelector('[data-series-id="old"] .result-image'),
      selected: document.querySelector('[data-series-id="series"] .result-image'),
      details: document.querySelector('[data-series-id="series"] details'),
      sidebar: document.querySelector('.chat-item'),
      user: document.querySelector('.message.user'),
    };
    window.remounts = 0;
    window.renderObserver = new MutationObserver((records) => {
      window.remounts += records.filter((r) => r.type === 'childList').length;
    });
    for (const id of ['context-row', 'send'])
      window.renderObserver.observe(document.getElementById(id), { childList: true, subtree: true });
  });
  await page
    .locator('#prompt')
    .pressSequentially('Проверка текста без мигания: новый свет и мягкие тени.', { delay: 10 });
  const typing = await page.evaluate(() => ({
    remounts: window.remounts,
    attachment: window.kept.attachment === document.querySelector('.context-thumb'),
    send: window.kept.send === document.querySelector('#send svg'),
    focus: document.activeElement.id,
    caret: document.querySelector('#prompt').selectionStart,
    length: document.querySelector('#prompt').value.length,
  }));
  console.log(engine.name(), 'typing', typing);
  assert.equal(typing.remounts, 0, 'Typing must not rebuild attachments or the send icon');
  assert.ok(typing.attachment && typing.send);
  assert.equal(typing.focus, 'prompt');
  assert.equal(typing.caret, typing.length);

  // Repeated health updates and cross-tab synchronization must preserve DOM, focus and scroll.
  await page.evaluate(() => {
    const box = document.getElementById('messages');
    box.scrollTop = 5;
    window.savedTop = box.scrollTop;
    const prompt = document.getElementById('prompt');
    prompt.setSelectionRange(4, 9);
    window.testSocket.dispatchEvent(new Event('open'));
    const state = JSON.parse(localStorage.getItem('flux-studio-v2'));
    state.chats[0].draft = prompt.value;
    state.chats[1].title = 'Обновление другого чата';
    window.dispatchEvent(new StorageEvent('storage', { key: 'flux-studio-v2', newValue: JSON.stringify(state) }));
  });
  await page.waitForTimeout(150);
  assert.ok(
    await page.evaluate(
      () =>
        !window.kept.details.open &&
        window.kept.details.isConnected &&
        window.kept.user.isConnected &&
        window.kept.sidebar.isConnected &&
        document.activeElement.id === 'prompt' &&
        document.querySelector('#prompt').selectionStart === 4 &&
        document.querySelector('#prompt').selectionEnd === 9 &&
        Math.abs(document.querySelector('#messages').scrollTop - window.savedTop) <= 1,
    ),
  );

  // A different frame completes via the real polling/settle path while variant 1 stays selected.
  finished.set('prompt-second', 'second');
  await page.evaluate(() =>
    window.testSocket.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ type: 'execution_success', data: { prompt_id: 'prompt-second' } }),
      }),
    ),
  );
  await page.waitForSelector('[data-series-id="series"] .film-thumb:nth-child(2) img');
  assert.ok(
    await page.evaluate(
      () =>
        window.kept.old.isConnected &&
        window.kept.selected.isConnected &&
        !window.kept.details.open &&
        window.kept.details.isConnected &&
        document.querySelector('[data-series-id="series"] .film-thumb').getAttribute('aria-pressed') === 'true',
    ),
  );
  assert.ok(await page.locator('#toast').isHidden(), 'Wait for the whole series before notifying');
  finished.set('prompt-third', 'third');
  await page.evaluate(() =>
    window.testSocket.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ type: 'execution_success', data: { prompt_id: 'prompt-third' } }),
      }),
    ),
  );
  await page.waitForSelector('[data-series-id="series"] .film-thumb:nth-child(3) img');
  assert.match(await page.locator('#toast').innerText(), /Готово 3 из 3/);
  await page.waitForFunction(() => !document.querySelector('#send').disabled);
  await page.locator('#prompt').fill('');
  assert.ok(await page.locator('#send').isDisabled());
  await page.locator('#prompt').fill('Черновик после генерации');
  assert.equal(await page.locator('#send').isDisabled(), false);

  // Carousel actions still follow the selected frame after in-place updates.
  await gallery.getByRole('button', { name: 'Вариант 2', exact: true }).click();
  assert.match(await gallery.locator('.result-actions a[download]').getAttribute('href'), /second\.png/);
  await gallery.getByRole('button', { name: 'Вариант 2', exact: true }).press('End');
  assert.equal(await gallery.locator('.film-thumb:nth-child(3)').getAttribute('aria-pressed'), 'true');
  await gallery.getByRole('button', { name: 'Править', exact: true }).click();
  assert.match(await page.locator('.context-thumb').getAttribute('src'), /third\.png/);
  await checkComparison(page, engine);
  assert.deepEqual(errors, []);
  await page.getByRole('button', { name: 'Убрать фото 1', exact: true }).click();
  assert.equal(await page.locator('.context-thumb').count(), 0);
  await page.locator('#settings-button').click();
  await page.locator('#model-section > summary').click();
  await page.locator('#fixStrength').fill('0,7');
  assert.equal(await page.locator('#fixStrength').inputValue(), '0,7');
  await page.locator('#settings-done').click();
  await page.locator('#settings-dialog').waitFor({ state: 'hidden' });
}
