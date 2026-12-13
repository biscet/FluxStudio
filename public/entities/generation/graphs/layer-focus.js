import { node } from '../graph-node.js';
import { noctPrompt } from './noct.js';

export function focusedLayerPrompt(layer, { x, y, width, height }) {
  const scale = Math.max(1, 640 / Math.max(width, height));
  const aligned = (side) => Math.round((side * scale) / 32) * 32;
  const { prompt } = noctPrompt({
    ...layer,
    text: `${layer.text}\nCenter the entire subject in the selected area. Keep it fully visible with space around it.`,
    width: aligned(width),
    height: aligned(height),
  });

  // Both crops use canvas coordinates, even for an older, lower-resolution brush mask.
  const mask = layer.editMask;
  let maskPixels = prompt[51].inputs.image;
  if ((mask.width && mask.width !== layer.width) || (mask.height && mask.height !== layer.height)) {
    prompt[55] = node('ImageScale', { ...prompt[51].inputs, width: layer.width, height: layer.height });
    maskPixels = ['55', 0];
  }
  const crop = (image) => node('ImageCrop', { image, x, y, width, height });
  prompt[56] = crop(prompt[21].inputs.image);
  prompt[57] = crop(maskPixels);
  prompt[21].inputs.image = ['56', 0];
  prompt[51].inputs.image = ['57', 0];

  // Restore the raw patch in place. The editor applies the layer's alpha once.
  prompt[58] = node('ImageScale', {
    image: ['12', 0],
    upscale_method: 'lanczos',
    width,
    height,
    crop: 'disabled',
  });
  prompt[59] = node('ImageCompositeMasked', {
    destination: ['20', 0],
    source: ['58', 0],
    x,
    y,
    resize_source: false,
  });
  prompt[13].inputs.images = ['59', 0];
  return { prompt, width: layer.width, height: layer.height };
}
