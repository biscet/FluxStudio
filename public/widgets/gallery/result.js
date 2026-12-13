import { el, iconButton, button } from '../../shared/ui/dom.js';
import { imageUrl, mainPhoto } from '../../entities/media/reference.js';
import { t } from '../../shared/i18n/index.js';
import { icon } from '../../shared/ui/icons.js';
import { openImage } from '../../features/media/preview.js';
import { saveSoon, current, save } from '../../entities/chat/store.js';
import { resultModel } from '../../entities/generation/catalog.js';

export function createResultRenderer({ repeatMessage, selectReference, lockSeed, openSettings, openLayers }) {
  const revealedImages = new Set();
  function renderResult(view, message) {
    const media = message.video || message.image;
    if (message.video) renderVideo(view, message);
    else {
      renderImage(view, message);
      view.actions.append(
        button(t('Править'), 'edit', () => selectReference(media), 'pill primary'),
        button(
          message.autoLayers && message.layerJob
            ? t('Слои · {0}', message.layerJob.scene.layers.length)
            : t('Слои'),
          'layers',
          () => openLayers(message),
          'pill',
        ),
      );
    }
    if (message.layerWarning) view.slide.append(el('span', 'job-spec', t(message.layerWarning)));
    const download = el('a', 'pill');
    download.href = imageUrl(media, true);
    download.download = media.filename;
    download.innerHTML = icon('download');
    download.append(el('span', '', t('Скачать')));
    view.actions.append(
      download,
      iconButton(t('Ещё вариант'), 'repeat', () => repeatMessage(message), 'pill icon-only'),
      resultInfo(message),
    );
  }

  function renderVideo(view, message) {
    const video = el('video', 'result-image');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = imageUrl(message.video);
    video.setAttribute('aria-label', t('Готовое видео'));
    video.addEventListener('error', () => {
      video.hidden = true;
      view.slide.append(el('span', 'image-unavailable', t('Видео недоступно')));
    });
    view.slide.append(video);
  }

  function renderImage(view, message) {
    const frame = el('button', 'image-frame');
    frame.type = 'button';
    frame.setAttribute('aria-label', t('Открыть готовую картинку'));
    frame.addEventListener('click', () => openImage(message.image, mainPhoto(message.reference)));
    const image = el('img', 'result-image');
    image.draggable = false;
    image.alt = message.text;
    image.src = imageUrl(message.image);
    image.decoding = 'async';
    const expand = el('span', 'expand-image');
    expand.innerHTML = icon('expand');
    image.addEventListener('load', () => {
      if (!revealedImages.has(message.id)) {
        frame.classList.add('image-reveal');
        revealedImages.add(message.id);
      }
      if (message.image.width !== image.naturalWidth || message.image.height !== image.naturalHeight) {
        message.image.width = image.naturalWidth;
        message.image.height = image.naturalHeight;
        saveSoon();
      }
    });
    image.addEventListener('error', () => {
      image.hidden = true;
      frame.append(el('span', 'image-unavailable', t('Изображение недоступно')));
    });
    frame.append(image, expand);
    view.slide.append(frame);
  }

  function resultInfo(message) {
    const details = el('details', 'image-details');
    const summary = el('summary', 'icon-button');
    summary.setAttribute('aria-label', t('Информация о результате'));
    summary.title = t('Информация о результате');
    summary.innerHTML = icon('info');
    const meta = el('div', 'image-meta');
    const info = el('dl');
    function refreshFacts() {
      const model = resultModel(message);
      const facts = [
        [t('Размер'), `${message.image?.width || message.width} × ${message.image?.height || message.height}`],
        [t('Модель'), model?.name || message.settings.model || '—'],
        [t('Квантование'), model?.quantization],
        [t('Шаги'), String(message.settings.steps)],
      ];
      if (message.elapsed) facts.push([t('Время'), t('{0} с', Math.round(message.elapsed / 1000))]);
      info.replaceChildren(
        ...facts
          .filter(([, value]) => value)
          .flatMap(([label, value]) => [el('dt', '', label), el('dd', '', value)]),
      );
    }
    details.addEventListener('toggle', () => {
      if (details.open) refreshFacts();
    });
    refreshFacts();
    meta.append(info);
    meta.append(
      button(
        `Seed ${message.seed}`,
        'repeat',
        () => {
          lockSeed(message.seed);
          openSettings('seed-section');
        },
        'text-button seed-value',
      ),
    );
    meta.append(
      button(
        t('Использовать настройки'),
        'sliders',
        () => {
          current().settings = { ...message.settings, seed: message.seed, randomSeed: false };
          save();
          openSettings();
        },
        'text-button',
      ),
    );
    details.append(summary, meta);
    return details;
  }
  return { renderResult };
}
