import { mainPhoto } from '../../entities/media/reference.js';
import { current, pending, deletingChats, save } from '../../entities/chat/store.js';
import { activity } from '../../entities/generation/connection.js';
import { isMaskOpen } from '../mask/session.js';
import { $, el, button } from '../../shared/ui/dom.js';
import { autoHeight } from '../../shared/ui/viewport.js';
import { transition } from '../../shared/ui/appearance.js';
import { t } from '../../shared/i18n/index.js';

export function createPhotoOrderControls({ renderComposer }) {
  function changePhotoOrder(
    chat,
    refs,
    from,
    to,
    { hasMain = !!mainPhoto(refs), remove = false, focus = false } = {},
  ) {
    if (current() !== chat || pending(chat) || activity.uploading || isMaskOpen() || deletingChats.has(chat.id))
      return;
    const order = refs.map((_, index) => index);
    order.splice(from, 1);
    if (!remove) order.splice(to, 0, from);
    const oldTiles = [...$('context-row').querySelectorAll('.attachment-tile')].map((tile) =>
      tile.getBoundingClientRect(),
    );
    chat.reference = order.length
      ? order.map((old, i) => ({ ...refs[old], role: hasMain && i === 0 ? 'main' : 'reference' }))
      : null;
    chat.referenceMode = order.length ? 'picked' : 'none';
    const area = $('prompt');
    chat.draft = area.value.replace(/@Image(\d+)\b/gi, (token, n) => {
      const old = Number(n) - 1;
      if (old < 0 || old >= refs.length) return token;
      const index = order.indexOf(old);
      return index < 0 ? '' : `@Image${index + 1}`;
    });
    if (area.value !== chat.draft) {
      area.value = chat.draft;
      autoHeight();
    }
    save();
    renderComposer();
    const tiles = $('context-row').querySelectorAll('.attachment-tile');
    order.forEach((old, i) => {
      const box = tiles[i].getBoundingClientRect();
      const x = oldTiles[old].left - box.left,
        y = oldTiles[old].top - box.top;
      if (x || y) transition(tiles[i], [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], 180);
    });
    if (focus) tiles[to]?.querySelector('.photo-role')?.focus({ preventScroll: true });
  }

  function photoRoleMenu(chat, refs, index) {
    const hasMain = !!mainPhoto(refs),
      isMain = hasMain && index === 0;
    const role = el('button', 'photo-role', isMain ? t('Основное') : t('Референс'));
    role.type = 'button';
    role.setAttribute('aria-label', t('Роль фото {0} — {1}', index + 1, role.textContent));
    const menu = el('div', 'photo-menu');
    menu.id = 'photo-actions-' + index;
    menu.popover = 'auto';
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', t('Действия с фото'));
    role.setAttribute('popovertarget', menu.id);
    function action(label, target, main) {
      menu.append(
        button(
          label,
          null,
          () => {
            menu.hidePopover();
            changePhotoOrder(chat, refs, index, target, { hasMain: main, focus: true });
          },
          'photo-menu-action',
        ),
      );
    }
    if (!isMain) action(t('Сделать основным'), 0, true);
    if (hasMain) action(t('Только референсы'), index, false);
    if (index > 0) action(t('Сдвинуть влево'), index - 1, hasMain);
    if (index + 1 < refs.length) action(t('Сдвинуть вправо'), index + 1, hasMain);
    menu.addEventListener('beforetoggle', (event) => {
      const open = event.newState === 'open';
      role.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const rect = role.getBoundingClientRect();
      const vp = window.visualViewport;
      const x = vp?.offsetLeft || 0,
        y = vp?.offsetTop || 0;
      const w = vp?.width || innerWidth,
        h = vp?.height || innerHeight;
      menu.style.left = Math.max(x + 8, Math.min(rect.left, x + w - 188)) + 'px';
      const above = rect.top - y,
        below = y + h - rect.bottom;
      menu.style.top = (above >= below ? rect.top - 5 : rect.bottom + 5) + 'px';
      menu.classList.toggle('above', above >= below);
      menu.style.maxHeight = Math.max(50, Math.max(above, below) - 12) + 'px';
    });
    return [role, menu];
  }

  function enablePhotoDrag(strip, chat, refs) {
    let dragged = null;
    function reset() {
      dragged = null;
      for (const tile of strip.children) tile.classList.remove('dragging', 'drop-target');
    }
    strip.addEventListener('dragstart', (event) => {
      const preview = event.target.closest('.attachment-preview');
      if (!preview || pending(chat) || activity.uploading || deletingChats.has(chat.id)) {
        event.preventDefault();
        return;
      }
      dragged = preview.closest('.attachment-tile');
      dragged.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/x-flux-photo', dragged.dataset.index);
    });
    strip.addEventListener('dragover', (event) => {
      if (!dragged) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const target = event.target.closest('.attachment-tile');
      for (const tile of strip.children) tile.classList.toggle('drop-target', tile === target && tile !== dragged);
    });
    strip.addEventListener('drop', (event) => {
      if (!dragged) return;
      event.preventDefault();
      const from = Number(dragged.dataset.index),
        target = event.target.closest('.attachment-tile');
      reset();
      if (target && Number(target.dataset.index) !== from)
        changePhotoOrder(chat, refs, from, Number(target.dataset.index));
    });
    strip.addEventListener('dragend', reset);
  }

  return { changePhotoOrder, photoRoleMenu, enablePhotoDrag };
}
