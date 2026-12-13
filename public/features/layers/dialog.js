const action = (id, icon, label) =>
  `<button id="layer-${id}" type="button" class="icon-button" data-icon="${icon}" title="${label}" aria-label="${label}"></button>`;

export const layersDialog = /* html */ `
<dialog id="layers-dialog" aria-labelledby="layers-title">
  <header class="layers-head">
    <span data-icon="layers"></span><h2 id="layers-title">Слои</h2><span id="layers-size"></span>
    <div class="layers-exports">
      <button class="pill" id="layer-png" title="Скачать выбранный слой в PNG">Слой PNG</button>
      <button class="pill" id="scene-png" title="Скачать композицию в PNG">PNG</button>
      <button class="pill" id="layer-psd" title="Скачать документ со слоями">PSD</button>
    </div>
    ${action('close', 'close', 'Закрыть слои')}
  </header>
  <div class="layers-workspace">
    <section class="layers-artboard">
      <div class="layer-tools" id="layer-tools">
        ${action('move', 'move', 'Перемещение')}
        ${action('brush', 'brush', 'Кисть')}
        ${action('erase', 'eraser', 'Ластик')}
        <input id="layer-size" type="range" min="4" max="360" value="90" aria-label="Размер кисти">
        <output id="layer-radius" for="layer-size">90 px</output>
        ${action('undo', 'undo', 'Отменить штрих')}
        ${action('clear', 'clear', 'Очистить маску')}
      </div>
      <div class="layer-well">
        <canvas id="layer-canvas" aria-label="Холст со слоями"></canvas>
        <div id="layer-empty"><span data-icon="image"></span><strong>Начните с фона</strong>
          <span>Введите описание или откройте фото</span>
          <button type="button" id="layer-open-photo" class="pill">Открыть фото</button>
        </div>
      </div>
      <div id="layer-status" role="status"></div>
    </section>
    <aside class="layer-panel">
      <div class="layer-actions" id="layer-actions">
        <button id="layer-add" class="pill"><span data-icon="plus"></span>Слой</button>
        ${action('import', 'attach', 'Добавить фото')}
        <input type="file" id="layer-file" accept="image/png,image/jpeg,image/webp" hidden>
        ${action('duplicate', 'duplicate', 'Дублировать слой')}
        ${action('up', 'up', 'На слой выше')}
        ${action('down', 'down', 'На слой ниже')}
        ${action('delete', 'trash', 'Удалить слой')}
      </div>
      <div id="layer-rows" aria-label="Список слоёв"></div>
      <div class="layer-properties" id="layer-properties">
        <input type="text" maxlength="60" id="layer-name" aria-label="Название слоя" autocomplete="off">
        <select id="layer-blend" aria-label="Режим наложения">
          <option value="source-over">Обычный</option>
          <option value="multiply">Умножение</option>
          <option value="screen">Экран</option>
          <option value="overlay">Перекрытие</option>
          <option value="soft-light">Мягкий свет</option>
        </select>
        <label><span>Непрозрачность</span><input id="layer-opacity" type="range" min="0" max="100">
          <output id="layer-opacity-value" for="layer-opacity"></output></label>
        <label><span>Масштаб</span><input id="layer-scale" type="range" min="10" max="300">
          <output id="layer-scale-value" for="layer-scale"></output></label>
        <button class="text-button" id="layer-reset">Сбросить положение</button>
        <button class="text-button" id="layer-copy" hidden>Копировать выделение</button>
        <button type="button" class="text-button" id="layer-cutout" hidden>Отделить объект</button>
        <button class="text-button" id="layer-previous" hidden>Вернуть прошлую версию</button>
      </div>
    </aside>
  </div>
  <footer class="layer-footer">
    <div class="layer-copy">
      <label id="layer-prompt-label" for="layer-prompt">Описание слоя</label>
      <textarea id="layer-prompt" rows="2" maxlength="5500" placeholder="Что нарисовать в выделенной области?"></textarea>
    </div>
    <div class="layer-run">
      <div class="layer-seed">
        <label for="layer-seed">Seed</label>
        <input type="number" id="layer-seed" min="0" max="2147483647" step="1" inputmode="numeric" placeholder="Случайный">
        ${action('fix', 'lock', 'Закрепить seed')}
      </div>
      <button id="layer-generate" class="primary-button">Создать фон</button>
      <button id="layer-cancel" class="pill" hidden>Отменить генерацию</button>
    </div>
  </footer>
</dialog>`;
