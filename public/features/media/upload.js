import { setText, el, button, iconButton, $ } from '../../shared/ui/dom.js';
import { t } from '../../shared/i18n/index.js';
import { activity } from '../../entities/generation/connection.js';
import { current, pending, deletingChats, save } from '../../entities/chat/store.js';
import { dropUpload, photoUploads } from './upload-state.js';
import { API_BASE } from '../../shared/api/client.js';
import { isMaskOpen } from '../mask/session.js';
import { toast } from '../../shared/ui/toast.js';
import { MODELS } from '../../entities/generation/settings.js';
import { references } from '../../entities/media/reference.js';
import { resolveReference } from '../../entities/chat/conversation.js';
import { uid } from '../../shared/lib/uid.js';

export function setupUploads({ renderComposer }) {
  function setUploadStatus(task, ...label) {
    task.statusLabel = label;
    setText(task.status, t(...label));
  }

  function renderUploadLabels(task) {
    setText(task.status, t(...task.statusLabel));
    setText(task.retry, t('Повторить'));
    task.meter.setAttribute('aria-label', t('Загрузка {0}', task.file.name));
    task.remove.title = t('Убрать файл {0}', task.file.name);
    task.remove.setAttribute('aria-label', task.remove.title);
  }

  function uploadCard(file, chat) {
    const task = { file, chatId: chat.id, url: URL.createObjectURL(file), state: 'queued' };
    const card = el('div', 'upload-card');
    const img = el('img');
    img.src = task.url;
    img.alt = '';
    const copy = el('div', 'upload-copy'),
      name = el('strong', '', file.name);
    name.title = file.name;
    const status = el('small');
    status.setAttribute('role', 'status');
    const meter = el('div', 'upload-meter');
    meter.setAttribute('role', 'progressbar');
    meter.append(el('i'));
    copy.append(name, status, meter);
    const retry = button(
      '',
      null,
      () => {
        if (!activity.uploading && current().id === task.chatId) upload([task.file], task);
      },
      'text-button upload-retry',
    );
    const remove = iconButton('', 'close', () => {
      dropUpload(task);
      renderComposer();
    });
    retry.hidden = remove.hidden = true;
    card.append(img, copy, retry, remove);
    Object.assign(task, { card, img, status, meter, retry, remove, statusLabel: ['В очереди'] });
    renderUploadLabels(task);
    return task;
  }
  function sendPhoto(form, task) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', API_BASE + '/upload/image');
      xhr.responseType = 'json';
      xhr.timeout = 60000;
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable || !event.total) return;
        const percent = Math.floor((100 * event.loaded) / event.total);
        task.meter.style.setProperty('--sent', percent + '%');
        task.meter.setAttribute('aria-valuenow', String(percent));
        setUploadStatus(task, percent === 100 ? 'Сохранение…' : 'Загрузка · {0}%', percent);
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300 && typeof xhr.response?.name === 'string') resolve(xhr.response);
        else reject(Error('Сервер не принял фото.'));
      };
      xhr.onerror = xhr.onabort = xhr.ontimeout = () => reject(Error('Не удалось передать файл.'));
      xhr.send(form);
    });
  }
  async function upload(files, retryTask) {
    const selected = [...files];
    if (!selected.length || activity.uploading || isMaskOpen()) return;
    const chat = current();
    if (pending(chat) || deletingChats.has(chat.id)) return toast(t('Дождитесь завершения операции.'));
    const limit = MODELS[chat.settings.model || 'noct'].maxReferences;
    if (references(resolveReference(chat)).length + selected.length > limit)
      return toast(
        limit === 1 ? t('Для видео можно прикрепить одно фото.') : t('Можно прикрепить до четырёх фото.'),
      );
    if (selected.some((file) => file.size > 35 * 1024 * 1024))
      return toast(t('Каждая фотография должна быть не больше 35 МБ.'));
    if (selected.some((file) => !file.type.startsWith('image/')))
      return toast(t('Выберите изображения в JPG, PNG или WebP.'));
    if (retryTask) dropUpload(retryTask);
    const tasks = selected.map((file) => uploadCard(file, chat));
    photoUploads.push(...tasks);
    activity.uploading = true;
    renderComposer();
    try {
      for (const task of tasks) {
        try {
          setUploadStatus(task, 'Подготовка…');
          await task.img.decode().catch(() => {
            throw Error('Не удалось прочитать фото. Попробуйте JPG или PNG.');
          });
          const { file } = task;
          const extension =
            file.type === 'image/png'
              ? 'png'
              : file.type === 'image/webp'
                ? 'webp'
                : /hei[cf]/.test(file.type)
                  ? 'heic'
                  : 'jpg';
          const form = new FormData();
          form.append('image', file, `studio-${uid()}.${extension}`);
          setUploadStatus(task, 'Загрузка…');
          const result = await sendPhoto(form, task);
          const existing = references(resolveReference(chat));
          if (existing.length >= MODELS[chat.settings.model].maxReferences || pending(chat))
            throw Error('Состав вложений изменился.');
          chat.reference = [
            ...existing,
            {
              filename: result.name,
              subfolder: result.subfolder || '',
              type: result.type || 'input',
              displayName: file.name,
              width: task.img.naturalWidth,
              height: task.img.naturalHeight,
            },
          ];
          chat.referenceMode = 'picked';
          save();
          dropUpload(task);
        } catch (error) {
          task.state = 'error';
          task.card.classList.add('upload-error');
          setUploadStatus(task, error.message);
          task.retry.hidden = task.remove.hidden = false;
          task.meter.hidden = true;
        }
        renderComposer();
      }
    } finally {
      activity.uploading = false;
      $('file-input').value = '';
      renderComposer();
    }
  }

  let dragDepth = 0;
  document.addEventListener('dragenter', (event) => {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      dragDepth++;
      document.body.classList.add('drop-active');
    }
  });
  document.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
  document.addEventListener('dragleave', () => {
    if (--dragDepth <= 0) {
      document.body.classList.remove('drop-active');
      dragDepth = 0;
    }
  });
  document.addEventListener('drop', (event) => {
    if (event.dataTransfer?.files.length) {
      event.preventDefault();
      document.body.classList.remove('drop-active');
      dragDepth = 0;
      upload(event.dataTransfer.files);
    }
  });
  document.addEventListener('paste', (event) => {
    const items = [...(event.clipboardData?.items || [])].filter((x) => x.type.startsWith('image/'));
    if (items.length) {
      event.preventDefault();
      upload(items.map((x) => x.getAsFile()).filter(Boolean));
    }
  });

  $('attach').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', (event) => upload(event.target.files));
  return { renderUploadLabels };
}
