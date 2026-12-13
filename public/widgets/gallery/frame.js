import { selectedFrame, ACTIVE, progressView } from '../../entities/generation/series.js';
import { setText, el, button } from '../../shared/ui/dom.js';
import { t } from '../../shared/i18n/index.js';
import { activity, progress } from '../../entities/generation/connection.js';
import { imageUrl } from '../../entities/media/reference.js';
import { icon } from '../../shared/ui/icons.js';
import { resultModel } from '../../entities/generation/catalog.js';

export function createFrameRenderer({ renderResult, repeatMessage }) {
  function updateGallery(view) {
    const { series, selection } = view;
    const index = selectedFrame(series, selection),
      message = series[index];
    selection.id = message.id;
    const changed = index !== view.index;
    view.root.style.setProperty('--slide-direction', index < view.index ? '-1' : '1');
    view.index = index;
    setText(view.count, `${String(index + 1).padStart(2, '0')} / ${String(series.length).padStart(2, '0')}`);
    view.count.hidden = series.length < 2;
    view.prev.hidden = view.next.hidden = series.length < 2;
    view.prev.disabled = index === 0;
    view.next.disabled = index === series.length - 1;
    const active = series.find((m) => m.status === 'running') || series.find((m) => ACTIVE.has(m.status));
    view.cancel.hidden = !active;
    view.cancel.disabled = series.filter((m) => ACTIVE.has(m.status)).every((m) => m.cancelRequested);
    view.follow.hidden = !active || selection.follow || active.id === message.id;
    const completed = series.filter((m) => m.status === 'done').length;
    const statusText = active
      ? series.length > 1
        ? t('{0} из {1} готово', completed, series.length)
        : ''
      : series.every((m) => m.status === 'cancelled')
        ? t('Отменено')
        : series.some((m) => m.status === 'error')
          ? t('Есть ошибки')
          : series.length > 1
            ? t('{0} из {1} готово', completed, series.length)
            : '';
    if (view.status.textContent !== statusText) view.status.textContent = statusText;
    view.status.classList.toggle('is-working', !!active && activity.online && series.length > 1);
    view.thumbs.forEach((thumb, i) => {
      const visual = thumb.querySelector('.thumb-visual');
      const url = series[i].status === 'done' && series[i].image ? imageUrl(series[i].image) : '';
      if (visual.dataset.image !== url) {
        visual.dataset.image = url;
        if (url) {
          const img = el('img');
          img.src = url;
          img.alt = '';
          img.loading = 'lazy';
          visual.replaceChildren(img);
        } else visual.replaceChildren(el('span', 'thumb-number', String(i + 1).padStart(2, '0')));
      }
      thumb.setAttribute('aria-pressed', String(i === index));
      thumb.dataset.status = series[i].status;
      thumb.title = t(
        'Вариант {0} · {1}',
        i + 1,
        t(progressView(series[i], progress.get(series[i].promptId), activity.online).label),
      );
      const marker = thumb.querySelector('.thumb-state');
      marker.classList.toggle('is-active', series[i].id === active?.id);
      setText(marker, series[i].status === 'error' ? '!' : series[i].status === 'cancelled' ? '−' : '');
    });
    const media = message.image || message.video;
    const signature = JSON.stringify([
      message.id,
      ACTIVE.has(message.status) ? 'active' : message.status,
      media ? imageUrl(media) : '',
      message.error,
    ]);
    if (view.signature !== signature) {
      view.signature = signature;
      view.slide.replaceChildren();
      view.actions.replaceChildren();
      view.slide.dataset.messageId = message.id;
      view.slide.setAttribute('aria-label', t('Вариант {0} из {1}', index + 1, series.length));
      if (changed) {
        view.slide.classList.remove('slide-enter');
        void view.slide.offsetWidth;
        view.slide.classList.add('slide-enter');
      }
      if (message.status === 'done' && media) renderResult(view, message);
      else if (ACTIVE.has(message.status)) {
        const card = el('div', 'developing-frame');
        card.innerHTML =
          '<div class="exposure-proof" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="progress-readout"><span class="progress-label"></span><span class="progress-value"></span></div><div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span></span></div><span class="elapsed"></span>';
        card.querySelector('.progress-track').setAttribute('aria-label', t('Ход генерации'));
        view.slide.append(card);
        const note = el('span', 'job-spec');
        view.actions.append(note);
      } else {
        const error = el('div', 'result-notice');
        error.innerHTML = icon(message.status === 'cancelled' ? 'stop' : 'info');
        error.append(
          el(
            'p',
            '',
            message.status === 'cancelled'
              ? t('Генерация отменена')
              : t(message.error) || t('Не удалось создать изображение'),
          ),
        );
        view.slide.append(error);
        view.actions.append(button(t('Повторить'), 'repeat', () => repeatMessage(message, false), 'pill'));
      }
    }
    const card = view.slide.querySelector('.developing-frame');
    if (card) {
      const model = resultModel(message);
      setText(
        view.actions.querySelector('.job-spec'),
        [
          model?.shortName || model?.name || message.settings.model,
          model?.quantization,
          message.width && message.height ? `${message.width} × ${message.height}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
      const p = progressView(message, progress.get(message.promptId), activity.online);
      const stage = message.autoPlate ? t('2/2 · Фон') : t('1/2 · Сцена');
      setText(card.querySelector('.progress-label'), message.autoLayers ? stage + ' · ' + t(p.label) : t(p.label));
      const track = card.querySelector('.progress-track');
      track.classList.toggle('indeterminate', p.percent === null);
      const paused = !activity.online || message.cancelRequested || message.status === 'cancelling';
      track.classList.toggle('paused', paused);
      card.classList.toggle('paused', paused);
      card.classList.toggle('measured', p.percent !== null);
      track.style.setProperty('--progress', (p.percent ?? 0) + '%');
      track.setAttribute('aria-valuetext', p.percent === null ? t(p.label) : `${p.percent}%`);
      if (p.percent === null) track.removeAttribute('aria-valuenow');
      else track.setAttribute('aria-valuenow', String(p.percent));
      setText(card.querySelector('.progress-value'), p.percent === null ? '' : `${p.percent}%`);
      const seconds = Math.max(0, Math.floor((Date.now() - message.started) / 1000));
      setText(card.querySelector('.elapsed'), t('{0} мин {1} с', Math.floor(seconds / 60), seconds % 60));
    }
  }
  return { updateGallery };
}
