import { current, pending, save } from '../../entities/chat/store.js';
import { references, imageUrl, mainPhoto } from '../../entities/media/reference.js';
import { resolveReference } from '../../entities/chat/conversation.js';
import { activity } from '../../entities/generation/connection.js';
import { maskSession, setMaskSession, activeMask } from './session.js';
import { MODELS } from '../../entities/generation/settings.js';
import { button, el, $, setText } from '../../shared/ui/dom.js';
import { chooseMaskPhoto, setMaskStage } from './stage.js';
import { t } from '../../shared/i18n/index.js';
import { dismissDialog } from '../../shared/ui/appearance.js';
import { uploadMask } from './draft.js';

export function setupMaskEditor({ renderComposer }) {
  function openMaskEditor() {
    const chat = current(),
      refs = references(resolveReference(chat));
    if (!refs.length || pending(chat) || activity.uploading || maskSession || MODELS[chat.settings.model].video)
      return;
    setMaskSession({
      chat,
      refs: [...refs],
      index: 0,
      request: 0,
      drafts: new Map(),
      loads: new Map(),
      overlay: document.createElement('canvas'),
      pointer: null,
      eraser: false,
      saving: false,
    });
    const tabs = refs.map((ref, index) => {
      const tab = button('', null, () => chooseMaskPhoto(index), 'mask-photo');
      const img = el('img');
      img.alt = '';
      img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
      img.src = imageUrl(ref);
      const labels = el('span');
      labels.append(
        el('strong', '', `@Image${index + 1}`),
        el('small', '', index === 0 && mainPhoto(refs) ? t('Основное') : t('Референс')),
      );
      tab.append(img, labels);
      tab.classList.toggle('has-mask', !!ref.editMask);
      tab.title = ref.displayName || t('Фото {0}', index + 1);
      return tab;
    });
    $('mask-photos').replaceChildren(...tabs);
    $('mask-photos').inert = false;
    $('mask-eraser').setAttribute('aria-pressed', 'false');
    $('mask-canvas').hidden = true;
    setMaskStage('idle');
    $('mask-dialog').showModal();
    chooseMaskPhoto(0);
  }

  $('mask-close').addEventListener('click', () => {
    if (!maskSession?.saving) dismissDialog($('mask-dialog'));
  });
  $('mask-dialog').addEventListener('cancel', (event) => {
    if (maskSession?.saving) event.preventDefault();
  });
  $('mask-dialog').addEventListener('close', () => {
    setMaskSession(null);
    setMaskStage('idle');
  });

  $('mask-save').addEventListener('click', async () => {
    const session = maskSession;
    if (!session || session.saving || session.pointer !== null) return;
    const { chat, refs } = session;
    const changes = [...session.drafts].filter(([, draft]) => draft.dirty);
    if (!changes.length) return dismissDialog($('mask-dialog'));
    const priorStage = $('mask-stage').dataset.state,
      priorLabel = $('mask-loading').textContent;
    session.saving = true;
    $('mask-save').disabled = true;
    $('mask-tools').inert = $('mask-photos').inert = true;
    try {
      const masks = new Map();
      for (const [index, draft] of changes) {
        setMaskStage('saving', t('Сохранение маски @Image{0}…', index + 1));
        masks.set(index, await uploadMask(draft));
      }
      const now = references(resolveReference(chat));
      if (
        current() !== chat ||
        pending(chat) ||
        now.length !== refs.length ||
        now.some(
          (ref, i) =>
            imageUrl(ref) !== imageUrl(refs[i]) ||
            JSON.stringify(ref.editMask) !== JSON.stringify(refs[i].editMask),
        )
      ) {
        throw Error(t('Список фото изменился. Откройте редактор заново.'));
      }
      chat.reference = now.map((ref, index) => {
        if (!masks.has(index)) return ref;
        const clean = { ...ref };
        delete clean.editMask;
        return masks.get(index) ? { ...clean, editMask: masks.get(index) } : clean;
      });
      chat.referenceMode = 'picked';
      if (mainPhoto(refs) && masks.get(0))
        chat.settings = { ...chat.settings, editMode: 'edit', strength: 100, aspect: 'auto' };
      save();
      renderComposer();
      dismissDialog($('mask-dialog'));
    } catch (error) {
      setMaskStage(priorStage, priorLabel);
      setText($('mask-status'), t(error.message));
    } finally {
      session.saving = false;
      $('mask-save').disabled = false;
      $('mask-photos').inert = false;
      $('mask-tools').inert = !activeMask();
    }
  });
  return { openMaskEditor };
}
