import test from 'node:test';
import assert from 'node:assert/strict';
import { makePrompt } from '../public/entities/generation/prompt.js';

const file = (filename) => ({ type: 'input', filename, width: 896, height: 640 });
const reference = { ...file('scene.png'), editMask: file('selection.png') };
const scene = {
  id: 'forest',
  width: 896,
  height: 640,
  layers: [
    { id: 'base', image: file('trees.png') },
    { id: 'bird', image: file('old.png'), mask: file('original.png'), opacity: 0.6, blend: 'multiply' },
    { id: 'sky', image: file('hidden.png'), visible: false },
  ],
};
const job = { scene, targetId: 'bird' };
const settings = { model: 'noct', size: 512, aspect: '9:16' };

test('a layer uses only the prepared context and canvas mask and saves one raw decode', () => {
  const { prompt: p, width, height } = makePrompt('Синяя птица', settings, [reference], 0, job);
  assert.deepEqual([width, height], [896, 640]);
  for (const id of [7, 14, 21, 51]) assert.deepEqual([p[id].inputs.width, p[id].inputs.height], [896, 640]);
  const nodes = Object.values(p);
  assert.deepEqual(
    nodes.filter((n) => n.class_type === 'LoadImage').map((n) => n.inputs.image),
    ['scene.png [input]', 'selection.png [input]'],
  );
  assert.match(p[6].inputs.prompt, /Синяя птица/);
  assert.match(p[6].inputs.prompt, /lighting/);
  assert.deepEqual(p[6].inputs.image_1, ['21', 0]);
  assert.deepEqual(p[30].inputs.pixels, ['21', 0]);
  assert.equal(p[11].inputs.seed, 0);
  assert.deepEqual(p[11].inputs.latent_image, ['54', 0]);
  assert.deepEqual(p[54].inputs.mask, ['52', 0]);
  assert.equal(p[52].inputs.channel, 'red');
  assert.equal(
    nodes.some((n) => n.class_type === 'ImageCompositeMasked'),
    false,
  );
  assert.equal(nodes.filter((n) => n.class_type === 'SaveImage').length, 1);
  assert.deepEqual(p[13].inputs.images, ['12', 0]);
});

test('a base layer starts from noise at the fixed canvas size', () => {
  const { prompt: p } = makePrompt('Pine forest', settings, null, 55, { scene, targetId: 'base' });
  assert.deepEqual(p[7].inputs, { width: 896, height: 640 });
  assert.deepEqual(p[11].inputs.latent_image, ['7', 0]);
  assert.equal(p[6].inputs.prompt, 'Pine forest');
  assert.equal(p[6].inputs.image_1, undefined);
  assert.equal(p[54], undefined);
  assert.deepEqual(p[13].inputs.images, ['12', 0]);
});

test('invalid layer requests cannot silently generate a full replacement', () => {
  for (const ref of [null, file('missing-mask.png'), [reference, file('other.png')]]) {
    assert.throws(() => makePrompt('Owl', settings, ref, 42, job), /слои/);
  }
  for (const width of [0, 257, 4096, NaN]) {
    const invalid = { ...job, scene: { ...scene, width } };
    assert.throws(() => makePrompt('Owl', settings, reference, 42, invalid), /слои/);
  }
  assert.throws(() => makePrompt('Owl', { model: 'wan22' }, reference, 42, job), /Noct/);
  assert.throws(() => makePrompt('Owl', settings, reference, 42, { scene, targetId: 'gone' }), /слои/);
});

test('ordinary masked edits still save the composited result at the requested size', () => {
  const { prompt: p, width } = makePrompt('Owl', settings, reference, 0);
  assert.equal(width, 512);
  assert.equal(p[53].class_type, 'ImageCompositeMasked');
  assert.deepEqual(p[13].inputs.images, ['53', 0]);
});

test('a background can use a foreground guide without copying it into the latent', () => {
  const guide = { ...file('guide.png'), role: 'reference' };
  const base = { scene, targetId: 'base' };
  const { prompt: p } = makePrompt('Pine forest', { ...settings, preserve: true }, [guide], 11, base);
  assert.deepEqual(p[6].inputs.image_1, ['21', 0]);
  assert.match(p[6].inputs.prompt, /empty background/);
  assert.doesNotMatch(p[6].inputs.prompt, /Preserve the identity/);
  assert.deepEqual([p[21].inputs.width, p[21].inputs.height], [896, 640]);
  assert.deepEqual(p[11].inputs.latent_image, ['7', 0]);
  assert.equal(p[54], undefined);
  for (const refs of [[guide, guide], [file('photo.png')], [{ ...guide, editMask: file('mask.png') }]]) {
    assert.throws(() => makePrompt('Pines', settings, refs, 11, base), /слои/);
  }
});
