import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { visibleBooks, lessonsOf } from '../tools/release-books.mjs';
import { readEnglishAudio } from './english-audio.mjs';

// ZipFile writes the local header as soon as the entry is opened. Record the
// stream position there so a client can slice the WAV without parsing the ZIP.
const writePacks = String.raw`
import hashlib, json, os, shutil, stat, sys, tempfile, zipfile

result = {}
for book in json.load(sys.stdin):
    dest = book['dest']
    tracks = []
    fd, name = tempfile.mkstemp(dir=os.path.dirname(dest))
    try:
        with os.fdopen(fd, 'w+b') as raw:
            with zipfile.ZipFile(raw, 'w', compression=zipfile.ZIP_STORED, allowZip64=False) as archive:
                for track in book['tracks']:
                    entry = zipfile.ZipInfo(track['path'], (1980, 1, 1, 0, 0, 0))
                    entry.create_system = 3
                    entry.external_attr = 0o100644 << 16
                    entry.compress_type = zipfile.ZIP_STORED
                    fd = os.open(track['source'], os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0))
                    with os.fdopen(fd, 'rb') as src:
                        info = os.fstat(fd)
                        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                            raise ValueError('unsafe track')
                        with archive.open(entry, 'w') as out:
                            offset = raw.tell()
                            shutil.copyfileobj(src, out, 1024 * 1024)
                            length = raw.tell() - offset
                        if length != info.st_size or length != entry.file_size:
                            raise ValueError('incomplete track')
                    tracks.append({'path': entry.filename, 'offset': offset, 'length': length})
            size = raw.tell()
            raw.seek(0)
            digest = hashlib.sha256()
            for block in iter(lambda: raw.read(1024 * 1024), b''):
                digest.update(block)
        os.replace(name, dest)
    finally:
        if os.path.exists(name):
            os.unlink(name)
    result[book['id']] = dict(kind='audio', file=book['file'], bytes=size,
                              sha256=digest.hexdigest(), tracks=tracks)
json.dump(result, sys.stdout, separators=(',', ':'))
`;

function ensureFolder(folder) {
  const stat = fs.lstatSync(folder, { throwIfNoEntry: false });
  if (stat) {
    if (stat.isSymbolicLink() || !stat.isDirectory() || fs.realpathSync.native(folder) !== folder) {
      throw new Error('Unsafe audio output directory');
    }
    return;
  }
  ensureFolder(path.dirname(folder));
  fs.mkdirSync(folder);
}

export function exportVoicePacks(outDir) {
  const catalog = readEnglishAudio();
  if (!catalog) throw new Error('Generate the English audio index before exporting');
  const output = path.resolve(outDir);
  ensureFolder(path.join(output, 'audio'));
  const books = visibleBooks.filter(book => book.id.startsWith('yingyu-')).map(book => {
    if (!/^yingyu-[A-Za-z0-9_-]+$/.test(book.id)) throw new Error('Invalid English book id');
    const file = 'audio/' + book.id + '.zip';
    const dest = path.join(output, file);
    const existing = fs.lstatSync(dest, { throwIfNoEntry: false });
    if (existing && (!existing.isFile() || existing.nlink !== 1)) throw new Error('Unsafe audio pack destination');
    const lessons = new Set(lessonsOf(book));
    const tracks = catalog.tracks
      .filter(track => lessons.has(track.lesson))
      .map(({ lesson, filename, source }) => ({ path: 'voice/' + lesson + '/' + filename, source }))
      .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    if (!tracks.length) throw new Error('No English audio tracks for ' + book.id);
    return { id: book.id, file, dest, tracks };
  });
  const result = spawnSync('python3', ['-I', '-S', '-c', writePacks], {
    input: JSON.stringify(books), encoding: 'utf8',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const reason = result.stderr.match(/\b(?:\w+Error|BadZipFile|LargeZipFile)\b/g)?.at(-1);
    throw new Error('Could not create English audio ZIPs' + (reason ? ' (' + reason + ')' : ''));
  }
  return JSON.parse(result.stdout);
}
