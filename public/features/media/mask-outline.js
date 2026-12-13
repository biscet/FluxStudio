// Noct uses the red channel of the saved grayscale mask, with white selecting the edit.
export function drawMaskOutline(canvas, mask) {
  const scale = Math.min(1, 1024 / Math.max(mask.naturalWidth, mask.naturalHeight));
  const width = Math.max(1, Math.round(mask.naturalWidth * scale));
  const height = Math.max(1, Math.round(mask.naturalHeight * scale));
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(mask, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const selected = (i) => pixels[4 * i] >= 128;
  const outline = ctx.createImageData(width, height);
  const { data } = outline;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const inside = selected(i);
      if (
        (x > 0 && selected(i - 1)) === inside &&
        (x < width - 1 && selected(i + 1)) === inside &&
        (y > 0 && selected(i - width)) === inside &&
        (y < height - 1 && selected(i + width)) === inside
      )
        continue;
      // A light inner rim and a dark outer rim stay legible on either side of the divider.
      if (inside) data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = 255;
      data[4 * i + 3] = 255;
    }
  }
  ctx.putImageData(outline, 0, 0);
}
