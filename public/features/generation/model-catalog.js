import { api } from '../../shared/api/client.js';
import { language, t } from '../../shared/i18n/index.js';
import { $ } from '../../shared/ui/dom.js';
import { current, freshChats, save } from '../../entities/chat/store.js';
import { selectModel } from '../../entities/generation/settings.js';
import { catalogKey, updateCatalog, serverModel } from '../../entities/generation/catalog.js';
let signature;
export function applyCatalog(result) {
  if (!Array.isArray(result?.available)) return;
  const supported = updateCatalog(result);
  const next = JSON.stringify([language, supported]);
  if (signature === next) return;
  signature = next;
  $('model-select').replaceChildren(
    ...supported.map((row) => {
      const option = new Option(row.name, row.id);
      option.dataset.short = row.shortName || row.name;
      const size =
        row.sizeBytes > 0
          ? t('{0} ГиБ', (row.sizeBytes / 2 ** 30).toLocaleString(language, { maximumFractionDigits: 1 }))
          : '';
      option.dataset.detail = [
        row.kind === 'video' ? t('Видео') : row.kind === 'image' ? t('Изображение') : '',
        row.quantization,
        size,
      ]
        .filter(Boolean)
        .join(' · ');
      return option;
    }),
  );
}
export async function refreshModels() {
  const result = await api('/api/studio/models', {}, 8000);
  if (!Array.isArray(result.available)) throw Error(t('Каталог моделей недоступен.'));
  applyCatalog(result);
  try {
    localStorage.setItem(catalogKey, JSON.stringify(result));
  } catch {}
  const chat = current();
  if (
    freshChats.delete(chat?.id) &&
    chat.settings.model !== serverModel &&
    !chat.messages.length &&
    !chat.draft &&
    !chat.modelSettings &&
    !chat.autoLayers &&
    !chat.layerScene
  ) {
    chat.settings = selectModel(chat.settings, serverModel);
    save();
  }
}
