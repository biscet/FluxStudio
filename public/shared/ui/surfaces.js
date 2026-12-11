import { transition, fade, dismissDialog } from './appearance.js';

function toggleSection(details, expand) {
  const start = details.getBoundingClientRect().height;
  const summary = details.firstElementChild;
  const body = summary.nextElementSibling;
  details.open = true;
  details.dataset.expanding = String(expand);
  summary.setAttribute('aria-expanded', String(expand));
  body.inert = !expand;
  const collapsed = summary.offsetHeight + details.clientTop;
  const end = collapsed + (expand ? body.offsetHeight : 0);
  transition(details, [{ height: start + 'px' }, { height: end + 'px' }], 190, () => {
    details.open = expand;
    body.inert = false;
    delete details.dataset.expanding;
    summary.removeAttribute('aria-expanded');
  });
}

function toggleInfo(details, expand) {
  if (!expand && (!details.open || details.hasAttribute('data-leaving'))) return;
  const panel = details.querySelector('.image-meta');
  details.open = true;
  details.toggleAttribute('data-leaving', !expand);
  panel.inert = !expand;
  details.firstElementChild.setAttribute('aria-expanded', String(expand));
  fade(panel, expand, () => {
    details.open = expand;
    details.removeAttribute('data-leaving');
    panel.inert = false;
  });
}

function wireSurfaces() {
  const closeOtherInfo = (target) => {
    for (const info of document.querySelectorAll('.image-details[open]')) {
      if (!info.contains(target)) toggleInfo(info, false);
    }
  };
  document.addEventListener('pointerdown', (event) => closeOtherInfo(event.target), true);
  document.addEventListener('focusin', (event) => closeOtherInfo(event.target));
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const info = document.querySelector('.image-details[open]:not([data-leaving])');
    if (info) {
      event.preventDefault();
      toggleInfo(info, false);
      info.firstElementChild.focus({ preventScroll: true });
    }
  });
  document.addEventListener('click', (event) => {
    const summary = event.target.closest('summary');
    if (!summary) return;
    const details = summary.parentElement;
    if (details.matches('.settings-section')) {
      event.preventDefault();
      toggleSection(details, details.dataset.expanding === 'false' || !details.open);
    } else if (details.matches('.image-details')) {
      event.preventDefault();
      closeOtherInfo(details);
      toggleInfo(details, !details.open || details.hasAttribute('data-leaving'));
    }
  });
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('cancel', (event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      dismissDialog(dialog);
    });
  }
  document.addEventListener('submit', (event) => {
    if (event.target.method !== 'dialog') return;
    event.preventDefault();
    dismissDialog(event.target.closest('dialog'), event.submitter?.value);
  });
}
export { wireSurfaces };
