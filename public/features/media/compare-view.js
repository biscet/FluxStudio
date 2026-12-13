import { $ } from '../../shared/ui/dom.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const maxZoom = 4;

export function attachCompareView() {
  const stage = $('compare-stage');
  const plane = $('compare-plane');
  const divider = $('compare-divider');
  const zoomIn = $('compare-zoom-in');
  const zoomOut = $('compare-zoom-out');
  const reset = $('compare-reset');
  const before = stage.querySelector('.compare-before');
  const after = stage.querySelector('.compare-after');
  const listeners = new AbortController();
  const { signal } = listeners;
  let split = 50;
  let scale = 1;
  let x = 0;
  let y = 0;
  let drag;

  function draw() {
    const width = stage.clientWidth;
    const limit = 50 * (scale - 1);
    x = clamp(x, -limit, limit);
    y = clamp(y, -limit, limit);
    split = clamp(Math.round(split), 0, 100);
    before.hidden = (width * split) / 100 < 78;
    after.hidden = (width * (100 - split)) / 100 < 78;
    stage.style.setProperty('--split', split + '%');
    divider.setAttribute('aria-valuenow', String(split));
    // The handle stays in viewport coordinates. Map its edge back into the transformed photo.
    plane.style.setProperty('--cut', 50 + (split - 50 - x) / scale + '%');
    plane.style.transform = `translate(${x}%, ${y}%) scale(${scale})`;
    stage.classList.toggle('zoomed', scale > 1);
    zoomIn.disabled = scale === maxZoom;
    zoomOut.disabled = scale === 1;
    reset.textContent = scale * 100 + '%';
  }

  function zoom(next) {
    x *= next / scale;
    y *= next / scale;
    scale = next;
    draw();
  }
  zoomIn.addEventListener('click', () => zoom(scale + 0.5), { signal });
  zoomOut.addEventListener('click', () => zoom(scale - 0.5), { signal });
  reset.addEventListener('click', () => zoom(1), { signal });

  function keyboard(event) {
    const { key, shiftKey } = event;
    if (shiftKey && key.startsWith('Arrow')) {
      if (key === 'ArrowLeft') x -= 5;
      if (key === 'ArrowRight') x += 5;
      if (key === 'ArrowUp') y -= 5;
      if (key === 'ArrowDown') y += 5;
    } else if (key === 'ArrowLeft' || key === 'ArrowDown') split--;
    else if (key === 'ArrowRight' || key === 'ArrowUp') split++;
    else if (key === 'Home') split = 0;
    else if (key === 'End') split = 100;
    else return;
    event.preventDefault();
    draw();
  }

  function move(event) {
    if (drag?.id !== event.pointerId) return;
    const { left, width, height } = drag.rect;
    if (drag.pan) {
      x = drag.x + (100 * (event.clientX - drag.startX)) / width;
      y = drag.y + (100 * (event.clientY - drag.startY)) / height;
    } else {
      split = (100 * (event.clientX - left)) / width;
    }
    draw();
  }

  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    drag = {
      id: event.pointerId,
      rect: stage.getBoundingClientRect(),
      pan: scale > 1 && !divider.contains(event.target),
      startX: event.clientX,
      startY: event.clientY,
      x,
      y,
    };
    if (!drag.pan) move(event);
  }
  function stop(event) {
    if (drag?.id === event.pointerId) drag = null;
  }
  divider.addEventListener('keydown', keyboard, { signal });
  stage.addEventListener('pointerdown', start, { signal });
  stage.addEventListener('pointermove', move, { signal });
  stage.addEventListener('lostpointercapture', stop, { signal });
  const result = $('full-image');
  stage.style.setProperty('--photo-ratio', String(result.naturalWidth / result.naturalHeight));
  stage.classList.add('comparing');
  divider.hidden = $('compare-zoom').hidden = $('compare-source').hidden = false;
  const resize = new ResizeObserver(draw);
  resize.observe(stage);
  draw();

  return () => {
    listeners.abort();
    resize.disconnect();
    stage.classList.remove('comparing', 'zoomed');
    plane.style.removeProperty('transform');
    divider.hidden = $('compare-zoom').hidden = $('compare-source').hidden = true;
  };
}
