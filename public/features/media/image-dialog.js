export const imageDialog = /* html */ `
<dialog class="image-dialog" id="image-dialog" aria-label="Просмотр изображения">
  <button
    class="icon-button image-close"
    id="image-close"
    aria-label="Закрыть изображение"
    data-icon="close"
  ></button>
  <div class="compare-tools">
    <button id="compare-toggle" class="pill" aria-pressed="false" hidden>До / После</button>
    <button id="compare-mask-toggle" class="pill" aria-pressed="false" hidden>Контур маски</button>
  </div>
  <div class="image-viewport">
    <div id="compare-stage">
      <div id="compare-plane">
        <img id="full-image" alt="Готовое изображение" draggable="false" />
        <img id="compare-source" alt="Исходное фото" draggable="false" hidden />
        <canvas id="compare-mask" aria-hidden="true" hidden></canvas>
      </div>
      <div
        id="compare-divider"
        role="slider"
        tabindex="0"
        aria-label="Доля исходного фото"
        aria-describedby="compare-help"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow="50"
        hidden
      >
        <span data-icon="left"></span><span data-icon="right"></span>
      </div>
      <span class="compare-before" aria-hidden="true">До</span>
      <span class="compare-after" aria-hidden="true">После</span>
      <span id="compare-help" hidden>Стрелки двигают границу. Shift и стрелки перемещают увеличенное фото.</span>
    </div>
  </div>
  <div class="image-actions">
    <div id="compare-zoom" hidden>
      <button class="pill" id="compare-zoom-out" aria-label="Уменьшить масштаб">−</button>
      <button class="pill" id="compare-reset" title="Сбросить масштаб" aria-label="Сбросить масштаб">100%</button>
      <button class="pill" id="compare-zoom-in" aria-label="Увеличить масштаб">+</button>
    </div>
    <a id="full-download" class="primary-button" aria-label="Скачать изображение" download>
      <span data-icon="download"></span><span class="download-label">Скачать изображение</span>
    </a>
  </div>
</dialog>
`;
