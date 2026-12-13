import { $ } from '../../shared/ui/dom.js';
import { imageUrl } from '../../entities/media/reference.js';
import { toast } from '../../shared/ui/toast.js';
import { t } from '../../shared/i18n/index.js';
import { dismissDialog } from '../../shared/ui/appearance.js';
import { attachCompareView } from './compare-view.js';
import { drawMaskOutline } from './mask-outline.js';

const dialog = $('image-dialog');
const preview = $('full-image');
const source = $('compare-source');
const toggle = $('compare-toggle');
const maskToggle = $('compare-mask-toggle');
const outline = $('compare-mask');
let session;
let detachView;

function showOutline(show) {
  outline.hidden = !show;
  maskToggle.setAttribute('aria-pressed', String(show));
}

function setComparing(enabled) {
  detachView?.();
  detachView = enabled ? attachCompareView() : null;
  toggle.setAttribute('aria-pressed', String(enabled));
  maskToggle.hidden = !enabled || !session?.maskReady;
  showOutline(false);
}

function clearPreview() {
  setComparing(false);
  preview.onload = preview.onerror = null;
  preview.removeAttribute('src');
  source.removeAttribute('src');
  session?.mask?.removeAttribute('src');
  session = null;
  outline.width = outline.height = 0;
  toggle.hidden = true;
  toggle.removeAttribute('aria-busy');
  dialog.classList.remove('loading-image');
}

async function prepareOutline(view) {
  try {
    const mask = new Image();
    view.mask = mask;
    mask.src = imageUrl(view.original.editMask);
    await mask.decode();
    if (session !== view) return;
    drawMaskOutline(outline, mask);
    view.maskReady = true;
    maskToggle.hidden = !detachView;
  } catch {
    if (session === view && detachView) toast(t('Контур маски недоступен.'));
  }
}

async function compare() {
  const view = session;
  if (!view?.original?.editMask || toggle.hasAttribute('aria-busy')) return;
  if (view.ready) return setComparing(!detachView);
  toggle.setAttribute('aria-busy', 'true');
  dialog.classList.add('loading-image');
  try {
    source.src = imageUrl(view.original);
    await source.decode();
  } catch {
    if (session === view) {
      toggle.hidden = true;
      toast(t('Исходное фото недоступно.'));
    }
    return;
  } finally {
    if (session === view) {
      toggle.removeAttribute('aria-busy');
      dialog.classList.remove('loading-image');
    }
  }
  if (session !== view) return;
  view.ready = true;
  setComparing(true);
  prepareOutline(view);
}

function openImage(image, original = null) {
  try {
    const url = imageUrl(image);
    clearPreview();
    session = { original };
    dialog.classList.add('loading-image');
    preview.onload = () => {
      dialog.classList.remove('loading-image');
      toggle.hidden = !original?.editMask;
    };
    preview.onerror = () => dialog.classList.remove('loading-image');
    preview.src = url;
    $('full-download').href = imageUrl(image, true);
    $('full-download').download = image.filename;
    if (!dialog.open) dialog.showModal();
  } catch (error) {
    toast(t(error.message));
  }
}

$('image-close').addEventListener('click', () => dismissDialog(dialog));
dialog.addEventListener('close', () => {
  if (!dialog.open) clearPreview();
});
toggle.addEventListener('click', compare);
maskToggle.addEventListener('click', () => showOutline(outline.hidden));
export { openImage };
