export const generationDialog = /* html */ `
<dialog id="settings-dialog" class="settings-dialog" aria-labelledby="settings-title">
      <div class="dialog-heading">
        <div>
          <h2 id="settings-title">Параметры</h2>
          <p id="settings-model"></p>
        </div>
        <button class="icon-button" id="settings-close" aria-label="Закрыть настройки" data-icon="close"></button>
      </div>
      <form id="settings-form" class="settings-body">
        <section class="settings-group">
          <fieldset>
            <legend>Пропорции кадра</legend>
            <div class="aspect-grid" id="aspect-grid">
              <label
                ><input type="radio" name="aspect" value="auto" /><span
                  ><i class="aspect-icon auto"></i>Авто</span
                ></label
              >
              <label
                ><input type="radio" name="aspect" value="1:1" /><span
                  ><i class="aspect-icon square"></i>1:1</span
                ></label
              >
              <label
                ><input type="radio" name="aspect" value="4:3" /><span
                  ><i class="aspect-icon landscape"></i>4:3</span
                ></label
              >
              <label
                ><input type="radio" name="aspect" value="3:4" /><span
                  ><i class="aspect-icon portrait"></i>3:4</span
                ></label
              >
              <label
                ><input type="radio" name="aspect" value="16:9" /><span
                  ><i class="aspect-icon wide"></i>16:9</span
                ></label
              >
              <label
                ><input type="radio" name="aspect" value="9:16" /><span
                  ><i class="aspect-icon tall"></i>9:16</span
                ></label
              >
            </div>
            <p class="field-hint" id="aspect-hint"></p>
          </fieldset>
          <fieldset>
            <legend>Длинная сторона, пикс.</legend>
            <div class="segmented">
              <label><input type="radio" name="size" value="512" /><span>512</span></label>
              <label><input type="radio" name="size" value="768" /><span>768</span></label>
              <label id="video-size" hidden><input type="radio" name="size" value="832" /><span>832</span></label>
              <label><input type="radio" name="size" value="1024" /><span>1024</span></label>
              <label id="noct-size"><input type="radio" name="size" value="2048" /><span>2048</span></label>
            </div>
            <p class="field-hint" id="dimensions-hint"></p>
          </fieldset>
          <fieldset id="count-field">
            <legend>Количество вариантов</legend>
            <div class="segmented">
              <label><input type="radio" name="count" value="1" /><span>1</span></label>
              <label><input type="radio" name="count" value="2" /><span>2</span></label>
              <label><input type="radio" name="count" value="3" /><span>3</span></label>
              <label><input type="radio" name="count" value="4" /><span>4</span></label>
            </div>
          </fieldset>
          <div class="select-field" id="video-duration" hidden>
            <label for="duration-button">Длительность</label
            ><select id="duration" aria-label="Длительность"></select>
          </div>
          <div class="select-field" id="video-fps" hidden>
            <label for="fps-button">Частота кадров</label
            ><select id="fps" aria-label="Частота кадров"></select>
          </div>
          <div id="image-transparency">
            <label class="toggle-row"
              ><span>Прозрачный фон <small>PNG</small></span
              ><input type="checkbox" id="transparent" role="switch"
            /></label>
          </div>
        </section>
        <details class="settings-section" id="photo-section">
          <summary>Работа с фото</summary>
          <div class="settings-group">
            <div class="select-field">
              <label for="editMode-button">Режим</label
              ><select id="editMode" aria-label="Режим работы с фото" data-menu-width="220">
                <option value="edit">Правка по описанию</option>
                <option value="img2img">Image-to-image</option>
              </select>
            </div>
            <div id="reference-settings">
              <label class="range-field" for="strength"
                ><span>Сила изменений <output id="strength-value">100%</output></span
                ><input id="strength" name="strength" type="range" min="20" max="100" step="5" value="100" /><small
                  id="strength-hint"
                ></small
              ></label>
              <label class="toggle-row"
                ><span>Сохранить внешность</span
                ><input type="checkbox" id="preserve" name="preserve" role="switch" checked
              /></label>
            </div>
          </div>
        </details>
        <details class="settings-section" id="model-section">
          <summary>Параметры модели</summary>
          <div class="settings-group">
            <div id="noct-settings">
              <div>
                <div class="select-field">
                  <label for="samplingProfile-button">Профиль генерации</label>
                  <select id="samplingProfile" aria-label="Профиль генерации" data-menu-width="180">
                    <option value="auto">Авто</option>
                    <option value="lightning">Lightning · 4 шага</option>
                    <option value="manual">Вручную</option>
                  </select>
                </div>
                <p class="field-hint" id="sampling-profile-hint"></p>
              </div>
              <label class="lora-field"
                ><span>Fix LoRA<small id="fixStrength-hint">Коррекция деталей · от 0 до 1,5</small></span
                ><input
                  id="fixStrength"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  spellcheck="false"
                  aria-describedby="fixStrength-hint"
                  value="0.6"
              /></label>
              <label class="lora-field"
                ><span
                  >Consistency LoRA<small id="consistencyStrength-hint"
                    >Сохранение композиции · от 0 до 1,5</small
                  ></span
                ><input
                  id="consistencyStrength"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  spellcheck="false"
                  aria-describedby="consistencyStrength-hint"
                  value="0.5"
              /></label>
            </div>
            <label class="range-field" for="steps"
              ><span>Шаги <output id="steps-value">4</output></span
              ><input id="steps" name="steps" type="range" min="1" max="16" step="1" value="4"
            /></label>
            <div class="select-field" id="sampler-field">
              <label for="sampler-button">Метод генерации</label
              ><select id="sampler" name="sampler" aria-label="Метод генерации">
                <option value="euler">Euler</option>
                <option value="heun">Heun</option>
                <option value="dpmpp_2m">DPM++ 2M</option>
              </select>
            </div>
            <label class="range-field" for="cfg"
              ><span>Следование описанию (CFG)<output id="cfg-value">1</output></span
              ><input type="range" id="cfg" name="cfg" min="1" max="5" step="0.5" value="1" /><small
                id="cfg-hint"
              ></small
            ></label>
            <label class="select-field" id="negative-field" for="negative" hidden
              >Негативное описание<textarea
                id="negative"
                name="negative"
                rows="3"
                maxlength="6000"
                placeholder="Что исключить из видео"
              ></textarea>
            </label>
          </div>
        </details>
        <details class="settings-section" id="seed-section">
          <summary>Seed</summary>
          <div class="settings-group">
            <label class="toggle-row"
              ><span>Случайный seed</span
              ><input type="checkbox" id="randomSeed" name="randomSeed" role="switch" checked
            /></label>
            <label class="number-field" for="seed"
              >Значение<input
                id="seed"
                name="seed"
                type="number"
                min="0"
                max="2147483647"
                step="1"
                value="0"
                inputmode="numeric"
                disabled
            /></label>
            <button type="button" id="seed-last" class="text-button">Использовать последний seed</button>
          </div>
        </details>
        <p class="form-error" id="settings-error" role="alert" hidden></p>
      </form>
      <div class="dialog-footer">
        <button id="settings-reset" class="text-button">Сбросить</button
        ><button id="settings-done" class="primary-button">Готово</button>
      </div>
    </dialog>
`;
