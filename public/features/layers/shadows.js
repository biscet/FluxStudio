const excluded = -128;

function smooth(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

// Average signed differences so alternating texture cancels out. A single
// dark speck must not cast a shadow, even at an image or silhouette edge.
function localDarkening(difference, width, height, x, y) {
  let sum = 0,
    samples = 0,
    dark = 0;
  for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
    for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
      const d = difference[row * width + col];
      if (d === excluded) continue;
      sum += d;
      samples++;
      if (d > 7) dark++;
    }
  }
  return dark >= 3 ? sum / samples : 0;
}

export function includeShadows(width, height, source, background, subjects, feet) {
  if (!subjects.length) return;
  const difference = new Int8Array(width * height);
  // Reserve solid pixels. Vision often gives contact shadows a few percent
  // opacity, so allow a shadow to strengthen its own soft boundary.
  for (const mask of subjects) {
    for (let i = 0; i < difference.length; i++) if (mask[i] >= 128) difference[i] = excluded;
  }
  for (let i = 0; i < difference.length; i++) {
    const p = i * 4;
    if (!source[p + 3] || !background[p + 3]) difference[i] = excluded;
    if (difference[i] === excluded) continue;
    const luma =
      0.2126 * (background[p] - source[p]) +
      0.7152 * (background[p + 1] - source[p + 1]) +
      0.0722 * (background[p + 2] - source[p + 2]);
    difference[i] = Math.max(-48, Math.min(48, Math.round(luma)));
  }

  for (let i = 0; i < difference.length; i++) {
    if (difference[i] <= 7) continue;
    const x = i % width,
      y = Math.floor(i / width);
    let owner = -1,
      radiusSquared = 1;
    for (let n = 0; n < subjects.length; n++) {
      const foot = feet[n];
      if (!foot || foot.rx <= 0 || foot.ry <= 0) continue;
      const dx = x - foot.x,
        dy = y - foot.y;
      const radius = (dx / foot.rx) ** 2 + (dy / foot.ry) ** 2;
      // Pick the strongest falloff, avoiding a hard seam between shadows.
      if (radius >= radiusSquared) continue;
      owner = n;
      radiusSquared = radius;
    }
    if (owner < 0 || subjects.some((mask, n) => n !== owner && mask[i] >= 16)) continue;
    const darkening = Math.min(difference[i], localDarkening(difference, width, height, x, y));
    const strength = smooth((darkening - 7) / 28);
    const falloff = smooth((1 - radiusSquared) / 0.65);
    subjects[owner][i] = Math.max(subjects[owner][i], 244 * strength * falloff);
  }
}
