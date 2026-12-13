import { t } from '../../../shared/i18n/index.js';
import { noctPrompt } from './noct.js';

// Match NoctEmptyLatent. Recomputing the size from the current chat would shift existing masks.
function validSide(side) {
  return Number.isInteger(side) && side >= 256 && side <= 2048 && side % 32 === 0;
}

export function layerPrompt(inputs, { scene, targetId }) {
  const { width, height, layers } = scene || {};
  const target = Array.isArray(layers) ? layers.findIndex((layer) => layer?.id === targetId) : -1;
  const { refs, reference, editMask, text } = inputs;
  // The background starts from noise. An overlay needs a flattened view of the
  // other layers and the selection transformed into the same canvas coordinates.
  if (
    targetId == null ||
    target < 0 ||
    !validSide(width) ||
    !validSide(height) ||
    (target === 0
      ? refs.length > 1 || reference || refs[0]?.editMask
      : refs.length !== 1 || !reference || !editMask)
  )
    throw Error(t('Не удалось прочитать слои изображения.'));

  // Apply the mask to the latent, then save the raw decode. The editor applies
  // opacity, blending and mask edges exactly once when assembling the scene.
  const backgroundGuide = target === 0 && refs.length > 0;
  return noctPrompt({
    ...inputs,
    s: backgroundGuide ? { ...inputs.s, preserve: false } : inputs.s,
    text: target
      ? `${text.trim()}\nMatch the perspective, scale, lighting, shadows and colors of the surrounding scene.`
      : backgroundGuide
        ? `${text.trim()}\nCreate only the empty background. Match lighting, perspective and colors to the supplied foreground. Leave out the foreground subjects, which will be composited separately.`
        : text,
    width,
    height,
    rawLayer: true,
  });
}
