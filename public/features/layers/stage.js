import { loadDraft } from './selection.js';
import { drawMask, preparePreview } from './canvas.js';
import { createBrush } from './stage-brush.js';

function documentPoint(event, canvas) {
  const box = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left) * canvas.width) / box.width,
    y: ((event.clientY - box.top) * canvas.height) / box.height,
  };
}

// Undo the translation and centre-based scaling used by the layer compositor.
function localPoint(point, layer, scene) {
  const scale = layer.scale || 1;
  return {
    x: (point.x - (layer.x || 0) - scene.width / 2) / scale + scene.width / 2,
    y: (point.y - (layer.y || 0) - scene.height / 2) / scale + scene.height / 2,
  };
}

export function createLayerStage({ canvas, onTransform, onPaint, onError }) {
  const context = canvas.getContext('2d');
  const listeners = new AbortController();
  const { signal } = listeners;
  canvas.tabIndex = 0;
  let scene, layer, draw, brush, brushMask, drag, cursor, composite;
  let revision = 0;
  let frame = 0;
  let busy = false;
  let tool = 'brush';
  let size = 50;

  function editable() {
    return draw && !busy && layer && layer !== scene.layers[0] && layer.visible !== false && !layer.locked;
  }

  function redraw() {
    frame = 0;
    if (!draw) return;
    const movable = layer?.image || layer?.mask || brush?.dirty();
    const paint = tool !== 'move';
    const canEdit = editable() && (paint || movable);
    canvas.style.cursor = !canEdit ? 'default' : paint ? 'crosshair' : drag ? 'grabbing' : 'grab';
    if (!composite) {
      const highlightId = layer?.visible !== false && (paint || !layer?.image) ? layer?.id : null;
      const layers = scene.layers.map((item) =>
        item === layer && brush && (brush.dirty() || layer.mask) ? { ...item, mask: brush.paint } : item,
      );
      composite = draw({ ...scene, layers }, { highlightId });
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(composite, 0, 0);
    if (cursor && canEdit && paint) {
      const pixel = canvas.width / Math.max(1, canvas.clientWidth);
      context.beginPath();
      context.arc(cursor.x, cursor.y, size / 2, 0, Math.PI * 2);
      context.strokeStyle = '#000a';
      context.lineWidth = 3 * pixel;
      context.stroke();
      context.strokeStyle = '#fff';
      context.lineWidth = pixel;
      context.stroke();
    }
  }

  function schedule(changed = true) {
    if (changed) composite = null;
    if (!frame) frame = requestAnimationFrame(redraw);
  }

  function reset() {
    revision++;
    cancelAnimationFrame(frame);
    frame = 0;
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
    scene = layer = draw = brush = brushMask = drag = cursor = composite = null;
    context.clearRect(0, 0, canvas.width, canvas.height);
  }

  async function show(next, selectedId) {
    const selected = next.layers.find((item) => item.id === selectedId);
    if (
      scene?.id !== next.id ||
      layer?.id !== selectedId ||
      canvas.width !== next.width ||
      canvas.height !== next.height
    )
      reset();
    const request = ++revision;
    if (canvas.width !== next.width) canvas.width = next.width;
    if (canvas.height !== next.height) canvas.height = next.height;
    try {
      const nextDraw = await preparePreview(next);
      if (request !== revision) return;
      if (selected && selected !== next.layers[0] && (!brush || (!brush.dirty() && brushMask !== selected.mask))) {
        const [paint, draft] = await Promise.all([
          drawMask(next, { ...selected, x: 0, y: 0, scale: 1 }),
          loadDraft(next, selected),
        ]);
        if (request !== revision) return;
        brush = createBrush(paint, draft);
        brushMask = selected.mask;
      }
      scene = next;
      layer = selected;
      draw = nextDraw;
      composite = null;
      cancelAnimationFrame(frame);
      redraw();
    } catch (error) {
      if (request !== revision) return;
      draw = null;
      onError(error);
    }
  }

  function start(event) {
    if (!editable() || drag || !event.isPrimary || event.button !== 0) return;
    if (tool === 'move' && !layer.image && !layer.mask && !brush?.dirty()) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    const point = documentPoint(event, canvas);
    drag = {
      id: event.pointerId,
      start: point,
      x: layer.x || 0,
      y: layer.y || 0,
      move: tool === 'move',
    };
    if (!drag.move) brush.start(localPoint(point, layer, scene), size / (layer.scale || 1), tool === 'erase');
    cursor = point;
    schedule();
  }

  function move(event) {
    if (!editable() || !event.isPrimary) return;
    const point = documentPoint(event, canvas);
    cursor = point;
    if (!drag) return schedule(false);
    if (drag.id !== event.pointerId) return;
    if (drag.move) {
      layer.x = Math.round(drag.x + point.x - drag.start.x);
      layer.y = Math.round(drag.y + point.y - drag.start.y);
    } else {
      brush.line(localPoint(point, layer, scene));
    }
    schedule();
  }

  function finish(event) {
    if (!drag || (event && drag.id !== event.pointerId)) return;
    const { move, x, y } = drag;
    drag = null;
    cursor = null;
    schedule();
    if (!move) onPaint();
    else if (x !== layer.x || y !== layer.y) onTransform();
  }

  function nudge(event) {
    if (!editable() || drag || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!layer.image && !layer.mask && !brush?.dirty()) return;
    const step = event.shiftKey ? 10 : 1;
    if (event.key === 'ArrowLeft') layer.x = (layer.x || 0) - step;
    else if (event.key === 'ArrowRight') layer.x = (layer.x || 0) + step;
    else if (event.key === 'ArrowUp') layer.y = (layer.y || 0) - step;
    else if (event.key === 'ArrowDown') layer.y = (layer.y || 0) + step;
    else return;
    event.preventDefault();
    schedule();
    onTransform();
  }

  canvas.addEventListener('keydown', nudge, { signal });
  canvas.addEventListener('pointerdown', start, { signal });
  canvas.addEventListener('pointermove', move, { signal });
  canvas.addEventListener(
    'pointerleave',
    () => {
      cursor = null;
      schedule(false);
    },
    { signal },
  );
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, finish, { signal });

  return {
    show,
    reset,
    setTool(next) {
      finish();
      tool = next;
      schedule();
    },
    setSize(next) {
      size = Math.max(1, Number(next) || 1);
      schedule(false);
    },
    setBusy(next) {
      if (busy === next) return;
      if (next) finish();
      busy = next;
      schedule(false);
    },
    undo() {
      if (!editable() || drag || !brush?.canUndo()) return;
      brush.undo();
      schedule();
      onPaint();
    },
    clear() {
      if (!editable() || drag || !brush) return;
      brush.clear();
      schedule();
      onPaint();
    },
    getPaint: () => (brush?.dirty() ? brush.paint : null),
    canUndo: () => Boolean(brush?.canUndo()),
    markSaved() {
      brush?.markSaved();
      brushMask = layer?.mask;
      schedule();
    },
    destroy() {
      listeners.abort();
      reset();
      canvas.style.removeProperty('cursor');
    },
  };
}
