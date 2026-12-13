import { resolveAsset, surface } from './canvas-assets.js';

// Work in canvas coordinates even when the stored brush mask has a different resolution.
export function coverageBounds(data, width, height, scene) {
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  let sx = 0,
    sy = 0,
    total = 0;
  for (let p = 3; p < data.length; p += 4) {
    const a = data[p];
    if (a < 24) continue;
    const i = (p - 3) / 4;
    const x = i % width,
      y = Math.floor(i / width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
    sx += (x + 0.5) * a;
    sy += (y + 0.5) * a;
    total += a;
  }
  if (!total) return null;
  const dx = scene.width / width,
    dy = scene.height / height;
  return {
    x: (sx / total) * dx,
    y: (sy / total) * dy,
    width: (right + 1 - left) * dx,
    height: (bottom + 1 - top) * dy,
    left: left * dx,
    top: top * dy,
  };
}

export function focusBox(scene, box) {
  if (!box || Math.max(box.width, box.height) < 120) return null;
  // Include context on all sides and never clip an asymmetric selection.
  const size = (side, other, center, limit) => {
    const symmetric = 2 * Math.min(center, limit - center);
    const ideal = Math.max(side * 1.65, other * 1.12);
    const span = Math.max(side * 1.1, Math.min(ideal, symmetric));
    return Math.min(limit, Math.max(256, Math.ceil(span / 32) * 32));
  };
  const width = size(box.width, box.height, box.x, scene.width);
  const height = size(box.height, box.width, box.y, scene.height);
  if (width === scene.width && height === scene.height) return null;
  const offset = (center, start, span, length, limit) =>
    Math.max(
      0,
      Math.min(
        limit - length,
        Math.floor(start),
        Math.max(Math.ceil(start + span - length), Math.round(center - length / 2)),
      ),
    );
  return {
    x: offset(box.x, box.left, box.width, width, scene.width),
    y: offset(box.y, box.top, box.height, height, scene.height),
    width,
    height,
  };
}

export async function selectionFocus(scene, mask) {
  if (!mask) return null;
  const scale = Math.min(1, 320 / Math.max(scene.width, scene.height));
  const width = Math.round(scene.width * scale),
    height = Math.round(scene.height * scale);
  const ctx = surface({ width, height }).getContext('2d');
  ctx.drawImage(await resolveAsset(mask, true), 0, 0, width, height);
  return focusBox(scene, coverageBounds(ctx.getImageData(0, 0, width, height).data, width, height, scene));
}
