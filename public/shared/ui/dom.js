import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
// Keep unchanged nodes mounted: images, focus, animations and open details belong to them.
function reconcileChildren(parent, children) {
  const keep = new Set(children);
  for (const child of [...parent.children]) if (!keep.has(child)) child.remove();
  children.forEach((child, index) => {
    if (parent.children[index] !== child) parent.insertBefore(child, parent.children[index] || null);
  });
}
function button(text, name, action, cls = 'pill') {
  const n = el('button', cls);
  n.type = 'button';
  if (name) n.innerHTML = icon(name);
  if (text) n.append(el('span', '', text));
  n.addEventListener('click', action);
  return n;
}

function iconButton(label, name, action, cls = 'icon-button') {
  const node = button('', name, action, cls);
  node.setAttribute('aria-label', label);
  node.title = label;
  return node;
}
export { $, el, setText, reconcileChildren, button, iconButton };
