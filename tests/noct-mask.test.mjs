import test from 'node:test';
import assert from 'node:assert/strict';
import { makePrompt } from '../public/core.js';

const image = (n) => ({ filename: `photo-${n}.png`, type: 'input', width: 1600, height: 1200 });
const mask = { filename: 'selection.png', type: 'input', width: 1024, height: 768 };

function inputFiles(prompt, link, visited = new Set()) {
  assert.ok(prompt[link[0]], `Missing node ${link[0]}`);
  if (visited.has(link[0])) return [];
  visited.add(link[0]);
  const node = prompt[link[0]];
  if (node.class_type === 'LoadImage') return [node.inputs.image];
  return Object.values(node.inputs)
    .filter(Array.isArray)
    .flatMap((value) => inputFiles(prompt, value, visited));
}

test('selection reaches the sampler as a noise mask and never enters reference conditioning', () => {
  for (const count of [1, 4])
    for (const strength of [65, 100])
      for (const editMode of ['edit', 'img2img'])
        for (const size of [1024, 2048]) {
          const refs = Array.from({ length: count }, (_, i) => image(i));
          refs[0].editMask = mask;
          const { prompt, width, height } = makePrompt(
            'Make the jacket red',
            { model: 'noct', strength, editMode, size, aspect: '16:9', preserve: false },
            refs,
            42,
          );
          const sampler = Object.values(prompt).find((n) => n.class_type === 'KSampler');
          const conditioning = prompt[sampler.inputs.positive[0]];
          assert.deepEqual(
            inputFiles(prompt, sampler.inputs.positive),
            refs.map((ref) => `${ref.filename} [input]`),
          );
          assert.equal(conditioning.inputs.prompt, 'Make the jacket red');
          const maskedLatent = prompt[sampler.inputs.latent_image[0]];
          assert.equal(maskedLatent.class_type, 'SetLatentNoiseMask');
          const encoded = prompt[maskedLatent.inputs.samples[0]];
          assert.equal(encoded.class_type, 'VAEEncode');
          assert.deepEqual(inputFiles(prompt, encoded.inputs.pixels), ['photo-0.png [input]']);
          assert.deepEqual(inputFiles(prompt, maskedLatent.inputs.mask), ['selection.png [input]']);
          const maskNode = prompt[maskedLatent.inputs.mask[0]];
          assert.equal(maskNode.class_type, 'ImageToMask');
          assert.equal(maskNode.inputs.channel, 'red');
          const save = Object.values(prompt).find((n) => n.class_type === 'SaveImage');
          const composite = prompt[save.inputs.images[0]];
          assert.equal(composite.class_type, 'ImageCompositeMasked');
          assert.deepEqual(composite.inputs.mask, maskedLatent.inputs.mask);
          assert.equal(prompt[composite.inputs.source[0]].class_type, 'VAEDecodeTiled');
          assert.deepEqual(inputFiles(prompt, composite.inputs.destination), ['photo-0.png [input]']);
          assert.deepEqual([width, height], [size, (size * 3) / 4]);
          assert.equal(sampler.inputs.denoise, strength / 100);
        }
});

test('automatic full-frame edits use the accurate sampler for uploads and prior results', () => {
  for (const type of ['input', 'output'])
    for (const strength of [65, 100]) {
      const base = { ...image(0), type };
      const { prompt } = makePrompt('A red jacket', { strength, lightning: true }, [base, image(1)], 1);
      const sampler = prompt['11'].inputs;
      assert.equal(sampler.steps, 24);
      assert.equal(sampler.cfg, 4);
      assert.equal(sampler.denoise, strength / 100);
      assert.equal(sampler.sampler_name, 'euler');
      assert.ok(!Object.values(prompt).some((n) => n.inputs.lora_name?.includes('lightning')));
      const latent = prompt[sampler.latent_image[0]];
      assert.equal(latent.class_type, strength < 100 ? 'VAEEncode' : 'NoctTextEncode');
      assert.deepEqual(inputFiles(prompt, prompt['6'].inputs.image_1), ['photo-0.png [' + type + ']']);
    }
});

test('each reference selection isolates its own conditioning input in the common frame', () => {
  for (const mainMasked of [true, false]) {
    const refs = [0, 1, 2, 3].map(image);
    for (const i of [1, 3, ...(mainMasked ? [0] : [])])
      refs[i].editMask = { ...mask, filename: 'mask-' + i + '.png' };
    refs[3].width = 800;
    refs[3].height = 1600;
    const { prompt, width, height } = makePrompt(
      'Use @Image2 and @Image4',
      { size: 1024, aspect: '1:1' },
      refs,
      3,
    );
    const conditioning = prompt['6'].inputs;
    assert.deepEqual([width, height], mainMasked ? [1024, 768] : [1024, 1024]);
    assert.deepEqual(inputFiles(prompt, conditioning.image_1), ['photo-0.png [input]']);
    assert.deepEqual(inputFiles(prompt, conditioning.image_3), ['photo-2.png [input]']);
    for (const i of [1, 3]) {
      const cutout = prompt[conditioning['image_' + (i + 1)][0]];
      assert.equal(cutout.class_type, 'ImageCompositeMasked');
      assert.deepEqual(inputFiles(prompt, cutout.inputs.source), ['photo-' + i + '.png [input]']);
      assert.deepEqual(inputFiles(prompt, cutout.inputs.mask), ['mask-' + i + '.png [input]']);
      const background = prompt[cutout.inputs.destination[0]];
      assert.equal(background.class_type, 'JoinImageWithAlpha');
      assert.equal(prompt[background.inputs.alpha[0]].inputs.value, 1);
      const shape = prompt[cutout.inputs.source[0]].inputs;
      assert.deepEqual([shape.width, shape.height], i === 3 ? [512, 1024] : [1024, 768]);
    }
    const noiseMasks = Object.values(prompt).filter((node) => node.class_type === 'SetLatentNoiseMask');
    assert.equal(noiseMasks.length, Number(mainMasked));
    if (mainMasked) assert.deepEqual(inputFiles(prompt, noiseMasks[0].inputs.mask), ['mask-0.png [input]']);
    assert.equal(Object.values(prompt).filter((n) => n.class_type === 'SaveImage').length, 1);
  }
});

test('references-only starts a fresh frame, even when the first photo has a mask or img2img settings', () => {
  for (const count of [1, 4]) {
    const refs = Array.from({ length: count }, (_, n) => ({
      ...image(n),
      editMask: { ...mask, filename: 'cut-' + n + '.png' },
      role: 'reference',
    }));
    const { width, height, prompt } = makePrompt(
      'Use @Image1',
      { aspect: '9:16', strength: 25, editMode: 'img2img' },
      refs,
      10,
    );
    assert.deepEqual([width, height], [576, 1024]);
    const sampler = prompt['11'].inputs;
    assert.equal(prompt[sampler.latent_image[0]].class_type, 'NoctEmptyLatent');
    assert.equal(sampler.denoise, 1);
    assert.equal(prompt[prompt['13'].inputs.images[0]].class_type, 'VAEDecodeTiled');
    for (const [i, ref] of refs.entries()) {
      const cut = prompt[prompt['6'].inputs['image_' + (i + 1)][0]];
      assert.equal(cut.class_type, 'ImageCompositeMasked');
      assert.deepEqual(inputFiles(prompt, cut.inputs.mask), [ref.editMask.filename + ' [input]']);
    }
  }
});
