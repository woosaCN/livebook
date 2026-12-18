#!/bin/bash
# Standalone macOS preview. Only serve the web assets inside the local test APK.
set -eu
cd -P -- "$(dirname "$0")"
exec /usr/bin/python3 -I -S -X utf8 - "$@" <<'PY'
# coding: utf-8
import argparse
import os
from pathlib import Path
import re
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from zipfile import ZipFile, BadZipFile

ROOT = 'assets/public/'
TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
    '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png',
    '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.m4a': 'audio/mp4',
    '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ttf': 'font/ttf',
}
# A browser has no Android filesystem or LAN permission bridge. Return an empty
# device library and leave the real APK's shelf and resource list in place.
BRIDGE = """<script>
if (!window.Capacitor && !window.androidBridge) window.Capacitor = {
  PluginHeaders: [{name: 'LiveBookLan', methods: [{name: 'installed', rtype: 'promise'}]}],
  async nativePromise(plugin, method) {
    if (plugin !== 'LiveBookLan' || method !== 'installed') throw Error('Preview only');
    const box = document.querySelector('.lan-library');
    if (box) {
      const hint = box.querySelector('.lan-connect p');
      if (hint) hint.textContent = '浏览器预览仅展示资源清单。局域网配对和下载请在 Android 手机上测试。';
      for (const input of box.querySelectorAll('input')) {
        input.value = '';
        input.disabled = true;
      }
      for (const button of box.querySelectorAll('.lan-act')) {
        button.setAttribute('aria-disabled', 'true');
        button.setAttribute('inert', '');
        button.onclick = null;
        button.style.opacity = '0.45';
        button.style.cursor = 'default';
      }
    }
    return {paths: {}};
  }
};
</script>""".encode('utf-8')

def asset(apk, path):
    # Never translate a URL into a filesystem path. Deep links reopen the reader.
    if path in ('/', '/index.html') or re.fullmatch(
        r'/(?:physics|chemistry|math|geography|english)/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/?', path
    ):
        data = apk.read(ROOT + 'index.html')
        if ROOT + 'lan-catalog.json' in apk.NameToInfo:
            data = data.replace(b'<head>', b'<head>' + BRIDGE, 1)
        return data, TYPES['.html']
    if not re.fullmatch(r'/(?:assets|books|english|audio|pdfjs)/[A-Za-z0-9_./-]+|/lan-catalog\.json', path):
        return None
    if any(part in ('', '.', '..') or part.startswith('.') for part in path[1:].split('/')):
        return None
    name = ROOT + path[1:]
    if name not in apk.NameToInfo or apk.getinfo(name).is_dir():
        return None
    return apk.read(name), TYPES.get(Path(name).suffix.lower(), 'application/octet-stream')

class Preview(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if self.headers.get('Host') != self.server.address:
            return self.send_error(403)
        if self.headers.get('Sec-Fetch-Site') == 'cross-site' and self.headers.get('Sec-Fetch-Dest') != 'document':
            return self.send_error(403)
        result = asset(self.server.apk, urlsplit(self.path).path)
        if not result:
            return self.send_error(404)
        data, mime = result
        size = len(data)
        start, end = 0, size - 1
        requested = self.headers.get('Range')
        if requested:
            m = re.fullmatch(r'bytes=(\d{1,16})-(\d{0,16})', requested)
            if not m:
                return self.send_error(416)
            start = int(m[1])
            if m[2]:
                end = min(int(m[2]), end)
            if start > end:
                return self.send_error(416)
        self.send_response(206 if requested else 200)
        if requested:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('X-Frame-Options', 'DENY')
        self.end_headers()
        if self.command == 'GET':
            try:
                self.wfile.write(data[start:end+1])
            except (BrokenPipeError, ConnectionResetError):
                pass

def main():
    args = argparse.ArgumentParser(description='用 Mac 浏览器预览同目录下的轻量版 APK')
    args.add_argument('--lite', action='store_true', help='预览最初的基础轻量版')
    args.add_argument('--check', action='store_true', help='只检查网页资源，不启动服务')
    opt = args.parse_args()
    filename = 'LiveBook-Lite-debug.apk' if opt.lite else 'LiveBook-LAN-debug.apk'
    if not Path(filename).is_file() or Path(filename).is_symlink():
        raise SystemExit('请把启动器和 ' + filename + ' 放在同一目录。')
    with os.fdopen(os.open(filename, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as file, ZipFile(file) as apk:
        html, _ = asset(apk, '/')
        refs = re.findall(rb'(?:src|href)="(/assets/[^"]+)"', html)
        if not refs or not all(asset(apk, ref.decode()) for ref in refs):
            raise SystemExit('APK 中的网页资源不完整。')
        print('已读取', filename, flush=True)
        if opt.check:
            print('网页入口资源检查通过。')
            return
        port = 5190 if opt.lite else 5189
        with ThreadingHTTPServer(('127.0.0.1', port), Preview) as server:
            server.address = '127.0.0.1:' + str(port)
            server.apk = apk
            url = 'http://' + server.address + '/'
            print('仅此 Mac 可访问', url, flush=True)
            print('预览期间保持窗口打开，按 Control+C 退出。', flush=True)
            subprocess.run(['/usr/bin/open', url], check=False)
            server.serve_forever()

if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (BadZipFile, KeyError):
        raise SystemExit('无法读取 APK，请检查文件是否完整。') from None
    except OSError as err:
        raise SystemExit(f'无法启动（系统错误 {err.errno}），请检查端口占用和本机权限。') from None
PY
