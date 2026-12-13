import assert from 'node:assert/strict';
import test from 'node:test';
import { includeShadows } from '../public/features/layers/shadows.js';

const width = 25;
const height = 15;
const index = (x, y) => y * width + x;
const mask = () => new Uint8ClampedArray(width * height);
const foot = { x: 12, y: 7, rx: 10, ry: 5 };

function frame(value) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const shade = value(x, y);
      rgba.set([shade, shade, shade, 255], 4 * index(x, y));
    }
  }
  return rgba;
}

const background = frame(() => 180);

test('a shadow fades toward the ellipse boundary without changing the photo or the silhouette', () => {
  const subject = mask();
  subject[index(11, 6)] = 255;
  subject[index(12, 6)] = 43;
  const source = frame(() => 100);
  includeShadows(width, height, source, background, [subject], [foot]);
  assert.equal(subject[index(11, 6)], 255);
  assert.ok(subject[index(12, 6)] > 180, 'no bright gap between the subject and its shadow');
  const center = subject[index(12, 7)];
  assert.ok(center > 180);
  assert.ok(center > subject[index(20, 7)]);
  assert.ok(subject[index(20, 7)] > subject[index(21, 7)]);
  assert.ok(subject[index(21, 7)] > 0);
  assert.equal(subject[index(22, 7)], 0);
  assert.equal(subject[index(12, 13)], 0);
  assert.deepEqual(
    source,
    frame(() => 100),
  );
  assert.deepEqual(
    background,
    frame(() => 180),
  );
});

test('overlapping ellipses assign each shadow pixel to the nearest contact only', () => {
  const left = mask(),
    right = mask();
  right[index(10, 7)] = 139;
  left[index(15, 7)] = 255;
  includeShadows(
    width,
    height,
    frame(() => 130),
    background,
    [left, right],
    [
      { ...foot, x: 7 },
      { ...foot, x: 17 },
    ],
  );
  assert.ok(left[index(11, 7)] > 0);
  assert.ok(right[index(13, 7)] > 0);
  assert.equal(right[index(10, 7)], 139);
  assert.equal(left[index(15, 7)], 255);
  assert.ok(left[index(12, 7)] || right[index(12, 7)]);
  for (let i = 0; i < left.length; i++) assert.ok(!(left[i] && right[i]));
});

test('coherent darkening increases coverage gradually while highlights and transparency stay clear', () => {
  const subject = mask();
  const source = frame((x) => 180 - 3 * (x - 7));
  source[4 * index(13, 8) + 3] = 0;
  includeShadows(width, height, source, background, [subject], [foot]);
  assert.equal(subject[index(13, 8)], 0);
  assert.equal(subject[index(6, 7)], 0);
  assert.equal(subject[index(9, 7)], 0);
  assert.ok(subject[index(11, 7)] > 0);
  assert.ok(subject[index(14, 7)] > subject[index(11, 7)]);
  assert.ok(subject[index(17, 7)] > subject[index(14, 7)]);
});

test('isolated specks, alternating texture and small colour drift do not produce a shadow', () => {
  for (const source of [
    frame((x, y) => (x === 12 && y === 7 ? 0 : 180)),
    frame((x, y) => ((x + y) % 2 ? 110 : 250)),
    frame(() => 174),
  ]) {
    const subject = mask();
    includeShadows(width, height, source, background, [subject], [foot]);
    assert.deepEqual(subject, mask());
  }
});

test('clipped contacts do not wrap across rows or leak into objects without a contact', () => {
  const edge = mask(),
    absent = mask();
  includeShadows(
    width,
    height,
    frame(() => 100),
    background,
    [edge, absent],
    [{ ...foot, x: 0, y: 0 }, null],
  );
  assert.ok(edge[index(0, 0)] > 0);
  assert.equal(edge[index(width - 1, 0)], 0);
  assert.deepEqual(absent, mask());
});
