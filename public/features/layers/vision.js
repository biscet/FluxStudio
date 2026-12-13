import { api } from '../../shared/api/client.js';
import { maskFile } from './canvas.js';
import { resolveAsset, surface } from './canvas-assets.js';
import { coverageBounds } from './focus.js';
import { includeShadows } from './shadows.js';

export function frame(size, image) {
  const canvas = surface(size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (image) ctx.drawImage(image, 0, 0, size.width, size.height);
  return ctx;
}

export async function instanceMasks(source) {
  // Send only raster pixels to the local foreground detector, without PNG metadata.
  const ctx = frame(source, await resolveAsset(source));
  const body = await new Promise((resolve) => ctx.canvas.toBlob(resolve, 'image/png'));
  const { masks } = await api(
    '/api/studio/layers/masks',
    { method: 'POST', headers: { 'Content-Type': 'image/png' }, body },
    45000,
  );
  const result = [];
  for (const encoded of (masks || []).slice(0, 6)) {
    const img = new Image();
    img.src = 'data:image/png;base64,' + encoded;
    await img.decode();
    const layer = frame(source, img);
    const pixels = layer.getImageData(0, 0, source.width, source.height);
    let count = 0;
    for (let i = 0; i < pixels.data.length; i += 4) {
      const alpha = pixels.data[i];
      if (alpha > 127) count++;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
      pixels.data[i + 3] = alpha;
    }
    const ratio = count / (source.width * source.height);
    if (ratio < 0.0004 || ratio > 0.95) continue;
    layer.putImageData(pixels, 0, 0);
    result.push(layer.canvas);
  }
  return result;
}

export function contact(mask) {
  const { width, height } = mask;
  const data = mask.getContext('2d').getImageData(0, 0, width, height).data;
  const box = coverageBounds(data, width, height, mask);
  if (!box || box.top + box.height >= height - 2) return null;
  const bottom = box.top + box.height;
  const foot = coverageBounds(
    data.subarray(Math.floor(bottom - box.height * 0.12) * width * 4),
    width,
    height,
    mask,
  );
  return {
    x: foot?.x ?? box.x,
    y: bottom - box.height * 0.04,
    rx: Math.min(width * 0.45, box.width * 1.04),
    ry: Math.min(height * 0.085, box.height * 0.17),
  };
}

export async function addShadows(source, background, masks, feet, clip) {
  const { width, height } = source;
  const pixels = async (file, mask = false) =>
    frame(source, await resolveAsset(file, mask)).getImageData(0, 0, width, height).data;
  const subjects = [];
  for (const mask of masks) {
    const data = await pixels(mask, true);
    const alpha = new Uint8ClampedArray(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[4 * i + 3];
    subjects.push(alpha);
  }
  includeShadows(width, height, await pixels(source), await pixels(background), subjects, feet);
  const result = [];
  const ctx = frame(source);
  const image = ctx.createImageData(width, height);
  image.data.fill(255);
  for (const alpha of subjects) {
    for (let i = 0; i < alpha.length; i++) {
      const p = 4 * i + 3;
      image.data[p] = clip ? Math.min(clip[p], alpha[i]) : alpha[i];
    }
    ctx.putImageData(image, 0, 0);
    result.push(await maskFile(ctx.canvas));
  }
  return result;
}

// Keep only new subjects mostly inside the sampled region. A neighbouring object
// can also be present in the full-size decoder output.
export async function replacementMask(layer) {
  const { image, mask, sourceContext } = layer;
  const { width, height } = image;
  const area = frame(image, await resolveAsset(mask, true)).getImageData(0, 0, width, height).data;
  const selected = frame(image);
  let found = false;
  for (const candidate of await instanceMasks(image)) {
    const data = candidate.getContext('2d').getImageData(0, 0, width, height).data;
    let total = 0,
      inside = 0;
    for (let p = 3; p < data.length; p += 4) {
      if (data[p] < 128) continue;
      total++;
      if (area[p] > 127) inside++;
    }
    if (!total || inside < total * 0.75) continue;
    selected.drawImage(candidate, 0, 0);
    found = true;
  }
  if (!found) return null;
  const [cutout] = await addShadows(image, sourceContext, [selected.canvas], [contact(selected.canvas)], area);
  return { mask: cutout, generationMask: mask };
}
