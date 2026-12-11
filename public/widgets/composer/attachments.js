import { MODELS } from '../../entities/generation/settings.js';
import { $, el, button, reconcileChildren } from '../../shared/ui/dom.js';
import { openImage } from '../../features/media/preview.js';
import { t } from '../../shared/i18n/index.js';
import { imageUrl } from '../../entities/media/reference.js';
import { save } from '../../entities/chat/store.js';
import { activity } from '../../entities/generation/connection.js';
import { photoUploads } from '../../features/media/upload-state.js';

export function createAttachments({
  changePhotoOrder,
  insertMention,
  photoRoleMenu,
  enablePhotoDrag,
  renderComposer,
  openMaskEditor,
}) {
  let contextSignature = null;
  function resetContext() {
    contextSignature = null;
  }
  function renderContext(chat, refs, busy) {
    // Busy/health/settings updates must not restart attachment entrance animations.
    const video = MODELS[chat.settings.model].video;
    const signature = JSON.stringify([chat.id, chat.settings.model, refs]);
    if (contextSignature !== signature) {
      contextSignature = signature;
      $('context-row').replaceChildren();
      $('context-row').hidden = !refs.length;
      if (refs.length) {
        const strip = el('div', 'attachment-strip');
        refs.forEach((image, index) => {
          const tile = el('div', 'attachment-tile');
          tile.dataset.index = index;
          tile.classList.toggle('has-mask', !!image.editMask && !video);
          const preview = button('', null, () => openImage(image), 'attachment-preview');
          preview.setAttribute('aria-label', t('Открыть @Image{0}', index + 1));
          preview.title = image.displayName || t('Фото {0}', index + 1);
          preview.draggable = !video && refs.length > 1;
          const thumb = el('img', 'context-thumb');
          thumb.draggable = false;
          thumb.src = imageUrl(image);
          thumb.alt = `@Image${index + 1}`;
          preview.append(thumb);
          const remove = button(
            '',
            'close',
            () => changePhotoOrder(chat, refs, index, index, { remove: true }),
            'attachment-remove',
          );
          remove.setAttribute('aria-label', t('Убрать фото {0}', index + 1));
          remove.disabled = !!busy;
          const tag = button(`@Image${index + 1}`, null, () => insertMention(index), 'mention-tag');
          tag.setAttribute('aria-label', t('Вставить @Image{0}', index + 1));
          tile.append(preview, remove, tag);
          if (!video) tile.append(...photoRoleMenu(chat, refs, index));
          strip.append(tile);
        });
        if (!video && refs.length > 1) enablePhotoDrag(strip, chat, refs);
        const clear = button(
          t('С нуля'),
          null,
          () => {
            chat.referenceMode = 'none';
            chat.reference = null;
            save();
            renderComposer();
          },
          'text-button',
        );
        clear.disabled = !!busy;
        const maskButton = button(t('Маски'), 'edit', openMaskEditor, 'pill');
        maskButton.dataset.contextAction = 'mask';
        maskButton.disabled = !!busy || activity.uploading;
        const actions = el('div', 'attachment-actions');
        if (!video) actions.append(maskButton);
        actions.append(clear);
        $('context-row').append(strip, actions);
      }
    }
    const cards = photoUploads
      .filter((task) => task.chatId === chat.id && task.state !== 'done')
      .map((task) => task.card);
    reconcileChildren($('upload-list'), cards);
    $('upload-list').hidden = !cards.length;
    for (const control of $('upload-list').querySelectorAll('.upload-retry'))
      control.disabled = !!busy || activity.uploading;
    for (const control of $('context-row').querySelectorAll(
      '.attachment-remove, .photo-role, .text-button, [data-context-action="mask"]',
    )) {
      control.disabled = !!busy || activity.uploading;
    }
  }
  return { renderContext, resetContext };
}
