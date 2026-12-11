import { t } from '../../shared/i18n/index.js';
import { imageUrl } from '../../entities/media/reference.js';
import { uid } from '../../shared/lib/uid.js';
import { api } from '../../shared/api/client.js';

function loadMaskImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(Error(t('Не удалось открыть фото для выделения.')));
    image.src = url;
  });
}

function hasSelection(paint) {
  const alpha = paint.getContext('2d').getImageData(0, 0, paint.width, paint.height).data;
  for (let i = 3; i < alpha.length; i += 4) if (alpha[i]) return true;
  return false;
}

async function loadMaskDraft(ref) {
  const [source, oldMask] = await Promise.all([
    loadMaskImage(imageUrl(ref)),
    ref.editMask ? loadMaskImage(imageUrl(ref.editMask)) : null,
  ]);
  const scale = Math.min(1, 1024 / Math.max(source.naturalWidth, source.naturalHeight));
  const paint = document.createElement('canvas');
  paint.width = Math.max(1, Math.round(source.naturalWidth * scale));
  paint.height = Math.max(1, Math.round(source.naturalHeight * scale));
  if (oldMask) {
    const ctx = paint.getContext('2d');
    ctx.drawImage(oldMask, 0, 0, paint.width, paint.height);
    const pixels = ctx.getImageData(0, 0, paint.width, paint.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i + 3] = pixels.data[i];
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
  }
  return { source, paint, undo: [], dirty: false };
}

async function uploadMask(draft) {
  if (!hasSelection(draft.paint)) return null;
  if (draft.uploaded) return draft.uploaded;
  const { paint } = draft;
  const output = document.createElement('canvas');
  output.width = paint.width;
  output.height = paint.height;
  const ctx = output.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, output.width, output.height);
  ctx.drawImage(paint, 0, 0);
  const blob = await new Promise((resolve) => output.toBlob(resolve, 'image/png'));
  if (!blob) throw Error(t('Не удалось сохранить маску.'));
  const form = new FormData();
  form.append('image', blob, `studio-mask-${uid()}.png`);
  const result = await api('/upload/image', { method: 'POST', body: form }, 60000);
  draft.uploaded = {
    filename: result.name,
    subfolder: result.subfolder || '',
    type: result.type || 'input',
    width: paint.width,
    height: paint.height,
  };
  return draft.uploaded;
}
export { hasSelection, loadMaskDraft, uploadMask };
