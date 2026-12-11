import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteConversation, conversationOutputs, finishFromHistory, imageUrl } from '../public/core.js';
const chat = (id, updated, status = 'done') => ({
  id,
  updated,
  draft: id,
  settings: { seed: 42 },
  messages: [{ role: 'assistant', status, image: { filename: 'kept.png' } }],
});
test('deleting an inactive chat preserves selection, drafts and remaining images', () => {
  const kept = chat('kept', 1);
  const state = { activeId: 'kept', chats: [kept, chat('remove', 2)] };
  assert.equal(deleteConversation(state, 'remove'), true);
  assert.equal(state.activeId, 'kept');
  assert.deepEqual(state.chats, [kept]);
});
test('deleting active chat selects most recently updated, last deletion leaves an empty history', () => {
  const state = { activeId: 'a', chats: [chat('a', 1), chat('b', 3), chat('c', 2)] };
  deleteConversation(state, 'a');
  assert.equal(state.activeId, 'b');
  deleteConversation(state, 'b');
  deleteConversation(state, 'c');
  assert.equal(state.activeId, null);
  assert.deepEqual(state.chats, []);
});
test('unsubmitted, active, cancelling and uncertain jobs cannot be orphaned by deletion', () => {
  for (const status of ['waiting_submit', 'submitting', 'pending', 'running', 'reconnecting', 'cancelling']) {
    const state = { activeId: 'a', chats: [chat('a', 1, status)] };
    assert.equal(deleteConversation(state, 'a'), false);
    assert.equal(state.chats.length, 1);
  }
});
test('cleanup includes all generated variants once and never uploads or references', () => {
  const output = (n) => ({ filename: `FLUX_${n}_.png`, subfolder: 'Studio', type: 'output', width: 512 });
  const result = conversationOutputs({
    reference: output(99),
    messages: [
      { role: 'user', reference: output(98), image: output(97) },
      { role: 'assistant', promptId: 'first', image: output(1), reference: output(96) },
      { role: 'assistant', promptId: 'first', images: [output(1), output(2)] },
      { role: 'assistant', promptId: 'second', image: { filename: 'upload.png', type: 'input' } },
      { role: 'assistant', promptId: 'failed', status: 'error' },
    ],
  });
  assert.deepEqual(result.prompt_ids, ['first', 'second', 'failed']);
  assert.deepEqual(
    result.images,
    [1, 2].map((n) => ({ filename: `FLUX_${n}_.png`, subfolder: 'Studio', type: 'output' })),
  );
});
test('Windows nested output paths work in the gallery and cleanup payload', () => {
  const result = finishFromHistory({
    status: { status_str: 'success' },
    outputs: { 13: { images: [{ filename: 'FLUX_00001_.png', subfolder: 'Studio\\chats\\a', type: 'output' }] } },
  });
  assert.equal(result.image.subfolder, 'Studio/chats/a');
  assert.ok(imageUrl(result.image).includes('subfolder=Studio%2Fchats%2Fa'));
  assert.equal(
    conversationOutputs({ messages: [{ role: 'assistant', ...result }] }).images[0].subfolder,
    'Studio/chats/a',
  );
});
