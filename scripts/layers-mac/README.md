# Apple Vision · Auto layers

[English](#english) · [Русский](#русский)

## English

The optional helper runs on the Mac that hosts your reverse proxy. It uses Apple Vision to find foreground objects. Noct still runs on your ComfyUI server.

On macOS 14 or later with Xcode Command Line Tools and Python 3, run these commands from the repository root.

```sh
cd scripts/layers-mac
xcrun swiftc -O foreground.swift -o foreground -lz
python3 server.py
```

Keep the process running. In another terminal, `curl -fsS http://127.0.0.1:19467/health` should return `{"ok": true}`. This checks that the server can find the executable.

Keep `studio-api-base` set to `/flux-api`. Route `POST /flux-api/api/studio/layers/masks` to `127.0.0.1:19467` **before** the general ComfyUI rule. Preserve the full path, including `/flux-api`, and the request's `Content-Length`. For Caddy, add this block inside the existing site.

```caddyfile
handle /flux-api/api/studio/layers/masks {
    reverse_proxy 127.0.0.1:19467
}
```

The helper accepts a single PNG (`image/png`, up to 2048 × 2048 pixels and 24 MiB). It returns a JSON `masks` array of base64-encoded grayscale PNGs. The first five detected objects get separate masks. Any remaining objects share a sixth mask.

## Русский

Дополнительный сервис работает на Mac, где запущен обратный прокси. Apple Vision выделяет объекты переднего плана. Noct продолжает работать на сервере ComfyUI.

Нужны macOS 14 или новее, Xcode Command Line Tools и Python 3. Из корня репозитория выполните команды ниже.

```sh
cd scripts/layers-mac
xcrun swiftc -O foreground.swift -o foreground -lz
python3 server.py
```

Оставьте процесс запущенным. В другом терминале выполните `curl -fsS http://127.0.0.1:19467/health`. Ответ `{"ok": true}` означает, что сервер нашёл исполняемый файл.

Оставьте `/flux-api` в `studio-api-base`. **Перед** общим правилом для ComfyUI направьте `POST /flux-api/api/studio/layers/masks` на `127.0.0.1:19467`. Сохраните полный путь с префиксом `/flux-api` и заголовок `Content-Length`. Если используете Caddy, добавьте этот блок в конфигурацию сайта.

```caddyfile
handle /flux-api/api/studio/layers/masks {
    reverse_proxy 127.0.0.1:19467
}
```

Сервис принимает один PNG (`image/png`, до 2048 × 2048 пикселей и 24 МиБ) и возвращает JSON с массивом `masks`. Каждая маска передаётся как PNG в оттенках серого, закодированный в base64. Первые пять обнаруженных объектов получают отдельные маски, остальные объединяются в шестую.
