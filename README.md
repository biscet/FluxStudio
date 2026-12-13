![FLUX Studio](docs/banner.svg)

**English** · [Русский](README.ru.md) · [v2.0.0](https://github.com/biscet/FluxStudio/releases/tag/v2.0.0)

FLUX Studio is a chat interface for working with photos and video on your own ComfyUI server. Generate an image from a prompt, edit an uploaded photo, or pick a result and keep editing from there. Video generation accepts a text prompt and an optional starting image.

## What's new in v2.0.0

| Feature | What changed since v1.0.0 |
| --- | --- |
| **Auto layers** | A single chat prompt produces an editable scene. Noct generates the image, Apple Vision separates foreground objects and Noct fills in the background behind them. |
| **Layer editor** | Combine generated objects, transparent PNGs and selections copied from the canvas. Move, scale, reorder, hide or lock layers and adjust opacity and blending. |
| **Regenerate one layer** | Change a subject while keeping the other layers intact. Noct uses the visible scene as context. Keep the seed fixed or switch back to the previous version. |
| **PSD and PNG export** | Save a layered PSD, the visible composition as a PNG or a single cutout with transparency. PSD files retain hidden layers and bake masks and transforms into the pixels. |
| **Before / After** | Compare a masked edit with the original using a draggable divider, synchronized zoom and an optional mask outline. |
| **Retry one variant** | Retry a failed or cancelled frame with its own seed, settings, references and masks. **Generate another variant** still picks a new seed. |

For individual object masks, see the [optional Apple Vision setup](scripts/layers-mac/README.md#english). Without it, Auto layers tries to separate the entire foreground as one layer.

## Working in the studio

| Task | How to do it |
| --- | --- |
| Generate an image | Open a new chat, choose an image model and describe the scene. Request several variants to compare them in the gallery. |
| Retry a variant | If a frame fails or you cancel it, select it in the gallery and click **Retry**. Only that frame runs again, with its original seed, settings and attachments. To try a new seed on a finished frame, choose **Generate another variant**. |
| Continue an edit | Click **Edit** under the result you want and describe the change. The selected frame becomes the source for the next edit. **Start fresh** clears the attachments from the prompt. |
| Use references | Attach photos and tell the model what to take from each one, for example “Apply the pattern from @Image2 to the vase in @Image1.” The first photo is the main image by default. |
| Edit part of a photo | Open **Masks** and paint over the area. A mask on the main photo limits where the edit appears. A mask on a reference selects the part to use as an example. |
| Compare a masked edit | Open the finished image and choose **Before / After**. Drag the divider or use the arrow keys to compare the original on the left with the result on the right. Zoom in and drag the photo to inspect details on both sides. Turn on **Mask outline** to see the edge of the selection. |
| Generate layers from one prompt | Choose Noct, turn on **Auto layers** next to **Parameters** in the chat and describe the scene. Noct generates one frame, Apple Vision masks the foreground objects and Noct reconstructs the background behind them. Open **Layers** to move, hide or regenerate individual objects. Several objects can end up on the same layer. |
| Build a layered photo | Choose Noct and open **Layers** in the header or under a photo. Generate a background or open a photo. Click **+ Layer**, paint the area for the new subject, describe it and click **Generate layer**. You can also import a transparent PNG or use **Copy selection** to copy visible pixels into the new layer. |
| Regenerate one layer | Select its thumbnail, edit its prompt and click **Regenerate layer**. Noct receives the other visible layers as context. The brush and eraser define which pixels belong to the layer. Lock the seed to reuse it or choose **Swap versions** to go back to the previous result. |
| Arrange and export layers | Move and resize layers, change their order, opacity and blend mode, or hide and lock them. **Layer PNG** saves the selected cutout and **PNG** saves the visible composition. **PSD** keeps separate raster layers, including hidden ones, with masks and transforms applied to the pixels. |
| Generate a video | Choose an available video model, describe the scene or motion, and optionally attach a starting frame. Play or download the finished clip in the chat. |

## Language and preferences

On first use, the studio follows your browser’s language preference. To change it, open **Settings → Interface language** in the sidebar and choose **English** or **Русский**. The choice carries over to future sessions. The same panel lets you choose a theme, reduce motion, change Enter-to-send and manage notifications.

Chats and drafts are stored in the current browser. Uploaded files and generated media are stored on your ComfyUI server.

## Connect to ComfyUI

Serve the files in `public/` directly. You can adapt the models, generation workflows and parameters to your installation.

1. Install the nodes from `scripts/studio_models/` in `ComfyUI/custom_nodes/studio_models/`. Set the `STUDIO_ROOT` environment variable to your ComfyUI directory. The bundled photo profile also uses the nodes in `ubuntu/noct_nodes.py`. Adjust device placement there for your hardware.
2. Configure the model catalogue in `$STUDIO_ROOT/models.json`. Video uses an additional `video-models.json`. The `ubuntu/` directory contains example manifests, and `ubuntu/workflows/` contains sample photo workflows. The studio builds its own request graphs in `public/entities/generation/`. For video, use the local filenames in this manifest when installing the weights. Existing files can be linked under those names.
3. To serve the studio directly from ComfyUI on Linux, copy the contents of `public/` into a `Studio/` directory alongside the ComfyUI directory. In that copy of `index.html`, set the `content` of `studio-api-base` to an empty string. Restart ComfyUI after installing the nodes, then open `/flux/` on your server.
4. For a separate web server, keep the `/flux-api` prefix and configure a reverse proxy that strips the prefix and forwards WebSocket connections to ComfyUI. The ComfyUI endpoint `/api/studio/models` lists the available profiles.
5. To separate individual objects in **Auto layers**, set up the optional [Apple Vision helper on a Mac](scripts/layers-mac/README.md). If Vision returns no usable masks or is unavailable, the studio compares the original frame with the reconstructed background to create a single foreground layer. If separation fails, it keeps the original frame.

The Noct profile uses ComfyUI's Qwen Image 2.1 nodes, the T8 BlockCache extension and the four-step LoRA named `qwen-image-2.1-lightning-4step.safetensors` under `models/loras/`. The video profiles use ComfyUI-GGUF. See [T8 BlockCache](https://github.com/T8mars/Comfyui-Qwen-Image-2.1-BlockCache-T8) and [ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF).

## Development

Serve `public/` with any static web server. The browser loads native JavaScript modules directly. Node.js 22.13+ (22.x) or 24+ is used for development checks.

| Directory | Responsibility |
| --- | --- |
| `public/app/` | Studio initialization, dialog registration and styles |
| `public/widgets/` | Chat history, composer, message list and gallery |
| `public/features/` | User actions such as uploads, mask editing, generation and preferences |
| `public/entities/` | Conversations, media references, model parameters and ComfyUI graphs |
| `public/shared/` | HTTP client, localization, buttons, pickers and motion |
| `scripts/studio_models/` | ComfyUI extension for model discovery, submissions and chat cleanup |

Run `npm ci` and `npm run check` for ESLint, formatting, JavaScript tests and Python tests (Python 3). Run `npx playwright install chromium webkit` followed by `npm run test:browser` for the desktop and mobile browser suites. Browser tests use local API fixtures. Use `ruff check .` and `ruff format --check .` for the Python source.
