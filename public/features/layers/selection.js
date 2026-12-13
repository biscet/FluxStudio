import { t } from '../../shared/i18n/index.js';
import { hasSelection } from '../mask/draft.js';
import { surface } from './canvas-assets.js';
import { drawMask, maskFile, renderScene, uploadCanvas } from './canvas.js';

export async function savedSelection(paint, owner) {
  const emptyMask = !hasSelection(paint);
  if (!emptyMask) return { mask: await maskFile(paint), emptyMask };
  if (!owner.image) return { mask: null, emptyMask };
  // Removing the mask completely would expose the unmasked source image.
  const blank = surface(paint);
  const ctx = blank.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, blank.width, blank.height);
  return { mask: await uploadCanvas(blank), emptyMask };
}

// Copy merged pixels with an editable mask. Keep the source layers intact.
export async function copySelection(scene, target) {
  if (target.image || target === scene.layers[0] || !target.mask || target.emptyMask)
    throw Error(t('Закрасьте область слоя.'));
  const mask =
    target.x || target.y || target.scale !== 1 ? await maskFile(await drawMask(scene, target)) : target.mask;
  const image = await uploadCanvas(await renderScene(scene, { excludeId: target.id }));
  return { image, mask, x: 0, y: 0, scale: 1 };
}

// A reload can interrupt a stroke before there is a server-side mask. Keep that
// one unsaved draft in this tab only, separate from the shared chat history.
function key(scene, layer) {
  return ['flux-brush', scene.id, layer.id, layer.image?.filename, layer.mask?.filename].join(':');
}

export function storeDraft(scene, layer, paint) {
  try {
    if (paint) sessionStorage.setItem(key(scene, layer), paint.toDataURL());
    else sessionStorage.removeItem(key(scene, layer));
    return true;
  } catch {
    return false;
  }
}

export async function loadDraft(scene, layer) {
  try {
    const url = sessionStorage.getItem(key(scene, layer));
    if (!url?.startsWith('data:image/png;base64,')) return;
    const image = new Image();
    image.src = url;
    await image.decode();
    if (image.width === scene.width && image.height === scene.height) return image;
  } catch {
    // Browsers with storage disabled can still use the server-side mask.
  }
}
