import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { makePrompt } from '../public/core.js';

function checkModelPath(prompt) {
  const sampler = Object.values(prompt).find((n) => n.class_type === 'KSampler');
  const path = [];
  let link = sampler.inputs.model;
  while (link) {
    const node = prompt[link[0]];
    assert.ok(node, `Missing model node ${link[0]}`);
    path.push(node.class_type);
    link = node.inputs.model;
  }
  assert.deepEqual(path, [
    'QwenImage21Cache',
    'QwenImage21BlockCacheT8',
    'LoraLoaderModelOnly',
    'LoraLoaderModelOnly',
    'UNETLoader',
  ]);
}

test('all Noct generation modes sample through both caches and both LoRAs', () => {
  const image = (n) => ({ filename: `reference${n}.png`, type: 'input', width: 1024, height: 1024 });
  for (const size of [1024, 2048])
    for (const editMode of ['edit', 'img2img'])
      for (const count of [0, 1, 4]) {
        const refs = Array.from({ length: count }, (_, i) => image(i));
        const { prompt } = makePrompt(
          'A blue house',
          { model: 'noct', lightning: false, size, editMode, strength: 65 },
          refs,
          42,
        );
        checkModelPath(prompt);
        assert.equal(prompt['11'].inputs.seed, 42);
        assert.equal(prompt['11'].inputs.denoise, count ? 0.65 : 1);
        assert.equal(prompt['5'].inputs.strength_model, count ? 0.5 : 0);
      }
  const masked = makePrompt(
    'Change the selected area',
    { model: 'noct', lightning: false, transparent: true },
    [{ ...image(1), editMask: image('mask') }],
    7,
  ).prompt;
  checkModelPath(masked);
  assert.equal(masked[masked['13'].inputs.images[0]].class_type, 'ImageCompositeMasked');
});

test('saved Noct API and canvas workflows retain valid connections through both caches', () => {
  const dir = new URL('../ubuntu/workflows/', import.meta.url);
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const data = JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
    if (name.endsWith('.api.json')) {
      checkModelPath(data);
      continue;
    }
    const nodes = new Map(data.nodes.map((n) => [n.id, n]));
    const links = new Map(data.links.map((l) => [l[0], l]));
    assert.equal(nodes.size, data.nodes.length);
    assert.equal(links.size, data.links.length);
    for (const [id, source, output, target, input, type] of links.values()) {
      assert.ok(nodes.get(source).outputs[output].links.includes(id), name);
      assert.equal(nodes.get(target).inputs[input].link, id, name);
      assert.equal(nodes.get(source).outputs[output].type, type, name);
      assert.equal(nodes.get(target).inputs[input].type, type, name);
      assert.ok(nodes.get(source).order < nodes.get(target).order, name);
    }
    const sampler = data.nodes.find((n) => n.type === 'KSampler');
    const kv = nodes.get(links.get(sampler.inputs[0].link)[1]);
    assert.equal(kv.type, 'QwenImage21Cache', name);
    assert.equal(nodes.get(links.get(kv.inputs[0].link)[1]).type, 'QwenImage21BlockCacheT8', name);
  }
});
