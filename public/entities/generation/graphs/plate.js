import { t } from '../../../shared/i18n/index.js';
import { settings } from '../settings.js';
import { noctPrompt } from './noct.js';

// Keep the original description out of this pass so it cannot reintroduce the subjects.
export function platePrompt(text, s, reference, seed, width, height) {
  if (s.model !== 'noct') throw Error(t('Для слоёв выберите Noct.'));
  if (!reference || ![width, height].every((n) => Number.isInteger(n) && n >= 256 && n <= 2048 && n % 32 === 0))
    throw Error(t('Не удалось прочитать слои изображения.'));

  const { editMask } = reference;
  const remove = editMask
    ? 'Reconstruct only the continuous empty background texture in the selected region. Remove any remaining foreground objects, shadows or reflections.'
    : 'Remove all foreground subjects and objects, including their shadows and reflections.';
  return noctPrompt({
    text: `${remove} Fill the gaps naturally by continuing the surrounding background textures, lines and lighting. Keep the original framing, perspective and remaining scenery unchanged. Leave the foreground empty.`,
    s: settings({ ...s, preserve: false, negative: '', editMode: 'edit', strength: 100 }, reference),
    refs: [reference],
    reference,
    editMask,
    seed,
    width,
    height,
  });
}
