import assert from 'node:assert/strict';
import test from 'node:test';
import { scenePsd } from '../public/features/layers/psd.js';

function raster(...pixels) {
  const data = Uint8ClampedArray.from(pixels.flat());
  return { width: 2, height: 1, getContext: () => ({ getImageData: () => ({ data }) }) };
}

// Read the actual byte lengths from the PSD so padding and channel offsets are tested too.
function records(file) {
  const result = [];
  let at = 44;
  for (let i = 0; i < Math.abs(file.readInt16BE(42)); i++) {
    const bounds = [0, 4, 8, 12].map((n) => file.readInt32BE(at + n));
    const channels = file.readUInt16BE(at + 16);
    const lengths = new Map();
    at += 18;
    for (let j = 0; j < channels; j++, at += 6) lengths.set(file.readInt16BE(at), file.readUInt32BE(at + 2));
    assert.equal(file.toString('ascii', at, at + 4), '8BIM');
    const blend = file.toString('ascii', at + 4, at + 8);
    const opacity = file[at + 8];
    const hidden = Boolean(file[at + 10] & 2);
    const end = at + 16 + file.readUInt32BE(at + 12);
    at += 24; // Skip through the two empty adjustment blocks.
    at += Math.ceil((1 + file[at]) / 4) * 4;
    assert.equal(file.toString('ascii', at, at + 8), '8BIMluni');
    const size = file.readUInt32BE(at + 12);
    const name = new TextDecoder('utf-16be').decode(file.subarray(at + 16, at + 16 + 2 * size));
    assert.equal(at + 12 + file.readUInt32BE(at + 8), end);
    result.push({ bounds, name, blend, opacity, hidden, lengths, planes: {} });
    at = end;
  }
  for (const { lengths, planes } of result) {
    for (const [channel, length] of lengths) {
      assert.equal(file.readUInt16BE(at), 0);
      planes[channel] = [...file.subarray(at + 2, at + length)];
      at += length;
    }
  }
  assert.equal(at, 42 + file.readUInt32BE(38));
  assert.equal(at + 4, 38 + file.readUInt32BE(34));
  return result;
}

test('PSD renders each populated layer at full opacity, preserving order and editable metadata', async () => {
  const scene = {
    width: 2,
    height: 1,
    layers: [
      { id: 'bg', name: 'Фон', image: {} },
      { id: 'draft', name: 'Empty' },
      { id: 'sky', name: 'Небо 🌤', image: {}, opacity: 0.5, blend: 'soft-light', visible: false },
    ],
  };
  const original = structuredClone(scene);
  const visible = () => raster([1, 2, 3, 255], [4, 5, 6, 255]);
  const blob = await scenePsd(scene, async (doc, opts) => {
    if (!opts) {
      assert.deepEqual(doc, original);
      return visible();
    }
    const [layer] = doc.layers;
    assert.equal(doc.layers.length, 1);
    assert.equal(layer.id, opts.onlyId);
    assert.equal(layer.opacity, 1);
    assert.equal(layer.visible, true);
    if (layer.id === 'bg') return visible();
    return raster([0, 0, 0, 0], [91, 82, 73, 140]);
  });
  assert.equal(blob.type, 'image/vnd.adobe.photoshop');
  const file = Buffer.from(await blob.arrayBuffer());
  assert.equal(file.toString('ascii', 0, 4), '8BPS');
  assert.equal(file.readUInt16BE(4), 1);
  assert.equal(file.readUInt16BE(12), 3);
  assert.equal(file.readUInt32BE(14), 1);
  assert.equal(file.readUInt32BE(18), 2);
  assert.equal(file.readInt16BE(42), 2);
  const [base, sky] = records(file);
  assert.equal(base.name, 'Фон');
  assert.equal(base.blend, 'norm');
  assert.deepEqual(base.bounds, [0, 0, 1, 2]);
  assert.deepEqual(base.planes, { 0: [1, 4], 1: [2, 5], 2: [3, 6], '-1': [255, 255] });
  assert.equal(sky.name, 'Небо 🌤');
  assert.equal(sky.blend, 'sLit');
  assert.equal(sky.hidden, true);
  assert.equal(sky.opacity, 128);
  assert.deepEqual(sky.bounds, [0, 1, 1, 2]);
  assert.deepEqual(sky.planes, { 0: [91], 1: [82], 2: [73], '-1': [140] });
  assert.deepEqual([...file.subarray(38 + file.readUInt32BE(34))], [0, 0, 1, 4, 2, 5, 3, 6]);
});

test('a transparent composite has a merged alpha channel, while empty projects cannot export', async () => {
  const scene = { width: 2, height: 1, layers: [{ id: 'single', image: {}, blend: 'multiply' }] };
  const blob = await scenePsd(scene, () => raster([0, 0, 0, 0], [80, 31, 240, 255]));
  const file = Buffer.from(await blob.arrayBuffer());
  assert.equal(file.readUInt16BE(12), 4);
  assert.equal(file.readInt16BE(42), -1);
  assert.equal(records(file)[0].blend, 'mul ');
  assert.deepEqual([...file.subarray(-10)], [0, 0, 255, 80, 255, 31, 255, 240, 0, 255]);
  await assert.rejects(scenePsd({ layers: [] }), /слои/);
});
