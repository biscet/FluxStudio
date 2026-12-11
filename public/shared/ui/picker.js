import { fade } from './appearance.js';
import { t } from '../i18n/index.js';

// The select stores the form value. The same listbox is used on touch and desktop.
function setupPickers(root = document) {
  const controls = new Map();
  let active;
  let search = '';
  let lastKey = 0;

  function close() {
    if (!active) return;
    const { button, list } = active;
    list.inert = true;
    fade(list, false, () => {
      if (list.hidePopover && list.matches(':popover-open')) list.hidePopover();
      list.hidden = true;
    });
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-activedescendant');
    active = null;
    search = '';
  }

  function position() {
    if (!active) return;
    const { button, list, select } = active;
    const rect = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const leftEdge = (viewport?.offsetLeft || 0) + 10;
    const topEdge = (viewport?.offsetTop || 0) + 10;
    const rightEdge = leftEdge + (viewport?.width || innerWidth) - 20;
    const bottomEdge = topEdge + (viewport?.height || innerHeight) - 20;
    const width = Math.min(rightEdge - leftEdge, Math.max(rect.width, select.dataset.menuWidth || 120));
    list.style.width = width + 'px';
    const below = bottomEdge - rect.bottom - 5;
    const above = rect.top - topEdge - 5;
    const up = below < list.scrollHeight && above > below;
    list.style.maxHeight = Math.max(40, Math.min(300, up ? above : below)) + 'px';
    list.style.left =
      Math.max(
        leftEdge,
        Math.min(select.id === 'model-select' ? rect.right - width : rect.left, rightEdge - width),
      ) + 'px';
    list.style.top = (up ? rect.top - list.offsetHeight - 5 : rect.bottom + 5) + 'px';
  }

  function highlight(index) {
    if (index < 0 || !active) return;
    const { list, button } = active;
    list.children[active.index]?.classList.remove('highlight');
    const item = list.children[index];
    item.classList.add('highlight');
    active.index = index;
    button.setAttribute('aria-activedescendant', item.id);
    // Scroll only the popup and keep the composer or settings sheet in place.
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop - 4;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 4;
    }
  }

  function open(control) {
    close();
    const { select, button, list } = control;
    if (select.disabled) return;
    const items = [...select.options].map((option, index) => {
      const row = document.createElement('div');
      row.id = list.id + '-' + index;
      row.dataset.label = option.text + (option.dataset.detail || '');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      row.setAttribute('aria-disabled', String(option.disabled));
      const name = document.createElement('span');
      name.textContent = option.text;
      row.append(name);
      const detail = [option.dataset.detail, option.disabled ? t('Недоступно') : ''].filter(Boolean).join(' · ');
      if (detail) {
        const small = document.createElement('small');
        small.textContent = detail;
        row.append(small);
      }
      return row;
    });
    list.replaceChildren(...items);
    active = { ...control, index: -1 };
    button.focus({ preventScroll: true });
    button.setAttribute('aria-expanded', 'true');
    list.hidden = false;
    list.inert = false;
    list.showPopover?.();
    fade(list, true);
    position();
    highlight(
      select.selectedOptions[0]?.disabled
        ? [...select.options].findIndex((o) => !o.disabled)
        : select.selectedIndex,
    );
  }

  function choose(index) {
    const { select, button } = active;
    if (!select.options[index] || select.options[index].disabled) return;
    close();
    button.focus({ preventScroll: true });
    if (select.selectedIndex === index) return;
    select.selectedIndex = index;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function onKey(event, control) {
    const { select } = control;
    const key = event.key;
    if (key === 'Escape' && active) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || key === 'Tab') return;
    const accept = key === 'Enter' || key === ' ';
    const navigate = ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key);
    if (!accept && !navigate && key.length !== 1) return;
    event.preventDefault();
    if (active?.select !== select) {
      open(control);
      if (accept) return;
    } else if (accept) {
      choose(active.index);
      return;
    }
    const indices = [...select.options].map((_, i) => i).filter((i) => !select.options[i].disabled);
    if (!indices.length) return;
    const pos = indices.indexOf(active.index);
    if (navigate) {
      const target = key === 'Home' ? 0 : key === 'End' ? indices.length - 1 : pos + (key === 'ArrowUp' ? -1 : 1);
      highlight(indices[Math.max(0, Math.min(indices.length - 1, target))]);
    } else {
      const now = performance.now();
      search = (now - lastKey < 600 ? search : '') + key.toLocaleLowerCase();
      lastKey = now;
      const found = indices.find((i) => select.options[i].text.toLocaleLowerCase().startsWith(search));
      if (found !== undefined) highlight(found);
    }
  }

  for (const select of root.querySelectorAll('select')) {
    const wrap = document.createElement('span');
    wrap.className = 'picker';
    select.before(wrap);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'picker-button';
    button.id = select.id + '-button';
    button.setAttribute('role', 'combobox');
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    const value = document.createElement('span');
    button.append(value);
    const list = document.createElement('div');
    list.className = 'picker-list';
    list.id = select.id + '-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', select.getAttribute('aria-label'));
    list.popover = 'manual';
    list.hidden = true;
    button.setAttribute('aria-controls', list.id);
    wrap.append(select, button, list);
    const control = { select, button, list, wrap, value };
    controls.set(select.id, control);
    button.addEventListener('click', () => (active?.select === select ? close() : open(control)));
    button.addEventListener('keydown', (event) => onKey(event, control));
    list.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') event.preventDefault();
    });
    list.addEventListener('click', (event) => {
      const row = event.target.closest('[role="option"]');
      if (row && active?.select === select) choose([...list.children].indexOf(row));
    });
  }

  function sync(id) {
    const { select, wrap, button, list, value } = controls.get(id);
    const option = select.selectedOptions[0];
    const label = option?.dataset.short || option?.text || select.dataset.placeholder || '—';
    if (value.textContent !== label) value.textContent = label;
    button.setAttribute('aria-label', select.getAttribute('aria-label') + ', ' + label);
    list.setAttribute('aria-label', select.getAttribute('aria-label'));
    wrap.hidden = select.hidden;
    button.disabled = select.disabled;
    if (active?.select === select) {
      if (select.disabled || !button.getClientRects().length) close();
      else if (
        active.list.children.length !== select.options.length ||
        [...select.options].some(
          (o, i) =>
            active.list.children[i]?.dataset.label !== o.text + (o.dataset.detail || '') ||
            active.list.children[i]?.getAttribute('aria-disabled') !== String(o.disabled) ||
            active.list.children[i]?.getAttribute('aria-selected') !== String(o.selected),
        )
      )
        open(controls.get(id));
    }
  }

  for (const id of controls.keys()) sync(id);
  const closeOutside = (event) => {
    if (active && !active.wrap.contains(event.target)) close();
  };
  document.addEventListener('pointerdown', closeOutside, true);
  document.addEventListener('focusin', closeOutside);
  document.addEventListener('close', close, true);
  document.addEventListener(
    'scroll',
    (event) => {
      if (active && event.target !== active.list) position();
    },
    true,
  );
  window.addEventListener('resize', position);
  window.visualViewport?.addEventListener('resize', position);
  return sync;
}
export { setupPickers };
