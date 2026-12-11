function finishFromHistory(record) {
  if (!record) return null;
  const messages = record.status?.messages || [];
  const failed = messages.find(([type]) => type === 'execution_error');
  if (failed) return { status: 'error', error: friendlyError(failed[1]?.exception_message || '') };
  if (messages.some(([type]) => type === 'execution_interrupted')) return { status: 'cancelled' };
  if (record.status?.status_str === 'error')
    return { status: 'error', error: 'Не удалось создать картинку. Попробуйте ещё раз.' };
  if (record.status?.status_str === 'success') {
    const output = Object.values(record.outputs || {})
      .flatMap((x) => x.images || [])
      .find((x) => x.type === 'output');
    if (!output) return { status: 'error', error: 'Генерация завершилась без результата. Попробуйте ещё раз.' };
    const file = output.subfolder ? { ...output, subfolder: output.subfolder.replaceAll('\\', '/') } : output;
    return /\.mp4$/i.test(file.filename) ? { status: 'done', video: file } : { status: 'done', image: file };
  }
  return null;
}
function friendlyError(raw = '') {
  if (/переключается/.test(raw)) return 'Модель переключается. Повторите после запуска.';
  if (/завершения заданий перед сменой модели/.test(raw))
    return 'Дождитесь завершения заданий перед сменой модели.';
  if (/освобождение видеопамяти ещё не завершилось/i.test(raw))
    return 'Видеопамять ещё освобождается. Повторите запуск.';
  if (/out of memory|not enough memory|allocat|CUDA.*memory/i.test(raw))
    return 'Не хватило видеопамяти. Уменьшите размер и повторите.';
  if (/image|file.*not|not.*file|cannot identify/i.test(raw))
    return 'Не удалось прочитать исходник. Прикрепите картинку ещё раз в JPG, PNG или WebP.';
  if (/model|unet|clip_name|vae_name|not in list/i.test(raw))
    return 'Не удалось загрузить модель. Включите нужную модель в панели сервера.';
  return 'Генерация не завершилась. Попробуйте ещё раз или перезапустите модель в панели сервера.';
}

export { finishFromHistory, friendlyError };
