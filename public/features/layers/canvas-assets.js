import { imageUrl } from '../../entities/media/reference.js';
import { t } from '../../shared/i18n/index.js';

// Keep decoded assets out of chat storage and share them between preview, export and generation.
const cache = new Map();
const maxPixels = 16 * 1024 * 1024;
let pixels = 0;

export function surface({ width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function decode(url, mask, opaque) {
  const source = new Image();
  source.src = url;
  try {
    await source.decode();
  } catch {
    throw Error(t('Не удалось прочитать слои изображения.'));
  }
  const ratio = Math.min(1, 2048 / Math.max(source.naturalWidth, source.naturalHeight));
  if (!mask && !opaque && ratio === 1) return source;
  const width = Math.max(1, Math.round(source.naturalWidth * ratio));
  const height = Math.max(1, Math.round(source.naturalHeight * ratio));
  const canvas = surface({ width, height });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, width, height);
  if (opaque && !mask) {
    // Noct can emit near-opaque RGBA for a photographic plate. Keep its RGB
    // intact and let the editable object mask supply all transparency.
    const frame = ctx.getImageData(0, 0, width, height);
    for (let i = 3; i < frame.data.length; i += 4) frame.data[i] = 255;
    ctx.putImageData(frame, 0, 0);
  }
  if (mask) {
    // ComfyUI stores coverage in the red channel. Canvas compositing uses alpha instead.
    const frame = ctx.getImageData(0, 0, width, height);
    const { data } = frame;
    for (let i = 0; i < data.length; i += 4) {
      data[i + 3] = data[i];
      data[i] = data[i + 1] = data[i + 2] = 255;
    }
    ctx.putImageData(frame, 0, 0);
  }
  return canvas;
}

function keyFor(file, mask) {
  if (file instanceof HTMLCanvasElement) return file;
  return (mask ? 'mask:' : file.opaque ? 'opaque:' : 'image:') + imageUrl(file);
}

export function resolveAsset(file, mask) {
  if (file instanceof HTMLCanvasElement) return Promise.resolve(file);
  const key = keyFor(file, mask);
  const previous = cache.get(key);
  if (previous) {
    cache.delete(key);
    cache.set(key, previous);
    return previous.promise;
  }
  const entry = { pixels: 0 };
  entry.promise = decode(imageUrl(file), mask, file.opaque).then(
    (asset) => {
      if (cache.get(key) !== entry) return asset;
      entry.pixels = asset.width * asset.height;
      pixels += entry.pixels;
      while (cache.size > 24 || pixels > maxPixels) {
        const oldest = cache.keys().next().value;
        pixels -= cache.get(oldest).pixels;
        cache.delete(oldest);
      }
      return asset;
    },
    (error) => {
      if (cache.get(key) === entry) cache.delete(key);
      throw error;
    },
  );
  cache.set(key, entry);
  return entry.promise;
}

// Hold the current document's assets for pointer movement without any network or decoding in draw().
export async function collectAssets(layers) {
  const loaded = new Map();
  async function load(file, mask) {
    if (!file || file instanceof HTMLCanvasElement) return;
    const key = keyFor(file, mask);
    loaded.set(key, await resolveAsset(file, mask));
  }
  await Promise.all(layers.flatMap((layer) => [load(layer.image, false), load(layer.mask, true)]));
  return (file, mask = false) => {
    if (file instanceof HTMLCanvasElement) return file;
    const asset = loaded.get(keyFor(file, mask));
    if (!asset) throw Error(t('Не удалось прочитать слои изображения.'));
    return asset;
  };
}
