export const deleteDialog = /* html */ `
<dialog id="delete-dialog" class="delete-dialog" aria-labelledby="delete-title">
      <form method="dialog">
        <div class="dialog-heading">
          <h2 id="delete-title">Удалить чат?</h2>
          <button class="icon-button" value="cancel" aria-label="Закрыть" data-icon="close"></button>
        </div>
        <div class="delete-body">
          <strong id="delete-chat-title"></strong>
          <p>Чат и все созданные в нём изображения будут удалены. Это действие нельзя отменить.</p>
        </div>
        <div class="dialog-footer">
          <button class="text-button" value="cancel" autofocus>Отмена</button
          ><button class="danger-button" id="delete-confirm" value="delete">Удалить чат</button>
        </div>
      </form>
    </dialog>
`;
