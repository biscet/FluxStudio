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

test('focused overlays crop both inputs, sample locally and restore the whole raw patch at its offset', () => {
  for (const [focus, expected] of [
    [{ x: 439, y: 27, width: 320, height: 256 }, [640, 512]],
    [{ x: 19, y: 256, width: 256, height: 384 }, [416, 640]],
    [{ x: 128, y: 64, width: 768, height: 576 }, [768, 576]],
  ]) {
    const { prompt: p, width, height } = makePrompt('Owl', settings, reference, 17, { ...job, focus });
    assert.deepEqual([width, height], [scene.width, scene.height]);
    for (const id of [7, 14, 21, 51]) assert.deepEqual([p[id].inputs.width, p[id].inputs.height], expected);
    for (const [id, source] of [
      [21, '40'],
      [51, '50'],
    ]) {
      const crop = p[p[id].inputs.image[0]];
      assert.equal(crop.class_type, 'ImageCrop');
      assert.deepEqual(crop.inputs, { image: [source, 0], ...focus });
    }
    assert.match(p[6].inputs.prompt, /Owl/);
    assert.match(p[6].inputs.prompt, /center the entire subject/i);
    assert.deepEqual(p[6].inputs.image_1, ['21', 0]);
    assert.deepEqual(p[30].inputs.pixels, ['21', 0]);
    assert.deepEqual(p[52].inputs.image, ['51', 0]);
    assert.deepEqual(p[54].inputs.mask, ['52', 0]);
    assert.deepEqual(p[11].inputs.latent_image, ['54', 0]);
    const paste = p[p[13].inputs.images[0]];
    assert.equal(paste.class_type, 'ImageCompositeMasked');
    assert.deepEqual(paste.inputs.destination, ['20', 0]);
    assert.deepEqual([paste.inputs.x, paste.inputs.y], [focus.x, focus.y]);
    assert.equal(paste.inputs.resize_source, false);
    assert.equal('mask' in paste.inputs, false);
    const restore = p[paste.inputs.source[0]];
    assert.equal(restore.class_type, 'ImageScale');
    assert.deepEqual(restore.inputs.image, ['12', 0]);
    assert.deepEqual([restore.inputs.width, restore.inputs.height], [focus.width, focus.height]);
    assert.deepEqual(
      Object.values(p).filter((n) => n.class_type === 'SaveImage'),
      [p[13]],
    );
  }
});

test('older small masks are expanded to the full canvas before the focus crop', () => {
  const focus = { x: 640, y: 384, width: 256, height: 256 };
  const ref = { ...reference, editMask: { ...reference.editMask, width: 448, height: 320 } };
  const { prompt: p } = makePrompt('Owl', { ...settings, lightning: false }, ref, 42, { ...job, focus });
  const crop = p[p[51].inputs.image[0]];
  const expanded = p[crop.inputs.image[0]];
  assert.equal(expanded.class_type, 'ImageScale');
  assert.deepEqual(expanded.inputs.image, ['50', 0]);
  assert.deepEqual([expanded.inputs.width, expanded.inputs.height], [scene.width, scene.height]);
  assert.deepEqual([p[51].inputs.width, p[51].inputs.height], [640, 640]);
});

test('focus is ignored on the background and cannot point outside the canvas for an overlay', () => {
  const focus = { x: 0, y: 0, width: 320, height: 256 };
  const base = { scene, targetId: 'base' };
  assert.deepEqual(
    makePrompt('Forest', settings, null, 3, { ...base, focus }),
    makePrompt('Forest', settings, null, 3, base),
  );
  for (const invalid of [{ x: -1 }, { y: 1.5 }, { x: 577 }, { y: 385 }, { width: 257 }, { height: 224 }]) {
    const badJob = { ...job, focus: { ...focus, ...invalid } };
    assert.throws(() => makePrompt('Owl', settings, reference, 42, badJob), /слои/);
  }
});
