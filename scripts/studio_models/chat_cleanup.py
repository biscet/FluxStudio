"""Delete only a Studio chat's generated outputs, including after a restart."""

import re
import stat
from pathlib import Path


class CleanupError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def chat_id(value):
    if not isinstance(value, str) or not re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', value):
        raise CleanupError('Неверный идентификатор чата.')
    return value


def tombstone(root, identifier):
    return Path(root) / 'deleted-chats' / (chat_id(identifier) + '.json')


def prompt_chat(data):
    extra = data.get('extra_data', {})
    studio = extra.get('studio', {}) if isinstance(extra, dict) else {}
    return studio.get('chat_id') if isinstance(studio, dict) else None


def check_submission(data, root):
    identifier = prompt_chat(data)
    if identifier is not None and tombstone(root, identifier).exists():
        raise CleanupError('Этот чат удалён. Создайте новый чат.', 409)


def scope_outputs(data):
    """Persist chat ownership in output paths, independent of in-memory history."""
    identifier = prompt_chat(data)
    if identifier is None:
        return data
    chat_id(identifier)
    for node in data.get('prompt', {}).values():
        kind = node.get('class_type')
        if kind not in ('SaveImage', 'SaveVideo'):
            continue
        prefix = node.get('inputs', {}).get('filename_prefix', '')
        if not isinstance(prefix, str):
            continue
        name = prefix.rsplit('/', 1)[-1]
        if (
            kind == 'SaveImage'
            and name in ('FLUX', 'Juggernaut', 'JuggernautV4', 'NoctQ')
            or kind == 'SaveVideo'
            and name in ('LTX23', 'Wan22')
        ):
            node['inputs']['filename_prefix'] = f'Studio/chats/{identifier}/{name}'
    return data


def checked_path(output, parts):
    """Never follow symlinks, Windows junctions or other reparse points."""
    path = Path(output)
    for part in parts:
        path = path / part
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400:
            raise CleanupError('Небезопасный путь изображения.')
    return path


def image_path(output, identifier, image):
    if not isinstance(image, dict) or image.get('type') != 'output':
        raise CleanupError('Можно удалять только созданные изображения.')
    filename = image.get('filename', '')
    subfolder = image.get('subfolder', '')
    if isinstance(subfolder, str):
        subfolder = subfolder.replace('\\', '/')
    if not isinstance(filename, str) or not re.fullmatch(
        r'(?:(?:FLUX|Juggernaut|JuggernautV4|NoctQ)_\d+_\.png|(?:LTX23|Wan22)_\d+_\.mp4)', filename
    ):
        raise CleanupError('Неверное имя изображения.')
    if subfolder != f'Studio/chats/{identifier}' and not (
        subfolder == 'Studio' and filename.endswith('.png')
    ):
        raise CleanupError('Изображение не принадлежит этому чату.')
    path = checked_path(output, [*subfolder.split('/'), filename])
    if path.exists() and not path.is_file():
        raise CleanupError('Неверный путь изображения.')
    return path


def history_chat(record):
    prompt = record.get('prompt', [])
    if len(prompt) > 3 and isinstance(prompt[3], dict):
        return prompt_chat({'extra_data': prompt[3]})
    return None


def delete_outputs(output, root, queue, identifier, payload):
    identifier = chat_id(identifier)
    if not isinstance(payload, dict):
        raise CleanupError('Неверный запрос удаления.')
    images, prompt_ids = payload.get('images', []), payload.get('prompt_ids', [])
    if (
        not isinstance(images, list)
        or not isinstance(prompt_ids, list)
        or not all(isinstance(x, str) for x in prompt_ids)
    ):
        raise CleanupError('Неверный список изображений.')
    # The caller also holds the submission and Windows GPU-switch locks.
    with queue.mutex:
        if queue.get_tasks_remaining():
            raise CleanupError('Дождитесь завершения генерации и повторите удаление.', 409)
        history = queue.get_history()
        owned = {key: record for key, record in history.items() if history_chat(record) == identifier}
        if any(key in history and key not in owned for key in prompt_ids):
            raise CleanupError('Задание не принадлежит этому чату.')
        selected = list(images)
        for record in owned.values():
            for node in record.get('outputs', {}).values():
                selected.extend(image for image in node.get('images', []) if image.get('type') == 'output')
        paths = {image_path(output, identifier, image) for image in selected}
        # Legacy files have no chat directory. Explicit browser output descriptors
        # allow deletion after ComfyUI forgets its history; references are never sent.
        for record in history.values():
            if history_chat(record) == identifier:
                continue
            for node in record.get('outputs', {}).values():
                for image in node.get('images', []):
                    if image in selected:
                        raise CleanupError('Изображение принадлежит другому чату.')
                    if image.get('type') == 'output':
                        candidate = (
                            Path(output)
                            / image.get('subfolder', '').replace('\\', '/')
                            / image.get('filename', '')
                        )
                        if candidate in paths:
                            raise CleanupError('Изображение принадлежит другому чату.')
        directory = checked_path(output, ['Studio', 'chats', identifier])
        if directory.exists():
            for child in directory.iterdir():
                paths.add(
                    image_path(
                        output,
                        identifier,
                        {'type': 'output', 'subfolder': f'Studio/chats/{identifier}', 'filename': child.name},
                    )
                )
        # Validate the complete plan before deleting anything. The marker prevents
        # stale tabs or retries from submitting new jobs to a deleted chat.
        marker = tombstone(root, identifier)
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.touch(exist_ok=True)
        deleted = 0
        for path in sorted(paths):
            try:
                path.unlink()
                deleted += 1
            except FileNotFoundError:
                pass  # A retry after a lost response is safe.
        if directory.exists():
            directory.rmdir()
        for key in owned:
            queue.delete_history_item(key)
        return {'deleted': True, 'images_deleted': deleted}
