import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateScene,
  forkLayerJob,
  makeLayer,
  sceneForMessage,
  swapVersion,
} from '../public/features/layers/scene.js';

function documentPair() {
  const target = makeLayer('one', { type: 'output', filename: 'one.png' });
  const scene = { id: 'a', selected: target.id, layers: [target] };
  const message = { id: 'first', status: 'done', layerJob: { scene, targetId: target.id } };
  const chat = { messages: [message], layerScene: structuredClone(scene) };
  chat.layerScene.layers[0].name = 'new name';
  return { chat, message };
}

test('reopening a document from the gallery keeps edits newer than the last generation', () => {
  const { chat, message } = documentPair();
  activateScene(chat, { id: 'b', layers: [] });
  activateScene(chat, sceneForMessage(chat, message));
  assert.equal(chat.layerScene.layers[0].name, 'new name');
  assert.equal(message.layerJob.scene.layers[0].name, 'one');
  assert.equal(chat.layerDocuments.b.id, 'b');
});

test('older frames branch without overwriting the latest document or their own snapshot', () => {
  const { chat, message } = documentPair();
  const last = { ...message, id: 'second' };
  chat.messages.push(last);
  activateScene(chat, { id: 'b', layers: [] });
  const branch = sceneForMessage(chat, message);
  assert.notEqual(branch.id, 'a');
  activateScene(chat, branch);
  branch.layers[0].name = 'branch';
  activateScene(chat, sceneForMessage(chat, last));
  assert.equal(chat.layerScene.layers[0].name, 'new name');
  assert.equal(sceneForMessage(chat, message).layers[0].name, 'branch');
  assert.equal(message.layerJob.scene.layers[0].name, 'one');
});

test('a new variant has independent history and can swap back to the original layer', () => {
  const { chat, message } = documentPair();
  const job = forkLayerJob(message);
  assert.notEqual(job.scene.id, message.layerJob.scene.id);
  const target = job.scene.layers[0];
  target.previous = { image: target.image, generatedPrompt: 'original', seed: 42, emptyMask: false };
  target.image = { filename: 'two.png' };
  target.generatedPrompt = 'variant';
  target.seed = 24;
  target.emptyMask = true;
  swapVersion(target);
  assert.deepEqual(
    [target.image.filename, target.prompt, target.seed, target.emptyMask],
    ['one.png', 'original', 42, false],
  );
  swapVersion(target);
  assert.deepEqual(
    [target.image.filename, target.prompt, target.seed, target.emptyMask],
    ['two.png', 'variant', 24, true],
  );
  activateScene(chat, job.scene);
  assert.equal(sceneForMessage(chat, message).layers[0].name, 'new name');
  assert.equal(forkLayerJob({}), null);
});
