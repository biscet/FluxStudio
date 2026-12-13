import { node } from '../graph-node.js';
import { imagePath } from '../../media/reference.js';
import { dimensions } from '../settings.js';

function noctPrompt({ text, s, refs, reference, editMask, seed, width, height, rawLayer = false }) {
  const prompt = {
    1: node('UNETLoader', { unet_name: 'NoctQ_V4_int8_convrot.safetensors', weight_dtype: 'default' }),
    2: node('NoctCLIPLoader', { clip_name: 'qwen3vl_8b_int8_convrot.safetensors' }),
    3: node('VAELoader', { vae_name: 'qwen_image_2.1_vae_bf16.safetensors' }),
    4: node('LoraLoaderModelOnly', {
      model: ['1', 0],
      lora_name: 'qwen2.1-detail-fix-2.0.safetensors',
      strength_model: s.fixStrength,
    }),
    5: node('LoraLoaderModelOnly', {
      model: ['4', 0],
      lora_name: 'qwen-image-2.1-consistency.safetensors',
      strength_model: refs.length ? s.consistencyStrength : 0,
    }),
    8: node('QwenImage21BlockCacheT8', {
      model: ['5', 0],
      residual_diff_threshold: 0.03,
      start_percent: 0.1,
      end_percent: 0.9,
      max_consecutive_hits: 2,
      cache_device: 'gpu',
      metric_stride: 8,
      max_cache_mb: 1024,
      threshold_mode: 'two_stage',
      split_ratio: 0.35,
      late_threshold: 0.15,
    }),
    9: node('QwenImage21Cache', { model: ['8', 0], device: 'gpu', dtype: 'default' }),
    6: node('NoctTextEncode', {
      clip: ['2', 0],
      vae: ['3', 0],
      prompt:
        (refs.length && s.preserve
          ? 'Preserve the identity and facial features of the people in the reference images. '
          : '') + text.trim(),
      negative_prompt: s.negative.trim(),
    }),
    7: node('NoctEmptyLatent', { width, height }),
    11: node('KSampler', {
      model: ['9', 0],
      positive: ['6', 0],
      negative: ['6', 1],
      latent_image: ['7', 0],
      seed,
      steps: s.steps,
      cfg: s.cfg,
      sampler_name: s.sampler,
      scheduler: 'simple',
      denoise: reference ? s.strength / 100 : 1,
    }),
    12: node('VAEDecodeTiled', {
      samples: ['11', 0],
      vae: ['3', 0],
      tile_size: 512,
      overlap: 64,
      temporal_size: 64,
      temporal_overlap: 8,
    }),
    13: node('SaveImage', { images: ['12', 0], filename_prefix: 'Studio/NoctQ' }),
  };
  if (s.lightning) {
    prompt['10'] = node('LoraLoaderModelOnly', {
      model: ['5', 0],
      lora_name: 'qwen-image-2.1-lightning-4step.safetensors',
      strength_model: 1,
    });
    // LightX2V: mu 0.5 at 256 tokens and 0.9 at 8192; this node anchors its max at 4096.
    prompt['14'] = node('ModelSamplingFlux', {
      model: ['10', 0],
      max_shift: 0.5 + (0.4 * (4096 - 256)) / (8192 - 256),
      base_shift: 0.5,
      width,
      height,
    });
    // Four-step distillation uses every step; disable approximate block reuse and KV caching.
    delete prompt['8'];
    prompt['9'].inputs = { model: ['14', 0], device: 'off', dtype: 'default' };
  }
  refs.forEach((image, index) => {
    const id = String(20 + index * 2),
      scaled = String(21 + index * 2);
    prompt[id] = node('LoadImage', { image: imagePath(image) });
    const rgba = String(40 + index);
    prompt[rgba] = node('JoinImageWithAlpha', { image: [id, 0], alpha: [id, 1] });
    const selection = (!reference || index > 0) && image.editMask;
    const shape =
      !rawLayer && (!reference || selection) ? dimensions({ ...s, aspect: 'auto' }, image) : { width, height };
    prompt[scaled] = node('ImageScale', {
      image: [rgba, 0],
      upscale_method: 'lanczos',
      ...shape,
      crop: 'disabled',
    });
    let pixels = [scaled, 0];
    if (selection) {
      // Both the vision encoder and the VAE receive only this reference's selection.
      const base = 60 + index * 6;
      prompt[base] = node('LoadImage', { image: imagePath(selection) });
      prompt[base + 1] = node('ImageToMask', { image: [String(base), 0], channel: 'red' });
      prompt[base + 2] = node('EmptyImage', { ...shape, batch_size: 1, color: 0xffffff });
      prompt[base + 3] = node('SolidMask', { ...shape, value: 1 });
      prompt[base + 4] = node('JoinImageWithAlpha', {
        image: [String(base + 2), 0],
        alpha: [String(base + 3), 0],
      });
      prompt[base + 5] = node('ImageCompositeMasked', {
        destination: [String(base + 4), 0],
        source: pixels,
        mask: [String(base + 1), 0],
        x: 0,
        y: 0,
        resize_source: false,
      });
      pixels = [String(base + 5), 0];
    }
    prompt['6'].inputs[`image_${index + 1}`] = pixels;
  });
  if (reference) {
    // The reference and sampling canvas have identical dimensions to avoid edit drift.
    prompt['11'].inputs.latent_image = ['6', 2];
    if (editMask || s.editMode === 'img2img' || s.strength < 100) {
      prompt['30'] = node('VAEEncode', { pixels: ['21', 0], vae: ['3', 0] });
      prompt['11'].inputs.latent_image = ['30', 0];
    }
  }
  if (editMask) {
    prompt['50'] = node('LoadImage', { image: imagePath(editMask) });
    prompt['51'] = node('ImageScale', {
      image: ['50', 0],
      upscale_method: 'bilinear',
      width,
      height,
      crop: 'disabled',
    });
    prompt['52'] = node('ImageToMask', { image: ['51', 0], channel: 'red' });
    // White selects denoising; the mask must never become a reference image.
    prompt['54'] = node('SetLatentNoiseMask', { samples: ['30', 0], mask: ['52', 0] });
    prompt['11'].inputs.latent_image = ['54', 0];
  }
  if (editMask && !rawLayer) {
    // Composite only the selected area; keep the resized original elsewhere.
    prompt['53'] = node('ImageCompositeMasked', {
      destination: ['21', 0],
      source: ['12', 0],
      x: 0,
      y: 0,
      resize_source: false,
      mask: ['52', 0],
    });
    prompt['13'].inputs.images = ['53', 0];
  }
  return { prompt, width, height };
}
export { noctPrompt };
