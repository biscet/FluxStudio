function median(histogram, count) {
  let total = 0;
  return histogram.findIndex((bin) => {
    total += bin;
    return total >= count / 2;
  });
}

// Estimate the decoder's colour shift from pixels it was not asked to edit.
// Cap both estimates so a very different background cannot erase the subject.
function baseline(generated, context, selection) {
  const bins = Array.from({ length: 3 }, () => new Uint32Array(511));
  const noise = new Uint32Array(256);
  const stride = 4 * (Math.floor(selection.length / (4 * 65536)) | 1);
  let count = 0;
  for (let p = 0; p < selection.length; p += stride) {
    if (selection[p + 3] || generated[p + 3] !== 255 || context[p + 3] !== 255) continue;
    for (let c = 0; c < 3; c++) bins[c][255 + generated[p + c] - context[p + c]]++;
    count++;
  }
  if (count < 16) return { bias: [0, 0, 0], floor: 9 };
  const bias = bins.map((bin) => {
    const shift = median(bin, count) - 255;
    return Math.abs(shift) <= 12 ? shift : 0;
  });
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < 511; i++) noise[Math.min(255, Math.abs(i - 255 - bias[c]))] += bins[c][i];
  }
  return { bias, floor: Math.max(9, Math.min(18, 3 * median(noise, 3 * count))) };
}

// A real shadow usually changes neighbouring pixels in the same direction.
// Average signed residuals first, then cap by the centre pixel to avoid a halo.
function coverage(width, height, generated, context, selection) {
  const { bias, floor } = baseline(generated, context, selection);
  const alpha = new Uint8ClampedArray(width * height);
  let solid = 0;
  let selected = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const p = i * 4;
      if (!selection[p + 3]) continue;
      selected++;
      const dr = generated[p] - context[p];
      const dg = generated[p + 1] - context[p + 1];
      const db = generated[p + 2] - context[p + 2];
      const peak = Math.min(
        Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)),
        Math.max(Math.abs(dr - bias[0]), Math.abs(dg - bias[1]), Math.abs(db - bias[2])),
      );
      if (peak <= floor) continue;
      let r = 0,
        g = 0,
        b = 0,
        count = 0;
      for (let row = Math.max(y - 1, 0); row <= Math.min(y + 1, height - 1); row++) {
        for (let col = Math.max(x - 1, 0); col <= Math.min(x + 1, width - 1); col++) {
          const q = 4 * (row * width + col);
          if (!selection[q + 3]) continue;
          r += generated[q] - context[q];
          g += generated[q + 1] - context[q + 1];
          b += generated[q + 2] - context[q + 2];
          count++;
        }
      }
      const local = Math.max(
        Math.abs(r / count - bias[0]),
        Math.abs(g / count - bias[1]),
        Math.abs(b / count - bias[2]),
      );
      const delta = Math.min(peak, Math.max(local, peak * 0.35));
      const t = Math.min(1, Math.max(0, (delta - floor) / 24));
      alpha[i] = 255 * t * t * (3 - 2 * t);
      if (alpha[i] >= 192) solid++;
    }
  }
  return { alpha, solid, selected };
}

// Keep background-coloured details enclosed by the subject. Any path to an
// unpainted pixel or to a canvas edge means the region is open background.
function fillHoles(width, height, selection, alpha, solid, selected) {
  if (!solid || solid === selected) return;
  const visited = new Uint8Array(alpha.length);
  const queue = new Uint32Array(selected - solid);
  let open, end;

  function visit(i) {
    if (!selection[4 * i + 3]) open = true;
    else if (!visited[i] && alpha[i] < 192) {
      visited[i] = 1;
      queue[end++] = i;
    }
  }
  for (let i = 0; i < alpha.length; i++) {
    if (visited[i] || alpha[i] >= 192 || !selection[4 * i + 3]) continue;
    open = false;
    end = 0;
    visit(i);
    for (let head = 0; head < end; head++) {
      const j = queue[head];
      const x = j % width;
      if (x === 0 || x === width - 1 || j < width || j >= width * (height - 1)) open = true;
      if (x > 0) visit(j - 1);
      if (x < width - 1) visit(j + 1);
      if (j >= width) visit(j - width);
      if (j < alpha.length - width) visit(j + width);
    }
    // A thin high-contrast ring should not fill the entire painted area.
    if (!open && end <= solid) for (let j = 0; j < end; j++) alpha[queue[j]] = 255;
  }
}

export function refineAlpha(width, height, generated, context, selection) {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    [generated, context, selection].some((image) => image?.length !== width * height * 4)
  )
    throw new RangeError('Expected three matching RGBA images.');
  const { alpha, solid, selected } = coverage(width, height, generated, context, selection);
  fillHoles(width, height, selection, alpha, solid, selected);
  const result = new Uint8ClampedArray(selection.length).fill(255);
  for (let i = 0; i < alpha.length; i++) {
    const p = i * 4 + 3;
    result[p] = (alpha[i] * Math.min(generated[p], selection[p])) / 255;
  }
  return result;
}
