import { VIDEO_PRESETS } from './video-presets.js';
import { t } from '../../shared/i18n/index.js';
import { mainPhoto } from '../media/reference.js';

const MIN_VIDEO_DURATION = 2;

const DEFAULTS = Object.freeze({
  model: 'noct',
  negative: '',
  aspect: 'auto',
  size: 1024,
  steps: 4,
  randomSeed: true,
  seed: 0,
  strength: 100,
  preserve: true,
  sampler: 'euler',
  cfg: 1,
  lightning: true,
  count: 1,
  fixStrength: 0.6,
  consistencyStrength: 0.5,
  editMode: 'edit',
  transparent: false,
});
const MODELS = Object.freeze({
  noct: { outputPrefix: 'Studio/NoctQ', defaults: DEFAULTS, maxSteps: 80, maxCfg: 10, maxReferences: 4 },
  ...Object.fromEntries(
    Object.entries(VIDEO_PRESETS).map(([model, preset]) => [
      model,
      {
        video: true,
        maxSteps: model === 'ltx23' ? 8 : 16,
        maxCfg: 6,
        maxReferences: 1,
        durations: Array.from(
          { length: preset.maxDuration - MIN_VIDEO_DURATION + 1 },
          (_, index) => MIN_VIDEO_DURATION + index,
        ),
        frameRates: preset.frameRates,
        defaults: {
          ...DEFAULTS,
          model,
          size: preset.size,
          duration: preset.duration,
          fps: preset.fps,
          steps: preset.steps,
          cfg: preset.cfg,
          sampler: preset.sampler,
          lightning: false,
        },
      },
    ]),
  ),
});
function selectModel(raw = {}, model) {
  if (!Object.hasOwn(MODELS, model)) throw Error('Выберите модель из списка.');
  return settings({
    ...raw,
    ...MODELS[model].defaults,
    aspect: raw.aspect || DEFAULTS.aspect,
    count: raw.count || 1,
    seed: raw.seed || 0,
    randomSeed: raw.randomSeed ?? true,
  });
}

function settings(input = {}, reference = null) {
  if (input.model && !Object.hasOwn(MODELS, input.model)) input = { ...input, ...DEFAULTS, seed: input.seed ?? 0 };
  const model = input.model || 'noct';
  const preset = VIDEO_PRESETS[model];
  const s = { ...MODELS[model].defaults, ...input, model };
  if (typeof s.negative !== 'string' || s.negative.length > 6000)
    throw Error('Негативное описание должно быть не длиннее 6000 символов.');
  if (!['auto', '1:1', '4:3', '3:4', '16:9', '9:16'].includes(s.aspect))
    throw Error('Выберите формат изображения.');
  if (!(preset ? [512, 768, 832, 1024] : [512, 768, 1024, 2048]).includes(Number(s.size)))
    throw Error('Выберите доступный размер.');
  if (preset) {
    s.duration = Number(s.duration);
    if (!MODELS[model].durations.includes(s.duration))
      throw Error(t('Выберите длительность от {0} до {1} секунд.', MIN_VIDEO_DURATION, preset.maxDuration));
    s.count = 1;
    s.lightning = false;
    s.transparent = false;
    s.sampler = preset.sampler;
    s.fps = Number(s.fps);
    if (!preset.frameRates.includes(s.fps)) throw Error('Выберите доступную частоту кадров.');
  }
  if (model === 'noct') {
    for (const key of ['fixStrength', 'consistencyStrength']) {
      s[key] = Number(s[key]);
      if (!Number.isFinite(s[key]) || s[key] < 0 || s[key] > 1.5) throw Error('Недопустимая сила LoRA.');
    }
    if (!['edit', 'img2img'].includes(s.editMode)) throw Error('Выберите режим работы с фото.');
  }
  for (const [key, min, max] of [
    ['steps', 1, MODELS[model].maxSteps],
    ['seed', 0, 2147483647],
    ['strength', 20, 100],
    ['cfg', 1, MODELS[model].maxCfg],
    ['count', 1, 4],
  ]) {
    const value = Number(s[key]);
    if (!Number.isFinite(value) || value < min || value > max || (key !== 'cfg' && !Number.isInteger(value)))
      throw Error(t('Недопустимое значение: {0}.', key));
    s[key] = value;
  }
  if (!preset && !['euler', 'heun', 'dpmpp_2m'].includes(s.sampler))
    throw Error('Выберите метод генерации из списка.');
  if (model === 'noct') {
    // Older chats stored a single Lightning switch; keep manual sampling values.
    s.samplingProfile = input.samplingProfile ?? (s.lightning ? 'auto' : 'manual');
    const preset = noctSamplingPreset(s.samplingProfile, reference);
    s.lightning = Boolean(preset?.lightning);
    if (preset) Object.assign(s, preset);
  }
  s.size = Number(s.size);
  s.randomSeed = Boolean(s.randomSeed);
  s.preserve = Boolean(s.preserve);
  s.transparent = Boolean(s.transparent);
  return s;
}
function variantSeeds(raw, forceRandom = false) {
  const s = settings(raw);
  const first = s.randomSeed || forceRandom ? crypto.getRandomValues(new Uint32Array(1))[0] % 2147483648 : s.seed;
  return Array.from({ length: s.count }, (_, index) => (first + index) % 2147483648);
}
function dimensions(s, reference) {
  let ratio = VIDEO_PRESETS[s.model]?.ratio || 1;
  if (s.aspect === 'auto' && reference?.width > 0 && reference?.height > 0)
    ratio = reference.width / reference.height;
  else if (s.aspect !== 'auto') {
    const [w, h] = s.aspect.split(':').map(Number);
    ratio = w / h;
  }
  ratio = Math.max(1 / 4, Math.min(4, ratio));
  const round = (x) => Math.max(256, Math.round(x / 32) * 32);
  return {
    width: round(ratio >= 1 ? s.size : s.size * ratio),
    height: round(ratio >= 1 ? s.size / ratio : s.size),
  };
}

const LIGHTNING_SAMPLING = Object.freeze({ lightning: true, steps: 4, cfg: 1, sampler: 'euler' });
const PHOTO_SAMPLING = Object.freeze({ lightning: false, steps: 24, cfg: 4, sampler: 'euler' });

function noctSamplingPreset(profile, reference) {
  if (profile === 'manual') return null;
  if (profile === 'lightning') return LIGHTNING_SAMPLING;
  if (profile !== 'auto') throw Error('Выберите профиль генерации.');
  const base = mainPhoto(reference);
  // Whole-frame edits can accumulate a camera pan with the four-step adapter.
  return base && !base.editMask ? PHOTO_SAMPLING : LIGHTNING_SAMPLING;
}
export { DEFAULTS, MODELS, selectModel, settings, variantSeeds, dimensions, noctSamplingPreset };
