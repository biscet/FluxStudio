import { availableModels } from '../../entities/generation/catalog.js';
import { current, pending, deletingChats, save, saveSoon } from '../../entities/chat/store.js';
import { $, setText } from '../../shared/ui/dom.js';
import { activity } from '../../entities/generation/connection.js';
import { resolveReference } from '../../entities/chat/conversation.js';
import { references, mainPhoto } from '../../entities/media/reference.js';
import { MODELS, dimensions, settings, selectModel } from '../../entities/generation/settings.js';
import { t } from '../../shared/i18n/index.js';
import { icon } from '../../shared/ui/icons.js';
import { toast } from '../../shared/ui/toast.js';
import { scrollBottom, autoHeight } from '../../shared/ui/viewport.js';

function useAutoLayers(chat) {
  return chat.settings.model === 'noct' && chat.autoLayers === true;
}

export function createComposer({ syncPicker, renderContext, sendOnEnter, createJob, openSettings }) {
  function updateSend() {
    const installed = availableModels === null || availableModels.includes(current().settings.model);
    $('send').disabled =
      !installed ||
      !activity.online ||
      activity.uploading ||
      !!pending(current()) ||
      deletingChats.has(current().id) ||
      !$('prompt').value.trim();
  }
  function renderComposer() {
    const chat = current();
    const ref = resolveReference(chat);
    const busy = pending(chat) || deletingChats.has(chat.id);
    const refs = references(ref);
    const firstRef = mainPhoto(refs, chat.settings.model);
    const { video, defaults } = MODELS[chat.settings.model];
    const layered = useAutoLayers(chat);
    $('activity').hidden = !(activity.uploading || deletingChats.size);
    updateSend();
    $('send').setAttribute(
      'aria-label',
      layered
        ? t('Создать изображение по слоям')
        : video
          ? t('Создать видео')
          : chat.settings.count > 1
            ? t('Создать {0} варианта', chat.settings.count)
            : refs.length && !firstRef
              ? t('Создать кадр по референсам')
              : refs.length > 1
                ? t('Объединить фотографии')
                : ref
                  ? t('Изменить картинку')
                  : t('Создать картинку'),
    );
    $('prompt').placeholder = busy
      ? t('Следующее описание…')
      : video
        ? ref
          ? t('Опишите движение в кадре…')
          : t('Опишите видео…')
        : refs.length && !firstRef
          ? t('Опишите кадр по референсам…')
          : refs.length > 1
            ? t('Что изменить в основном фото?')
            : ref
              ? t('Что изменить?')
              : t('Опишите изображение…');
    $('attach').disabled = activity.uploading || !!busy;
    const select = $('model-select');
    select.value = chat.settings.model || 'noct';
    select.dataset.placeholder = chat.settings.model || t('Модель');
    select.disabled = !!busy || activity.uploading || !select.options.length;
    for (const option of $('model-select').options)
      option.disabled = availableModels !== null && !availableModels.includes(option.value);
    $('auto-layers').hidden = chat.settings.model !== 'noct';
    $('auto-layers').disabled = !!busy || activity.uploading;
    $('auto-layers').setAttribute('aria-pressed', String(layered));
    $('variant-count').value = String(chat.settings.count || 1);
    $('variant-count').disabled = !!busy;
    $('variant-count').hidden = !!video || layered;
    $('variant-count-button').dataset.count = $('variant-count').value;
    syncPicker('model-select');
    syncPicker('variant-count');
    const d = dimensions(
      !video && firstRef?.editMask ? { ...chat.settings, aspect: 'auto' } : chat.settings,
      firstRef,
    );
    const sizeLabel = `${d.width} × ${d.height}`;
    if ($('empty-title')) {
      setText($('empty-title'), video ? t('Новое видео') : t('Новый кадр'));
      const label = $('empty-dimensions');
      setText(label, sizeLabel);
      const format = label.parentElement;
      format.setAttribute('aria-label', t('Изменить формат кадра, {0}', sizeLabel));
      format.style.setProperty('--frame-width', Math.round((28 * d.width) / Math.max(d.width, d.height)) + 'px');
      format.style.setProperty('--frame-height', Math.round((28 * d.height) / Math.max(d.width, d.height)) + 'px');
    }
    setText(
      $('setting-badge'),
      video ? t('{0} с · {1} FPS', chat.settings.duration, chat.settings.fps ?? defaults.fps) : sizeLabel,
    );
    renderContext(chat, refs, busy);
    $('send').classList.toggle('is-busy', !!busy);
    const sendIcon = busy ? 'clock' : 'arrowUp';
    if ($('send').dataset.icon !== sendIcon) {
      $('send').dataset.icon = sendIcon;
      $('send').innerHTML = icon(sendIcon);
    }
    $('send').title = $('send').getAttribute('aria-label');
  }

  function selectReference(image) {
    if (activity.uploading) return;
    const chat = current();
    if (pending(chat)) return toast(t('Дождитесь текущей картинки или отмените генерацию.'));
    chat.referenceMode = 'picked';
    chat.reference = { ...image };
    save();
    renderComposer();
    scrollBottom(true);
    $('prompt').focus();
  }
  function reusePrompt(message) {
    if (activity.uploading) return;
    const chat = current();
    if (pending(chat)) return toast(t('Дождитесь завершения серии или отмените её.'));
    const refs = references(message.reference).map((image) => ({ ...image }));
    chat.referenceMode = refs.length ? 'picked' : 'none';
    chat.reference = refs.length ? refs : null;
    chat.draft = message.text;
    $('prompt').value = chat.draft;
    save();
    autoHeight();
    renderComposer();
    scrollBottom(true);
    $('prompt').focus();
  }
  function lockSeed(seed) {
    current().settings.seed = seed;
    current().settings.randomSeed = false;
    save();
    renderComposer();
  }

  function insertMention(index) {
    const area = $('prompt');
    const token = `@Image${index + 1} `;
    area.setRangeText(token, area.selectionStart, area.selectionEnd, 'end');
    current().draft = area.value;
    saveSoon();
    autoHeight();
    updateSend();
    area.focus();
  }

  $('prompt').addEventListener('input', () => {
    current().draft = $('prompt').value;
    saveSoon();
    autoHeight();
    updateSend();
  });
  $('prompt').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && sendOnEnter()) {
      event.preventDefault();
      if (!$('send').disabled) $('composer').requestSubmit();
    }
  });
  $('composer').addEventListener('submit', (event) => {
    event.preventDefault();
    const chat = current();
    const text = $('prompt').value.trim();
    if (!text || activity.uploading) return;
    const raw = useAutoLayers(chat) ? { ...chat.settings, count: 1, autoLayers: true } : chat.settings;
    createJob(chat, text, raw, resolveReference(chat));
  });

  $('auto-layers').addEventListener('click', () => {
    const chat = current();
    if (chat.settings.model !== 'noct') return;
    chat.autoLayers = !chat.autoLayers;
    save();
    renderComposer();
  });

  $('model-select').addEventListener('change', () => {
    const chat = current();
    if (pending(chat) || activity.uploading) return renderComposer();
    const model = $('model-select').value;
    chat.modelSettings ||= {};
    chat.modelSettings[chat.settings.model || 'noct'] = { ...chat.settings };
    chat.settings = chat.modelSettings[model]
      ? settings(chat.modelSettings[model])
      : selectModel(chat.settings, model);
    save();
    renderComposer();
    if ($('settings-dialog').open) openSettings();
  });
  $('variant-count').addEventListener('change', () => {
    current().settings.count = Number($('variant-count').value);
    save();
    renderComposer();
  });
  return { renderComposer, insertMention, selectReference, reusePrompt, lockSeed };
}
