import { $ } from '../../shared/ui/dom.js';
import { imageUrl } from '../../entities/media/reference.js';
import { toast } from '../../shared/ui/toast.js';
import { t } from '../../shared/i18n/index.js';
import { dismissDialog } from '../../shared/ui/appearance.js';

function openImage(image) {
  try {
    const preview = $('full-image');
    $('image-dialog').classList.add('loading-image');
    preview.onload = preview.onerror = () => $('image-dialog').classList.remove('loading-image');
    preview.src = imageUrl(image);
    $('full-download').href = imageUrl(image, true);
    $('full-download').download = image.filename;
    if (!$('image-dialog').open) $('image-dialog').showModal();
  } catch (error) {
    toast(t(error.message));
  }
}

$('image-close').addEventListener('click', () => dismissDialog($('image-dialog')));
export { openImage };
