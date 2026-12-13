import { fillOcclusion } from './underpaint.js';
import { frame, instanceMasks, contact, addShadows } from './vision.js';
import { t } from '../../shared/i18n/index.js';
import { uid } from '../../shared/lib/uid.js';
import { renderScene, maskFile, uploadCanvas } from './canvas.js';
import { resolveAsset } from './canvas-assets.js';
import { makeLayer } from './scene.js';
import { refineAlpha } from './matte.js';

// Dilate each selection so the background pass clears the old contour and
// future objects can have a slightly different silhouette from the original.
export function expandSelection(mask, radius) {
  const ctx = frame(mask);
  for (let i = 0; i < 16; i++) {
    const angle = (Math.PI * i) / 8;
    ctx.drawImage(mask, Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle)));
  }
  ctx.drawImage(mask, 0, 0);
  return ctx.canvas;
}

export async function planBackground(message, file) {
  const { width, height } = message;
  const source = { ...file, width, height, opaque: true };
  let selections;
  try {
    selections = await instanceMasks(source);
  } catch {
    selections = [];
  }
  const masks = [];
  const feet = [];
  const union = frame(source);
  union.fillStyle = '#fff';
  const margin = Math.max(4, Math.round(Math.min(width, height) * 0.024));
  for (const mask of selections) {
    union.drawImage(expandSelection(mask, margin), 0, 0);
    const foot = contact(mask);
    feet.push(foot);
    if (foot) {
      union.beginPath();
      union.ellipse(foot.x, foot.y, foot.rx, foot.ry, 0, 0, 2 * Math.PI);
      union.fill();
    }
    masks.push(await maskFile(mask));
  }
  if (!masks.length) return { source, masks };
  const editMask = await maskFile(union.canvas);
  const ctx = frame(source, await resolveAsset(source));
  const pixels = ctx.getImageData(0, 0, width, height);
  fillOcclusion(width, height, pixels.data, union.getImageData(0, 0, width, height).data, feet);
  ctx.putImageData(pixels, 0, 0);
  return { source, masks, feet, editMask, guide: await uploadCanvas(ctx.canvas) };
}

async function differenceMask(source, plate) {
  const { width, height } = source;
  const read = async (file) => frame(source, await resolveAsset(file)).getImageData(0, 0, width, height).data;
  const ctx = frame(source);
  const data = refineAlpha(
    width,
    height,
    await read(source),
    await read(plate),
    new Uint8ClampedArray(width * height * 4).fill(255),
  );
  let covered = 0;
  for (let p = 3; p < data.length; p += 4) if (data[p] > 127) covered++;
  if (covered < 0.001 * width * height || covered > 0.94 * width * height) return null;
  ctx.putImageData(new ImageData(data, width, height), 0, 0);
  return maskFile(ctx.canvas);
}

export async function layeredResult(message, file) {
  const { source, masks } = message.autoPlate;
  const { width, height } = source;
  const background = { ...file, width, height, opaque: true };
  const base = makeLayer(t('Фон'), background, t('Пустой фон с тем же освещением и перспективой.'));
  base.seed = message.seed;
  const scene = { id: uid(), width, height, layers: [base] };
  const objects = masks.length ? masks : [await differenceMask(source, background)].filter(Boolean);
  if (!objects.length) return originalResult(message, source, file);
  const cutouts = message.autoPlate.feet
    ? await addShadows(source, background, objects, message.autoPlate.feet)
    : objects;
  for (const [index, mask] of objects.entries()) {
    const object = makeLayer(t('Объект {0}', scene.layers.length), source);
    object.seed = message.seed;
    object.mask = cutouts[index];
    // Subject pixels stay exactly where they were photographed. Keep the
    // broader generation region separate from the precise silhouette.
    const selection = frame(source, await resolveAsset(mask, true)).canvas;
    object.generationMask = await maskFile(
      expandSelection(selection, Math.round(Math.min(width, height) * 0.055)),
    );
    scene.layers.push(object);
  }
  scene.selected = scene.layers[1].id;
  return {
    status: 'done',
    image: await uploadCanvas(await renderScene(scene)),
    images: [source, background],
    layerJob: { scene, targetId: scene.selected },
    autoComplete: true,
    autoPlate: null,
  };
}

export function originalResult(message, source, other) {
  const image = { ...source, width: message.width, height: message.height };
  return {
    status: 'done',
    image,
    images: [image, other].filter(Boolean),
    autoComplete: true,
    autoPlate: null,
    layerWarning: t('Не удалось отделить объекты. Исходный кадр сохранён.'),
  };
}
