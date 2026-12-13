// The reference encoder sees the entire picture, even when the sampler uses a
// mask. Replace the subjects first so the encoder cannot paint them back in.
export function fillOcclusion(width, height, pixels, mask, feet = []) {
  const size = width * height;
  const missing = new Uint8Array(size);
  const buffer = new Float32Array(size * 3);
  const weights = new Float32Array(size);
  for (let i = 0; i < size; i++) missing[i] = mask[4 * i + 3] > 12 ? 1 : 0;

  // Bridge each contiguous gap from the closest visible patches on both axes.
  // This keeps long straight edges (shelves, horizons) in the guide.
  function scan(start, step, length, priority) {
    for (let i = 0; i < length;) {
      if (!missing[start + i * step]) {
        i++;
        continue;
      }
      const left = i - 1;
      while (i < length && missing[start + i * step]) i++;
      if (left < 0 && i === length) continue;
      const right = i;
      const a = 4 * (start + (left < 0 ? right : left) * step);
      const b = 4 * (start + (right === length ? left : right) * step);
      const difference =
        Math.abs(pixels[a] - pixels[b]) +
        Math.abs(pixels[a + 1] - pixels[b + 1]) +
        Math.abs(pixels[a + 2] - pixels[b + 2]);
      const weight = priority / (18 + difference) ** 2;
      for (let j = left + 1; j < right; j++) {
        const k = start + j * step;
        const t = (j - left) / (right - left);
        weights[k] += weight;
        for (let c = 0; c < 3; c++) buffer[3 * k + c] += weight * ((1 - t) * pixels[a + c] + t * pixels[b + c]);
      }
    }
  }
  for (let y = 0; y < height; y++) scan(y * width, 1, width, 2.5);
  for (let x = 0; x < width; x++) scan(x, width, height, 1);
  for (let i = 0; i < size; i++) {
    if (!missing[i]) continue;
    for (let c = 0; c < 3; c++) pixels[4 * i + c] = weights[i] ? buffer[3 * i + c] / weights[i] : 128;
    pixels[4 * i + 3] = 255;
  }
  // At ground level two subjects can hide an entire scanline. Continue the
  // surface from below instead of smearing the wall into the floor.
  for (const foot of feet) {
    if (!foot) continue;
    const { x, y, rx, ry } = foot;
    const base = Math.ceil(y + ry) + 1;
    if (base >= height) continue;
    for (let row = Math.max(0, Math.floor(y - ry)); row < base; row++) {
      const sampleRow = Math.min(height - 1, base + (base - row));
      for (let col = Math.max(0, Math.floor(x - rx)); col < Math.min(width, x + rx); col++) {
        const i = row * width + col;
        const j = sampleRow * width + col;
        const r2 = ((col - x) / rx) ** 2 + ((row - y) / ry) ** 2;
        if (!missing[i] || missing[j] || r2 >= 1) continue;
        const t = Math.min(1, (1 - r2) * 2);
        for (let c = 0; c < 3; c++) pixels[4 * i + c] = pixels[4 * i + c] * (1 - t) + pixels[4 * j + c] * t;
      }
    }
  }
  return pixels;
}
