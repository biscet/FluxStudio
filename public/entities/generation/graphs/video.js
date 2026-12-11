import { VIDEO_PRESETS } from '../video-presets.js';
import { node } from '../graph-node.js';

const ltxSigmas = [1, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875, 0];

function ltxSchedule(steps) {
  // Subsample the Turbo preset from the initial noise level through zero.
  const last = ltxSigmas.length - 1;
  return Array.from({ length: steps + 1 }, (_, step) => ltxSigmas[Math.round((step * last) / steps)]).join(', ');
}

function videoPrompt(text, s, reference, seed, width, height) {
  const preset = VIDEO_PRESETS[s.model];
  const { fps } = s;
  const outputFrames = fps * s.duration;
  // The LTX VAE decodes 8n + 1 frames. Keep any padding out of the MP4.
  const length = s.model === 'ltx23' ? 8 * Math.ceil((outputFrames - 1) / 8) + 1 : outputFrames + 1;
  const shape = { width, height, length, batch_size: 1 };
  const prompt = {
    1: node('StudioVideoModelLoader', { model: s.model }),
    2: node('StudioVideoTextLoader', { model: s.model }),
    3: node('VAELoader', { vae_name: preset.vae }),
    4: node('CLIPTextEncode', { clip: ['2', 0], text }),
    5: node('CLIPTextEncode', { clip: ['2', 0], text: s.negative.trim() }),
    90: node('VAEDecodeTiled', {
      vae: ['3', 0],
      samples: ['20', 0],
      tile_size: 512,
      overlap: 64,
      temporal_size: 32,
      temporal_overlap: 8,
    }),
    91: node('CreateVideo', { images: ['90', 0], fps }),
    92: node('SaveVideo', {
      video: ['91', 0],
      filename_prefix: 'Studio/' + preset.output,
      format: 'mp4',
      'format.codec': 'h264',
    }),
  };
  const conditioning = { positive: ['4', 0], negative: ['5', 0] };
  if (reference) prompt['6'] = node('LoadImage', { image: reference });
  if (s.model === 'wan22') {
    if (!s.negative.trim()) prompt['5'] = node('ConditioningZeroOut', { conditioning: ['4', 0] });
    prompt['7'] = node('ModelSamplingSD3', { model: ['1', 0], shift: 8 });
    prompt['11'] = node('ModelAttentionBackend', { model: ['7', 0], attention: 'pytorch attention' });
    prompt['10'] = node('WanVaceToVideo', {
      ...conditioning,
      ...shape,
      vae: ['3', 0],
      strength: reference ? 1 : 0,
    });
    if (reference) {
      prompt['8'] = node('SolidMask', { width, height, value: 0 });
      prompt['10'].inputs.control_video = ['6', 0];
      prompt['10'].inputs.control_masks = ['8', 0];
    }
    prompt['20'] = node('KSampler', {
      model: ['11', 0],
      positive: ['10', 0],
      negative: ['10', 1],
      latent_image: ['10', 2],
      seed,
      steps: s.steps,
      cfg: s.cfg,
      sampler_name: s.sampler,
      scheduler: 'beta',
      denoise: 1,
    });
  } else {
    prompt['7'] = node('LTXVConditioning', { ...conditioning, frame_rate: fps });
    prompt['8'] = node('LTXVAudioVAELoader', { ckpt_name: 'ltxv23_turbo_v1.4_audio_vae.safetensors' });
    prompt['9'] = node('LTXVEmptyLatentAudio', {
      audio_vae: ['8', 0],
      frames_number: length,
      frame_rate: fps,
      batch_size: 1,
    });
    prompt['10'] = reference
      ? node('LTXVImgToVideo', {
          ...shape,
          positive: ['7', 0],
          negative: ['7', 1],
          vae: ['3', 0],
          image: ['6', 0],
          strength: 1,
        })
      : node('EmptyLTXVLatentVideo', shape);
    prompt['11'] = node('LTXVConcatAVLatent', { video_latent: ['10', reference ? 2 : 0], audio_latent: ['9', 0] });
    prompt['12'] = node('CFGGuider', {
      model: ['1', 0],
      positive: [reference ? '10' : '7', 0],
      negative: [reference ? '10' : '7', 1],
      cfg: s.cfg,
    });
    prompt['13'] = node('ManualSigmas', { sigmas: ltxSchedule(s.steps) });
    prompt['14'] = node('KSamplerSelect', { sampler_name: s.sampler });
    prompt['15'] = node('RandomNoise', { noise_seed: seed });
    prompt['16'] = node('SamplerCustomAdvanced', {
      noise: ['15', 0],
      guider: ['12', 0],
      sampler: ['14', 0],
      sigmas: ['13', 0],
      latent_image: ['11', 0],
    });
    prompt['20'] = node('LTXVSeparateAVLatent', { av_latent: ['16', 0] });
    prompt['21'] = node('LTXVAudioVAEDecode', { samples: ['20', 1], audio_vae: ['8', 0] });
    prompt['91'].inputs.audio = ['21', 0];
    if (length > outputFrames) {
      prompt['89'] = node('ImageFromBatch', { image: ['90', 0], batch_index: 0, length: outputFrames });
      prompt['91'].inputs.images = ['89', 0];
    }
  }
  return { prompt, width, height };
}
export { videoPrompt };
