import { $ } from '../../shared/ui/dom.js';
import { dimensions } from '../../entities/generation/settings.js';
import { t } from '../../shared/i18n/index.js';
import { surface } from './canvas-assets.js';
import { maskFile, uploadCanvas } from './canvas.js';

async function fitPhoto(file, scene, background) {
  if (!file?.size || !/^image\/(?:png|jpe?g|webp)$/i.test(file.type))
    throw Error(t('Выберите изображения в JPG, PNG или WebP.'));
  if (file.size > 35 * 1024 * 1024) throw Error(t('Каждая фотография должна быть не больше 35 МБ.'));
  const photo = new Image();
  const url = URL.createObjectURL(file);
  try {
    photo.src = url;
    await photo.decode();
    const size = background
      ? dimensions(
          { model: 'noct', size: Math.max(scene.width, scene.height), aspect: 'auto' },
          { width: photo.naturalWidth, height: photo.naturalHeight },
        )
      : scene;
    const ratio = Math.min(size.width / photo.naturalWidth, size.height / photo.naturalHeight);
    const width = Math.max(1, Math.round(photo.naturalWidth * ratio));
    const height = Math.max(1, Math.round(photo.naturalHeight * ratio));
    const canvas = surface(size);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const x = Math.round((size.width - width) / 2);
    const y = Math.round((size.height - height) / 2);
    ctx.drawImage(photo, x, y, width, height);
    return canvas;
  } catch {
    throw Error(t('Не удалось прочитать фото. Попробуйте JPG или PNG.'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function importPhoto(file, scene, background = false) {
  const canvas = await fitPhoto(file, scene, background);
  const ctx = canvas.getContext('2d');
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = frame;
  let visible = false;
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue;
    visible = true;
    if (background) break;
    // The mask supplies fractional coverage. Keep empty margins free of black pixels.
    data[i] = 255;
  }
  if (!visible) throw Error(t('На фото нет видимых пикселей.'));
  if (background) return { image: await uploadCanvas(canvas), mask: null };

  const paint = surface(scene);
  const maskContext = paint.getContext('2d');
  maskContext.drawImage(canvas, 0, 0);
  maskContext.globalCompositeOperation = 'source-in';
  maskContext.fillStyle = '#fff';
  maskContext.fillRect(0, 0, paint.width, paint.height);
  ctx.putImageData(frame, 0, 0);
  const mask = await maskFile(paint);
  return { image: await uploadCanvas(canvas), mask };
}

export function bindPhotoInput(dialog, addPhoto) {
  $('layer-import').onclick = () => $('layer-file').click();
  $('layer-open-photo').onclick = () => $('layer-file').click();
  $('layer-file').onchange = (e) => {
    addPhoto(e.target.files[0]);
    e.target.value = '';
  };
  for (const type of ['dragenter', 'dragleave', 'dragover', 'drop', 'paste'])
    dialog.addEventListener(type, (e) => {
      const files = (e.dataTransfer || e.clipboardData)?.files;
      if (type === 'paste' && !files?.length) return;
      e.preventDefault();
      e.stopPropagation();
      if (type === 'drop' || type === 'paste') addPhoto(files?.[0]);
    });
}
