import { $, setText } from './dom.js';
import { fade } from './appearance.js';

let toastTimer;
function toast(message) {
  const node = $('toast');
  setText(node, message);
  node.hidden = false;
  node.showPopover?.();
  fade(node, true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () =>
      fade(node, false, () => {
        node.hidePopover?.();
        node.hidden = true;
      }),
    4200,
  );
}
export { toast };
