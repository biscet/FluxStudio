export const preferencesDialog = /* html */ `
<dialog id="preferences-dialog" class="settings-dialog" aria-labelledby="preferences-title">
      <div class="dialog-heading">
        <h2 id="preferences-title">Настройки</h2>
        <button
          type="button"
          class="icon-button"
          id="preferences-close"
          aria-label="Закрыть настройки студии"
          data-icon="close"
        ></button>
      </div>
      <div class="settings-body">
        <div class="settings-group">
          <fieldset>
            <legend>Язык интерфейса</legend>
            <div class="segmented">
              <label><input type="radio" name="studio-language" value="ru" /><span lang="ru">Русский</span></label>
              <label><input type="radio" name="studio-language" value="en" /><span lang="en">English</span></label>
            </div>
          </fieldset>
          <fieldset>
            <legend>Тема</legend>
            <div class="segmented">
              <label><input type="radio" name="studio-theme" value="light" /><span>Светлая</span></label>
              <label><input type="radio" name="studio-theme" value="dark" /><span>Тёмная</span></label>
            </div>
          </fieldset>
          <label class="toggle-row"
            ><span
              >Уменьшить анимацию<small id="system-motion-hint" hidden>Включено в настройках системы.</small></span
            ><input type="checkbox" role="switch" id="pref-reduce-motion"
          /></label>
        </div>
        <div class="settings-group">
          <div>
            <div class="select-field">
              <label for="pref-notifications-button">Уведомления</label>
              <select id="pref-notifications" aria-label="Уведомления" data-menu-width="180">
                <option value="off">Выключены</option>
                <option value="studio">В студии</option>
                <option value="desktop">В студии и браузере</option>
              </select>
            </div>
            <p class="field-hint" id="notification-hint" role="status">
              О готовности результата и ошибках генерации.
            </p>
          </div>
          <label class="toggle-row"
            ><span>Отправлять по Enter<small>Shift + Enter переносит строку.</small></span
            ><input type="checkbox" role="switch" id="pref-send-enter"
          /></label>
        </div>
      </div>
      <div class="dialog-footer">
        <button type="button" class="primary-button" id="preferences-done">Готово</button>
      </div>
    </dialog>
`;
