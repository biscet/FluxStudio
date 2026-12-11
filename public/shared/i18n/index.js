import { english } from './english.js';

function preferredLanguage(saved) {
  if (saved === 'en' || saved === 'ru') return saved;
  const preferred = globalThis.navigator?.languages?.find((tag) => /^(en|ru)(-|$)/i.test(tag));
  return preferred?.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

function initialLanguage() {
  if (typeof document === 'undefined') return 'ru';
  try {
    return preferredLanguage(localStorage.getItem('flux-studio-pref-language'));
  } catch {
    return preferredLanguage();
  }
}

let language = initialLanguage();

function t(source, ...values) {
  const pattern = language === 'en' && Object.hasOwn(english, source) ? english[source] : source;
  return values.length ? pattern.replace(/\{(\d+)\}/g, (_, i) => String(values[i])) : pattern;
}

// Bind only the original HTML. User prompts, chat titles and filenames are never scanned.
function bindPageLabels(body) {
  const bindings = [];
  const text = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (text.nextNode()) {
    const node = text.currentNode,
      source = node.data,
      key = source.trim();
    if (Object.hasOwn(english, key)) {
      bindings.push(() => {
        node.data = source.replace(key, () => t(key));
      });
    }
  }
  for (const element of body.querySelectorAll('[aria-label], [title], [placeholder], [alt], [data-drop-label]')) {
    for (const name of ['aria-label', 'title', 'placeholder', 'alt', 'data-drop-label']) {
      const key = element.getAttribute(name);
      if (key && Object.hasOwn(english, key)) bindings.push(() => element.setAttribute(name, t(key)));
    }
  }
  function apply(next) {
    language = next;
    body.ownerDocument.documentElement.lang = next;
    for (const update of bindings) update();
  }
  apply(language);
  return apply;
}
export { language, t, preferredLanguage, bindPageLabels };
