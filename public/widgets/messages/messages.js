import { el, button, $, iconButton, reconcileChildren } from '../../shared/ui/dom.js';
import { t } from '../../shared/i18n/index.js';
import { current } from '../../entities/chat/store.js';
import { seriesFor, ACTIVE } from '../../entities/generation/series.js';
import { references, imageUrl } from '../../entities/media/reference.js';
import { openImage } from '../../features/media/preview.js';
import { activity } from '../../entities/generation/connection.js';
import { transition } from '../../shared/ui/appearance.js';
import { scrollBottom } from '../../shared/ui/viewport.js';

export function createMessages({ openSettings, updateGallery, renderGallery, reusePrompt }) {
  const messageViews = new Map(),
    galleries = new Map();
  let renderedChatId = null;
  function getRenderedChatId() {
    return renderedChatId;
  }
  function clearMessageViews() {
    galleries.clear();
    messageViews.clear();
  }
  function addEmpty(container) {
    const empty = el('section', 'empty');
    const heading = el('h1');
    heading.id = 'empty-title';
    const format = button('', null, openSettings, 'frame-format');
    format.title = t('Изменить формат кадра');
    const shape = el('i', 'format-shape');
    shape.setAttribute('aria-hidden', 'true');
    const label = el('span');
    label.id = 'empty-dimensions';
    format.replaceChildren(shape, label);
    empty.append(heading, format);
    container.append(empty);
  }

  function renderMessages(forceScroll = false) {
    const box = $('messages');
    const oldTop = box.scrollTop;
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 180;
    const chat = current(),
      rendered = new Set(),
      nodes = [],
      userIds = new Set();
    const sameChat = chat.id === renderedChatId;
    if (renderedChatId !== chat.id) {
      galleries.clear();
      messageViews.clear();
      box.replaceChildren();
      renderedChatId = chat.id;
    }
    if (!chat.messages.length) {
      if (!box.querySelector('.empty')) {
        box.replaceChildren();
        addEmpty(box);
      }
      galleries.clear();
      messageViews.clear();
      return;
    }
    chat.messages.forEach((message) => {
      if (message.role === 'assistant') {
        const key = message.batchId || message.id;
        if (rendered.has(key)) return;
        rendered.add(key);
        const series = seriesFor(chat.messages, message),
          view = galleries.get(key);
        if (
          view &&
          view.series.length === series.length &&
          view.series.every((m, index) => m.id === series[index].id)
        ) {
          view.series.splice(0, view.series.length, ...series);
          updateGallery(view);
          nodes.push(view.root);
        } else {
          const next = renderGallery(chat, series, key);
          galleries.set(key, next);
          nodes.push(next.root);
        }
        return;
      }
      userIds.add(message.id);
      const signature = JSON.stringify([message.text, message.reference]);
      const cached = messageViews.get(message.id);
      if (cached?.signature === signature) {
        nodes.push(cached.item);
        return;
      }
      const item = el('article', 'message user');
      item.dataset.messageId = message.id;
      if (message.reference) {
        const strip = el('div', 'user-references');
        references(message.reference).forEach((ref, index) => {
          const tile = el('button', 'user-reference-tile');
          tile.type = 'button';
          tile.setAttribute('aria-label', t('Открыть @Image{0}', index + 1));
          const image = el('img', 'user-reference');
          image.src = imageUrl(ref);
          image.alt = `@Image${index + 1}`;
          tile.append(image, el('span', 'photo-number', `@Image${index + 1}`));
          tile.addEventListener('click', () => openImage(ref));
          strip.append(tile);
        });
        item.append(strip);
      }
      const line = el('div', 'prompt-line');
      line.append(
        el('div', 'user-bubble', message.text),
        iconButton(t('Повторить описание'), 'repeat', () => reusePrompt(message), 'reuse-prompt icon-button'),
      );
      item.append(line);
      nodes.push(item);
      messageViews.set(message.id, { signature, item });
    });
    for (const key of galleries.keys()) if (!rendered.has(key)) galleries.delete(key);
    for (const id of messageViews.keys()) if (!userIds.has(id)) messageViews.delete(id);
    const arrivals = sameChat && !activity.booting ? nodes.filter((node) => !node.isConnected) : [];
    reconcileChildren(box, nodes);
    for (const node of arrivals) {
      transition(
        node,
        [
          { opacity: 0, transform: 'translateY(7px)' },
          { opacity: 1, transform: 'none' },
        ],
        230,
      );
    }
    box.scrollTop = oldTop;
    if (atEnd || forceScroll) scrollBottom(true);
  }

  function updateProgress() {
    for (const view of galleries.values())
      if (view.series.some((message) => ACTIVE.has(message.status))) updateGallery(view);
  }
  return { renderMessages, updateProgress, getRenderedChatId, clearMessageViews };
}
