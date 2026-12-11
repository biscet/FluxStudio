import { activeMask, maskSession } from './session.js';
import { $ } from '../../shared/ui/dom.js';
import { hasSelection } from './draft.js';

function drawMaskPreview() {
  const draft = activeMask();
  if (!draft) return;
  const { source, paint } = draft,
    { overlay } = maskSession,
    canvas = $('mask-canvas');
  const tint = overlay.getContext('2d');
  tint.clearRect(0, 0, overlay.width, overlay.height);
  tint.globalCompositeOperation = 'source-over';
  tint.drawImage(paint, 0, 0);
  tint.globalCompositeOperation = 'source-in';
  tint.fillStyle = '#32bddd';
  tint.fillRect(0, 0, overlay.width, overlay.height);
  tint.globalCompositeOperation = 'source-over';
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  context.globalAlpha = 0.5;
  context.drawImage(overlay, 0, 0);
  context.globalAlpha = 1;
  $('mask-undo').disabled = !draft.undo.length || maskSession.saving;
}

function updateMaskTab() {
  const draft = activeMask();
  if (draft) $('mask-photos').children[maskSession.index].classList.toggle('has-mask', hasSelection(draft.paint));
}
function maskSnapshot() {
  const draft = activeMask(),
    { paint, undo } = draft;
  draft.dirty = true;
  delete draft.uploaded;
  undo.push(paint.getContext('2d').getImageData(0, 0, paint.width, paint.height));
  if (undo.length > 12) undo.shift();
}

function maskPoint(event) {
  const canvas = $('mask-canvas'),
    box = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left) * canvas.width) / box.width,
    y: ((event.clientY - box.top) * canvas.height) / box.height,
  };
}
function paintMask(event) {
  if (!maskSession || maskSession.pointer !== event.pointerId) return;
  const point = maskPoint(event),
    last = maskSession.last || point;
  const context = activeMask().paint.getContext('2d');
  context.globalCompositeOperation = maskSession.eraser ? 'destination-out' : 'source-over';
  context.lineWidth = Number($('mask-brush').value);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = '#fff';
  context.fillStyle = '#fff';
  context.beginPath();
  context.moveTo(last.x, last.y);
  context.lineTo(point.x, point.y);
  context.stroke();
  context.beginPath();
  context.arc(point.x, point.y, context.lineWidth / 2, 0, Math.PI * 2);
  context.fill();
  maskSession.last = point;
  drawMaskPreview();
}
$('mask-canvas').addEventListener('pointerdown', (event) => {
  if (!activeMask() || maskSession.saving || maskSession.pointer !== null || event.button > 0) return;
  event.preventDefault();
  maskSnapshot();
  maskSession.pointer = event.pointerId;
  maskSession.last = null;
  $('mask-canvas').setPointerCapture(event.pointerId);
  paintMask(event);
});
$('mask-canvas').addEventListener('pointermove', paintMask);
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
  $('mask-canvas').addEventListener(name, (event) => {
    if (maskSession?.pointer === event.pointerId) {
      maskSession.pointer = null;
      maskSession.last = null;
      updateMaskTab();
    }
  });
$('mask-eraser').addEventListener('click', () => {
  if (!maskSession || maskSession.saving) return;
  maskSession.eraser = !maskSession.eraser;
  $('mask-eraser').setAttribute('aria-pressed', String(maskSession.eraser));
});
$('mask-clear').addEventListener('click', () => {
  if (!activeMask() || maskSession.saving) return;
  maskSnapshot();
  const { paint } = activeMask();
  paint.getContext('2d').clearRect(0, 0, paint.width, paint.height);
  drawMaskPreview();
  updateMaskTab();
});
$('mask-undo').addEventListener('click', () => {
  const draft = activeMask();
  if (!draft || maskSession.saving) return;
  const frame = draft.undo.pop();
  if (!frame) return;
  draft.dirty = true;
  delete draft.uploaded;
  draft.paint.getContext('2d').putImageData(frame, 0, 0);
  drawMaskPreview();
  updateMaskTab();
});
export { drawMaskPreview, updateMaskTab };
