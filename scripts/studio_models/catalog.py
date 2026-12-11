"""Discover installed models from the Studio manifests and remember the selected profile."""

import json
import os
import re
from pathlib import Path

import folder_paths

if os.name != 'nt':
    import nodes

    from .video_nodes import VIDEO_MODELS
else:
    VIDEO_MODELS = {}


ROOT = Path(
    os.environ.get(
        'STUDIO_ROOT', r'C:\ProgramData\Codex\ImageStudio' if os.name == 'nt' else folder_paths.base_path
    )
)
CHECKPOINTS = {
    'juggernautXL_ragnarok.safetensors': 'juggernaut',
    'juggernautXL_version4.safetensors': 'juggernaut_v4',
}
STUDIO_MODES = ('noct', 'images', *CHECKPOINTS.values(), *VIDEO_MODELS)


def current_model():
    try:
        selected = (ROOT / 'image-model.txt').read_text().strip()
        return selected if selected in STUDIO_MODES else 'images'
    except OSError:
        return 'images'


def checkpoint_model(filename):
    if filename in CHECKPOINTS:
        return CHECKPOINTS[filename]
    try:
        records = json.loads((ROOT / 'models.json').read_text(encoding='utf-8-sig'))
    except (OSError, ValueError):
        return None
    return next(
        (
            record['mode']
            for record in records
            if record.get('mode') in CHECKPOINTS.values() and record.get('path') == f'checkpoints/{filename}'
        ),
        None,
    )


def prompt_model(data):
    graph = data.get('prompt', {})
    if not isinstance(graph, dict):
        return None
    for node in graph.values():
        if not isinstance(node, dict):
            continue
        inputs = node.get('inputs', {})
        if not isinstance(inputs, dict):
            continue
        checkpoint = inputs.get('ckpt_name')
        if node.get('class_type') == 'CheckpointLoaderSimple' and isinstance(checkpoint, str):
            mode = checkpoint_model(checkpoint)
            if mode:
                return mode
        if (
            node.get('class_type') == 'UNETLoader'
            and inputs.get('unet_name') == 'flux-2-klein-4b-fp8.safetensors'
        ):
            return 'images'
        if (
            node.get('class_type') == 'UNETLoader'
            and inputs.get('unet_name') == 'NoctQ_V4_int8_convrot.safetensors'
        ):
            return 'noct'
        if (
            node.get('class_type') == 'StudioVideoModelLoader'
            and isinstance(inputs.get('model'), str)
            and inputs['model'] in VIDEO_MODELS
        ):
            return inputs['model']
    return None


def model_catalog():
    records = json.loads((ROOT / 'models.json').read_text(encoding='utf-8-sig'))
    video_manifest = ROOT / 'video-models.json'
    if VIDEO_MODELS and video_manifest.is_file():
        records.extend(json.loads(video_manifest.read_text(encoding='utf-8')))
    available, catalog = [], []
    for mode in STUDIO_MODES:
        files = [m for m in records if m.get('mode', 'images') == mode]
        if not files:
            continue
        video = mode in VIDEO_MODELS
        primary = next(
            (f for f in files if Path(f['path']).parts[0] in ('diffusion_models', 'unet', 'checkpoints')),
            files[0],
        )
        filename = Path(primary['path']).name
        ready = not video or (
            'UnetLoaderGGUF' in nodes.NODE_CLASS_MAPPINGS and filename == VIDEO_MODELS[mode][0]
        )
        if ready and all(
            (ROOT / 'models' / f['path']).is_file()
            and (ROOT / 'models' / f['path']).stat().st_size == f['size']
            for f in files
        ):
            available.append(mode)
        quant = re.search(
            r'(?:^|[-_.])((?:I?Q\d+(?:_[A-Z0-9]+)*)|(?:B?F(?:P)?|INT)(?:4|8|16|32))(?=[-_.]|$)',
            Path(filename).stem,
            re.IGNORECASE,
        )
        name = primary.get('displayName') or Path(filename).stem
        catalog.append(
            {
                'id': mode,
                'name': name,
                'shortName': primary.get('shortName') or name,
                'kind': 'video' if video else 'image',
                'filename': filename,
                'quantization': quant.group(1).upper() if quant else None,
                'sizeBytes': primary['size'],
            }
        )
    return {'defaultModel': current_model(), 'available': available, 'models': catalog}
