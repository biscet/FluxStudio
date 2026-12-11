"""Explicit V100 diffusion / RTX 3060 text-encoder placement for Noct-Q."""

import comfy.sd
import folder_paths
import torch
from comfy_extras.nodes_qwen import TextEncodeQwenImage21


class NoctCLIPLoader:
    @classmethod
    def INPUT_TYPES(cls):
        return {'required': {'clip_name': (folder_paths.get_filename_list('text_encoders'),)}}

    RETURN_TYPES = ('CLIP',)
    FUNCTION = 'load'
    CATEGORY = 'Noct-Q'

    def load(self, clip_name):
        # CUDA_VISIBLE_DEVICES is ordered by stable UUID in the service.
        device = torch.device('cuda:1')
        clip = comfy.sd.load_clip(
            ckpt_paths=[folder_paths.get_full_path_or_raise('text_encoders', clip_name)],
            embedding_directory=folder_paths.get_folder_paths('embeddings'),
            clip_type=comfy.sd.CLIPType.QWEN_IMAGE,
            model_options={
                'load_device': device,
                'offload_device': device,
                'initial_device': device,
                'dtype': torch.bfloat16,
            },
            disable_dynamic=True,
        )
        return (clip,)


class NoctTextEncode:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            'required': {
                'clip': ('CLIP',),
                'vae': ('VAE',),
                'prompt': ('STRING', {'multiline': True}),
                'negative_prompt': ('STRING', {'multiline': True}),
            },
            'optional': {f'image_{i}': ('IMAGE',) for i in range(1, 5)},
        }

    RETURN_TYPES = ('CONDITIONING', 'CONDITIONING', 'LATENT')
    RETURN_NAMES = ('positive', 'negative', 'reference_size_latent')
    FUNCTION = 'encode'
    CATEGORY = 'Noct-Q'

    def encode(self, clip, vae, prompt, negative_prompt, **images):
        return TextEncodeQwenImage21.execute(
            clip, prompt, negative_prompt, vae=vae, resolution=0, images=images
        ).result


class NoctEmptyLatent:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            'required': {
                name: ('INT', {'default': 1024, 'min': 256, 'max': 2048, 'step': 32})
                for name in ('width', 'height')
            }
        }

    RETURN_TYPES = ('LATENT',)
    FUNCTION = 'create'
    CATEGORY = 'Noct-Q'

    def create(self, width, height):
        return ({'samples': torch.zeros((1, 64, height // 16, width // 16), device='cuda:0')},)


NODE_CLASS_MAPPINGS = {cls.__name__: cls for cls in (NoctCLIPLoader, NoctTextEncode, NoctEmptyLatent)}
