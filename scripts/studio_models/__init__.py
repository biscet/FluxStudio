"""Share the image profile with the Windows switcher and serialize submissions."""

import asyncio
import logging
import os
from urllib.parse import urlsplit

import folder_paths
from aiohttp import web
from server import PromptServer

from .catalog import ROOT, VIDEO_MODELS, current_model, model_catalog, prompt_model
from .chat_cleanup import CleanupError, check_submission, delete_outputs, scope_outputs
from .static_assets import studio_asset_path
from .switch_lock import model_switch_lock

if os.name != 'nt':
    from .video_nodes import NODE_CLASS_MAPPINGS as NODE_CLASS_MAPPINGS
else:
    NODE_CLASS_MAPPINGS = {}

submit_lock = asyncio.Lock()
logger = logging.getLogger(__name__)


async def clear_studio_cache(queue):
    with queue.mutex:
        if queue.get_tasks_remaining():
            raise CleanupError('Дождитесь завершения заданий перед сменой модели.', 409)
        # Reset the worker's cache on its own thread. Discard old GPU tensors
        # instead of copying all their weights into the smaller system RAM.
        queue.set_flag('unload_models', False)
        queue.set_flag('free_memory', True)
    loop = asyncio.get_running_loop()
    deadline = loop.time() + 8
    while loop.time() < deadline:
        with queue.mutex:
            if not queue.get_flags(reset=False).get('free_memory'):
                return
            queue.set_flag('free_memory', True)
        await asyncio.sleep(0.1)
    raise CleanupError('Освобождение видеопамяти ещё не завершилось. Повторите запуск.', 503)


@PromptServer.instance.routes.get('/studio/models')
async def models(request):
    return web.json_response(model_catalog())


@PromptServer.instance.routes.post('/studio/chats/{chat_id}/delete')
async def delete_chat(request):
    origin = request.headers.get('Origin')
    if request.content_type != 'application/json' or (
        origin and (urlsplit(origin).netloc != request.host or urlsplit(origin).scheme != request.scheme)
    ):
        return web.json_response({'error': 'Недопустимый источник запроса.'}, status=403)
    try:
        data = await request.json()
        result = delete_outputs(
            folder_paths.get_output_directory(),
            ROOT,
            PromptServer.instance.prompt_queue,
            request.match_info['chat_id'],
            data,
        )
        return web.json_response(result)
    except (ValueError, TypeError):
        return web.json_response({'error': 'Неверный запрос удаления.'}, status=400)


@web.middleware
async def protect_submission(request, handler):
    submission = request.path in ('/prompt', '/api/prompt')
    deletion = request.path.startswith(('/studio/chats/', '/api/studio/chats/')) and request.path.endswith(
        '/delete'
    )
    if request.method != 'POST' or not (submission or deletion):
        return await handler(request)
    async with submit_lock:
        try:
            with model_switch_lock():
                data = await request.json() if submission else {}
                mode = None
                if submission:
                    check_submission(data, ROOT)
                    mode = prompt_model(data)
                    if VIDEO_MODELS and mode in ('noct', *VIDEO_MODELS) and mode != current_model():
                        await clear_studio_cache(PromptServer.instance.prompt_queue)
                response = await handler(request)
                if response.status == 200 and mode:
                    try:
                        temp = ROOT / 'image-model.tmp'
                        temp.write_text(mode, encoding='ascii')
                        temp.replace(ROOT / 'image-model.txt')
                    except OSError:
                        logger.exception('Cannot persist Studio image profile')
                return response
        except CleanupError as error:
            return web.json_response({'error': str(error)}, status=error.status)
        except OSError:
            logger.exception('Cannot update Studio chat files')
            return web.json_response(
                {'error': 'Не удалось удалить файлы. Чат сохранён, повторите удаление.'}, status=500
            )


PromptServer.instance.app.middlewares.append(protect_submission)
PromptServer.instance.add_on_prompt_handler(scope_outputs)


if os.name != 'nt':

    @PromptServer.instance.routes.get('/flux/')
    async def studio_index(request):
        return web.FileResponse(ROOT.parent / 'Studio' / 'index.html', headers={'Cache-Control': 'no-cache'})

    @PromptServer.instance.routes.get('/flux/{asset:.+}')
    async def studio_asset(request):
        asset = studio_asset_path(ROOT.parent / 'Studio', request.match_info['asset'])
        if asset is None:
            raise web.HTTPNotFound()
        return web.FileResponse(asset, headers={'Cache-Control': 'no-cache'})
