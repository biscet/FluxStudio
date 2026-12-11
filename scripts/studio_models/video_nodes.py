import sys

import comfy.model_management
import comfy.sd
import folder_paths
import nodes
import torch
from comfy.ldm.modules.attention import attention_pytorch

VIDEO_MODELS = {
    'ltx23': (
        'ltxv23_turbo_v1.4_Q4_K_M.gguf',
        'gemma-3-12b-it-biproj-Q4_K_M.gguf',
        'ltxv23_turbo_v1.4_projections.safetensors',
    ),
    'wan22': (
        'wan2.2-rapid-mega-aio-v12.1-Q5_K.gguf',
        'umt5-xxl-encoder-Q4_K_M.gguf',
    ),
}


def gguf_nodes():
    return sys.modules[nodes.NODE_CLASS_MAPPINGS['UnetLoaderGGUF'].__module__]


class StudioVideoModelLoader:
    @classmethod
    def INPUT_TYPES(cls):
        return {'required': {'model': (list(VIDEO_MODELS),)}}

    RETURN_TYPES = ('MODEL',)
    FUNCTION = 'load'
    CATEGORY = 'studio/video'

    def load(self, model):
        gguf = gguf_nodes()
        path = folder_paths.get_full_path_or_raise('unet_gguf', VIDEO_MODELS[model][0])
        weights, extra = gguf.gguf_sd_loader(path)
        device = comfy.model_management.get_torch_device()
        # ComfyUI's LTXAV implementation supports BF16 and FP32. Volta uses FP32.
        dtype = torch.float32 if model == 'ltx23' or device.type == 'cpu' else torch.float16
        patcher = comfy.sd.load_diffusion_model_state_dict(
            weights,
            model_options={
                'custom_operations': gguf.GGMLOps(),
                'dtype': dtype,
                'load_device': device,
                'offload_device': torch.device('cpu'),
            },
            metadata=extra.get('metadata', {}),
            disable_dynamic=True,
        )
        if patcher is None:
            raise RuntimeError(f'Could not load the Studio video model {model}.')
        patcher = gguf.GGUFModelPatcher.clone(patcher)
        if model == 'wan22' and device.type == 'cuda':
            # Use SDPA even when a Studio client omits the attention node.
            patcher.set_model_optimized_attention(attention_pytorch)
        return (patcher,)


class StudioVideoTextLoader:
    @classmethod
    def INPUT_TYPES(cls):
        return {'required': {'model': (list(VIDEO_MODELS),)}}

    RETURN_TYPES = ('CLIP',)
    FUNCTION = 'load'
    CATEGORY = 'studio/video'

    def load(self, model):
        gguf = gguf_nodes()
        encoders = VIDEO_MODELS[model][1:]
        paths = [folder_paths.get_full_path_or_raise('text_encoders', filename) for filename in encoders]
        device = comfy.model_management.get_torch_device()
        # Gemma's decoded embedding and LTX's projections exceed the 12 GB RTX.
        if model == 'wan22' and device.type == 'cuda' and torch.cuda.device_count() > 1:
            device = torch.device('cuda:1')
        clip = comfy.sd.load_text_encoder_state_dicts(
            clip_type=comfy.sd.CLIPType.LTXV if model == 'ltx23' else comfy.sd.CLIPType.WAN,
            state_dicts=gguf.CLIPLoaderGGUF().load_data(paths),
            embedding_directory=folder_paths.get_folder_paths('embeddings'),
            model_options={
                'custom_operations': gguf.GGMLOps,
                'load_device': device,
                'offload_device': torch.device('cpu'),
                'initial_device': torch.device('cpu'),
            },
            disable_dynamic=True,
        )
        clip.patcher = gguf.GGUFModelPatcher.clone(clip.patcher)
        return (clip,)


NODE_CLASS_MAPPINGS = {
    'StudioVideoModelLoader': StudioVideoModelLoader,
    'StudioVideoTextLoader': StudioVideoTextLoader,
}
