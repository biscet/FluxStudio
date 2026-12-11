import { $, setText } from '../../shared/ui/dom.js';
import { maskSession } from './session.js';
import { mainPhoto } from '../../entities/media/reference.js';
import { t } from '../../shared/i18n/index.js';
import { loadMaskDraft } from './draft.js';
import { drawMaskPreview } from './brush.js';

let maskNoticeTimer;
function setMaskStage(state, label = '') {
  const stage = $('mask-stage');
  const busy = state === 'loading' || state === 'saving';
  if (state !== stage.dataset.state) {
    clearTimeout(maskNoticeTimer);
    stage.dataset.state = state;
    if (busy && !stage.hasAttribute('data-feedback')) {
      maskNoticeTimer = setTimeout(() => stage.setAttribute('data-feedback', ''), 150);
    } else {
      stage.toggleAttribute('data-feedback', busy || state === 'error');
    }
  }
  $('mask-canvas').inert = state !== 'ready';
  $('mask-canvas').setAttribute('aria-busy', String(busy));
  $('mask-notice').inert = !busy && state !== 'error';
  $('mask-retry').hidden = state !== 'error';
  if (label) setText($('mask-loading'), label);
}
async function chooseMaskPhoto(index) {
  const session = maskSession;
  if (!session || session.saving || session.pointer !== null) return;
  if (index === session.index && $('mask-stage').dataset.state === 'ready') return;
  const request = ++session.request;
  session.index = index;
  for (const [i, tab] of [...$('mask-photos').children].entries())
    tab.setAttribute('aria-pressed', String(i === index));
  const canvas = $('mask-canvas');
  setText(
    $('mask-status'),
    index === 0 && mainPhoto(session.refs)
      ? t('Закрасьте область правки. Остальное на основном фото сохранится.')
      : t('Закрасьте нужный фрагмент. Без маски используется весь референс.'),
  );
  try {
    let draft = session.drafts.get(index);
    if (!draft) {
      setMaskStage('loading', t('Открытие фото {0} из {1}…', index + 1, session.refs.length));
      $('mask-save').disabled = true;
      $('mask-tools').inert = true;
      if (!session.loads.has(index)) {
        const load = loadMaskDraft(session.refs[index])
          .then((value) => {
            session.drafts.set(index, value);
            return value;
          })
          .finally(() => session.loads.delete(index));
        session.loads.set(index, load);
      }
      draft = await session.loads.get(index);
      if (maskSession !== session || request !== session.request) return;
    }
    const thumbnail = $('mask-photos').children[index].querySelector('img');
    if (thumbnail.complete && !thumbnail.naturalWidth) {
      draft.source.alt = '';
      draft.source.classList.add('loaded');
      thumbnail.replaceWith(draft.source);
    }
    session.overlay.width = canvas.width = draft.paint.width;
    session.overlay.height = canvas.height = draft.paint.height;
    drawMaskPreview();
    canvas.hidden = false;
    setMaskStage('ready');
    $('mask-save').disabled = false;
    $('mask-tools').inert = false;
  } catch (error) {
    if (maskSession !== session || request !== session.request) return;
    setMaskStage('error', t(error.message));
    $('mask-save').disabled = ![...session.drafts.values()].some((draft) => draft.dirty);
  }
}
$('mask-retry').addEventListener('click', () => {
  if (!maskSession) return;
  $('mask-photos').children[maskSession.index].focus({ preventScroll: true });
  chooseMaskPhoto(maskSession.index);
});
export { setMaskStage, chooseMaskPhoto };
