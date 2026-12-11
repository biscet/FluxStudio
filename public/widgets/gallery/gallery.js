import { el, iconButton, button } from '../../shared/ui/dom.js';
import { t } from '../../shared/i18n/index.js';

export function createGallery({ cancelBatch, cancelMessage, updateGallery }) {
  const gallerySelections = new Map();
  function renderGallery(chat, series, key) {
    const root = el('article', 'message assistant gallery');
    root.dataset.seriesId = key;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-roledescription', t('карусель'));
    root.setAttribute(
      'aria-label',
      series.length > 1 ? t('Серия из {0} изображений', series.length) : t('Изображение'),
    );
    const top = el('div', 'gallery-header');
    const title = el('div', 'gallery-title');
    title.append(el('span', '', series.length > 1 ? t('Серия') : t('Кадр')));
    const count = el('span', 'gallery-count');
    title.append(count);
    const status = el('span', 'series-status');
    status.setAttribute('role', 'status');
    const cancel = iconButton(
      t('Отменить серию'),
      'stop',
      () => (series[0].batchId ? cancelBatch(chat, series[0].batchId) : cancelMessage(series[0])),
      'cancel-series icon-button',
    );
    top.append(title, status, cancel);
    const stage = el('div', 'gallery-stage');
    const slide = el('div', 'gallery-slide');
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', t('слайд'));
    const prev = iconButton(
      t('Предыдущий вариант'),
      'left',
      () => navigate(-1),
      'gallery-arrow previous icon-button',
    );
    const next = iconButton(t('Следующий вариант'), 'right', () => navigate(1), 'gallery-arrow next icon-button');
    stage.append(slide, prev, next);
    const bottom = el('div', 'gallery-bottom');
    const filmstrip = el('div', 'filmstrip');
    filmstrip.setAttribute('aria-label', t('Варианты'));
    const actions = el('div', 'result-actions');
    bottom.append(filmstrip, actions);
    root.append(top, stage, bottom);
    const selection = gallerySelections.get(key) || { id: null, follow: true };
    gallerySelections.set(key, selection);
    const view = {
      root,
      series,
      selection,
      slide,
      status,
      cancel,
      count,
      prev,
      next,
      filmstrip,
      actions,
      index: -1,
      signature: '',
      thumbs: [],
    };
    series.forEach((m, index) => {
      const thumb = button('', null, () => select(index), 'film-thumb');
      thumb.setAttribute('aria-label', t('Вариант {0}', index + 1));
      const visual = el('span', 'thumb-visual');
      thumb.append(visual, el('span', 'thumb-state'));
      filmstrip.append(thumb);
      view.thumbs.push(thumb);
    });
    filmstrip.hidden = series.length < 2;
    const follow = button(
      t('К генерации'),
      'right',
      () => {
        selection.follow = true;
        updateGallery(view);
      },
      'follow-generation text-button',
    );
    view.follow = follow;
    top.insertBefore(follow, cancel);
    function select(index) {
      selection.id = series[index].id;
      selection.follow = false;
      updateGallery(view);
    }
    function navigate(delta) {
      const index = Math.max(0, Math.min(series.length - 1, view.index + delta));
      if (index !== view.index) select(index);
    }
    root.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || event.target.closest('details'))
        return;
      event.preventDefault();
      if (event.key === 'Home') select(0);
      else if (event.key === 'End') select(series.length - 1);
      else navigate(event.key === 'ArrowRight' ? 1 : -1);
      view.thumbs[view.index]?.focus({ preventScroll: true });
    });
    let gesture;
    stage.addEventListener('pointerdown', (event) => {
      if (event.isPrimary && event.button === 0 && !event.target.closest('.gallery-arrow'))
        gesture = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    stage.addEventListener('pointermove', (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.x,
        dy = event.clientY - gesture.y;
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener('pointerup', (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.x,
        dy = event.clientY - gesture.y;
      gesture = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        view.suppressClick = true;
        navigate(dx < 0 ? 1 : -1);
        setTimeout(() => {
          view.suppressClick = false;
        }, 350);
      }
    });
    stage.addEventListener('pointercancel', () => {
      gesture = null;
    });
    stage.addEventListener(
      'click',
      (event) => {
        if (view.suppressClick) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true,
    );
    updateGallery(view);
    return view;
  }
  return { renderGallery };
}
