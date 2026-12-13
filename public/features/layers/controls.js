import { activity, progress } from '../../entities/generation/connection.js';
import { progressView } from '../../entities/generation/series.js';
import { t } from '../../shared/i18n/index.js';
import { $ } from '../../shared/ui/dom.js';
import { setPressed } from './panel.js';

export function showControls({ dialog, scene, layer, job, working, notice, stage, tool }) {
  if (!dialog.open || !layer) return;
  const busy = Boolean(working || job);
  const base = scene.layers[0] === layer;
  const mutable = !layer.locked && layer.visible;
  stage.setBusy(busy);
  for (const id of ['actions', 'properties', 'rows', 'tools']) $('layer-' + id).inert = busy;
  $('layer-add').disabled = busy;
  $('layer-open-photo').disabled = busy;
  $('layer-close').disabled = !!working;
  $('layer-prompt').readOnly = busy;
  $('layer-seed').disabled = busy || layer.locked;
  $('layer-fix').disabled = busy || layer.locked;
  $('layer-generate').disabled = busy || !mutable || !layer.prompt.trim();
  $('layer-generate').hidden = !!job?.layerJob;
  $('layer-cancel').hidden = !job?.layerJob;
  $('layer-cancel').disabled = !!job?.cancelRequested;
  dialog.querySelector('.layers-exports').inert = busy;
  for (const name of ['move', 'brush', 'erase']) {
    $('layer-' + name).disabled = base || !mutable;
    setPressed(name, tool === name && !base);
  }
  $('layer-size').disabled = base || !mutable || tool === 'move';
  $('layer-copy').hidden =
    base || !!layer.image || !scene.layers.some((l) => l.visible && l.image && l.opacity > 0);
  $('layer-copy').disabled = !mutable || !(stage.getPaint() || layer.mask);
  $('layer-undo').disabled = base || !mutable || !stage.canUndo();
  $('layer-clear').disabled = base || !mutable || !(stage.getPaint() || layer.mask);
  const status = $('layer-status');
  let text = notice;
  if (job) {
    const view = progressView(job, progress.get(job.promptId), activity.online);
    text = t(view.label) + (view.percent === null ? '' : ' · ' + view.percent + '%');
  } else if (working) text = t('Подготовка…');
  else if (!text) {
    if (layer.locked) text = t('Слой заблокирован.');
    else if (!layer.visible) text = t('Слой скрыт.');
    else if (base)
      text = layer.image
        ? t('Добавьте слой и выделите область для нового объекта.')
        : t('Размер холста задаётся в параметрах кадра.');
    else if (tool === 'move') text = t('Перетащите слой на холсте.');
    else text = t('Закрасьте область слоя. Остальные слои останутся без изменений.');
  }
  status.textContent = text;
  status.dataset.error = String(!!notice && !busy);
}
