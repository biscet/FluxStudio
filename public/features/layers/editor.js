import { selectionFocus } from './focus.js';
import { toggleCutout } from './cutout.js';
import { current, deletingChats, pending, save, saveSoon } from '../../entities/chat/store.js';
import { activity } from '../../entities/generation/connection.js';
import { availableModels } from '../../entities/generation/catalog.js';
import { showControls } from './controls.js';
import { t } from '../../shared/i18n/index.js';
import { $ } from '../../shared/ui/dom.js';
import { uid } from '../../shared/lib/uid.js';
import { toast } from '../../shared/ui/toast.js';
import { createLayerStage } from './stage.js';
import { savedSelection, storeDraft, copySelection } from './selection.js';
import { prepareLayerInput } from './canvas.js';
import { paintRows, showSelection, showSeedLock, exportScene } from './panel.js';
import { sceneForMessage, activateScene, makeLayer, swapVersion } from './scene.js';
import { importPhoto, bindPhotoInput } from './import-photo.js';

export function setupLayers({ createJob, cancelMessage, syncPicker }) {
  const dialog = $('layers-dialog'),
    canvas = $('layer-canvas');
  let chat, scene, layer, working, watched, notice, timer;
  let tool = 'move';
  const stage = createLayerStage({
    canvas,
    onPaint: () => {
      notice = '';
      if (!stage.getPaint()) storeDraft(scene, layer, null);
      controls();
    },
    onTransform: () => {
      saveSoon();
      paintRows(scene, rowAction);
    },
    onError: fail,
  });
  stage.setSize($('layer-size').value);
  function fail(error) {
    notice = t(error.message);
    controls();
  }
  function controls() {
    if (chat) showControls({ dialog, scene, layer, job: pending(chat), working, notice, stage, tool });
  }
  function useTool(next) {
    tool = next;
    stage.setTool(tool);
    controls();
  }
  async function select(item, reset = true) {
    if (reset) stage.reset();
    layer = item;
    scene.selected = item.id;
    showSelection(scene, item, syncPicker);
    paintRows(scene, rowAction);
    if (reset) useTool(item === scene.layers[0] || item.image ? 'move' : 'brush');
    controls();
    await stage.show(scene, item.id);
    controls();
  }
  async function commitPaint() {
    const paint = stage.getPaint();
    if (!paint) return;
    const owner = layer;
    const selection = await savedSelection(paint, owner);
    if (owner !== layer || chat !== current() || scene !== chat.layerScene)
      throw Error(t('Документ изменён в другой вкладке.'));
    storeDraft(scene, owner, null);
    Object.assign(owner, selection, { generationMask: null });
    stage.markSaved();
    save();
  }
  async function run(action, flush = true) {
    if (working || pending(chat) || !dialog.open) return;
    notice = '';
    working = true;
    controls();
    try {
      if (flush) await commitPaint();
      if (chat !== current() || scene !== chat.layerScene) throw Error(t('Документ изменён в другой вкладке.'));
      await action();
      save();
    } catch (error) {
      fail(error);
    } finally {
      working = false;
      controls();
    }
  }
  function rowAction(id, command) {
    run(async () => {
      const item = scene.layers.find((l) => l.id === id);
      if (command !== 'select') item[command] = !item[command];
      const next = command === 'select' ? item : layer;
      await select(next, next !== layer);
    });
  }
  function insert(item) {
    scene.layers.push(item);
    return select(item);
  }
  function reorder(step) {
    run(async () => {
      const list = scene.layers,
        index = list.indexOf(layer);
      const other = list[index + step];
      if (index + step < 1 || !other || other.locked || layer.locked) return;
      list[index] = other;
      list[index + step] = layer;
      await select(layer, false);
    });
  }
  function open(from) {
    const active = current();
    if (!active || activity.uploading || deletingChats.has(active.id))
      return toast(t('Дождитесь завершения операции.'));
    if (pending(active) && !pending(active).layerJob) return toast(t('В этом чате уже идёт генерация.'));
    if (active.settings.model !== 'noct' && !from && !active.layerScene)
      return toast(t('Для слоёв выберите Noct.'));
    chat = active;
    notice = '';
    const live = pending(chat);
    scene = sceneForMessage(chat, live ? null : from);
    activateScene(chat, scene);
    save();
    dialog.showModal();
    watched = live;
    select(scene.layers.find((l) => l.id === scene.selected) || scene.layers[0]);
    timer = setInterval(update, 650);
  }
  function update() {
    $('layers-open').hidden = current()?.settings.model !== 'noct' && !current()?.layerScene;
    if (!dialog.open || !chat) return;
    if (chat !== current()) {
      dialog.close();
      return;
    }
    const job = pending(chat);
    if (watched && !job) {
      notice = watched.status === 'error' ? t(watched.error) : '';
    }
    watched = job;
    if (scene !== chat.layerScene) {
      scene = chat.layerScene;
      if (!scene) return dialog.close();
      select(scene.layers.find((l) => l.id === scene.selected) || scene.layers[0]);
    }
    controls();
  }
  async function generate() {
    if (!activity.online) return fail(Error('Включите генератор в панели сервера.'));
    if (availableModels && !availableModels.includes('noct')) return fail(Error('Для слоёв выберите Noct.'));
    if (!$('layer-seed').validity.valid || (layer.fixed && layer.seed == null))
      return fail(Error('Укажите seed от 0 до 2147483647.'));
    await run(async () => {
      if (layer !== scene.layers[0] && (!layer.mask || layer.emptyMask)) throw Error(t('Закрасьте область слоя.'));
      const job = { scene: structuredClone(scene), targetId: layer.id };
      const refs = await prepareLayerInput(job.scene, job.targetId);
      job.focus = await selectionFocus(job.scene, refs?.[0]?.editMask);
      if (chat !== current() || scene !== chat.layerScene) throw Error(t('Документ изменён в другой вкладке.'));
      const config = {
        ...(chat.settings.model === 'noct' ? chat.settings : {}),
        model: 'noct',
        count: 1,
        seed: layer.seed ?? 0,
        randomSeed: !layer.fixed,
        aspect: 'auto',
        strength: 100,
        transparent: false,
      };
      await createJob(chat, layer.prompt.trim(), config, refs, false, job);
    });
  }
  function close() {
    if (working) return;
    if (pending(chat) || !stage.getPaint()) {
      save();
      dialog.close();
      return;
    }
    run(async () => {
      try {
        await commitPaint();
      } catch (error) {
        if (scene !== chat.layerScene || !storeDraft(scene, layer, stage.getPaint())) throw error;
        toast(t('Маска сохранена только в этой вкладке. Откройте слои после подключения.'));
      }
      dialog.close();
    }, false);
  }
  window.addEventListener('pagehide', () => {
    if (dialog.open && layer && stage.getPaint()) storeDraft(scene, layer, stage.getPaint());
  });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    stage.reset();
    watched = chat = scene = layer = null;
  });
  $('layers-open').onclick = () => open();
  const on = (id, fn) => {
    $('layer-' + id).onclick = fn;
  };
  on('close', close);
  on('cancel', () => {
    if (pending(chat)?.layerJob) cancelMessage(pending(chat));
  });
  on('generate', generate);
  on('add', () => run(() => insert(makeLayer(t('Слой {0}', scene.layers.length)))));
  on('duplicate', () =>
    run(() => insert({ ...structuredClone(layer), name: layer.name + ' · 2', id: uid(), locked: false })),
  );
  on('up', () => reorder(1));
  on('down', () => reorder(-1));
  on('delete', () =>
    run(() => {
      const list = scene.layers,
        index = list.indexOf(layer);
      if (index <= 0 || layer.locked) return;
      storeDraft(scene, layer, null);
      list.splice(index, 1);
      return select(list[index - 1]);
    }, false),
  );
  for (const [name, apply] of [
    ['copy', copySelection],
    ['cutout', toggleCutout],
  ])
    on(name, () =>
      run(async () => {
        const target = layer;
        const result = await apply(scene, target);
        if (target !== layer || scene !== chat.layerScene) throw Error(t('Документ изменён в другой вкладке.'));
        Object.assign(layer, result, { emptyMask: false });
        await select(layer);
      }),
    );
  on('previous', () =>
    run(() => {
      swapVersion(layer);
      return select(layer);
    }),
  );
  on('reset', () => {
    Object.assign(layer, { x: 0, y: 0, scale: 1 });
    select(layer, false);
    save();
  });
  for (const name of ['brush', 'erase', 'move']) on(name, () => useTool(name));
  on('undo', () => stage.undo());
  on('clear', () => stage.clear());
  $('layer-size').oninput = (e) => {
    stage.setSize(e.target.value);
    $('layer-radius').textContent = e.target.value + ' px';
  };
  on('fix', () => {
    layer.fixed = !layer.fixed;
    showSelection(scene, layer, syncPicker);
    controls();
    save();
  });
  for (const key of ['prompt', 'name', 'seed']) {
    $('layer-' + key).oninput = (e) => {
      notice = '';
      if (key === 'seed') {
        layer.seed = e.target.value === '' ? null : e.target.valueAsNumber;
        layer.fixed = layer.seed != null;
        showSeedLock(layer);
      } else layer[key] = e.target.value;
      if (key === 'name') {
        const title = dialog.querySelector('.layer-row[aria-current=true] .layer-select');
        title.title = layer.name;
        title.lastChild.textContent = layer.name || t('Слой');
      }
      controls();
      saveSoon();
    };
  }
  for (const key of ['scale', 'opacity', 'blend']) {
    $('layer-' + key)[key === 'blend' ? 'onchange' : 'oninput'] = (e) => {
      layer[key] = key === 'blend' ? e.target.value : Number(e.target.value) / 100;
      if (key === 'blend') syncPicker('layer-blend');
      else $('layer-' + key + '-value').textContent = e.target.value + '%';
      stage.show(scene, layer.id);
      saveSoon();
    };
  }
  for (const key of ['scale', 'opacity']) $('layer-' + key).onchange = () => paintRows(scene, rowAction);
  function addPhoto(file) {
    if (!file) return;
    run(async () => {
      const base = scene.layers[0];
      const first = scene.layers.length === 1 && !base.image;
      const doc = scene;
      const data = await importPhoto(file, doc, first);
      if (chat !== current() || doc !== chat.layerScene) throw Error(t('Документ изменён в другой вкладке.'));
      if (first) {
        scene.width = data.image.width;
        scene.height = data.image.height;
        Object.assign(base, data);
        await select(base);
      } else await insert({ ...makeLayer(file.name.replace(/\.[^.]+$/, '').slice(0, 60)), ...data });
    });
  }
  bindPhotoInput(dialog, addPhoto);
  for (const [id, kind] of [
    ['layer-png', 'layer'],
    ['scene-png', 'scene'],
    ['layer-psd', 'psd'],
  ]) {
    $(id).onclick = () => run(() => exportScene(scene, layer, kind));
  }
  return { open, update };
}
