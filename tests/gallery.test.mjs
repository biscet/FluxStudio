import test from 'node:test';
import assert from 'node:assert/strict';
import { seriesFor, selectedFrame, progressView } from '../public/gallery.js';

test('a four-job batch becomes one ordered series without absorbing other requests', () => {
  const batch = Array.from({ length: 4 }, (_, i) => ({
    id: `v${i}`,
    role: 'assistant',
    batchId: 'a',
    status: 'pending',
  }));
  const messages = [
    { role: 'user', batchId: 'a' },
    ...batch,
    { id: 'old', role: 'assistant' },
    { id: 'b', role: 'assistant', batchId: 'b' },
  ];
  assert.deepEqual(seriesFor(messages, batch[2]), batch);
  assert.deepEqual(seriesFor(messages, messages[5]), [messages[5]]);
});

test('following advances to a running job and keeps the last selected frame on completion', () => {
  const series = [
    { id: '1', status: 'done' },
    { id: '2', status: 'running' },
    { id: '3', status: 'pending' },
  ];
  assert.equal(selectedFrame(series, { id: '1', follow: true }), 1);
  series[1].status = 'done';
  assert.equal(selectedFrame(series, { id: '2', follow: true }), 2);
  series[2].status = 'done';
  assert.equal(selectedFrame(series, { id: '3', follow: true }), 2);
});

test('manual inspection stays put while another variant runs; stale selections recover', () => {
  const series = [
    { id: '1', status: 'done' },
    { id: '2', status: 'running' },
  ];
  assert.equal(selectedFrame(series, { id: '1', follow: false }), 0);
  assert.equal(selectedFrame(series, { id: 'gone', follow: false }), 0);
});

test('percentages only represent measured sampling progress, including zero', () => {
  assert.deepEqual(progressView({ status: 'running' }, { stage: 'Генерация', percent: 0 }), {
    label: 'Генерация',
    percent: 0,
  });
  assert.equal(progressView({ status: 'running' }, { stage: 'Генерация', percent: 75 }).percent, 75);
  for (const status of ['pending', 'submitting', 'waiting_submit', 'reconnecting', 'done', 'cancelled', 'error']) {
    assert.equal(progressView({ status }, { stage: 'Генерация', percent: 75 }).percent, null);
  }
  for (const stage of ['Подготовка', 'Обработка изображения', 'Сохранение']) {
    assert.equal(progressView({ status: 'running' }, { stage, percent: 100 }).percent, null);
  }
  assert.equal(progressView({ status: 'running' }, { stage: 'Генерация' }).percent, null);
  assert.equal(progressView({ status: 'running' }, { stage: 'Генерация', percent: NaN }).percent, null);
  assert.equal(progressView({ status: 'running' }, { stage: 'Генерация', percent: 90 }, false).label, 'Нет связи');
  assert.equal(
    progressView({ status: 'running', cancelRequested: true }, { stage: 'Генерация', percent: 90 }).percent,
    null,
  );
});
