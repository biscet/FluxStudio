import { surface } from './canvas-assets.js';

// Keep stroke geometry in layer coordinates so undo still works after a move or resize.
// Replaying paths avoids storing a full RGBA snapshot for every stroke.
export function createBrush(initial, draft) {
  const paint = surface(initial);
  const ctx = paint.getContext('2d');
  ctx.drawImage(initial, 0, 0);
  const history = [];
  let baseline;
  let saved;

  function segment(context, stroke, index) {
    const point = stroke.points[index];
    context.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    context.beginPath();
    if (index === 0) {
      context.fillStyle = '#fff';
      context.arc(point.x, point.y, stroke.width / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      const last = stroke.points[index - 1];
      context.strokeStyle = '#fff';
      context.lineWidth = stroke.width;
      context.lineCap = 'round';
      context.moveTo(last.x, last.y);
      context.lineTo(point.x, point.y);
      context.stroke();
    }
  }

  function replay(context, stroke) {
    if (stroke.draft) {
      context.clearRect(0, 0, paint.width, paint.height);
      context.globalCompositeOperation = 'source-over';
      context.drawImage(stroke.draft, 0, 0);
      return;
    }
    if (stroke.clear) return context.clearRect(0, 0, paint.width, paint.height);
    for (let i = 0; i < stroke.points.length; i++) segment(context, stroke, i);
  }

  function push(stroke) {
    history.push(stroke);
    if (history.length > 32) {
      baseline = history.shift();
      replay(initial.getContext('2d'), baseline);
    }
    replay(ctx, stroke);
  }

  if (draft) push({ draft });

  return {
    paint,
    start(point, width, erase) {
      push({ points: [point], width, erase });
    },
    line(point) {
      const stroke = history.at(-1);
      const index = stroke.points.push(point) - 1;
      segment(ctx, stroke, index);
    },
    clear() {
      push({ clear: true });
    },
    undo() {
      if (!history.length) return;
      history.pop();
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, paint.width, paint.height);
      ctx.drawImage(initial, 0, 0);
      for (const stroke of history) replay(ctx, stroke);
    },
    canUndo: () => history.length > 0,
    dirty: () => (history.at(-1) || baseline) !== saved,
    markSaved() {
      saved = history.at(-1) || baseline;
    },
  };
}
