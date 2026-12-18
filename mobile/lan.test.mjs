import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root } from '../tools/release-books.mjs';

const cwd = path.join(root, 'mobile/lan');
test('LAN sharing only serves verified files to paired peers on the selected subnet', () => {
  execFileSync('python3', ['-I', '-S', '-B', 'server_test.py'], { cwd });
});

test('LAN client rejects bad addresses, incomplete transfers and invalid track paths', t => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'livebook-transfer-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync('javac', ['--release', '11', '-encoding', 'UTF-8', '-d', dir, 'LanTransfer.java', 'LanTransferTest.java'], { cwd });
  execFileSync('java', ['-Djava.io.tmpdir=' + dir, '-cp', dir, 'app.livebook.lite.LanTransferTest'], { cwd });
});

test('LAN APK assets and Mac share use the same catalog and contain no embedded packs',
  { skip: !fs.existsSync(path.join(root, 'mobile/www/lan-catalog.json')) }, () => {
    const app = path.join(root, 'mobile/www'), share = path.join(root, 'mobile/lan-share');
    const json = fs.readFileSync(path.join(app, 'lan-catalog.json'), 'utf8');
    assert.equal(json, fs.readFileSync(path.join(share, 'catalog.json'), 'utf8'));
    assert(!fs.readdirSync(app, { recursive: true }).some(name => /^(voice|textbooks)\/|\.(?:pdf|zip)$/i.test(name)));
    assert(fs.statSync(path.join(share, '启动教材服务.command')).mode & 0o100);
    const verify = `
import hashlib, json, os, sys
from pathlib import Path
import serve
folder = Path(sys.argv[1])
for key, (relative, size, sha) in serve.read_catalog(folder).items():
    with serve.open_resource(folder, relative) as f:
        assert os.fstat(f.fileno()).st_size == size
        digest = hashlib.sha256()
        for chunk in iter(lambda: f.read(1048576), b''): digest.update(chunk)
        assert digest.hexdigest() == sha
`;
    execFileSync('python3', ['-I', '-S', '-B', '-c', 'import sys; sys.path.insert(0, sys.argv[2])\n' + verify, share, cwd], { cwd });
  });
