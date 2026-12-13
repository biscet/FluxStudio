import { $ } from '../../shared/ui/dom.js';
import { toast } from '../../shared/ui/toast.js';
import { t, preferredLanguage, language } from '../../shared/i18n/index.js';
import { applyAppearance, dismissDialog } from '../../shared/ui/appearance.js';
import { seriesFor, ACTIVE } from '../../entities/generation/series.js';
import { chatTitle, state } from '../../entities/chat/store.js';

export function setupPreferences({ refreshLanguage, syncPicker, setChat }) {
  const prefix = 'flux-studio-pref-';
  const dialog = $('preferences-dialog');
  const languages = dialog.querySelectorAll('[name="studio-language"]');
  const themes = dialog.querySelectorAll('[name="studio-theme"]');
  const motion = $('pref-reduce-motion');
  const enter = $('pref-send-enter');
  const alerts = $('pref-notifications');
  const hint = $('notification-hint');
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let canNotify =
    window.isSecureContext &&
    typeof window.Notification === 'function' &&
    typeof Notification.requestPermission === 'function';
  const desktopOption = alerts.querySelector('[value="desktop"]');
  desktopOption.disabled = !canNotify;
  const values = {};
  let permissionRequest = 0;
  const missed = new Map();

  function read() {
    for (const key of ['language', 'theme', 'reduceMotion', 'sendOnEnter', 'notifications']) {
      try {
        values[key] = localStorage.getItem(prefix + key);
      } catch {
        /* Session-only settings. */
      }
    }
  }

  function write(key, value) {
    values[key] = String(value);
    try {
      localStorage.setItem(prefix + key, values[key]);
    } catch {
      toast(t('Настройка действует до закрытия страницы.'));
    }
  }

  function sync() {
    const nextLanguage = preferredLanguage(values.language);
    // A preference change in another tab can wait until an open editor is closed.
    if (nextLanguage !== language && !document.querySelector('dialog[open]:not(#preferences-dialog)'))
      refreshLanguage(nextLanguage);
    for (const radio of languages) radio.checked = radio.value === language;
    const theme = values.theme === 'light' ? 'light' : 'dark';
    const reduce = values.reduceMotion === 'true';
    applyAppearance(theme, reduce);
    for (const radio of themes) radio.checked = radio.value === theme;
    motion.checked = reduce || systemMotion.matches;
    motion.disabled = systemMotion.matches;
    $('system-motion-hint').hidden = !systemMotion.matches;
    enter.checked =
      values.sendOnEnter == null ? matchMedia('(pointer:fine)').matches : values.sendOnEnter === 'true';
    const desktop = canNotify && Notification.permission === 'granted';
    const wantsDesktop = values.notifications === 'desktop';
    alerts.value = values.notifications === 'off' ? 'off' : wantsDesktop && desktop ? 'desktop' : 'studio';
    syncPicker(alerts.id);
    if (alerts.value === 'off') missed.clear();
    hint.textContent = !window.isSecureContext
      ? t('Для фоновых уведомлений откройте студию по HTTPS.')
      : !canNotify
        ? t('Этот браузер поддерживает только уведомления в студии.')
        : wantsDesktop && !desktop
          ? t('Разрешите уведомления в настройках сайта. Сейчас они видны в студии.')
          : alerts.value === 'desktop'
            ? t('В фоне уведомления приходят, пока вкладка студии открыта.')
            : t('О готовности результата и ошибках генерации.');
  }

  read();
  sync();
  systemMotion.addEventListener('change', sync);
  document.addEventListener(
    'close',
    () => {
      if (preferredLanguage(values.language) !== language) sync();
    },
    true,
  );
  window.addEventListener('storage', (event) => {
    if (event.key !== null && !event.key.startsWith(prefix)) return;
    if (event.key === null || event.key === prefix + 'notifications') permissionRequest++;
    read();
    sync();
  });
  for (const radio of languages)
    radio.addEventListener('change', () => {
      write('language', radio.value);
      sync();
    });
  for (const radio of themes)
    radio.addEventListener('change', () => {
      write('theme', radio.value);
      sync();
    });
  motion.addEventListener('change', () => {
    write('reduceMotion', motion.checked);
    sync();
  });
  enter.addEventListener('change', () => {
    write('sendOnEnter', enter.checked);
    sync();
  });
  alerts.addEventListener('change', async () => {
    const mode = alerts.value;
    const attempt = ++permissionRequest;
    if (mode === 'desktop' && canNotify && Notification.permission !== 'granted') {
      let permission;
      try {
        permission = await Notification.requestPermission();
      } catch {
        /* Keep the previous mode. */
      }
      if (attempt !== permissionRequest) return;
      if (permission !== 'granted') {
        sync();
        hint.textContent =
          permission === 'denied'
            ? t('Браузер заблокировал уведомления. Разрешение можно изменить в настройках сайта.')
            : t('Для фоновых уведомлений нужно разрешение браузера.');
        return;
      }
    }
    write('notifications', mode);
    sync();
  });
  const close = () => dismissDialog(dialog);
  $('preferences-close').addEventListener('click', close);
  $('preferences-done').addEventListener('click', close);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !missed.size) return;
    toast(missed.size === 1 ? missed.values().next().value : t('Завершённые задания · {0}', missed.size));
    missed.clear();
  });

  function notify(chat, message) {
    if (alerts.value === 'off') return;
    if (message.layerJob && chat.id === state.activeId && !document.hidden && $('layers-dialog')?.open) return;
    const frames = seriesFor(chat.messages, message);
    if (frames.some((frame) => ACTIVE.has(frame.status)) || frames.every((frame) => frame.status === 'cancelled'))
      return;
    const done = frames.filter((frame) => frame.status === 'done').length;
    const failed = frames.some((frame) => frame.status === 'error');
    let summary;
    if (frames.length > 1)
      summary = t('Готово {0} из {1}', done, frames.length) + (failed ? ' · ' + t('Есть ошибки') : '');
    else if (failed) summary = t('Ошибка генерации');
    else summary = message.video ? t('Видео готово') : t('Изображение готово');
    if (alerts.value === 'desktop' && document.hidden && Notification.permission === 'granted') {
      try {
        const notice = new Notification('FLUX Studio · ' + summary, {
          body: chatTitle(chat),
          tag: 'flux-studio-' + (message.batchId || message.id),
        });
        notice.onclick = () => {
          window.focus();
          if (state.chats.some((item) => item.id === chat.id)) setChat(chat.id);
          notice.close();
        };
        return;
      } catch {
        canNotify = false;
        desktopOption.disabled = true;
        sync();
      }
    }
    const text = summary + ' · ' + chatTitle(chat);
    if (document.hidden) missed.set(message.batchId || message.id, text);
    else toast(text);
  }

  return {
    open() {
      sync();
      dialog.showModal();
    },
    sendOnEnter() {
      return enter.checked;
    },
    notify,
  };
}
