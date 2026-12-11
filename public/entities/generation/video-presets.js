const VIDEO_PRESETS = {
  ltx23: {
    output: 'LTX23',
    vae: 'ltxv23_turbo_v1.4_video_vae.safetensors',
    fps: 24,
    frameRates: [12, 16, 20, 24, 25, 30],
    size: 768,
    ratio: 1.5,
    duration: 5,
    maxDuration: 30,
    steps: 8,
    cfg: 3.5,
    sampler: 'euler_ancestral',
  },
  wan22: {
    output: 'Wan22',
    vae: 'wan_2.1_vae.safetensors',
    fps: 16,
    frameRates: [16],
    size: 832,
    ratio: 16 / 9,
    duration: 4,
    maxDuration: 5,
    steps: 4,
    cfg: 1,
    sampler: 'dpmpp_sde',
  },
};
export { VIDEO_PRESETS };
