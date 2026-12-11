const ACTIVE = new Set(['waiting_submit', 'submitting', 'pending', 'running', 'reconnecting', 'cancelling']);

// Old single-image conversations and current batches share the same viewer.
function seriesFor(messages, message) {
  return message.batchId
    ? messages.filter((m) => m.role === 'assistant' && m.batchId === message.batchId)
    : [message];
}

function selectedFrame(series, selection = {}) {
  const selected = series.findIndex((m) => m.id === selection.id);
  if (selection.follow !== false) {
    const running = series.findIndex((m) => m.status === 'running');
    if (running >= 0) return running;
    const pending = series.findIndex((m) => ACTIVE.has(m.status));
    if (pending >= 0) return pending;
  }
  return selected >= 0 ? selected : 0;
}

function progressView(message, progress = {}, online = true) {
  if (message.status === 'done') return { label: 'Готово', percent: null };
  if (message.status === 'cancelled') return { label: 'Отменено', percent: null };
  if (message.status === 'error') return { label: 'Ошибка', percent: null };
  if (!online) return { label: 'Нет связи', percent: null };
  if (message.cancelRequested || message.status === 'cancelling') return { label: 'Отмена…', percent: null };
  if (message.status === 'reconnecting') return { label: 'Проверка задания', percent: null };
  if (message.status === 'pending') return { label: 'В очереди', percent: null };
  if (['waiting_submit', 'submitting'].includes(message.status)) return { label: 'Отправка', percent: null };
  const percent =
    message.status === 'running' && progress.stage === 'Генерация' && Number.isFinite(progress.percent)
      ? Math.max(0, Math.min(100, progress.percent))
      : null;
  return { label: progress.stage || 'Подготовка', percent };
}
export { ACTIVE, seriesFor, selectedFrame, progressView };
