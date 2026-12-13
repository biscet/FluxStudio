import { ACTIVE } from '../generation/series.js';

function resolveReference(chat) {
  if (chat.referenceMode === 'none') return null;
  if (chat.referenceMode === 'picked' && chat.reference) return chat.reference;
  return (
    [...chat.messages].reverse().find((m) => m.role === 'assistant' && m.status === 'done' && m.image)?.image ||
    null
  );
}

function conversationOutputs(chat) {
  const images = new Map(),
    promptIds = new Set();
  for (const message of chat.messages) {
    if (message.role !== 'assistant') continue;
    if (message.promptId) promptIds.add(message.promptId);
    if (message.sourcePromptId) promptIds.add(message.sourcePromptId);
    for (const image of [message.image, message.video, ...(message.images || [])]) {
      if (image?.type !== 'output') continue;
      const descriptor = { filename: image.filename, subfolder: image.subfolder || '', type: 'output' };
      images.set(JSON.stringify(descriptor), descriptor);
    }
  }
  return { images: [...images.values()], prompt_ids: [...promptIds] };
}

function deleteConversation(state, id) {
  const chat = state.chats.find((c) => c.id === id);
  if (!chat) return false;
  if (chat.messages.some((m) => m.role === 'assistant' && ACTIVE.has(m.status))) return false;
  state.chats = state.chats.filter((c) => c.id !== id);
  if (state.activeId === id)
    state.activeId = [...state.chats].sort((a, b) => b.updated - a.updated)[0]?.id || null;
  return true;
}
export { resolveReference, conversationOutputs, deleteConversation };
