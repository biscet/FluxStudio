import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS,
  MODELS,
  selectModel,
  uid,
  settings,
  dimensions,
  makePrompt,
  imageUrl,
  imagePath,
  resolveReference,
  finishFromHistory,
  variantSeeds,
} from '../public/core.js';

test('LAN HTTP identifiers are canonical UUIDs without secure-context randomUUID', () => {
  assert.match(uid(), /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.notEqual(uid(), uid());
});
test('four variants use distinct seeds, preserve a fixed first seed and keep batch size one', () => {
  assert.equal(settings({}).count, 1);
  assert.deepEqual(
    variantSeeds({ count: 4, randomSeed: false, seed: 2147483646 }),
    [2147483646, 2147483647, 0, 1],
  );
  const seeds = variantSeeds({ count: 4 });
  assert.equal(seeds.length, 4);
  assert.equal(new Set(seeds).size, 4);
  for (const seed of seeds) {
    const p = makePrompt('A blue mascot', { count: 4 }, null, seed).prompt;
    assert.equal(p['7'].class_type, 'NoctEmptyLatent');
    assert.equal(p['11'].inputs.seed, seed);
  }
  for (const count of [0, 5, 1.5, NaN]) assert.throws(() => variantSeeds({ count }));
});
test('text generation applies chosen size, steps, seed, sampler and guidance', () => {
  const {
    prompt: p,
    width,
    height,
  } = makePrompt(
    'A blue raccoon',
    { ...DEFAULTS, aspect: '16:9', size: 1024, samplingProfile: 'manual', steps: 8, sampler: 'heun', cfg: 2 },
    null,
    12345,
  );
  assert.deepEqual([width, height], [1024, 576]);
  assert.equal(p['2'].class_type, 'NoctCLIPLoader');
  assert.equal(p['11'].inputs.steps, 8);
  assert.equal(p['11'].inputs.seed, 12345);
  assert.equal(p['11'].inputs.sampler_name, 'heun');
  assert.equal(p['11'].inputs.cfg, 2);
  assert.equal(p['14'], undefined);
});
test('edit can use prior output directly and low strength starts from the original latent', () => {
  const ref = { filename: 'FLUX_00001_.png', subfolder: 'Studio', type: 'output', width: 768, height: 512 };
  const {
    prompt: p,
    width,
    height,
  } = makePrompt('Make the scarf red', { ...DEFAULTS, size: 768, strength: 50 }, ref, 7);
  assert.deepEqual([width, height], [768, 512]);
  assert.equal(p['20'].inputs.image, 'Studio/FLUX_00001_.png [output]');
  assert.deepEqual(p['11'].inputs.positive, ['6', 0]);
  assert.deepEqual(p['11'].inputs.latent_image, ['30', 0]);
  assert.deepEqual(p['30'].inputs.pixels, ['21', 0]);
  assert.equal(p['11'].inputs.denoise, 0.5);
  assert.match(p['6'].inputs.prompt, /Preserve the identity/);
  const free = makePrompt('Change pose', { ...DEFAULTS, preserve: false }, ref, 7).prompt;
  assert.equal(free['6'].inputs.prompt, 'Change pose');
  assert.equal(free['30'], undefined);
});
test('combine uses all ordered images, translates mentions and rejects missing attachments', () => {
  const refs = [1, 2, 3, 4].map((n) => ({ filename: `image${n}.png`, type: 'input', width: 512, height: 512 }));
  const p = makePrompt('Place @Image1 on the background of @Image2', DEFAULTS, refs, 42).prompt;
  refs.forEach((ref, index) => {
    const id = 20 + 2 * index;
    assert.equal(p[id].inputs.image, imagePath(ref));
    assert.deepEqual(p['6'].inputs['image_' + (index + 1)], [String(id + 1), 0]);
  });
  assert.match(p['6'].inputs.prompt, /Place image 1 on the background of image 2/);
  assert.throws(() => makePrompt('Use @Image2', DEFAULTS, refs.slice(0, 1), 42), /@Image2/);
  assert.throws(() => makePrompt('Combine', DEFAULTS, [...refs, refs[0]], 42), /4/);
});
test('Noct carries the alpha channel through scaling for each reference', () => {
  const refs = [1, 2].map((n) => ({ filename: `rgba${n}.png`, type: 'input' }));
  const p = makePrompt('Hold a bottle', { ...DEFAULTS, strength: 25 }, refs, 7).prompt;
  refs.forEach((_, index) => {
    const loadId = String(20 + 2 * index),
      rgbaId = String(40 + index);
    assert.deepEqual(p[rgbaId].inputs, { image: [loadId, 0], alpha: [loadId, 1] });
    assert.deepEqual(p[21 + 2 * index].inputs.image, [rgbaId, 0]);
  });
});
test('settings reject invalid ranges and dimensions remain model-compatible', () => {
  for (const bad of [
    { steps: 0 },
    { seed: -1 },
    { size: 900 },
    { sampler: 'unknown' },
    { strength: 0 },
    { cfg: NaN },
  ])
    assert.throws(() => settings(bad));
  for (const aspect of ['auto', '1:1', '4:3', '3:4', '16:9', '9:16']) {
    for (const size of [512, 768, 1024]) {
      const d = dimensions(settings({ aspect, size }), { width: 6000, height: 100 });
      assert.ok(d.width >= 256 && d.height >= 256 && d.width <= 1024 && d.height <= 1024);
      assert.equal(d.width % 32, 0);
      assert.equal(d.height % 32, 0);
    }
  }
});
test('chat reference follows only completed results and supports explicit detach', () => {
  const image = { filename: 'result.png', type: 'output' };
  const chat = {
    referenceMode: 'auto',
    messages: [
      { role: 'assistant', status: 'done', image },
      { role: 'assistant', status: 'cancelled', image: { filename: 'wrong' } },
    ],
  };
  assert.equal(resolveReference(chat), image);
  assert.equal(resolveReference({ ...chat, referenceMode: 'none' }), null);
  assert.equal(resolveReference({ ...chat, referenceMode: 'picked', reference: image }), image);
});
test('history distinguishes completed images, errors, cancellation and unfinished jobs', () => {
  const image = { filename: 'result.png', type: 'output' };
  assert.deepEqual(
    finishFromHistory({ status: { status_str: 'success' }, outputs: { 13: { images: [image] } } }),
    { status: 'done', image },
  );
  assert.equal(finishFromHistory({ status: { status_str: 'success' }, outputs: {} }).status, 'error');
  assert.equal(
    finishFromHistory({ status: { messages: [['execution_error', { exception_message: 'CUDA out of memory' }]] } })
      .status,
    'error',
  );
  assert.equal(finishFromHistory({ status: { messages: [['execution_interrupted', {}]] } }).status, 'cancelled');
  assert.equal(finishFromHistory({}), null);
});
test('image links encode names and reject traversal or external paths', () => {
  assert.match(
    imageUrl({ filename: 'a b.png', subfolder: 'Studio', type: 'output' }, true),
    /filename=a\+b.png.*download=1/,
  );
  assert.equal(imagePath({ filename: 'a.png', type: 'input' }), 'a.png [input]');
  for (const bad of [
    { filename: '../a.png', type: 'output' },
    { filename: 'a.png', subfolder: '../x', type: 'input' },
    { filename: 'a.png', type: 'external' },
  ])
    assert.throws(() => imageUrl(bad));
});

test('retired image profiles migrate to Noct and remain unavailable in the picker', () => {
  for (const model of ['images', 'juggernaut', 'juggernaut_v4']) {
    assert.throws(() => selectModel({}, model));
    const migrated = settings({ model, seed: 42 });
    assert.equal(migrated.model, 'noct');
    assert.equal(migrated.seed, 42);
  }
  assert.deepEqual(Object.keys(MODELS).sort(), ['ltx23', 'noct', 'wan22']);
});
