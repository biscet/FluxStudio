import { checkGallery } from './browser/checkGallery.mjs';
import { checkComposer } from './browser/checkComposer.mjs';
import { checkPreferences } from './browser/checkPreferences.mjs';
// Run with Playwright installed, or PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs.
// All API/WebSocket traffic is replaced by fixtures; no generation or deletion reaches a server.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { get } from 'node:https';
import { readFile } from 'node:fs/promises';
import { serveStudioAsset } from './helpers/static-server.mjs';
import { join } from 'node:path';
import { DEFAULTS } from '../public/core.js';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = createServer((req, res) => serveStudioAsset(req, res, process.env.FLUX_PUBLIC_DIR));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = process.env.FLUX_BASE_URL || `http://127.0.0.1:${server.address().port}/flux/`;
const ca = process.env.FLUX_CA_FILE ? await readFile(process.env.FLUX_CA_FILE) : null;
const photo = (name) => ({
  filename: `${name}.png`,
  type: 'output',
  subfolder: 'Studio',
  width: 640,
  height: 480,
});
const started = Date.now();
const result = (id, batchId, status = 'done') => ({
  id,
  batchId,
  role: 'assistant',
  status,
  promptId: `prompt-${id}`,
  started,
  text: 'Тестовый кадр',
  settings: { ...DEFAULTS },
  seed: 123,
  width: 640,
  height: 480,
  ...(status === 'done' ? { image: photo(id) } : {}),
});
const fixture = {
  version: 1,
  clientId: 'browser-render-test',
  activeId: 'active',
  chats: [
    {
      id: 'active',
      title: 'Проверка рендера',
      created: started,
      updated: started,
      settings: { ...DEFAULTS },
      draft: '',
      referenceMode: 'picked',
      reference: [photo('reference1'), photo('reference2')],
      messages: [
        { id: 'user-old', role: 'user', text: 'Первый кадр' },
        result('old', 'old'),
        { id: 'user-series', role: 'user', text: 'Серия' },
        result('first', 'series'),
        result('second', 'series', 'running'),
        result('third', 'series', 'pending'),
      ],
    },
    {
      id: 'other',
      title: 'Другой чат',
      created: 1,
      updated: 1,
      settings: { ...DEFAULTS },
      draft: 'Другой черновик',
      referenceMode: 'none',
      reference: null,
      messages: [],
    },
  ],
};
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  'base64',
);

try {
  for (const [engine, viewport] of [
    [chromium, { width: 1280, height: 900 }],
    [webkit, { width: 390, height: 844 }],
  ]) {
    const browser = await engine.launch({ headless: true });
    let lastPage;
    try {
      const context = await browser.newContext({ locale: 'ru-RU', viewport });
      if (ca) {
        // Headless browsers lack the Mac's LAN CA. Fetch actual deployed assets over
        // CA-verified TLS, then fulfill their browser requests without disabling verification.
        await context.route(`${new URL(base).origin}/flux/**`, async (route) => {
          const response = await new Promise((resolve, reject) => {
            get(route.request().url(), { ca }, (res) => {
              const chunks = [];
              res.on('data', (chunk) => chunks.push(chunk));
              res.on('end', () =>
                resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
              );
              res.on('error', reject);
            }).on('error', reject);
          });
          await route.fulfill(response);
        });
      }
      const page = await context.newPage(),
        errors = [],
        writes = [],
        finished = new Map();
      lastPage = page;
      page.setDefaultTimeout(8000);
      page.on('pageerror', (error) => errors.push(error.message));
      let releaseCatalog;
      const catalogGate = new Promise((resolve) => {
        releaseCatalog = resolve;
      });
      await context.route('**/flux-api/**', async (route) => {
        const request = route.request(),
          url = new URL(request.url()),
          path = url.pathname.replace('/flux-api', '');
        if (request.method() !== 'GET') {
          writes.push(path);
          return route.fulfill({ status: 409, json: { error: 'No server mutations in render tests' } });
        }
        if (path === '/view') return route.fulfill({ contentType: 'image/png', body: png });
        if (path === '/api/studio/models') {
          await catalogGate;
          return route.fulfill({
            json: {
              available: ['noct', 'ltx23'],
              defaultModel: 'noct',
              models: [
                {
                  id: 'noct',
                  name: 'Noct-Q V4 fixture',
                  shortName: 'Noct-Q',
                  quantization: 'INT8',
                  kind: 'image',
                },
                { id: 'ltx23', name: 'LTX fixture', shortName: 'LTX', quantization: 'Q8_0', kind: 'video' },
                { id: 'wan22', name: 'Wan 2.2 fixture', shortName: 'Wan', kind: 'video' },
              ],
            },
          });
        }
        if (path.startsWith('/history/')) {
          const id = path.split('/').pop();
          return route.fulfill({
            json: finished.has(id)
              ? {
                  [id]: {
                    status: { completed: true, status_str: 'success' },
                    outputs: { 13: { images: [photo(finished.get(id))] } },
                  },
                }
              : {},
          });
        }
        if (path.startsWith('/api/jobs/'))
          return route.fulfill({ json: { status: path.endsWith('second') ? 'running' : 'pending' } });
        return route.fulfill({ json: {} });
      });
      await context.addInitScript((data) => {
        if (!localStorage.getItem('flux-studio-v2')) localStorage.setItem('flux-studio-v2', JSON.stringify(data));
        window.WebSocket = class extends EventTarget {
          static CLOSED = 3;
          readyState = 1;
          constructor() {
            super();
            window.testSocket = this;
            setTimeout(() => this.dispatchEvent(new Event('open')), 0);
          }
          close() {
            this.readyState = 3;
          }
        };
      }, fixture);
      await page.goto(base);
      assert.ok(await page.locator('#startup').isVisible());
      assert.equal(await page.locator('#app').getAttribute('aria-busy'), 'true');
      releaseCatalog();
      await page.locator('#startup').waitFor({ state: 'hidden' });
      await page.waitForSelector('#app[data-connection="online"]');
      await checkGallery({ page, engine, finished, errors });
      await checkComposer({ page, engine, viewport, errors, writes });
      await checkPreferences({ page, engine, viewport, errors });
      await context.close();
    } catch (error) {
      if (process.env.FLUX_SCREENSHOT_DIR && lastPage)
        await lastPage.screenshot({ path: join(process.env.FLUX_SCREENSHOT_DIR, `${engine.name()}-failure.png`) });
      throw error;
    } finally {
      await browser.close();
    }
  }
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
