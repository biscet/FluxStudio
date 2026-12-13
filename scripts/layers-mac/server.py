"""Loopback-only bridge to the adjacent macOS Vision executable."""

import json
import os
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore

FOREGROUND = Path(__file__).resolve().with_name('foreground')
MASK_PATH = '/flux-api/api/studio/layers/masks'
MAX_BYTES = 24 * 1024 * 1024
JOBS = BoundedSemaphore(2)


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def log_message(self, *args):
        pass

    def reply(self, status, body):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def error(self, status, message):
        self.reply(status, {'error': message})

    def do_GET(self):
        if self.path != '/health':
            return self.error(404, 'Unknown endpoint')
        if not FOREGROUND.is_file() or not os.access(FOREGROUND, os.X_OK):
            return self.error(503, 'Foreground executable unavailable')
        self.reply(200, {'ok': True})

    def do_POST(self):
        if self.path != MASK_PATH:
            return self.error(404, 'Unknown endpoint')
        if self.headers.get_content_type() != 'image/png':
            return self.error(415, 'Expected image/png')
        lengths = self.headers.get_all('Content-Length', [])
        if not lengths:
            return self.error(411, 'Content-Length required')
        if 'Transfer-Encoding' in self.headers or len(lengths) != 1:
            return self.error(400, 'Expected a single Content-Length')
        length = lengths[0].strip()
        if not length.isascii() or not length.isdigit():
            return self.error(400, 'Invalid Content-Length')
        if len(length) > 8 or int(length) > MAX_BYTES:
            return self.error(413, 'PNG exceeds 24 MiB')
        size = int(length)
        if size == 0:
            return self.error(400, 'Empty image')
        if not JOBS.acquire(blocking=False):
            return self.error(503, 'Foreground segmentation busy, retry shortly')
        try:
            try:
                data = self.rfile.read(size)
            except TimeoutError:
                return self.error(408, 'PNG upload timed out')
            if len(data) != size:
                return self.error(400, 'Incomplete PNG upload')
            try:
                result = subprocess.run(
                    [str(FOREGROUND)],
                    input=data,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    timeout=45,
                    check=False,
                )
            except subprocess.TimeoutExpired:
                return self.error(504, 'Foreground segmentation timed out')
            except OSError:
                return self.error(503, 'Foreground executable unavailable')
            if result.returncode == 2:
                return self.error(400, 'Expected a single valid PNG up to 2048 x 2048')
            if result.returncode == 3:
                return self.error(503, 'macOS 14 or newer required')
            if result.returncode or not result.stdout:
                return self.error(500, 'Foreground segmentation failed')
            self.reply(200, result.stdout)
        finally:
            JOBS.release()


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 19467), Handler) as server:
        server.serve_forever()
