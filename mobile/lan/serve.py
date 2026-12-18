"""LiveBook's local, read-only HTTPS resource server for macOS (Python 3.9+)."""
import argparse
from collections import deque
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Network
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import ssl
import stat
import subprocess
import sys
import tempfile
import threading
import time


LAN = tuple(map(IPv4Network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')))
LOCAL_TEST = IPv4Network('127.0.0.1/32')
ID = r'[A-Za-z0-9_-]{1,96}'
PORT = 8765


def interfaces(text):
    """Parse macOS ifconfig locally. Never make an outbound route probe."""
    result = []
    for block in re.split(r'(?m)(?=^[\w.-]+: flags=)', text):
        match = re.match(r'([\w.-]+): flags=\w+<([^>]+)>', block)
        if not match:
            continue
        flags = set(match[2].split(','))
        if 'UP' not in flags or flags & {'LOOPBACK', 'POINTOPOINT'} or 'status: inactive' in block:
            continue
        for addr, mask in re.findall(r'\binet ([\d.]+) netmask ([\da-fA-Fx.]+)', block):
            if mask.startswith('0x'):
                mask = str(IPv4Address(int(mask, 16)))
            network = IPv4Network((addr, mask), strict=False)
            if any(network.subnet_of(group) for group in LAN):
                result.append((match[1], addr, network))
    return result


def select_interface(host):
    raw = subprocess.check_output(['/sbin/ifconfig', '-a'], stderr=subprocess.DEVNULL, text=True)
    choices = [item for item in interfaces(raw) if host is None or item[1] == host]
    if not choices:
        raise ValueError('No private IPv4 interface')
    if len(choices) > 1:
        options = '  '.join(f'{i}. {item[0]} ({item[1]})' for i, item in enumerate(choices, 1))
        index = int(input(f'请选择与手机连接同一网络的网卡  {options}\n输入编号（默认 1）> ') or '1')
        if not 1 <= index <= len(choices):
            raise ValueError('Unknown interface')
        return choices[index - 1][1:]
    return choices[0][1:]


def create_tls(host):
    address = IPv4Address(host)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    with tempfile.TemporaryDirectory(prefix='livebook-tls-') as work:
        folder = Path(work)
        cert, key, conf = (folder / name for name in ('cert.pem', 'key.pem', 'req.cnf'))
        conf.write_text(
            '[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=server\n'
            '[dn]\nCN=LiveBook\n[server]\nbasicConstraints=critical,CA:FALSE\n'
            'keyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n'
            f'subjectAltName=IP:{address}\n', encoding='ascii')
        subprocess.run(['/usr/bin/openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-sha256',
                        '-nodes', '-days', '1', '-config', str(conf),
                        '-keyout', str(key), '-out', str(cert)],
                       cwd=work, env={'HOME': work, 'RANDFILE': str(folder / '.rnd')},
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, check=True)
        context.load_cert_chain(str(cert), str(key))
        der = ssl.PEM_cert_to_DER_cert(cert.read_text(encoding='ascii'))
        prefix = int.from_bytes(hashlib.sha256(der).digest()[:4], 'big')
    return context, f'{prefix:010d}'


def open_resource(folder, relative):
    """Open each directory relative to its parent FD; never resolve a symlink."""
    flags = os.O_RDONLY | os.O_NOFOLLOW
    parts = (Path(folder).absolute() / relative).parts
    directory = os.open('/', flags | os.O_DIRECTORY)
    try:
        for name in parts[1:-1]:
            child = os.open(name, flags | os.O_DIRECTORY, dir_fd=directory)
            os.close(directory)
            directory = child
        fd = os.open(parts[-1], flags | os.O_NONBLOCK, dir_fd=directory)
    finally:
        os.close(directory)
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        os.close(fd)
        raise ValueError('Unsafe file')
    return os.fdopen(fd, 'rb')


def read_catalog(folder):
    with open_resource(folder, 'catalog.json') as src:
        catalog = json.load(src)
    entries = {}
    if not isinstance(catalog, dict) or not catalog:
        raise ValueError('Invalid catalog')
    for key, item in catalog.items():
        if not re.fullmatch(ID, key) or not isinstance(item, dict):
            raise ValueError('Invalid resource')
        expected = {'pdf': f'books/{key}.pdf', 'audio': f'audio/{key}.zip'}.get(item.get('kind'))
        if (not expected or item.get('file') != expected or type(item.get('bytes')) is not int
                or item['bytes'] <= 0 or not re.fullmatch(r'[a-f0-9]{64}', item.get('sha256', ''))):
            raise ValueError('Invalid resource metadata')
        entries[key] = (expected, item['bytes'], item['sha256'])
    return entries


def make_handler(folder, network, code):
    subnet = IPv4Network(network)
    if subnet != LOCAL_TEST and not any(subnet.subnet_of(group) for group in LAN):
        raise ValueError('Expected a private network')
    if not re.fullmatch('[0-9]{6}', code):
        raise ValueError('Expected six decimal digits')
    secret = code.encode('ascii')
    entries = read_catalog(folder)
    failures = deque()
    lock = threading.Lock()

    class ResourceHandler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def respond(self, status, length=0):
            self.close_connection = True
            self.send_response_only(status)
            self.send_header('Content-Length', str(length))
            self.send_header('Connection', 'close')
            self.send_header('Cache-Control', 'no-store')
            if status == 200:
                self.send_header('Content-Type', 'application/octet-stream')
            if status == 429:
                self.send_header('Retry-After', '60')
            self.end_headers()

        def send_error(self, code, message=None, explain=None):
            self.respond(code)

        def authorized(self, peer):
            headers = self.headers.get_all('X-LiveBook-Code', [])
            candidate = headers[0].encode('latin-1') if len(headers) == 1 else b''
            with lock:
                now = time.monotonic()
                while failures and now - failures[0][0] >= 60:
                    failures.popleft()
                if len(failures) >= 30 or sum(ip == peer for _, ip in failures) >= 5:
                    return 429
                if not hmac.compare_digest(secret, candidate):
                    failures.append((now, peer))
                    return 403
            return 200

        def do_GET(self):
            peer = self.client_address[0]
            if IPv4Address(peer) not in subnet:
                return self.respond(403)
            status = self.authorized(peer)
            if status != 200:
                return self.respond(status)
            # Check the original target: some Python versions normalize leading //.
            match = re.fullmatch(r'GET /resources/(' + ID + r') HTTP/1\.[01]', self.requestline)
            if not match or match[1] not in entries:
                return self.respond(404)
            relative, length, expected = entries[match[1]]
            try:
                src = open_resource(folder, relative)
            except (OSError, ValueError):
                return self.respond(404)
            with src:
                if os.fstat(src.fileno()).st_size != length:
                    return self.respond(409)
                digest = hashlib.sha256()
                for block in iter(lambda: src.read(1024 * 1024), b''):
                    digest.update(block)
                if digest.hexdigest() != expected:
                    return self.respond(409)
                src.seek(0)
                self.respond(200, length)
                shutil.copyfileobj(src, self.wfile, 256 * 1024)

    return ResourceHandler


def build_server(host, port, folder, network, code, context):
    subnet = IPv4Network(network)
    if IPv4Address(host) not in subnet:
        raise ValueError('Address outside selected network')
    handler = make_handler(folder, subnet, code)

    class Server(ThreadingHTTPServer):
        def verify_request(self, request, client_address):
            return IPv4Address(client_address[0]) in subnet

        def get_request(self):
            conn, addr = super().get_request()
            conn.settimeout(20)
            # Negotiate in the client thread so a stalled peer cannot block accept().
            return context.wrap_socket(conn, server_side=True, do_handshake_on_connect=False), addr

        def handle_error(self, request, client_address):
            pass

    return Server((str(IPv4Address(host)), port), handler)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host')
    args = parser.parse_args()
    if not sys.stdout.isatty():
        raise SystemExit('请在本机终端启动，以便安全显示配对码。')
    host, network = select_interface(args.host)
    context, prefix = create_tls(host)
    code = f'{secrets.randbelow(1_000_000):06d}'
    digits = prefix + code
    with build_server(host, PORT, Path(__file__).absolute().parent, network, code, context) as server:
        print(f'电脑 IPv4 地址  {host}')
        print('手机书架 → 教材下载，输入上方地址和下方配对码。服务重启后请用新码。')
        print('配对码  ' + ' '.join(digits[i:i + 4] for i in range(0, 16, 4)), flush=True)
        server.serve_forever()


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError, TypeError, EOFError, subprocess.SubprocessError):
        raise SystemExit('启动失败，请检查本机局域网连接、资源清单和 8765 端口。') from None
