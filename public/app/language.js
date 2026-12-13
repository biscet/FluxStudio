import { layersDialog } from '../features/layers/dialog.js';
import { preferencesDialog } from '../features/preferences/preferences-dialog.js';
import { generationDialog } from '../features/settings/generation-dialog.js';
import { imageDialog } from '../features/media/image-dialog.js';
import { deleteDialog } from '../features/chat/delete-dialog.js';
import { maskDialog } from '../features/mask/mask-dialog.js';
import { bindPageLabels } from '../shared/i18n/index.js';

// Register the static dialogs before localizing the page and binding controls.
const dialogs = document.createElement('template');
dialogs.innerHTML = [
  preferencesDialog,
  generationDialog,
  imageDialog,
  deleteDialog,
  maskDialog,
  layersDialog,
].join('');
document.body.append(dialogs.content);
export const applyLanguage = bindPageLabels(document.body);
