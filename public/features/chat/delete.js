import { pending, deletingChats, chatTitle, state, current, save } from '../../entities/chat/store.js';
import { activity } from '../../entities/generation/connection.js';
import { toast } from '../../shared/ui/toast.js';
import { t } from '../../shared/i18n/index.js';
import { $ } from '../../shared/ui/dom.js';
import { post } from '../../shared/api/client.js';
import { conversationOutputs, deleteConversation } from '../../entities/chat/conversation.js';
import { photoUploads, dropUpload } from '../media/upload-state.js';

export function setupChatDeletion({ renderSidebar, renderComposer, newChat, renderAll }) {
  let deleteChatId = null;
  function requestDelete(chat) {
    if (pending(chat) || activity.uploading || deletingChats.has(chat.id))
      return toast(t('Дождитесь завершения операции.'));
    deleteChatId = chat.id;
    $('delete-chat-title').textContent = chatTitle(chat);
    $('delete-dialog').returnValue = '';
    $('delete-dialog').showModal();
  }
  $('delete-dialog').addEventListener('close', async () => {
    if ($('delete-dialog').returnValue !== 'delete') return;
    const chat = state.chats.find((c) => c.id === deleteChatId);
    if (!chat || pending(chat) || activity.uploading || deletingChats.has(chat.id))
      return toast(t('Чат занят. Дождитесь завершения операции.'));
    deleteChatId = null;
    deletingChats.add(chat.id);
    renderSidebar();
    renderComposer();
    try {
      const result = await post(
        `/api/studio/chats/${encodeURIComponent(chat.id)}/delete`,
        conversationOutputs(chat),
        45000,
      );
      if (result.deleted === true)
        for (const task of photoUploads.filter((task) => task.chatId === chat.id)) dropUpload(task);
      if (result.deleted !== true) throw Error(t('Сервер не подтвердил удаление изображений.'));
      if (state.chats.some((c) => c.id === chat.id) && !deleteConversation(state, chat.id))
        throw Error(t('Чат занят. Повторите удаление после завершения операции.'));
      if (!current()) newChat();
      else {
        save();
        renderAll();
      }
      toast(t('Чат и его изображения удалены'));
    } catch (error) {
      toast(
        error.status
          ? t(error.message)
          : t('Не удалось удалить изображения. Чат сохранён — проверьте связь и повторите.'),
      );
    } finally {
      deletingChats.delete(chat.id);
      renderSidebar();
      renderComposer();
    }
  });
  function closeObsoleteDialog() {
    if ($('delete-dialog').open && !state.chats.some((c) => c.id === deleteChatId)) {
      $('delete-dialog').returnValue = '';
      $('delete-dialog').close();
    }
  }
  return { requestDelete, closeObsoleteDialog };
}
