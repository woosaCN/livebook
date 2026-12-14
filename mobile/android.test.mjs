import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handleBack } from './back.js';
import { verifyAssets, pdfDirs } from './assets.mjs';
import { visibleBooks, coverSizes } from '../tools/release-books.mjs';

test('Android back closes dialogs and controls before leaving a lesson', () => {
  const calls = [];
  const layers = new Map([
    ['dialog[open]', { close: () => calls.push('dialog') }],
    ['.help-card .hc-x', { click: () => calls.push('help') }],
    ['#drawer:not([hidden]) [data-close]', { click: () => calls.push('drawer') }],
    ['#btn-shelf', { onclick: true, click: () => calls.push('shelf') }],
  ]);
  const doc = { querySelector: key => layers.get(key) };
  const live = { isOpen: true, close: () => calls.push('lesson') };
  function back() { handleBack(doc, { live }, () => calls.push('minimize')); }
  for (const key of ['dialog[open]', '.help-card .hc-x', '#drawer:not([hidden]) [data-close]']) {
    back();
    layers.delete(key);
  }
  back();
  live.isOpen = false;
  back();
  layers.set('#home', {});
  back();
  assert.deepEqual(calls, ['dialog', 'help', 'drawer', 'lesson', 'shelf', 'minimize']);
});

test('Android back returns from a geography topic and collapses an open shelf', () => {
  let result;
  const doc = { querySelector: () => null };
  handleBack(doc, { world: { state: 'topic', toHub() { result = 'hub'; } } });
  assert.equal(result, 'hub');
  doc.querySelector = key => key === '#home' ? {} :
    key === '.home-foot button:not([hidden])' ? { click() { result = 'shelf'; } } : null;
  handleBack(doc);
  assert.equal(result, 'shelf');
});

test('Lite bundle requires covers, worker resources and entry scripts, rejects web files and documents', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'livebook-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function put(file, value = 'fixture') {
    const dest = path.join(dir, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, value);
    return dest;
  }
  put('index.html', '<script type="module" src="/assets/app.js"></script>');
  put('assets/app.js');
  for (const kind of pdfDirs) put('pdfjs/' + kind + '/fixture.bin');
  for (const b of visibleBooks) {
    put(b.base + 'book.json', '{}');
    for (const size of coverSizes) put(b.base + size + '/000.jpg');
  }
  verifyAssets(dir);
  for (const file of ['.env', '_worker.js', '_headers', 'offline.zip', 'old/backup.pdf', 'fake.keystore',
    'books/sample/lo/001.jpg']) {
    const f = put(file);
    assert.throws(() => verifyAssets(dir));
    fs.unlinkSync(f);
  }
  const first = visibleBooks[0].base;
  fs.unlinkSync(path.join(dir, first, 'mid/000.jpg'));
  assert.throws(() => verifyAssets(dir));
  put(first + 'mid/000.jpg');
  fs.unlinkSync(path.join(dir, 'assets/app.js'));
  assert.throws(() => verifyAssets(dir));
});
