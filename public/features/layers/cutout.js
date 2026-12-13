import { t } from '../../shared/i18n/index.js';
import { resolveAsset, surface } from './canvas-assets.js';
import { maskFile } from './canvas.js';
import { refineAlpha } from './matte.js';

export async function toggleCutout(scene, layer) {
  if (layer.locked) throw Error(t('Слой заблокирован.'));
  if (layer.generationMask) return { mask: layer.generationMask, generationMask: null };
  const { image, sourceContext, mask } = layer;
  if (!image || !sourceContext || !mask) throw Error(t('Не удалось прочитать слои изображения.'));
  if (layer.emptyMask) throw Error(t('Закрасьте область слоя.'));

  // Compare the original frames in layer coordinates, independent of later moves and edits to other layers.
  const [generated, background, selection] = await Promise.all([
    resolveAsset(image),
    resolveAsset(sourceContext),
    resolveAsset(mask, true),
  ]);
  const { width, height } = scene;
  const paint = surface(scene);
  const ctx = paint.getContext('2d', { willReadFrequently: true });
  ctx.globalCompositeOperation = 'copy';
  function pixels(source) {
    ctx.drawImage(source, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height).data;
  }
  const matte = refineAlpha(width, height, pixels(generated), pixels(background), pixels(selection));
  let visible = false;
  for (let p = 3; p < matte.length; p += 4) {
    if (matte[p]) {
      visible = true;
      break;
    }
  }
  if (!visible) throw Error(t('Объект не найден. Исходная маска сохранена.'));
  ctx.putImageData(new ImageData(matte, width, height), 0, 0);
  return { mask: await maskFile(paint), generationMask: mask };
}
