import test from 'node:test';
import assert from 'node:assert/strict';

test('retry submits the selected frame once, while another variant requests a fresh seed', async (t) => {
  // The queue imports the viewport and chat store at module load.
  const noop = () => {};
  const element = { style: { setProperty: noop }, getBoundingClientRect: () => ({ top: 0 }) };
  const stubs = {
    document: { documentElement: element, getElementById: () => element, querySelector: () => null },
    window: { addEventListener: noop },
    ResizeObserver: class {
      observe() {}
    },
    localStorage: { getItem: () => null, removeItem: noop, setItem: noop },
    matchMedia: () => ({ matches: true }),
    requestAnimationFrame: noop,
  };
  for (const [key, value] of Object.entries(stubs)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const submissions = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    submissions.push(JSON.parse(options.body));
    return new Response('{}');
  });
  const random = crypto.getRandomValues.bind(crypto);
  let nextSeed;
  t.mock.method(crypto, 'getRandomValues', (values) =>
    values instanceof Uint32Array ? values.fill(nextSeed) : random(values),
  );
  const { createJobQueue } = await import('../public/features/generation/queue.js');
  const { state } = await import('../public/entities/chat/store.js');
  const { activity } = await import('../public/entities/generation/connection.js');
  activity.online = true;
  const queue = createJobQueue({
    renderAll: noop,
    renderSidebar: noop,
    renderMessages: noop,
    renderComposer: noop,
    poll: noop,
    notify: noop,
  });
  const reference = [
    { type: 'input', filename: 'base.png', editMask: { type: 'input', filename: 'mask.png' } },
    { type: 'input', filename: 'style.png' },
  ];
  const cases = [
    { randomSeed: false, expected: 102 },
    { randomSeed: true, expected: 0 },
  ];
  for (const { randomSeed, expected } of cases) {
    const chat = { id: 'retry', messages: [], settings: { seed: 100, count: 4, randomSeed } };
    state.activeId = chat.id;
    state.chats = [chat];
    submissions.length = 0;
    nextSeed = 2147483646; // The third frame wraps to zero in the random batch.
    await queue.createJob(chat, 'Use @Image2', chat.settings, reference);
    const frames = chat.messages.slice(1);
    for (const frame of frames) queue.settle(chat, frame, { status: 'error' });
    assert.equal(frames[2].seed, expected);

    nextSeed = 700;
    await queue.repeatMessage(frames[2], false);
    assert.equal(submissions.length, 5);
    const retry = submissions[4];
    assert.deepEqual(retry.prompt, submissions[2].prompt);
    assert.equal(retry.prompt['11'].inputs.seed, expected);
    assert.equal(retry.extra_data.studio.seed, expected);
    assert.equal(retry.extra_data.studio.settings.seed, expected);
    assert.equal(retry.extra_data.studio.settings.randomSeed, false);
    assert.equal(retry.extra_data.studio.batch_count, 1);
    assert.equal(frames[2].settings.randomSeed, randomSeed);

    const result = chat.messages.at(-1);
    queue.settle(chat, result, { status: 'done' });
    await queue.repeatMessage(result);
    assert.equal(submissions.length, 6);
    assert.equal(submissions[5].prompt['11'].inputs.seed, 700);
  }
});
