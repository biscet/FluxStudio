import { $ } from '../../shared/ui/dom.js';
import { t } from '../../shared/i18n/index.js';

const narrowShell = matchMedia('(max-width:700px), (max-width:1000px) and (max-height:500px)');
function syncSidebar() {
  const open = narrowShell.matches
    ? document.body.classList.contains('sidebar-open')
    : !document.body.classList.contains('sidebar-collapsed');
  $('menu-button').setAttribute('aria-expanded', String(open));
  $('menu-button').setAttribute('aria-label', open ? t('Закрыть историю') : t('Открыть историю'));
  $('sidebar').inert = !open;
}
function closeSidebar() {
  document.body.classList.remove('sidebar-open');
  syncSidebar();
}
$('menu-button').addEventListener('click', () => {
  document.body.classList.toggle(narrowShell.matches ? 'sidebar-open' : 'sidebar-collapsed');
  syncSidebar();
});
narrowShell.addEventListener('change', closeSidebar);
syncSidebar();

$('sidebar-shade').addEventListener('click', closeSidebar);
export { narrowShell, syncSidebar, closeSidebar };
