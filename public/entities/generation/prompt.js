import { settings, MODELS, dimensions } from './settings.js';
import { references, mainPhoto, imagePath } from '../media/reference.js';
import { t } from '../../shared/i18n/index.js';
import { videoPrompt } from './graphs/video.js';
import { noctPrompt } from './graphs/noct.js';
import { layerPrompt } from './graphs/layers.js';

function makePrompt(text, rawSettings, reference, seed, layerJob = null) {
  if (layerJob && rawSettings?.model && rawSettings.model !== 'noct') throw Error(t('Для слоёв выберите Noct.'));
  const s = settings(rawSettings, reference);
  const refs = references(reference);
  if (refs.length > MODELS[s.model].maxReferences)
    throw Error(
      MODELS[s.model].video
        ? 'Для видео оставьте одну фотографию.'
        : 'Можно объединить до 4 фотографий за один раз.',
    );
  reference = mainPhoto(refs, s.model);
  const editMask = reference?.editMask;
  if (typeof text !== 'string' || !text.trim() || text.length > 6000)
    throw Error('Напишите описание длиной до 6000 символов.');
  for (const match of text.matchAll(/@Image(\d+)\b/gi))
    if (Number(match[1]) < 1 || Number(match[1]) > refs.length)
      throw Error(t('Сначала прикрепите фото для {0}.', match[0]));
  text = text.replace(/@Image(\d+)\b/gi, (_, n) => `image ${Number(n)}`);
  if (layerJob) return layerPrompt({ text, s, refs, reference, seed, editMask }, layerJob);
  const { width, height } = dimensions(
    editMask && !MODELS[s.model].video ? { ...s, aspect: 'auto' } : s,
    reference,
  );
  if (MODELS[s.model].video)
    return videoPrompt(text.trim(), s, reference ? imagePath(reference) : null, seed, width, height);
  if (refs.length && !reference)
    text = 'Create one new composition using the supplied images as visual references. ' + text;
  if (s.transparent)
    text = `This is an RGBA image with transparency. ${text}. The image has an alpha channel and a transparent background, not a checkerboard or a solid backdrop.`;
  return noctPrompt({ text, s, refs, reference, seed, width, height, editMask });
}
export { makePrompt };
