import { replacementMask } from './vision.js';
import { toggleCutout } from './cutout.js';
import { uid } from '../../shared/lib/uid.js';
import { t } from '../../shared/i18n/index.js';
import { dimensions } from '../../entities/generation/settings.js';
import { mainPhoto } from '../../entities/media/reference.js';
import { resolveReference } from '../../entities/chat/conversation.js';
import { renderScene, uploadCanvas } from './canvas.js';

export function makeLayer(name, image = null, prompt = '') {
  return {
    id: uid(),
    name,
    image,
    prompt,
    mask: null,
    seed: null,
    fixed: false,
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'source-over',
    x: 0,
    y: 0,
    scale: 1,
  };
}

function fileOf(image) {
  if (!image) return null;
  const { filename, subfolder, type, width, height } = image;
  return { filename, subfolder, type, width, height };
}

function startScene(chat, from) {
  const image = from?.image || mainPhoto(resolveReference(chat));
  const size = dimensions({ ...chat.settings, aspect: image ? 'auto' : chat.settings.aspect }, image);
  const source =
    from ||
    chat.messages.find(
      (m) => image && m.image?.filename === image.filename && m.image.subfolder === image.subfolder,
    );
  const base = makeLayer(t('Фон'), fileOf(image), source?.text || (!image ? chat.draft : ''));
  base.seed = source?.seed ?? null;
  if (source?.text) base.generatedPrompt = source.text;
  if (
    source &&
    [source.width, source.height].every((n) => Number.isInteger(n) && n >= 256 && n <= 2048 && n % 32 === 0)
  ) {
    size.width = source.width;
    size.height = source.height;
  }
  const scene = { ...size, id: uid(), origin: source?.id, layers: [base], selected: base.id };
  if (image?.editMask) {
    const next = makeLayer(t('Слой {0}', 1), null, chat.draft);
    next.mask = image.editMask;
    scene.layers.push(next);
    scene.selected = next.id;
  }
  return scene;
}

// Opening an older result branches from its snapshot. The latest result reopens
// the editable document, including edits made since the last generation.
export function sceneForMessage(chat, from) {
  if (!from) return chat.layerScene || startScene(chat);
  const documents = [chat.layerScene, ...Object.values(chat.layerDocuments || {})].filter(Boolean);
  const branch = documents.find((doc) => doc.origin === from.id);
  if (branch) return branch;
  if (!from.layerJob) return startScene(chat, from);
  const { scene } = from.layerJob;
  const last = chat.messages.findLast((m) => m.layerJob?.scene.id === scene.id && m.status === 'done');
  if (last?.id === from.id) return documents.find((doc) => doc.id === scene.id) || structuredClone(scene);
  return { ...structuredClone(scene), id: uid(), origin: from.id };
}

export function forkLayerJob(message) {
  if (!message.layerJob) return null;
  const job = structuredClone(message.layerJob);
  job.scene.id = uid();
  delete job.scene.origin;
  return job;
}

// Store only server file descriptors in chat history. Each result owns its own immutable snapshot.
export function activateScene(chat, scene) {
  if (chat.layerScene && chat.layerScene.id !== scene.id) {
    chat.layerDocuments ??= {};
    chat.layerDocuments[chat.layerScene.id] = chat.layerScene;
  }
  if (chat.layerDocuments) delete chat.layerDocuments[scene.id];
  chat.layerScene = scene;
}

function version({ image, mask, emptyMask, seed, x, y, scale, generatedPrompt, sourceContext, generationMask }) {
  // JSON drops undefined properties. Save explicit defaults so a swap after
  // reloading cannot inherit the other version's cutout or prompt.
  return {
    image,
    mask,
    emptyMask: !!emptyMask,
    seed,
    x,
    y,
    scale,
    generatedPrompt: generatedPrompt ?? null,
    sourceContext: sourceContext ?? null,
    generationMask: generationMask ?? null,
  };
}

export async function finishLayer(message, file) {
  const { scene, targetId, focus } = structuredClone(message.layerJob);
  const target = scene.layers.find((l) => l.id === targetId);
  const raw = { ...file, width: scene.width, height: scene.height };
  if (target.image?.opaque) raw.opaque = true;
  if (target.image) target.previous = version(target);
  const input = mainPhoto(message.reference);
  // The model returned a full canvas. The mask used for sampling already includes the transform.
  Object.assign(target, {
    image: raw,
    seed: message.seed,
    prompt: message.text,
    generatedPrompt: message.text,
    mask: input?.editMask || null,
    sourceContext: input?.editMask ? fileOf(input) : null,
    generationMask: null,
    emptyMask: false,
    x: 0,
    y: 0,
    scale: 1,
  });
  if (input?.editMask && target.previous?.generationMask) {
    // Preserve isolation across regenerations. A failed refinement must not discard the new image.
    try {
      const cutout = await replacementMask(target).catch(() => null);
      Object.assign(target, cutout || (await toggleCutout(scene, target)));
    } catch {
      // The sampling mask remains editable with the brush.
    }
  }
  scene.selected = targetId;
  const plain = scene.layers.length === 1 && target.opacity === 1 && target.visible;
  const image = plain ? raw : await uploadCanvas(await renderScene(scene));
  return { status: 'done', image, images: [raw], layerJob: { scene, targetId, focus } };
}

export function swapVersion(layer) {
  const latest = version(layer);
  Object.assign(layer, version(layer.previous));
  layer.prompt = layer.generatedPrompt ?? layer.prompt;
  layer.previous = latest;
}
