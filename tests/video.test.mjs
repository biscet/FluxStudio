import { resultModel, updateCatalog } from '../public/entities/generation/catalog.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationOutputs, finishFromHistory, makePrompt, selectModel, settings } from '../public/core.js';

const start = { type: 'input', filename: 'reference.png', width: 832, height: 480 };

test('LTX Studio keeps the AV graph and 8-step preset with or without a starting frame', () => {
  const config = selectModel({ count: 4, seed: 12, randomSeed: false }, 'ltx23');
  assert.equal(config.count, 1);
  assert.equal(settings(config).model, 'ltx23');
  const { prompt, width, height } = makePrompt('A falling leaf', config, null, 12);
  assert.deepEqual([width, height], [768, 512]);
  assert.equal(prompt['9'].inputs.frames_number, 121);
  assert.equal(prompt['10'].class_type, 'EmptyLTXVLatentVideo');
  assert.deepEqual(prompt['91'].inputs.audio, ['21', 0]);
  assert.equal(prompt['13'].inputs.sigmas.split(',').length, 9);
  assert.equal(prompt['92'].inputs.filename_prefix, 'Studio/LTX23');
  const img = makePrompt('A falling leaf', config, start, 12).prompt;
  assert.equal(img['10'].class_type, 'LTXVImgToVideo');
  assert.deepEqual(img['11'].inputs.video_latent, ['10', 2]);
  assert.throws(() => makePrompt('A falling leaf', config, [start, start], 12), /одну фотографию/);
});

test('LTX uses the selected fps, duration and steps for text and image inputs', () => {
  const config = { ...selectModel({}, 'ltx23'), fps: 30, duration: 30, steps: 4 };
  for (const reference of [null, start]) {
    const { prompt } = makePrompt('A falling leaf', config, reference, 12);
    assert.equal(prompt['7'].inputs.frame_rate, 30);
    assert.equal(prompt['9'].inputs.frame_rate, 30);
    assert.equal(prompt['9'].inputs.frames_number, 905);
    assert.equal(prompt['10'].inputs.length, 905);
    assert.deepEqual(prompt['13'].inputs.sigmas.split(', ').map(Number), [1, 0.9875, 0.975, 0.725, 0]);
    assert.equal(prompt['89'].inputs.length, 900);
    assert.deepEqual(prompt['91'].inputs.images, ['89', 0]);
    assert.equal(prompt['91'].inputs.fps, 30);
  }
  assert.throws(() => settings({ ...config, duration: 31 }), /от 2 до 30 секунд/);
  assert.throws(() => settings({ ...selectModel({}, 'wan22'), duration: 10 }), /от 2 до 5 секунд/);
});

test('Wan Studio uses the VACE model and conditions a single starting frame', () => {
  const config = selectModel({}, 'wan22');
  const { prompt, width, height } = makePrompt('A falling leaf', config, start, 42);
  assert.deepEqual([width, height], [832, 480]);
  assert.deepEqual(prompt['10'].inputs.control_video, ['6', 0]);
  assert.equal(prompt['10'].inputs.length, 65);
  assert.deepEqual(prompt['11'], {
    class_type: 'ModelAttentionBackend',
    inputs: { model: ['7', 0], attention: 'pytorch attention' },
  });
  assert.deepEqual(prompt['20'].inputs.model, ['11', 0]);
  assert.equal(prompt['20'].inputs.steps, 4);
  assert.equal(prompt['20'].inputs.sampler_name, 'dpmpp_sde');
  assert.equal(prompt['20'].inputs.scheduler, 'beta');
  assert.equal(makePrompt('A falling leaf', config, null, 42).prompt['10'].inputs.strength, 0);
});

test('SaveVideo history produces a playable result and includes the video in chat deletion', () => {
  const video = { type: 'output', filename: 'Wan22_00001_.mp4', subfolder: 'Studio/chats/test' };
  const result = finishFromHistory({
    status: { status_str: 'success' },
    outputs: { 92: { images: [video], animated: [true] } },
  });
  assert.deepEqual(result, { status: 'done', video });
  assert.deepEqual(conversationOutputs({ messages: [{ role: 'assistant', ...result }] }).images, [video]);
});

test('saved video results use current display names and retain the original quantization', () => {
  const message = { settings: { model: 'ltx23' }, modelInfo: { name: 'Previous name', quantization: 'Q4_K_M' } };
  assert.equal(resultModel(message).name, 'LTX-2.3');
  updateCatalog({
    available: ['ltx23'],
    models: [{ id: 'ltx23', name: 'LTX Turbo', shortName: 'LTX', quantization: 'Q8_0' }],
  });
  assert.deepEqual(resultModel(message), { name: 'LTX Turbo', shortName: 'LTX', quantization: 'Q4_K_M' });
});
