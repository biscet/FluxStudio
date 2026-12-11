import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, settings, makePrompt } from '../public/core.js';

test('existing chat settings adopt Lightning while retaining references, seeds and other LoRAs', () => {
  const old = {
    model: 'noct',
    steps: 40,
    cfg: 6,
    sampler: 'dpmpp_2m',
    size: 2048,
    seed: 42,
    fixStrength: 0.3,
    consistencyStrength: 0.2,
  };
  const actual = settings(old);
  assert.equal(actual.lightning, true);
  assert.equal(actual.steps, 4);
  assert.equal(actual.cfg, 1);
  assert.equal(actual.sampler, 'euler');
  for (const key of ['size', 'seed', 'fixStrength', 'consistencyStrength']) assert.equal(actual[key], old[key]);
  assert.equal(old.steps, 40);
});

test('Lightning uses its LoRA and training noise schedule in text and edit workflows', () => {
  const image = { filename: 'input.png', type: 'input', width: 1024, height: 1024 };
  for (const size of [1024, 2048])
    for (const reference of [null, image, { ...image, editMask: { ...image, filename: 'mask.png' } }]) {
      const {
        prompt: p,
        width,
        height,
      } = makePrompt('A blue house', { ...DEFAULTS, size, samplingProfile: 'lightning' }, reference, 42);
      assert.equal(p['10'].inputs.lora_name, 'qwen-image-2.1-lightning-4step.safetensors');
      assert.equal(p['10'].inputs.strength_model, 1);
      assert.deepEqual(p['10'].inputs.model, ['5', 0]);
      assert.deepEqual(p['9'].inputs.model, ['14', 0]);
      assert.deepEqual(p['14'].inputs.model, ['10', 0]);
      assert.equal(p['9'].inputs.device, 'off');
      assert.equal(p['8'], undefined);
      assert.equal(p['11'].inputs.steps, 4);
      assert.equal(p['11'].inputs.cfg, 1);
      assert.equal(p['11'].inputs.sampler_name, 'euler');
      assert.equal(p['11'].inputs.scheduler, 'simple');
      const nodeMu = 0.5 + ((p['14'].inputs.max_shift - 0.5) * ((width * height) / 256 - 256)) / (4096 - 256);
      const trainingMu = 0.5 + (0.4 * ((width * height) / 256 - 256)) / (8192 - 256);
      assert.ok(Math.abs(nodeMu - trainingMu) < 1e-12);
      if (reference?.editMask) assert.deepEqual(p['11'].inputs.latent_image, ['54', 0]);
    }
});

test('disabling Lightning restores the ordinary configurable sampling path', () => {
  const { prompt: p } = makePrompt(
    'A blue house',
    { lightning: false, steps: 40, cfg: 6, sampler: 'dpmpp_2m' },
    null,
    42,
  );
  assert.equal(p['10'], undefined);
  assert.equal(p['14'], undefined);
  assert.equal(p['8'].class_type, 'QwenImage21BlockCacheT8');
  assert.equal(p['11'].inputs.steps, 40);
  assert.equal(p['11'].inputs.cfg, 6);
  assert.equal(p['11'].inputs.sampler_name, 'dpmpp_2m');
});

test('auto preserves fast generation for text, independent references and masked edits', () => {
  const img = { filename: 'source.png', width: 576, height: 1024, type: 'input' };
  for (const refs of [null, [{ ...img, role: 'reference' }], [{ ...img, editMask: img }]]) {
    const { prompt } = makePrompt('A blue house', { samplingProfile: 'auto' }, refs, 1);
    assert.equal(prompt['11'].inputs.steps, 4);
    assert.equal(prompt['10'].inputs.strength_model, 1);
  }
  const manual = makePrompt('Repaint', { lightning: false, steps: 18, cfg: 3, sampler: 'heun' }, img, 1).prompt;
  assert.equal(manual['11'].inputs.steps, 18);
  assert.equal(manual['11'].inputs.cfg, 3);
  assert.equal(manual['11'].inputs.sampler_name, 'heun');
});
