export const maskDialog = /* html */ `
<dialog id="mask-dialog" class="mask-dialog" aria-labelledby="mask-title">
      <div class="dialog-heading">
        <h2 id="mask-title">Маски фотографий</h2>
        <button
          type="button"
          id="mask-close"
          class="icon-button"
          aria-label="Закрыть редактор масок"
          data-icon="close"
        ></button>
      </div>
      <div class="mask-body">
        <div id="mask-photos" class="mask-photos" role="group" aria-label="Выбор фото для маски"></div>
        <div class="mask-tools" id="mask-tools">
          <label
            >Размер кисти
            <input id="mask-brush" type="range" min="4" max="180" value="50" aria-label="Размер кисти" /></label
          ><button type="button" id="mask-eraser" class="pill" aria-pressed="false">Ластик</button
          ><button type="button" id="mask-undo" class="pill">Отменить штрих</button
          ><button type="button" id="mask-clear" class="pill">Очистить</button>
        </div>
        <div id="mask-stage" class="mask-stage" data-state="idle">
          <canvas id="mask-canvas" aria-label="Рисуйте область редактирования мышью или пальцем" hidden></canvas>
          <div class="mask-notice" id="mask-notice" inert>
            <span id="mask-loading" role="status"></span>
            <span class="mask-load-track" aria-hidden="true"></span>
            <button type="button" class="pill" id="mask-retry" hidden>Повторить</button>
          </div>
        </div>
        <p id="mask-status" class="mode-hint" role="status"></p>
      </div>
      <div class="dialog-footer">
        <button type="button" id="mask-save" class="primary-button">Применить маски</button>
      </div>
    </dialog>
`;
