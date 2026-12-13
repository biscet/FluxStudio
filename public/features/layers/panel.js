import { $, el, button, iconButton } from '../../shared/ui/dom.js';
import { icon } from '../../shared/ui/icons.js';
import { t } from '../../shared/i18n/index.js';
import { renderScene } from './canvas.js';

function thumb(thumb, scene, layer) {
  const ratio = Math.min(96 / scene.width, 72 / scene.height);
  thumb.width = Math.round(scene.width * ratio);
  thumb.height = Math.round(scene.height * ratio);
  if (!layer.image && !layer.mask) return;
  const small = {
    width: thumb.width,
    height: thumb.height,
    layers: [{ ...layer, x: layer.x * ratio, y: layer.y * ratio }],
  };
  renderScene(small, { onlyId: layer.id, highlightId: layer.image ? null : layer.id })
    .then((image) => thumb.getContext('2d').drawImage(image, 0, 0))
    .catch(() => thumb.classList.add('unavailable'));
}

export function paintRows(scene, change) {
  const list = $('layer-rows');
  const items = [...scene.layers].reverse().map((layer) => {
    const row = el('div', 'layer-row');
    row.setAttribute('aria-current', String(layer.id === scene.selected));
    const see = iconButton(
      layer.visible ? t('Скрыть слой') : t('Показать слой'),
      layer.visible ? 'eye' : 'hidden',
      () => change(layer.id, 'visible'),
    );
    const lock = iconButton(
      layer.locked ? t('Разблокировать слой') : t('Заблокировать слой'),
      layer.locked ? 'lock' : 'unlock',
      () => change(layer.id, 'locked'),
    );
    lock.setAttribute('aria-pressed', String(layer.locked));
    const select = button('', null, () => change(layer.id, 'select'), 'layer-select');
    const photo = el('canvas', 'layer-thumb');
    thumb(photo, scene, layer);
    select.append(photo, el('span', '', layer.name || t('Слой')));
    select.title = layer.name;
    row.append(see, select, lock);
    return row;
  });
  list.replaceChildren(...items);
  // Reveal the selected row even when the phone's horizontal strip is scrolled.
  const selected = list.querySelector('[aria-current=true]');
  if (!selected) return;
  const box = list.getBoundingClientRect(),
    row = selected.getBoundingClientRect();
  if (row.left < box.left) list.scrollLeft += row.left - box.left;
  else if (row.right > box.right) list.scrollLeft += row.right - box.right;
  if (row.top < box.top) list.scrollTop += row.top - box.top;
  else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
}

export function setPressed(id, pressed) {
  $('layer-' + id).setAttribute('aria-pressed', String(pressed));
}

export function showSeedLock(layer) {
  setPressed('fix', layer.fixed);
  $('layer-fix').innerHTML = icon(layer.fixed ? 'lock' : 'unlock');
}

export function showSelection(scene, layer, syncPicker) {
  const index = scene.layers.indexOf(layer);
  const base = index === 0;
  const blocked = layer.locked;
  const hasImages = scene.layers.some((l) => l.image);
  $('layers-size').textContent = scene.width + ' × ' + scene.height;
  $('layer-canvas').style.setProperty('--ratio', String(scene.width / scene.height));
  $('layer-canvas').classList.toggle('checker', hasImages);
  $('layer-empty').hidden = hasImages || !base;
  $('layer-name').value = layer.name;
  $('layer-blend').value = layer.blend;
  $('layer-blend').disabled = blocked;
  syncPicker('layer-blend');
  for (const ctl of ['name', 'opacity', 'prompt', 'seed', 'fix', 'previous']) $('layer-' + ctl).disabled = blocked;
  for (const ctl of ['delete', 'reset', 'scale']) $('layer-' + ctl).disabled = blocked || base;
  $('layer-down').disabled = blocked || index < 2 || scene.layers[index - 1].locked;
  $('layer-up').disabled = blocked || base || index === scene.layers.length - 1 || scene.layers[index + 1].locked;
  $('layer-duplicate').disabled = base || (!layer.image && !layer.mask);
  const cutout = $('layer-cutout');
  cutout.hidden = base || blocked || !layer.sourceContext || !layer.image || !layer.mask;
  cutout.textContent = layer.generationMask ? t('Вернуть маску') : t('Отделить объект');
  $('layer-previous').hidden = !layer.previous;
  $('layer-prompt').value = layer.prompt;
  $('layer-prompt').placeholder = base ? t('Опишите фон и освещение…') : t('Что нарисовать в выделенной области?');
  $('layer-prompt-label').textContent = base ? t('Описание фона') : t('Описание слоя');
  $('layer-seed').value = layer.seed ?? '';
  showSeedLock(layer);
  for (const key of ['opacity', 'scale']) {
    const n = Math.round(layer[key] * 100);
    $('layer-' + key).value = n;
    $('layer-' + key + '-value').textContent = n + '%';
  }
  $('layer-generate').textContent = layer.image
    ? base
      ? t('Перегенерировать фон')
      : t('Перегенерировать слой')
    : base
      ? t('Создать фон')
      : t('Создать слой');
  $('layer-png').disabled = !layer.image;
  $('scene-png').disabled = !scene.layers.some((l) => l.image && l.visible);
  $('layer-psd').disabled = !hasImages;
}

export async function exportScene(scene, layer, kind) {
  const psd = kind === 'psd';
  let blob;
  if (psd) {
    const { scenePsd } = await import('./psd.js');
    blob = await scenePsd(scene);
  } else {
    const image = await renderScene(scene, kind === 'layer' ? { onlyId: layer.id } : {});
    blob = await new Promise((resolve) => image.toBlob(resolve, 'image/png'));
  }
  if (!blob) throw Error(t('Не удалось сохранить файл.'));
  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url;
  a.download = kind === 'layer' ? (layer.name || 'Layer') + '.png' : 'FluxStudio.' + (psd ? 'psd' : 'png');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
