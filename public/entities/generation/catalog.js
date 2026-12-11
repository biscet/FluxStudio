import { API_BASE } from '../../shared/api/client.js';
import { MODELS } from './settings.js';
export const catalogKey = 'flux-studio-catalog-v2:' + API_BASE;
export let serverModel = 'noct';
export let availableModels = null;
export let catalog = new Map();

export function updateCatalog(result) {
  const rows = Array.isArray(result.models) ? result.models : result.available.map((id) => ({ id, name: id }));
  const supported = rows.filter((row) => row?.name && Object.hasOwn(MODELS, row.id));
  catalog = new Map(supported.map((row) => [row.id, row]));
  availableModels = result.available.filter((id) => catalog.has(id));
  serverModel = availableModels.includes(result.defaultModel) ? result.defaultModel : availableModels[0] || 'noct';
  return supported;
}

const videoNames = { ltx23: 'LTX-2.3', wan22: 'Wan 2.2' };

export function resultModel(message) {
  const id = message.settings.model || 'noct';
  const installed = catalog.get(id);
  const saved = message.modelInfo;
  if (!Object.hasOwn(videoNames, id)) return saved || installed;
  return {
    name: installed?.name || videoNames[id],
    shortName: installed?.shortName || installed?.name || videoNames[id],
    quantization: saved?.quantization ?? installed?.quantization,
  };
}
