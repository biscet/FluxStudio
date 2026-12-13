import { STORAGE, state, current } from '../../entities/chat/store.js';
import { ACTIVE } from '../../entities/generation/series.js';

export function syncChatTabs({ notify, newChat, closeObsoleteDialog, renderAll }) {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE || !event.newValue) return;
    let incoming;
    try {
      incoming = JSON.parse(event.newValue);
    } catch {
      return;
    }
    if (incoming?.version !== 1 || !Array.isArray(incoming.chats)) return;
    // Keep in-flight callbacks attached to surviving chat/message objects.
    const finishedSeries = new Map();
    state.chats = incoming.chats.map((next) => {
      const old = state.chats.find((c) => c.id === next.id);
      if (!old) return next;
      next.messages = next.messages.map((message) => {
        const previous = old.messages.find((m) => m.id === message.id);
        if (previous && ACTIVE.has(previous.status) && !ACTIVE.has(message.status)) {
          finishedSeries.set(message.batchId || message.id, { chat: old, message });
        }
        return previous ? Object.assign(previous, message) : message;
      });
      // Preserve the active brush and its undo history on unrelated storage writes.
      if (next.layerScene && JSON.stringify(next.layerScene) === JSON.stringify(old.layerScene))
        next.layerScene = old.layerScene;
      return Object.assign(old, next);
    });
    for (const { chat, message } of finishedSeries.values()) notify(chat, message);
    state.activeId = incoming.activeId;
    if (!current()) {
      if (state.chats.length) state.activeId = state.chats[0].id;
      else {
        newChat();
        return;
      }
    }
    closeObsoleteDialog();
    renderAll();
  });
}
