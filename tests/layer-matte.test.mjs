import assert from 'node:assert/strict';
import test from 'node:test';
import { refineAlpha } from '../public/features/layers/matte.js';

const width = 21;
const height = 17;
const offset = (x, y) => 4 * (y * width + x);
const alpha = (image, x, y) => image[offset(x, y) + 3];
const grey = (value) => [value, value, value, 255];

function frame(pixel) {
  const image = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) image.set(pixel(x, y), offset(x, y));
  }
  return image;
}

const context = frame(() => grey(140));
const selection = frame((x, y) => [255, 255, 255, x >= 2 && x <= 18 && y >= 2 && y <= 14 ? 255 : 0]);

test('decoder colour drift and alternating grain leave no visible brush outline', () => {
  const generated = frame((x, y) => {
    const noise = alpha(selection, x, y) ? ((x + y) % 2 ? 14 : -14) : 0;
    return [152 + noise, 132 + noise, 144 + noise, 255];
  });
  const result = refineAlpha(width, height, generated, context, selection);
  assert.deepEqual(
    result,
    frame(() => [255, 255, 255, 0]),
  );
});

test('subject keeps enclosed same-tone details but leaves open gaps transparent', () => {
  const generated = frame((x, y) => {
    const subject = x >= 4 && x <= 16 && y >= 4 && y <= 12;
    const detail = x >= 6 && x <= 8 && y >= 7 && y <= 9;
    const gap = x >= 12 && y === 8;
    return subject && !detail && !gap ? [240, 140, 140, 255] : grey(140);
  });
  const result = refineAlpha(width, height, generated, context, selection);
  assert.equal(alpha(result, 5, 5), 255);
  assert.equal(alpha(result, 7, 8), 255);
  assert.equal(alpha(result, 12, 8), 0);
  assert.equal(alpha(result, 18, 8), 0);
});

test('a gradual shadow produces a smooth ramp with no spill onto the background', () => {
  const shadow = frame((x, y) => grey(140 - (alpha(selection, x, y) ? Math.max(0, 3 * (x - 3)) : 0)));
  const result = refineAlpha(width, height, shadow, context, selection);
  const ramp = [3, 8, 10, 12, 16].map((x) => alpha(result, x, 8));
  assert.equal(ramp[0], 0);
  assert.equal(ramp.at(-1), 255);
  for (let i = 1; i < ramp.length; i++) assert.ok(ramp[i] > ramp[i - 1]);
});

test('strong changes respect soft brush limits and source transparency without mutating inputs', () => {
  const generated = frame((x) => [16, 252, 206, x === 7 ? 64 : 255]);
  const brush = selection.slice();
  brush[offset(9, 8) + 3] = 128;
  const inputs = [generated, context, brush];
  const copies = inputs.map((image) => image.slice());
  const result = refineAlpha(width, height, ...inputs);
  assert.deepEqual(inputs, copies);
  assert.equal(alpha(result, 9, 8), 128);
  assert.equal(alpha(result, 7, 8), 64);
  assert.equal(alpha(result, 8, 8), 255);
  for (let p = 3; p < result.length; p += 4) assert.ok(result[p] <= brush[p]);
});

test('handles empty and full masks and rejects mismatched frames', () => {
  const empty = frame(() => [255, 255, 255, 0]);
  const full = frame(() => grey(255));
  assert.deepEqual(refineAlpha(width, height, full, context, empty), empty);
  assert.deepEqual(refineAlpha(width, height, context, context, full), empty);
  assert.deepEqual(refineAlpha(width, height, full, context, full), full);
  assert.throws(() => refineAlpha(width, height, full, context, full.slice(4)), RangeError);
});
