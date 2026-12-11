import { serverModel } from '../../entities/generation/catalog.js';
import { uid } from '../../shared/lib/uid.js';
import { selectModel } from '../../entities/generation/settings.js';
import { freshChats, state, save } from '../../entities/chat/store.js';

import { scrollBottom } from '../../shared/ui/viewport.js';

export function createChatNavigation({ renderAll, closeSidebar }) {
  function newChat(model) {
    const selected = typeof model === 'string' ? model : serverModel;
    const chat = {
      id: uid(),
      title: 'Новый чат',
      created: Date.now(),
      updated: Date.now(),
      messages: [],
      settings: selectModel({}, selected),
      referenceMode: 'none',
      reference: null,
      draft: '',
    };
    if (typeof model !== 'string') freshChats.add(chat.id);
    state.chats.unshift(chat);
    state.activeId = chat.id;
    save();
    renderAll();
    closeSidebar();
  }

  function setChat(id) {
    state.activeId = id;
    save();
    renderAll();
    closeSidebar();
    scrollBottom(true);
  }
  return { newChat, setChat };
}
