import { API_BASE } from '../../shared/api/client.js';

function imageUrl(image, download = false) {
  if (
    !image ||
    !['input', 'output'].includes(image.type) ||
    !image.filename ||
    /[\\/]/.test(image.filename) ||
    image.filename.includes('..')
  )
    throw Error('Не удалось найти изображение.');
  if (
    image.subfolder &&
    (image.subfolder.includes('..') || image.subfolder.includes('\\') || image.subfolder.startsWith('/'))
  )
    throw Error('Неверный путь изображения.');
  const query = new URLSearchParams({
    filename: image.filename,
    subfolder: image.subfolder || '',
    type: image.type,
  });
  if (download) query.set('download', '1');
  return `${API_BASE}/view?${query}`;
}
function imagePath(image) {
  imageUrl(image);
  return `${image.subfolder ? image.subfolder + '/' : ''}${image.filename} [${image.type}]`;
}
function references(value) {
  return value ? (Array.isArray(value) ? value : [value]) : [];
}
// Older saved chats use the first attachment as the base photo.
function mainPhoto(value, model = 'noct') {
  const first = references(value)[0];
  return first && (model !== 'noct' || first.role !== 'reference') ? first : null;
}
export { imageUrl, imagePath, references, mainPhoto };
