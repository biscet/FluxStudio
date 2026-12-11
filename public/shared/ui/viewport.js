import { $ } from './dom.js';

function scrollBottom(force = false) {
  const node = $('messages');
  if (force || node.scrollHeight - node.scrollTop - node.clientHeight < 180)
    requestAnimationFrame(() => {
      node.scrollTop = node.scrollHeight;
    });
}

function autoHeight() {
  const area = $('prompt');
  area.style.height = 'auto';
  area.style.height =
    Math.min(
      area.scrollHeight,
      matchMedia('(max-width:700px), (max-width:1000px) and (max-height:500px)').matches ? 115 : 160,
    ) + 'px';
}

function viewport() {
  if (!window.visualViewport || window.visualViewport.scale === 1)
    document.documentElement.style.setProperty(
      '--app-height',
      `${window.visualViewport?.height || window.innerHeight}px`,
    );
}
const stageObserver = new ResizeObserver(() => {
  $('messages').style.setProperty(
    '--image-height',
    `${Math.max(100, $('messages').clientHeight - (matchMedia('(max-width:700px)').matches ? 285 : 250))}px`,
  );
});
stageObserver.observe($('messages'));
window.visualViewport?.addEventListener('resize', viewport);
window.addEventListener('resize', viewport);
viewport();
export { autoHeight, scrollBottom };
