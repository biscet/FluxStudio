const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const transitions = new WeakMap();
const ease = 'cubic-bezier(.2,.72,.24,1)';

function applyAppearance(theme, reduceMotion) {
  const root = document.documentElement;
  root.dataset.theme = theme === 'light' ? 'light' : 'dark';
  root.toggleAttribute('data-reduced-motion', reduceMotion);
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root)
    .getPropertyValue('--bg')
    .trim();
}

// This module also runs in the head so the startup screen uses the saved appearance.
try {
  applyAppearance(
    localStorage.getItem('flux-studio-pref-theme'),
    localStorage.getItem('flux-studio-pref-reduceMotion') === 'true',
  );
} catch {
  /* The stylesheet supplies the default appearance. */
}

function transition(node, frames, duration, finish) {
  transitions.get(node)?.cancel();
  if (reduced.matches || document.documentElement.hasAttribute('data-reduced-motion') || !node.animate) {
    transitions.delete(node);
    finish?.();
    return;
  }
  const motion = node.animate(frames, { duration, easing: ease, fill: 'both' });
  transitions.set(node, motion);
  motion.onfinish = () => {
    if (transitions.get(node) !== motion) return;
    transitions.delete(node);
    finish?.();
    motion.cancel();
  };
}

function fade(node, entering, finish) {
  const prior = transitions.has(node);
  const from = prior || !entering ? Number(getComputedStyle(node).opacity) : 0;
  transition(node, [{ opacity: from }, { opacity: entering ? 1 : 0 }], entering ? 155 : 110, finish);
}

function dismissDialog(dialog, value = '') {
  if (!dialog.open || dialog.dataset.leaving) return;
  dialog.dataset.leaving = 'true';
  fade(dialog, false, () => {
    delete dialog.dataset.leaving;
    dialog.close(value);
  });
}

export { applyAppearance, transition, fade, dismissDialog };
