import { imageUrl } from '../../entities/media/reference.js';
import { api } from '../../shared/api/client.js';
import { t } from '../../shared/i18n/index.js';
import { uid } from '../../shared/lib/uid.js';
import { uploadMask } from '../mask/draft.js';
import { surface, collectAssets, resolveAsset } from './canvas-assets.js';

const blends = new Set(['source-over', 'multiply', 'screen', 'overlay', 'soft-light']);

function place(ctx, source, { x = 0, y = 0, scale = 1 }) {
  const { width, height } = ctx.canvas;
  const left = x + (width * (1 - scale)) / 2;
  const top = y + (height * (1 - scale)) / 2;
  ctx.drawImage(source, left, top, width * scale, height * scale);
}

function included(layer, { excludeId, onlyId }) {
  return layer.id !== excludeId && (onlyId != null ? layer.id === onlyId : layer.visible !== false);
}

function renderer(scene, asset) {
  const canvas = surface(scene);
  const out = canvas.getContext('2d');
  let scratch;

  function temporary() {
    scratch ??= surface(scene).getContext('2d');
    scratch.globalCompositeOperation = 'source-over';
    scratch.clearRect(0, 0, canvas.width, canvas.height);
    return scratch;
  }

  return (next, options = {}) => {
    out.clearRect(0, 0, canvas.width, canvas.height);
    for (const layer of next.layers) {
      if (!layer.image || !included(layer, options)) continue;
      const photo = asset(layer.image);
      out.globalAlpha = Math.max(0, Math.min(1, layer.opacity ?? 1));
      out.globalCompositeOperation =
        options.onlyId == null && blends.has(layer.blend) ? layer.blend : 'source-over';
      if (layer.mask) {
        // Isolate masking from the lower layers, then blend this single cutout onto the stack.
        const cutout = temporary();
        place(cutout, photo, layer);
        cutout.globalCompositeOperation = 'destination-in';
        place(cutout, asset(layer.mask, true), layer);
        out.drawImage(cutout.canvas, 0, 0);
      } else {
        place(out, photo, layer);
      }
    }
    out.globalCompositeOperation = 'source-over';
    const active = next.layers.find((layer) => layer.id === options.highlightId);
    if (active?.mask) {
      const tint = temporary();
      place(tint, asset(active.mask, true), active);
      tint.globalCompositeOperation = 'source-in';
      tint.fillStyle = '#32bddd';
      tint.fillRect(0, 0, canvas.width, canvas.height);
      out.globalAlpha = 0.5;
      out.drawImage(tint.canvas, 0, 0);
    }
    out.globalAlpha = 1;
    return canvas;
  };
}

// The stage reuses these buffers during a drag. Exports always get a separate canvas.
export async function preparePreview(scene) {
  return renderer(scene, await collectAssets(scene.layers));
}

export async function renderScene(scene, options = {}) {
  const needed = scene.layers.filter(
    (layer) => (layer.image && included(layer, options)) || layer.id === options.highlightId,
  );
  const draw = renderer(scene, await collectAssets(needed));
  return draw(scene, options);
}

export async function drawMask(scene, layer) {
  const canvas = surface(scene);
  if (layer.mask) place(canvas.getContext('2d'), await resolveAsset(layer.mask, true), layer);
  return canvas;
}

export async function maskFile(paint) {
  const file = await uploadMask({ paint });
  if (!file) throw Error(t('Закрасьте область слоя.'));
  imageUrl(file);
  return file;
}

export async function uploadCanvas(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw Error(t('Не удалось передать файл.'));
  const form = new FormData();
  form.append('image', blob, `studio-layer-${uid()}.png`);
  const result = await api('/upload/image', { method: 'POST', body: form }, 60000);
  const file = {
    filename: result.name,
    subfolder: result.subfolder || '',
    type: result.type || 'input',
    width: canvas.width,
    height: canvas.height,
  };
  imageUrl(file);
  return file;
}

export async function prepareLayerInput(scene, targetId) {
  let target = scene.layers.find((layer) => layer.id === targetId);
  if (!target) throw Error(t('Не удалось прочитать слои изображения.'));
  if (target === scene.layers[0]) {
    const foreground = scene.layers.slice(1).some((l) => l.image && l.visible && l.opacity > 0 && !l.emptyMask);
    if (!foreground) return null;
    // Keep the foreground out of the sampled latent. Supply it only to the reference encoder.
    const guide = await renderScene(scene, { excludeId: targetId });
    return [{ ...(await uploadCanvas(guide)), role: 'reference' }];
  }
  if (target.generationMask) target = { ...target, mask: target.generationMask };
  if (!target.mask) throw Error(t('Закрасьте область слоя.'));
  const moved = target.x || target.y || (target.scale ?? 1) !== 1;
  const editMask =
    moved || target.mask instanceof HTMLCanvasElement
      ? await maskFile(await drawMask(scene, target))
      : target.mask;
  imageUrl(editMask);

  // Give Noct the visible surroundings, not the old contents of the region being replaced.
  const context = await renderScene(scene, { excludeId: targetId });
  const ctx = context.getContext('2d');
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, scene.width, scene.height);
  return [{ ...(await uploadCanvas(context)), editMask }];
}
