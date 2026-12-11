import { $, el, button, setText, reconcileChildren } from '../../shared/ui/dom.js';
import { state, chatTitle, deletingChats, pending } from '../../entities/chat/store.js';
import { t, language } from '../../shared/i18n/index.js';
import { imageUrl } from '../../entities/media/reference.js';
import { icon } from '../../shared/ui/icons.js';
import { activity } from '../../entities/generation/connection.js';

export function createChatList({ setChat, requestDelete }) {
  const sidebarViews = new Map();
  function renderSidebar() {
    const nav = $('chat-list'),
      rows = [],
      ids = new Set(state.chats.map((chat) => chat.id));
    for (const id of sidebarViews.keys()) if (!ids.has(id)) sidebarViews.delete(id);
    [...state.chats]
      .sort((a, b) => b.updated - a.updated)
      .forEach((chat) => {
        let view = sidebarViews.get(chat.id);
        if (!view) {
          const row = el('div', 'chat-row');
          const b = button('', null, () => setChat(chat.id), 'chat-item');
          const thumb = el('span', 'chat-thumb'),
            copy = el('span', 'chat-copy');
          const title = el('strong'),
            subtitle = el('small');
          copy.append(title, subtitle);
          b.replaceChildren(thumb, copy);
          const remove = button('', 'trash', () => requestDelete(chat), 'chat-delete icon-button');
          remove.title = t('Удалить чат');
          row.append(b, remove);
          view = { row, b, thumb, title, subtitle, remove, image: null };
          sidebarViews.set(chat.id, view);
        }
        const { row, b, thumb, title, subtitle, remove } = view;
        row.classList.toggle('active', chat.id === state.activeId);
        b.setAttribute('aria-current', chat.id === state.activeId ? 'page' : 'false');
        b.setAttribute('aria-label', chatTitle(chat));
        b.title = chatTitle(chat);
        const lastImage = [...chat.messages].reverse().find((m) => m.status === 'done' && m.image)?.image;
        const url = lastImage ? imageUrl(lastImage) : '';
        if (view.image !== url) {
          view.image = url;
          if (url) {
            const img = el('img');
            img.src = url;
            img.alt = '';
            img.loading = 'lazy';
            thumb.replaceChildren(img);
          } else thumb.innerHTML = icon('image');
        }
        setText(title, chatTitle(chat));
        const count = chat.messages.filter((m) => m.status === 'done').length;
        setText(
          subtitle,
          deletingChats.has(chat.id)
            ? t('Удаление…')
            : pending(chat)
              ? t('Генерация…')
              : count
                ? new Date(chat.updated).toLocaleDateString(language, { day: 'numeric', month: 'short' })
                : t('Черновик'),
        );
        remove.setAttribute('aria-label', t('Удалить чат «{0}»', chatTitle(chat)));
        remove.title = t('Удалить чат');
        remove.disabled = !!pending(chat) || activity.uploading || deletingChats.has(chat.id);
        rows.push(row);
      });
    reconcileChildren(nav, rows);
  }
  return { renderSidebar };
}
