"""No listeners or network discovery. Run with python3 -I -S -B server_test.py."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).absolute().parent
spec = importlib.util.spec_from_file_location('livebook_server', HERE / 'serve.py')
serve = importlib.util.module_from_spec(spec)
spec.loader.exec_module(serve)

# All addresses and codes here are synthetic fixtures.
NETWORK = '192.168.47.0/24'
PEER = '192.168.47.21'
AUTH = b'X-LiveBook-Code: 000012\r\n'


class FakeSocket:
    def __init__(self, request):
        self.request = request
        self.output = io.BytesIO()

    def makefile(self, *args):
        return io.BytesIO(self.request)

    def sendall(self, data):
        self.output.write(data)


class ServerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=HERE)
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.files = {'a-1': ('pdf', 'books/a-1.pdf', b'%PDF-fixture\r\n\x80'),
                      'b_2': ('audio', 'audio/b_2.zip', b'PK\x03\x04\x00fixture')}
        self.entries = {}
        for key, (kind, filename, data) in self.files.items():
            target = self.folder / filename
            target.parent.mkdir()
            target.write_bytes(data)
            self.entries[key] = dict(kind=kind, file=filename, bytes=len(data),
                                     sha256=hashlib.sha256(data).hexdigest())
        self.catalog = self.folder / 'catalog.json'
        self.catalog.write_text(json.dumps(self.entries))
        self.handler = serve.make_handler(self.folder, NETWORK, '000012')

    def get(self, uri='/resources/a-1', headers=AUTH, peer=PEER, method='GET'):
        req = (f'{method} {uri} HTTP/1.1\r\nHost: fixture\r\n'.encode('ascii')
               + headers + b'\r\n')
        sock = FakeSocket(req)
        self.handler(sock, (peer, 1), None)
        head, body = sock.output.getvalue().split(b'\r\n\r\n', 1)
        self.assertIn(b'Content-Length: ' + str(len(body)).encode(), head)
        for forbidden in (b'Access-Control-', b'Content-Encoding:', b'Server:', b'Location:'):
            self.assertNotIn(forbidden, head)
        return int(head.split()[1]), body

    def test_exact_raw_bytes(self):
        for key, (_, _, data) in self.files.items():
            self.assertEqual(self.get('/resources/' + key), (200, data))

    def test_authentication(self):
        for invalid in (b'', b'X-LiveBook-Code: 12\r\n', AUTH + AUTH,
                        b'X-LiveBook-Code: 0000000000000012\r\n'):
            self.assertEqual(self.get(headers=invalid), (403, b''))
        self.assertEqual(self.get(peer='192.168.48.21'), (403, b''))
        self.assertEqual(self.get()[0], 200)

    def test_limit_and_recovery(self):
        with patch.object(serve.time, 'monotonic', return_value=100) as clock:
            for _ in range(5):
                self.assertEqual(self.get(headers=b'')[0], 403)
            self.assertEqual(self.get()[0], 429)
            self.assertEqual(self.get(peer='192.168.47.22')[0], 200)
            clock.return_value += 61
            self.assertEqual(self.get()[0], 200)

    def test_strict_path_and_method(self):
        for uri in ('/', '/catalog.json', '/books/a-1.pdf', '//resources/a-1',
                    '/resources/../catalog.json', '/resources/%2e%2e', '/resources/a-1?q=1',
                    '/resources/invalid', '/resources/a-1/', 'https://fixture/resources/a-1'):
            self.assertEqual(self.get(uri), (404, b''))
        for method in ('HEAD', 'POST', 'OPTIONS', 'CONNECT'):
            self.assertGreaterEqual(self.get(method=method)[0], 400)

    def test_file_change_and_links(self):
        book = self.folder / 'books/a-1.pdf'
        original = book.read_bytes()
        book.write_bytes(b'X' * len(original))
        self.assertEqual(self.get(), (409, b''))
        other = self.folder / 'other'
        other.write_bytes(original)
        book.unlink()
        book.symlink_to(other)
        self.assertEqual(self.get(), (404, b''))
        book.unlink()
        other.rename(book)
        book.parent.rename(self.folder / 'saved')
        book.parent.symlink_to(self.folder / 'saved', target_is_directory=True)
        self.assertEqual(self.get(), (404, b''))

    def test_unsafe_catalog_or_subnet(self):
        with self.assertRaises(ValueError):
            serve.make_handler(self.folder, '0.0.0.0/0', '000012')
        self.entries['a-1']['file'] = '../other.pdf'
        self.catalog.write_text(json.dumps(self.entries))
        with self.assertRaises(ValueError):
            serve.read_catalog(self.folder)
        saved = self.folder / 'saved.json'
        self.catalog.rename(saved)
        self.catalog.symlink_to(saved)
        with self.assertRaises(OSError):
            serve.read_catalog(self.folder)

    def test_mock_interfaces(self):
        raw = ('lo0: flags=1<UP,LOOPBACK>\n\tinet 127.0.0.1 netmask 0xff000000\n'
               'en0: flags=12<UP,RUNNING>\n\tinet 192.168.47.2 netmask 0xffffff00\n'
               'en1: flags=12<UP,RUNNING>\n\tinet 10.40.5.7 netmask 0xffffff00\n\tstatus: inactive\n'
               'en2: flags=12<UP,RUNNING>\n\tinet 203.0.113.7 netmask 0xffffff00\n'
               'utun0: flags=12<UP,POINTOPOINT>\n\tinet 10.20.1.5 netmask 0xffffff00\n')
        self.assertEqual(serve.interfaces(raw), [('en0', '192.168.47.2', serve.IPv4Network(NETWORK))])


if __name__ == '__main__':
    unittest.main()
