import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { englishAudio, readEnglishAudio } from './english-audio.mjs';
import { exportVoicePacks } from './voice-packs.mjs';
import { root, visibleBooks, lessonsOf } from '../tools/release-books.mjs';

const catalog = readEnglishAudio();
const skip = catalog ? false : 'No generated English audio in this checkout';
function scratch(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'livebook-voice-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('English lessons use identical timings and routes with either delivery mode', { skip }, t => {
  const out = scratch(t);
  const downloaded = englishAudio(true, true), embedded = englishAudio();
  assert.equal(englishAudio(false, true), false);
  for (const [source, lesson] of catalog.sources) {
    const js = fs.readFileSync(source, 'utf8');
    const patched = downloaded.transform(js, source).code;
    assert.ok(patched === embedded.transform(js, source).code);
    for (const clip of Object.keys(catalog.manifest[lesson].durations)) {
      assert.ok(patched.includes('/voice/' + lesson + '/' + clip + '.wav'));
    }
  }
  downloaded.writeBundle({ dir: out });
  assert.deepEqual(fs.readdirSync(out), []);
});

test('one reproducible, uncompressed, directly sliceable binary ZIP per English book', { skip }, t => {
  const out = scratch(t);
  const packs = exportVoicePacks(out);
  const books = visibleBooks.filter(book => book.id.startsWith('yingyu-'));
  assert.deepEqual(Object.keys(packs).sort(), books.map(book => book.id).sort());
  for (const book of books) {
    const pack = packs[book.id];
    assert.equal(pack.kind, 'audio');
    assert.equal(pack.file, 'audio/' + book.id + '.zip');
    const lessons = new Set(lessonsOf(book));
    const expected = catalog.tracks.filter(track => lessons.has(track.lesson))
      .map(track => 'voice/' + track.lesson + '/' + track.filename).sort();
    assert.deepEqual(pack.tracks.map(track => track.path), expected);
  }
  // Rewriting the same destination should preserve timestamps, hashes, sizes and offsets.
  assert.deepEqual(exportVoicePacks(out), packs);
  const verify = spawnSync('python3', ['-I', '-S', '-c', String.raw`
import hashlib, json, pathlib, sys, zipfile
out, voices = map(pathlib.Path, sys.argv[1:])
for pack in json.load(sys.stdin).values():
    p = out / pack['file']
    assert p.stat().st_size == pack['bytes']
    with p.open('rb') as f, zipfile.ZipFile(p) as z:
        digest = hashlib.sha256()
        for block in iter(lambda: f.read(1024*1024), b''):
            digest.update(block)
        assert digest.hexdigest() == pack['sha256']
        assert z.namelist() == [track['path'] for track in pack['tracks']]
        for track in pack['tracks']:
            name = track['path']
            entry = z.getinfo(name)
            assert entry.date_time == (1980, 1, 1, 0, 0, 0)
            assert entry.compress_type == zipfile.ZIP_STORED
            assert entry.file_size == entry.compress_size == track['length']
            f.seek(track['offset'])
            sliced = f.read(track['length'])
            assert sliced[:4] == b'RIFF' and sliced[8:12] == b'WAVE'
            assert sliced == z.read(name) == (voices / name[6:]).read_bytes()
`, out, path.join(root, 'mobile/.content/english')], { input: JSON.stringify(packs) });
  assert.equal(verify.status, 0, 'ZIP, digest or range verification failed');
});
