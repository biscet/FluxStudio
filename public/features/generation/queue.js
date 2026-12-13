import { deletingChats, pending, state, save, allPending, current } from '../../entities/chat/store.js';
import { toast } from '../../shared/ui/toast.js';
import { t } from '../../shared/i18n/index.js';
import { activity, progress } from '../../entities/generation/connection.js';
import { settings, variantSeeds } from '../../entities/generation/settings.js';
import { availableModels, catalog } from '../../entities/generation/catalog.js';
import { makePrompt } from '../../entities/generation/prompt.js';
import { uid } from '../../shared/lib/uid.js';
import { references } from '../../entities/media/reference.js';
import { $ } from '../../shared/ui/dom.js';
import { scrollBottom } from '../../shared/ui/viewport.js';
import { transition } from '../../shared/ui/appearance.js';
import { post, api } from '../../shared/api/client.js';
import { friendlyError, finishFromHistory } from '../../entities/generation/history.js';
import { ACTIVE } from '../../entities/generation/series.js';

import { platePrompt } from '../../entities/generation/graphs/plate.js';
import { planBackground, layeredResult, originalResult } from '../layers/auto.js';
import { activateScene, finishLayer, forkLayerJob } from '../layers/scene.js';

export function createJobQueue({ renderAll, renderSidebar, renderMessages, renderComposer, poll, notify }) {
  const composing = new WeakSet();
  let submittingQueue = false;
  async function createJob(chat, text, raw, reference, forceRandom = false, layerJob = null) {
    if (deletingChats.has(chat.id)) return toast(t('Дождитесь удаления чата.'));
    if (pending(chat)) return toast(t('В этом чате уже идёт генерация.'));
    if (!activity.online) return toast(t('Включите генератор в панели сервера.'));
    const { autoLayers: requested, ...options } = raw;
    const autoLayers = !!requested && !layerJob && options.model === 'noct';
    let config, plans;
    try {
      config = settings(autoLayers ? { ...options, count: 1, transparent: false } : options, reference);
      if (availableModels !== null && !availableModels.includes(config.model))
        throw Error(t('Модель ещё не установлена на сервере.'));
      plans = variantSeeds(config, forceRandom).map((seed) => ({
        seed,
        ...makePrompt(text, config, reference, seed, layerJob),
      }));
    } catch (error) {
      if (layerJob && $('layers-dialog')?.open) throw error;
      return toast(t(error.message));
    }
    const started = Date.now(),
      batchId = uid(),
      wasEmpty = !chat.messages.length;
    // Keep the first seed available when the user switches off random generation.
    if (!layerJob) chat.settings.seed = plans[0].seed;
    const user = {
      id: uid(),
      role: 'user',
      text: text.trim(),
      reference: reference ? references(reference).map((x) => ({ ...x })) : null,
      started,
      batchId,
      batchCount: plans.length,
    };
    const variants = plans.map((plan, index) => ({
      id: uid(),
      role: 'assistant',
      status: 'waiting_submit',
      promptId: uid(),
      started,
      ...(layerJob && { layerJob }),
      ...(autoLayers && { autoLayers }),
      modelInfo: catalog.get(config.model),
      text: user.text,
      settings: { ...config },
      reference: user.reference,
      seed: plan.seed,
      width: plan.width,
      height: plan.height,
      batchId,
      batchCount: plans.length,
      variantIndex: index + 1,
    }));
    chat.messages.push(user, ...variants);
    chat.updated = started;
    if (!layerJob || (wasEmpty && chat.draft === text)) chat.draft = '';
    if (wasEmpty) chat.title = text.trim().slice(0, 58);
    const composer = $('composer');
    const start = wasEmpty && chat.id === state.activeId ? composer.getBoundingClientRect() : null;
    save();
    if (chat.id === state.activeId) renderAll();
    else renderSidebar();
    scrollBottom(true);
    if (start) {
      const dy = start.top - composer.getBoundingClientRect().top;
      transition(composer, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], 260);
    }
    await flushQueued();
    return variants[0];
  }
  async function flushQueued() {
    if (submittingQueue || !activity.online) return;
    submittingQueue = true;
    try {
      let next;
      while (activity.online && (next = allPending().find(({ message }) => message.status === 'waiting_submit'))) {
        const { chat, message } = next;
        if (message.cancelRequested) {
          settle(chat, message, { status: 'cancelled' });
          continue;
        }
        // Persist before POST: only never-sent records may resume after a reload.
        message.status = 'submitting';
        save();
        try {
          const plate = message.autoPlate;
          const graph = plate
            ? platePrompt(
                message.text,
                message.settings,
                { ...(plate.guide || plate.source), editMask: plate.editMask },
                message.seed,
                message.width,
                message.height,
              )
            : makePrompt(message.text, message.settings, message.reference, message.seed, message.layerJob);
          await post(
            '/prompt',
            {
              prompt_id: message.promptId,
              prompt: graph.prompt,
              client_id: state.clientId,
              extra_data: {
                studio: {
                  chat_id: chat.id,
                  text: message.text,
                  settings: message.settings,
                  seed: message.seed,
                  batch_id: message.batchId,
                  variant_index: message.variantIndex,
                  batch_count: message.batchCount,
                },
              },
            },
            45000,
          );
          if (message.status === 'submitting') message.status = 'pending';
        } catch (error) {
          if (error.status || !(error instanceof TypeError || error.name === 'AbortError')) {
            settle(chat, message, {
              status: 'error',
              error: friendlyError(JSON.stringify(error.detail || error.message)),
            });
            continue;
          } else {
            message.status = 'reconnecting';
            message.uncertain = true;
          }
        }
        save();
        renderSidebar();
        if (chat.id === state.activeId) {
          renderMessages();
          renderComposer();
        }
        if (message.cancelRequested && ACTIVE.has(message.status)) await cancelMessage(message, true);
      }
    } finally {
      submittingQueue = false;
      poll();
    }
  }
  async function repeatMessage(message, variant = true) {
    const config = { ...message.settings, count: 1 };
    // The series settings hold the starting seed, while each frame stores its actual seed.
    if (!variant && message.seed != null) {
      config.seed = message.seed;
      config.randomSeed = false;
    }
    if (message.autoLayers) config.autoLayers = true;
    await createJob(
      current(),
      message.text,
      config,
      message.reference,
      variant,
      message.autoLayers ? null : forkLayerJob(message),
    );
  }
  async function cancelBatch(chat, batchId) {
    const messages = chat.messages.filter(
      (m) => m.role === 'assistant' && m.batchId === batchId && ACTIVE.has(m.status),
    );
    messages.forEach((m) => {
      m.cancelRequested = true;
    });
    save();
    for (const message of messages) await cancelMessage(message, true);
  }

  async function cancelMessage(message, quiet = false) {
    if (!ACTIVE.has(message.status)) return;
    const chat = state.chats.find((c) => c.messages.includes(message));
    if (!chat) return;
    message.cancelRequested = true;
    save();
    if (message.status === 'waiting_submit') {
      settle(chat, message, { status: 'cancelled' });
      return;
    }
    try {
      const history = await api(`/history/${message.promptId}`);
      const done = finishFromHistory(history[message.promptId]);
      if (done) {
        settle(chat, message, done);
        return;
      }
      const result = await post(`/api/jobs/${message.promptId}/cancel`, {});
      if (result.cancelled === false) {
        if (!quiet) toast(t('Проверяю состояние задания…'));
        await poll();
        return;
      }
      settle(chat, message, { status: 'cancelled' });
    } catch {
      if (!quiet) toast(t('Не удалось отменить. Повторю после восстановления связи.'));
    }
  }
  async function assembleAuto(chat, message, image) {
    const id = message.promptId;
    const plate = message.autoPlate;
    const live = () => message.promptId === id && ACTIVE.has(message.status) && state.chats.includes(chat);
    if (composing.has(message) || !live()) return;
    composing.add(message);
    let result;
    try {
      if (!plate) {
        const plan = await planBackground(message, image);
        if (!live()) return;
        if (!message.cancelRequested) {
          progress.delete(id);
          Object.assign(message, {
            autoPlate: plan,
            sourcePromptId: id,
            promptId: uid(),
            status: 'waiting_submit',
            missingAt: null,
          });
          save();
          if (chat.id === state.activeId) renderMessages();
          return;
        }
      } else result = await layeredResult(message, image);
    } catch {
      result = originalResult(message, plate?.source || image, image);
    } finally {
      composing.delete(message);
      if (message.status === 'waiting_submit' && message.autoPlate) flushQueued();
    }
    if (live()) settle(chat, message, message.cancelRequested ? { status: 'cancelled' } : result);
  }

  function settle(chat, message, result) {
    if (!ACTIVE.has(message.status) || composing.has(message)) return;
    if (message.autoLayers && !result.autoComplete) {
      if (message.cancelRequested) result = { status: 'cancelled' };
      else if (result.image) {
        const id = message.promptId;
        const run = () => {
          if (message.promptId === id) return assembleAuto(chat, message, result.image);
        };
        if (navigator.locks)
          navigator.locks.request('flux-layer-' + id, { ifAvailable: true }, (lock) => lock && run());
        else run();
        return;
      } else if (result.status === 'error' && message.autoPlate)
        result = originalResult(message, message.autoPlate.source);
    }
    if (message.layerJob && result.image && !result.layerJob) {
      // A repeated poll or cancel can see the same server output while the PNG is being assembled.
      composing.add(message);
      finishLayer(message, result.image)
        .catch(() => ({
          status: 'error',
          error: t('Не удалось собрать слои. Предыдущий кадр сохранён.'),
          images: [result.image],
        }))
        .then((completed) => {
          composing.delete(message);
          settle(chat, message, completed);
        });
      return;
    }
    if (result.layerJob) activateScene(chat, structuredClone(result.layerJob.scene));
    Object.assign(message, result);
    message.elapsed = Date.now() - message.started;
    if (message.image) {
      message.image = { ...message.image, width: message.width, height: message.height };
      chat.referenceMode = 'auto';
      chat.reference = null;
    }
    chat.updated = Date.now();
    progress.delete(message.promptId);
    save();
    renderSidebar();
    if (chat.id === state.activeId) {
      renderMessages();
      renderComposer();
    }
    notify(chat, message);
  }
  return { createJob, flushQueued, repeatMessage, cancelMessage, cancelBatch, settle };
}
