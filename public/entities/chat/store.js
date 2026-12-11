import { uid } from '../../shared/lib/uid.js';
import { MODELS, settings, selectModel } from '../generation/settings.js';
import { t } from '../../shared/i18n/index.js';
import { ACTIVE } from '../generation/series.js';
import { toast } from '../../shared/ui/toast.js';

const STORAGE = 'flux-studio-v2';
try {
  localStorage.removeItem('flux-studio-v1');
} catch {}
let state;
try {
  state = JSON.parse(localStorage.getItem(STORAGE));
} catch {
  state = null;
}
if (!state || state.version !== 1 || !Array.isArray(state.chats))
  state = { version: 1, clientId: uid(), chats: [], activeId: null };
state.clientId ||= uid();
state.chats.forEach((chat) => {
  const saved = chat.settings || {};
  chat.settings = Object.hasOwn(MODELS, saved.model) ? settings(saved) : selectModel(saved, 'noct');
});

const freshChats = new Set();
const deletingChats = new Set();

function current() {
  return state.chats.find((c) => c.id === state.activeId);
}
function chatTitle(chat) {
  if (!chat.messages.length && (!chat.title || chat.title === 'Новый чат')) return t('Новый чат');
  return chat.title;
}
function pending(chat) {
  return chat.messages.find((m) => m.role === 'assistant' && ACTIVE.has(m.status));
}
function allPending() {
  return state.chats.flatMap((c) =>
    c.messages.filter((m) => m.role === 'assistant' && ACTIVE.has(m.status)).map((m) => ({ chat: c, message: m })),
  );
}

let storeTimer;
function save() {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(state));
  } catch {
    toast(t('Не удалось сохранить историю в браузере. Картинки остаются на сервере.'));
  }
}
function saveSoon() {
  clearTimeout(storeTimer);
  storeTimer = setTimeout(save, 250);
}

function latestSeed() {
  return [...current().messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.status === 'done' && Number.isInteger(m.seed))?.seed;
}
export {
  STORAGE,
  state,
  freshChats,
  deletingChats,
  current,
  chatTitle,
  pending,
  allPending,
  save,
  saveSoon,
  latestSeed,
};
