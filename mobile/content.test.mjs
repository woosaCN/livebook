import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { englishAudio } from './english-audio.mjs';
import { verifyTextbooks, getTextbooks } from './textbooks.mjs';
import { root, visibleBooks, lessonsOf } from '../tools/release-books.mjs';

test('Lite mode stays independent of books and generated voice tracks', async () => {
  assert.deepEqual(await getTextbooks(false), {});
  assert.equal(englishAudio(false), false);
});

test('Bundled textbooks must match the approved files and catalog', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'book-verify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'textbooks'));
  const id = visibleBooks[0].id;
  const data = Buffer.from('%PDF-1.4\n' + 'A'.repeat(96));
  const name = 'textbooks/' + id + '.pdf';
  const file = path.join(dir, name);
  const index = { [id]: { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') } };
  fs.writeFileSync(file, data);
  assert.ok(verifyTextbooks(dir, index).has(name));
  fs.writeFileSync(file, Buffer.alloc(data.length));
  assert.throws(() => verifyTextbooks(dir, index), /Mismatched/);
  assert.throws(() => verifyTextbooks(dir, { unknown: index[id] }), /Invalid textbook/);
  fs.unlinkSync(file);
  const fixture = path.join(dir, 'fixture');
  fs.writeFileSync(fixture, data);
  fs.symlinkSync(fixture, file);
  assert.throws(() => verifyTextbooks(dir, index), /Invalid textbook/);
});

const audio = path.join(root, 'mobile/.content/english/index.json');
test('All published English lessons resolve local paragraph and vocabulary WAVs', { skip: !fs.existsSync(audio) }, () => {
  const plugin = englishAudio(true);
  const index = JSON.parse(fs.readFileSync(audio));
  for (const id of visibleBooks.filter(b => b.id.startsWith('yingyu-')).flatMap(lessonsOf)) {
    const file = path.join(root, 'src/lessons', id + '.js');
    const original = fs.readFileSync(file, 'utf8');
    const { code } = plugin.transform(original, file);
    assert.notEqual(original, code);
    for (const key of Object.keys(index[id].timings)) {
      assert.ok(code.includes('/voice/' + id + '/' + key + '.wav'));
      assert.ok(code.includes('/voice/' + id + '/words_' + key + '.wav'));
    }
  }
});
