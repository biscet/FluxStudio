import test from 'node:test';
import assert from 'node:assert/strict';
import { coverageBounds, focusBox } from '../public/features/layers/focus.js';
import { fillOcclusion } from '../public/features/layers/underpaint.js';

const scene = { width: 1024, height: 768 };

test('a moved mask keeps canvas coordinates and enough context near the image edge', () => {
  const data = new Uint8ClampedArray(128 * 96 * 4);
  for (let y = 31; y < 55; y++) for (let x = 96; x < 127; x++) data[(y * 128 + x) * 4 + 3] = 255;
  const box = coverageBounds(data, 128, 96, scene);
  assert.deepEqual(box, { x: 892, y: 344, width: 248, height: 192, left: 768, top: 248 });
  const focus = focusBox(scene, box);
  assert.equal(focus.width % 32, 0);
  assert.equal(focus.height % 32, 0);
  assert.ok(focus.x + focus.width <= scene.width && focus.y + focus.height <= scene.height);
  assert.ok(focus.x <= box.left && focus.y <= box.top);
  assert.ok(focus.x + focus.width >= box.left + box.width);
  assert.ok(focus.y + focus.height >= box.top + box.height);
  assert.ok(Math.abs(focus.x + focus.width / 2 - box.x) < 32);
});

test('full frames and small brush strokes retain the full sampling canvas', () => {
  assert.equal(focusBox(scene, null), null);
  assert.equal(focusBox(scene, { ...scene, x: 512, y: 384, left: 0, top: 0 }), null);
  assert.equal(focusBox(scene, { width: 90, height: 90, x: 200, y: 200 }), null);
});

test('the scene guide removes both subjects and preserves unmasked pixels and alpha', () => {
  const width = 15,
    height = 9;
  const scene = new Uint8ClampedArray(4 * width * height);
  const mask = new Uint8ClampedArray(scene.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      scene.set([108, 124, 224, 255], i);
      if ((x < 4 || (x >= 10 && x <= 13)) && y >= 2 && y <= 6) {
        mask[i + 3] = 255;
        scene.set([255, 0, 0, 255], i);
      }
    }
  const pixels = fillOcclusion(width, height, scene, mask, [{ x: 2, y: 5, rx: 4, ry: 1 }, null]);
  for (let i = 0; i < pixels.length; i += 4) assert.deepEqual([...pixels.slice(i, i + 4)], [108, 124, 224, 255]);
});
