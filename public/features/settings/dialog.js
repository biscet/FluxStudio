import { $, setText } from '../../shared/ui/dom.js';
import {
  settings,
  MODELS,
  noctSamplingPreset,
  dimensions,
  selectModel,
} from '../../entities/generation/settings.js';
import { current, freshChats, latestSeed, save } from '../../entities/chat/store.js';
import { resolveReference } from '../../entities/chat/conversation.js';
import { catalog } from '../../entities/generation/catalog.js';
import { t } from '../../shared/i18n/index.js';
import { mainPhoto, references } from '../../entities/media/reference.js';
import { dismissDialog } from '../../shared/ui/appearance.js';

export function setupGenerationSettings({ syncPicker, renderComposer }) {
  function openSettings(sectionId) {
    freshChats.delete(current().id);
    const dialog = $('settings-dialog');
    $('settings-error').hidden = true;
    if (!dialog.open) {
      for (const section of dialog.querySelectorAll('details')) section.open = section.id === sectionId;
    }
    const s = settings(current().settings, resolveReference(current()));
    const video = MODELS[s.model].video;
    const record = catalog.get(s.model);
    setText($('settings-model'), [record?.name || s.model, record?.quantization].filter(Boolean).join(' · '));
    const layered = s.model === 'noct' && current().autoLayers === true;
    $('count-field').hidden = !!video || layered;
    $('photo-section').hidden = !!video;
    $('noct-settings').hidden = !!video;
    $('noct-size').hidden = !!video;
    $('video-size').hidden = !video;
    $('video-duration').hidden = !video;
    const frameRates = MODELS[s.model].frameRates || [];
    $('video-fps').hidden = frameRates.length < 2;
    if (video) {
      $('duration').replaceChildren(
        ...MODELS[s.model].durations.map((seconds) => new Option(t('{0} с', seconds), String(seconds))),
      );
      $('fps').replaceChildren(...frameRates.map((fps) => new Option(t('{0} кадр/с', fps), String(fps))));
    }
    $('sampler-field').hidden = !!video;
    $('image-transparency').hidden = !!video || layered;
    $('reference-settings').hidden = !!video;
    const source = mainPhoto(resolveReference(current()), s.model);
    $('aspect-hint').textContent =
      source?.editMask && !video
        ? t('Пропорции заданы маской исходного фото.')
        : source
          ? t('Авто сохраняет пропорции исходного фото.')
          : video
            ? t('Авто использует пропорции модели.')
            : t('В режиме «Авто» кадр без исходного фото будет квадратным.');
    $('steps').max = MODELS[s.model].maxSteps;
    $('cfg').max = MODELS[s.model].maxCfg;
    $('negative-field').hidden = !video;
    $('preserve').closest('label').hidden = !!MODELS[s.model].checkpoint;
    const form = $('settings-form');
    for (const [key, value] of Object.entries(s)) {
      if (key === 'aspect' || key === 'size' || key === 'count') {
        const n = form.querySelector(`input[name="${key}"][value="${value}"]`);
        if (n) n.checked = true;
      } else if ($(key)) {
        if ($(key).type === 'checkbox') $(key).checked = value;
        else $(key).value = value;
      }
    }
    for (const input of form.querySelectorAll('input[name="aspect"]'))
      input.disabled = !video && Boolean(source?.editMask);
    updateSettingsView();
    if (!dialog.open) {
      dialog.showModal();
      $('settings-form').scrollTop = 0;
      if (sectionId === 'seed-section') $('seed').focus();
    }
  }
  function readLoraStrength(id) {
    const raw = $(id).value.trim().replace(',', '.');
    const value = Number(raw);
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) || !Number.isFinite(value) || value < 0 || value > 1.5) {
      throw Error(
        t('{0}: введите число от 0 до 1,5, например 0,6.', id === 'fixStrength' ? 'Fix LoRA' : 'Consistency LoRA'),
      );
    }
    return value;
  }
  function readSettings() {
    const data = new FormData($('settings-form'));
    const aspect = $('settings-form').querySelector('[name="aspect"]:checked').value;
    const model = current().settings.model;
    if (MODELS[model].video)
      return settings({
        model,
        aspect,
        size: Number(data.get('size')),
        duration: Number($('duration').value),
        fps: Number($('fps').value),
        steps: Number($('steps').value),
        cfg: Number($('cfg').value),
        negative: $('negative').value,
        randomSeed: $('randomSeed').checked,
        seed: Number($('seed').value),
      });
    return settings(
      {
        samplingProfile: $('samplingProfile').value,
        transparent: $('transparent').checked,
        fixStrength: readLoraStrength('fixStrength'),
        consistencyStrength: readLoraStrength('consistencyStrength'),
        editMode: $('editMode').value,
        model: current().settings.model || 'noct',
        negative: $('negative').value,
        count: Number(data.get('count')),
        aspect,
        size: Number(data.get('size')),
        steps: Number($('steps').value),
        strength: Number($('strength').value),
        preserve: $('preserve').checked,
        randomSeed: $('randomSeed').checked,
        seed: Number($('seed').value),
        sampler: $('sampler').value,
        cfg: Number($('cfg').value),
      },
      resolveReference(current()),
    );
  }
  $('samplingProfile').addEventListener('change', () => {
    if ($('samplingProfile').value === 'manual') {
      $('steps').value = 40;
      $('cfg').value = 6;
      $('sampler').value = 'dpmpp_2m';
    }
    updateSettingsView();
  });
  function updateSettingsView() {
    const model = current().settings.model;
    const preset =
      model === 'noct' ? noctSamplingPreset($('samplingProfile').value, resolveReference(current())) : null;
    if (preset) {
      $('steps').value = preset.steps;
      $('cfg').value = preset.cfg;
      $('sampler').value = preset.sampler;
    }
    for (const id of ['steps', 'cfg', 'sampler']) $(id).disabled = Boolean(preset);
    $('sampling-profile-hint').textContent = preset
      ? t(
          '{0} · {1} шага · CFG {2} · Euler',
          preset.lightning ? 'Lightning' : t('Точная правка фото'),
          preset.steps,
          preset.cfg,
        )
      : t('Шаги, CFG и метод генерации задаются вручную.');
    $('cfg-hint').textContent = preset
      ? t('Для своих значений выберите профиль «Вручную».')
      : t('По умолчанию {0}.', model === 'noct' ? 6 : MODELS[model].defaults.cfg);
    const ref = resolveReference(current()),
      first = mainPhoto(ref, model);
    $('editMode').disabled = !first;
    for (const id of ['editMode', 'duration', 'fps', 'sampler', 'samplingProfile']) syncPicker(id);
    $('steps-value').textContent = $('steps').value;
    $('strength-value').textContent = $('strength').value + '%';
    $('cfg-value').textContent = $('cfg').value;
    $('seed').disabled = $('randomSeed').checked;
    $('seed-last').disabled = latestSeed() === undefined;
    $('reference-settings').classList.toggle('inactive', !ref);
    $('strength').disabled = !first;
    $('preserve').disabled = !ref;
    $('strength-hint').textContent = first
      ? references(ref).length > 1
        ? t('Меньше — ближе к @Image1.')
        : t('Меньше — ближе к исходнику.')
      : t('Доступно с основным фото.');
    try {
      const s = readSettings();
      const d = dimensions(!MODELS[model].video && first?.editMask ? { ...s, aspect: 'auto' } : s, first);
      $('dimensions-hint').textContent = t('{0} × {1} пикселей', d.width, d.height);
      current().settings = s;
      $('settings-error').hidden = true;
      save();
      renderComposer();
    } catch {
      /* Allow incomplete numeric input while typing. */
    }
  }

  $('settings-button').addEventListener('click', openSettings);

  $('seed-last').addEventListener('click', () => {
    const seed = latestSeed();
    if (seed !== undefined) {
      $('seed').value = seed;
      $('randomSeed').checked = false;
      updateSettingsView();
    }
  });
  $('settings-form').addEventListener('input', updateSettingsView);
  $('settings-form').addEventListener('change', updateSettingsView);
  $('settings-form').addEventListener('submit', (event) => event.preventDefault());
  $('settings-close').addEventListener('click', () => dismissDialog($('settings-dialog')));
  $('settings-done').addEventListener('click', () => {
    try {
      current().settings = readSettings();
      save();
      renderComposer();
      dismissDialog($('settings-dialog'));
    } catch (error) {
      setText($('settings-error'), t(error.message));
      $('settings-error').hidden = false;
      $('settings-error').scrollIntoView({ block: 'nearest' });
    }
  });
  $('settings-reset').addEventListener('click', () => {
    current().settings = selectModel({}, current().settings.model || 'noct');
    save();
    openSettings();
  });

  $('editMode').addEventListener('change', () => {
    $('strength').value = $('editMode').value === 'img2img' ? '65' : '100';
    updateSettingsView();
  });
  return { openSettings };
}
