import { activity, progress } from '../../entities/generation/connection.js';
import { $ } from '../../shared/ui/dom.js';
import { fade } from '../../shared/ui/appearance.js';
import { allPending, saveSoon, state, save } from '../../entities/chat/store.js';
import { refreshModels } from './model-catalog.js';
import { api, API_BASE } from '../../shared/api/client.js';
import { finishFromHistory } from '../../entities/generation/history.js';

export function createJobMonitor({ flushQueued, renderComposer, settle, cancelMessage, updateProgress }) {
  let ws,
    reconnectTimer,
    pollBusy = false,
    lastHealth = 0;
  function setOnline(value) {
    activity.online = value;
    if (value) flushQueued();
    $('network-note').hidden = value;
    $('app').dataset.connection = value ? 'online' : 'offline';
    renderComposer();
  }

  function revealStudio() {
    if (!activity.booting) return;
    activity.booting = false;
    requestAnimationFrame(() => {
      $('app').setAttribute('aria-busy', 'false');
      $('app').inert = false;
      fade($('startup'), false, () => {
        $('startup').hidden = true;
      });
    });
  }
  async function poll() {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const jobs = allPending().filter(({ message }) => message.status !== 'waiting_submit');
      if (Date.now() - lastHealth > (jobs.length ? 7000 : 18000)) {
        // A catalog read also checks the HTTP route without querying GPU telemetry.
        try {
          await refreshModels();
          setOnline(true);
        } catch (error) {
          if (error.status === 404) {
            try {
              await api('/queue', {}, 3000);
              setOnline(true);
            } catch {
              setOnline(false);
            }
          } else setOnline(false);
        }
        lastHealth = Date.now();
        revealStudio();
      }
      if (!activity.online) return;
      for (const { chat, message } of jobs) {
        try {
          const id = message.promptId;
          const history = await api(`/history/${id}`);
          if (message.promptId !== id) continue;
          const finished = finishFromHistory(history[message.promptId]);
          if (finished) {
            settle(chat, message, finished);
            continue;
          }
          try {
            const job = await api(`/api/jobs/${message.promptId}`);
            message.missingAt = null;
            if (message.cancelRequested) {
              await cancelMessage(message, true);
              continue;
            }
            if (message.status === 'reconnecting' || message.status === 'submitting') message.status = 'pending';
            const jobStatus = job.status || job.job?.status;
            if (jobStatus === 'running' || jobStatus === 'in_progress') {
              message.status = 'running';
              progress.set(message.promptId, {
                ...progress.get(message.promptId),
                stage: progress.get(message.promptId)?.stage || 'Генерация',
              });
            }
          } catch (error) {
            if (error.status === 404) {
              message.missingAt ||= Date.now();
              if (Date.now() - message.missingAt > 25000 && Date.now() - message.started > 45000)
                settle(chat, message, {
                  status: 'error',
                  error: 'Задание не найдено: генератор мог перезапуститься. Можно повторить запрос.',
                });
            }
          }
        } catch {
          /* A dropped connection never resubmits a prompt. */
        }
      }
      if (jobs.length) saveSoon();
      updateProgress();
    } finally {
      pollBusy = false;
    }
  }
  function connect() {
    clearTimeout(reconnectTimer);
    ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${API_BASE}/ws?clientId=${encodeURIComponent(state.clientId)}`,
    );
    ws.addEventListener('open', () => {
      if (!activity.booting) setOnline(true);
      lastHealth = 0;
      poll();
    });
    ws.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      let packet;
      try {
        packet = JSON.parse(event.data);
      } catch {
        return;
      }
      const data = packet.data || {};
      let pair = allPending().find(({ message }) => message.promptId === data.prompt_id);
      if (!pair && packet.type === 'executing' && data.node !== null) {
        const candidates = allPending();
        if (candidates.length === 1) pair = candidates[0];
      }
      if (!pair) {
        if (packet.type === 'execution_success' || packet.type === 'status') poll();
        return;
      }
      const m = pair.message;
      if (packet.type === 'progress') {
        progress.set(m.promptId, {
          stage: 'Генерация',
          percent: data.max ? Math.round((100 * data.value) / data.max) : null,
        });
        m.status = 'running';
      } else if (packet.type === 'executing' && data.node) {
        const stages = {
          1: 'Подготовка',
          2: 'Подготовка',
          4: 'Подготовка',
          11: 'Генерация',
          12: 'Обработка изображения',
          13: 'Сохранение',
          14: 'Загрузка фото',
          16: 'Обработка фото',
          20: 'Подготовка',
        };
        progress.set(m.promptId, { ...progress.get(m.promptId), stage: stages[data.node] || 'Подготовка' });
        m.status = 'running';
      }
      updateProgress();
      if (
        ['execution_success', 'execution_error', 'execution_interrupted'].includes(packet.type) ||
        (packet.type === 'executing' && data.node === null)
      )
        poll();
    });
    ws.addEventListener('close', () => {
      reconnectTimer = setTimeout(connect, 3000);
      lastHealth = 0;
      poll();
    });
    ws.addEventListener('error', () => ws.close());
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      lastHealth = 0;
      poll();
      if (!ws || ws.readyState === WebSocket.CLOSED) connect();
    } else save();
  });
  return { connect, poll };
}
