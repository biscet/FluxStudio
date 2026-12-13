import test from 'node:test';
import assert from 'node:assert/strict';
import { platePrompt } from '../public/entities/generation/graphs/plate.js';
import { settings } from '../public/entities/generation/settings.js';

const frame = Object.freeze({
  filename: 'photo.png',
  type: 'output',
  subfolder: 'Studio',
  width: 896,
  height: 640,
});
const mask = { filename: 'objects.png', type: 'input', width: 448, height: 320 };
const config = Object.freeze(
  settings({
    model: 'noct',
    size: 512,
    aspect: '9:16',
    strength: 25,
    editMode: 'img2img',
    negative: 'empty street',
  }),
);

function plate(reference) {
  const { prompt, width, height } = platePrompt('A red bus', config, reference, 17, 896, 640);
  assert.deepEqual([width, height], [896, 640]);
  assert.deepEqual([prompt[21].inputs.width, prompt[21].inputs.height], [width, height]);
  assert.equal(prompt[20].inputs.image, 'Studio/photo.png [output]');
  assert.deepEqual(prompt[6].inputs.image_1, ['21', 0]);
  assert.equal(prompt[6].inputs.image_2, undefined);
  assert.doesNotMatch(prompt[6].inputs.prompt, /red bus|preserve the identity/i);
  assert.match(prompt[6].inputs.prompt, /background/);
  assert.equal(prompt[6].inputs.negative_prompt, '');
  assert.equal(prompt[11].inputs.seed, 17);
  assert.equal(prompt[11].inputs.denoise, 1);
  assert.deepEqual(
    Object.values(prompt).filter((node) => node.class_type === 'SaveImage'),
    [prompt[13]],
  );
  assert.equal(prompt[13].inputs.filename_prefix, 'Studio/NoctQ');
  return prompt;
}

test('a masked plate replaces only the selected pixels and preserves the original outside', () => {
  const p = plate({ ...frame, editMask: mask });
  assert.match(p[6].inputs.prompt, /continuous empty background/);
  assert.equal(p[50].inputs.image, 'objects.png [input]');
  assert.deepEqual([p[51].inputs.width, p[51].inputs.height], [896, 640]);
  assert.deepEqual(p[52].inputs, { image: ['51', 0], channel: 'red' });
  assert.deepEqual(p[30].inputs.pixels, ['21', 0]);
  assert.deepEqual(p[54].inputs, { samples: ['30', 0], mask: ['52', 0] });
  assert.deepEqual(p[11].inputs.latent_image, ['54', 0]);
  assert.deepEqual(p[53].inputs.mask, ['52', 0]);
  assert.deepEqual(p[53].inputs.destination, ['21', 0]);
  assert.deepEqual(p[53].inputs.source, ['12', 0]);
  assert.deepEqual(p[13].inputs.images, ['53', 0]);
});

test('a plate without a mask uses a whole-frame reference edit', () => {
  const p = plate(frame);
  assert.match(p[6].inputs.prompt, /Remove all foreground subjects and objects/);
  assert.deepEqual(p[11].inputs.latent_image, ['6', 2]);
  assert.equal(p[11].inputs.steps, settings(config, frame).steps);
  assert.equal(p[54], undefined);
  assert.equal(p[53], undefined);
  assert.deepEqual(p[13].inputs.images, ['12', 0]);
});

test('plate generation requires a full frame and a valid Noct canvas', () => {
  assert.throws(() => platePrompt('', config, null, 0, 896, 640), /слои/);
  assert.throws(() => platePrompt('', config, frame, 0, 895, 640), /слои/);
  assert.throws(() => platePrompt('', settings({ model: 'wan22' }), frame, 0, 896, 640), /Noct/);
});
