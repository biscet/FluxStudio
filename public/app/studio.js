import { setupLayers } from '../features/layers/editor.js';
import { current, chatTitle, save, state } from '../entities/chat/store.js';
import { setText, $ } from '../shared/ui/dom.js';
import { autoHeight } from '../shared/ui/viewport.js';
import { activity } from '../entities/generation/connection.js';
import { applyLanguage } from './language.js';
import { fade, dismissDialog } from '../shared/ui/appearance.js';
import { photoUploads } from '../features/media/upload-state.js';
import { catalog, availableModels, serverModel, catalogKey } from '../entities/generation/catalog.js';
import { applyCatalog } from '../features/generation/model-catalog.js';
import { t } from '../shared/i18n/index.js';
import { syncSidebar, narrowShell, closeSidebar } from '../widgets/history/sidebar.js';
import { icon } from '../shared/ui/icons.js';
import { maskSession } from '../features/mask/session.js';
import { wireSurfaces } from '../shared/ui/surfaces.js';
import { MODELS } from '../entities/generation/settings.js';
import { setupPickers } from '../shared/ui/picker.js';
import { createChatList } from '../widgets/history/chat-list.js';
import { createChatNavigation } from '../features/chat/navigation.js';
import { setupChatDeletion } from '../features/chat/delete.js';
import { syncChatTabs } from '../features/chat/sync-tabs.js';
import { setupUploads } from '../features/media/upload.js';
import { setupMaskEditor } from '../features/mask/editor.js';
import { setupGenerationSettings } from '../features/settings/dialog.js';
import { setupPreferences } from '../features/preferences/dialog.js';
import { createPhotoOrderControls } from '../features/references/order.js';
import { createAttachments } from '../widgets/composer/attachments.js';
import { createComposer } from '../widgets/composer/composer.js';
import { createResultRenderer } from '../widgets/gallery/result.js';
import { createFrameRenderer } from '../widgets/gallery/frame.js';
import { createGallery } from '../widgets/gallery/gallery.js';
import { createMessages } from '../widgets/messages/messages.js';
import { createJobQueue } from '../features/generation/queue.js';
import { createJobMonitor } from '../features/generation/monitor.js';

const syncPicker = setupPickers();
const { renderSidebar } = createChatList({
  setChat: (...args) => setChat(...args),
  requestDelete: (...args) => requestDelete(...args),
});
const { newChat, setChat } = createChatNavigation({ renderAll, closeSidebar });
const { requestDelete, closeObsoleteDialog } = setupChatDeletion({
  renderSidebar,
  renderComposer,
  newChat,
  renderAll,
});
syncChatTabs({ notify: (...args) => notify(...args), newChat, closeObsoleteDialog, renderAll });
const { renderUploadLabels } = setupUploads({ renderComposer });
const { openMaskEditor } = setupMaskEditor({ renderComposer });
const { openSettings } = setupGenerationSettings({
  syncPicker,
  renderComposer,
});
const { open: openPreferences, notify, sendOnEnter } = setupPreferences({ refreshLanguage, syncPicker, setChat });
const { changePhotoOrder, photoRoleMenu, enablePhotoDrag } = createPhotoOrderControls({
  renderComposer,
});
const { renderContext, resetContext } = createAttachments({
  changePhotoOrder,
  insertMention: (...args) => insertMention(...args),
  photoRoleMenu,
  enablePhotoDrag,
  renderComposer,
  openMaskEditor,
});
const {
  renderComposer: paintComposer,
  insertMention,
  selectReference,
  reusePrompt,
  lockSeed,
} = createComposer({
  syncPicker,
  renderContext,
  sendOnEnter,
  createJob: (...args) => createJob(...args),
  openSettings,
});
const layers = setupLayers({
  createJob: (...args) => createJob(...args),
  cancelMessage: (...args) => cancelMessage(...args),
  syncPicker,
});
const { renderResult } = createResultRenderer({
  openLayers: layers.open,
  repeatMessage: (...args) => repeatMessage(...args),
  selectReference,
  lockSeed,
  openSettings,
});
const { updateGallery } = createFrameRenderer({
  renderResult,
  repeatMessage: (...args) => repeatMessage(...args),
});
const { renderGallery } = createGallery({
  cancelBatch: (...args) => cancelBatch(...args),
  cancelMessage: (...args) => cancelMessage(...args),
  updateGallery,
});
const { renderMessages, updateProgress, getRenderedChatId, clearMessageViews } = createMessages({
  openSettings,
  updateGallery,
  renderGallery,
  reusePrompt,
});
const { createJob, flushQueued, repeatMessage, cancelMessage, cancelBatch, settle } = createJobQueue({
  renderAll,
  renderSidebar,
  renderMessages,
  renderComposer,
  poll: (...args) => poll(...args),
  notify,
});
const { connect, poll } = createJobMonitor({ flushQueued, renderComposer, settle, cancelMessage, updateProgress });

function renderComposer() {
  paintComposer();
  layers.update();
}

function renderAll() {
  const chatChanged = getRenderedChatId() !== current().id;
  setText($('header-title'), chatTitle(current()));
  document.title = current().messages.length ? `${chatTitle(current())} · FLUX Studio` : 'FLUX Studio';
  const draft = current().draft || '';
  if ($('prompt').value !== draft) $('prompt').value = draft;
  renderSidebar();
  renderMessages(chatChanged);
  renderComposer();
  autoHeight();
  if (chatChanged && !activity.booting) fade($('messages'), true);
}

function refreshLanguage(next) {
  applyLanguage(next);
  for (const select of document.querySelectorAll('select')) syncPicker(select.id);
  for (const task of photoUploads) renderUploadLabels(task);
  clearMessageViews();
  resetContext();
  if (catalog.size)
    applyCatalog({ models: [...catalog.values()], available: availableModels, defaultModel: serverModel });
  if (current()) {
    renderAll();
    if ($('empty-dimensions')) $('empty-dimensions').parentElement.title = t('Изменить формат кадра');
  }
  syncSidebar();
}
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.dataset.icon);
});

$('preferences-button').addEventListener('click', () => {
  if (narrowShell.matches) {
    closeSidebar();
    $('menu-button').focus({ preventScroll: true });
  }
  openPreferences();
});

$('new-chat').addEventListener('click', newChat);
$('header-new').addEventListener('click', newChat);

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (event) => {
    if (dialog.id === 'layers-dialog') return;
    if (event.target !== dialog || (dialog.id === 'mask-dialog' && maskSession?.saving)) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)
      dismissDialog(dialog);
  });
}

window.addEventListener('pagehide', save);
wireSurfaces();
try {
  applyCatalog(JSON.parse(localStorage.getItem(catalogKey)));
} catch {}
const initialUrl = new URL(location.href);
const requestedModel = initialUrl.searchParams.get('model');
if (Object.hasOwn(MODELS, requestedModel)) {
  initialUrl.searchParams.delete('model');
  history.replaceState(null, '', initialUrl.href);
  newChat(requestedModel);
} else if (!current()) {
  if (state.chats.length) state.activeId = state.chats[0].id;
  else newChat();
}
renderAll();
connect();
poll();
setInterval(poll, 2300);
setInterval(updateProgress, 1000);
