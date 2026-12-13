import { t } from '../../shared/i18n/index.js';
import { renderScene } from './canvas.js';

const modes = new Map([
  ['source-over', 'norm'],
  ['multiply', 'mul '],
  ['screen', 'scrn'],
  ['overlay', 'over'],
  ['soft-light', 'sLit'],
]);

// Only small PSD headers go through this big-endian writer. Pixel data stays in typed arrays.
class Header {
  bytes = [];
  u16(n) {
    this.bytes.push((n >>> 8) & 255, n & 255);
  }
  u32(n) {
    this.u16(n >>> 16);
    this.u16(n & 65535);
  }
  ascii(text) {
    for (const char of text) this.bytes.push(char.charCodeAt(0));
  }
  pad() {
    while (this.bytes.length % 4) this.bytes.push(0);
  }
  build() {
    return Uint8Array.from(this.bytes);
  }
}

function layerMetadata(layer, bounds, size) {
  const extra = new Header();
  extra.u32(0); // Rasterized mask is already in the alpha channel.
  extra.u32(0); // Default blending ranges.
  const name = String(layer.name || 'Layer');
  const short = name.replace(/[^ -~]/gu, '?').slice(0, 255);
  extra.bytes.push(short.length);
  extra.ascii(short);
  extra.pad();
  extra.ascii('8BIMluni');
  extra.u32(4 + 4 * Math.ceil(name.length / 2));
  extra.u32(name.length); // UTF-16 code units, including surrogate pairs.
  for (let i = 0; i < name.length; i++) extra.u16(name.charCodeAt(i));
  extra.pad();

  const record = new Header();
  for (const n of bounds) record.u32(n);
  record.u16(4);
  for (const channel of [0, 1, 2, -1]) {
    record.u16(channel);
    record.u32(2 + size);
  }
  record.ascii('8BIM' + (modes.get(layer.blend) || 'norm'));
  const opacity = Math.round(255 * Math.max(0, Math.min(1, layer.opacity ?? 1)));
  record.bytes.push(opacity, 0, layer.visible === false ? 2 : 0, 0);
  record.u32(extra.bytes.length);
  return new Blob([record.build(), extra.build()]);
}

// Omit the transparent margins but retain the translated position in the layer record.
function crop(pixels, width, height) {
  let left = width,
    right = 0,
    top = height,
    bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!pixels[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = y + 1;
    }
  }
  return right ? [top, left, bottom, right] : [0, 0, 1, 1];
}

function readPixels(canvas) {
  const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  canvas.width = canvas.height = 0;
  return pixels;
}

function encodeLayer(canvas, layer) {
  const { width, height } = canvas;
  const pixels = readPixels(canvas);
  const bounds = crop(pixels, width, height);
  const [top, left, bottom, right] = bounds;
  const size = (bottom - top) * (right - left);
  const stride = size + 2; // Each plane begins with a zero (raw) compression word.
  const data = new Uint8Array(4 * stride);
  let offset = 2;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++, offset++) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) data[c * stride + offset] = pixels[i + c];
    }
  }
  return { record: layerMetadata(layer, bounds, size), planes: new Blob([data]) };
}

function composite(canvas) {
  const pixels = readPixels(canvas);
  const size = pixels.length / 4;
  let channels = 3;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] !== 255) {
      channels = 4;
      break;
    }
  }
  // The merged image uses one compression word and white-matted RGB for transparent pixels.
  const data = new Uint8Array(2 + size * channels);
  for (let i = 0; i < size; i++) {
    const alpha = pixels[i * 4 + 3];
    for (let c = 0; c < 3; c++) {
      const value = pixels[i * 4 + c];
      data[2 + c * size + i] = alpha === 255 ? value : Math.round(255 + ((value - 255) * alpha) / 255);
    }
    if (channels === 4) data[2 + 3 * size + i] = alpha;
  }
  return { channels, data };
}

export async function scenePsd(scene, render = renderScene) {
  const layers = scene.layers.filter((layer) => layer.image);
  if (!layers.length) throw Error(t('Не удалось прочитать слои изображения.'));
  const records = [],
    planes = [];
  // PSD v1 stores the bottom layer first. Render one layer at a time, including hidden layers.
  for (const layer of layers) {
    const single = { ...scene, layers: [{ ...layer, opacity: 1, visible: true, blend: 'source-over' }] };
    const canvas = await render(single, { onlyId: layer.id });
    const encoded = encodeLayer(canvas, layer);
    records.push(encoded.record);
    planes.push(encoded.planes);
  }
  const { channels, data } = composite(await render(scene));
  const h = new Header();
  h.ascii('8BPS');
  h.u16(1);
  h.bytes.push(0, 0, 0, 0, 0, 0);
  h.u16(channels);
  h.u32(scene.height);
  h.u32(scene.width);
  h.u16(8);
  h.u16(3); // RGB
  h.u32(0); // Color mode data
  h.u32(0); // Image resources
  const infoSize = 2 + [...records, ...planes].reduce((n, blob) => n + blob.size, 0);
  h.u32(infoSize + 8); // Layer info length plus empty global mask length.
  h.u32(infoSize);
  h.u16(channels === 4 ? -layers.length : layers.length);
  return new Blob([h.build(), ...records, ...planes, new Uint8Array(4), data], {
    type: 'image/vnd.adobe.photoshop',
  });
}
