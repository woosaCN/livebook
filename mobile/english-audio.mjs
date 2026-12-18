import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { root, visibleBooks, lessonsOf } from '../tools/release-books.mjs';

const fail = message => { throw new Error('Android English audio: ' + message); };
const sameKeys = (value, keys) => value && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));

// Only follow validated, project-relative components. Never copy the source index or voice cache.
function input(parts, optional = false) {
  let file = root;
  for (const [i, part] of parts.entries()) {
    if (!/^[A-Za-z0-9_.-]+$/.test(part) || part === '.' || part === '..') fail('invalid path');
    file = path.join(file, part);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat && optional) return null;
    if (!stat || stat.isSymbolicLink() ||
        (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1)) {
      fail('missing or unsafe asset at ' + parts.join('/'));
    }
  }
  return file;
}

function checkWav(file, duration) {
  // english_voice.py emits a canonical mono PCM WAV, with a 44-byte header.
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const h = Buffer.alloc(44);
    if (fs.readSync(fd, h) !== 44 || h.toString('ascii', 0, 4) !== 'RIFF' ||
        h.toString('ascii', 8, 16) !== 'WAVEfmt ' || h.readUInt16LE(20) !== 1 ||
        h.readUInt16LE(22) !== 1 || h.readUInt16LE(34) !== 16 || h.toString('ascii', 36, 40) !== 'data' ||
        h.readUInt32LE(40) + 44 !== fs.fstatSync(fd).size || !Number.isFinite(duration) ||
        duration <= 0 || !h.readUInt32LE(24) ||
        Math.abs(h.readUInt32LE(40) / (2 * h.readUInt32LE(24)) - duration) > .001) {
      fail('invalid WAV or stale duration: ' + path.basename(file));
    }
  } finally { fs.closeSync(fd); }
}

function checkRanges(ranges, duration) {
  let previous = 0;
  for (const pair of ranges) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isFinite) ||
        pair[0] < previous || pair[1] <= pair[0]) fail('invalid audio offsets');
    previous = pair[1];
  }
  if (!previous || duration < previous + .15) fail('missing playback tail');
}

// Lessons store JSON objects followed by other JavaScript on the same line.
// Find the end of the object without evaluating any of that JavaScript.
function jsonField(text, start) {
  if (text[start] !== '{') fail('expected an object');
  let depth = 0, quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted && c === '\\') { i++; continue; }
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) {
      try { return { value: JSON.parse(text.slice(start, i + 1)), end: i + 1 }; }
      catch { fail('invalid lesson JSON'); }
    }
  }
  fail('unterminated lesson object');
}

function patchLesson(code, lesson, index) {
  const edits = [];
  function change(start, update) {
    const { value, end } = jsonField(code, start);
    edits.push([start, end, JSON.stringify(update(value))]);
  }
  function after(marker) {
    const start = code.indexOf(marker);
    if (start < 0 || code.indexOf(marker, start + marker.length) !== -1) fail('unexpected lesson format: ' + lesson);
    return start + marker.length;
  }
  function retime(para, key) {
    const times = index.timings[key];
    if (times?.length !== para.words.length) fail('word count mismatch: ' + lesson + '/' + key);
    para.words.forEach((word, i) => { [word.s, word.e] = times[i]; });
    return para;
  }

  const start = after('const PARA_DATA = {');
  const end = code.indexOf('\n};', start);
  if (end < 0) fail('missing paragraph table');
  const keys = [];
  for (const match of code.slice(start, end).matchAll(/^[ \t]*(p\d+):[ \t]*(?=\{)/gm)) {
    const key = match[1];
    keys.push(key);
    change(start + match.index + match[0].length, para => retime(para, key));
  }
  if (lesson === 'u7stage') {
    keys.push('p5');
    change(after('let WORDS = '), para => {
      // The original fifth paragraph splits word 16 into two separately animated pieces.
      const old = para.words[16], [s, e] = index.timings.p5[16];
      const from = after('let PIECE = '), to = code.indexOf(';', from);
      let count = 0;
      const pieces = code.slice(from, to).replace(/\b([se]):\s*(\d+(?:\.\d+)?)/g, (_, prop, time) => {
        count++;
        const fraction = (Number(time) - old.s) / (old.e - old.s);
        if (!(fraction >= 0 && fraction <= 1)) fail('unexpected split-word time');
        return prop + ': ' + (s + fraction * (e - s)).toFixed(5);
      });
      if (to < 0 || count !== 4) fail('unexpected split-word format');
      edits.push([from, to, pieces]);
      return retime(para, 'p5');
    });
  }
  if (!sameKeys(index.timings, keys)) fail('incomplete paragraph table: ' + lesson);
  change(after('const WAUD = '), original => {
    if (!sameKeys(original, keys) ||
        keys.some(k => !sameKeys(index.wordAudio[k], Object.keys(original[k])))) fail('word index mismatch: ' + lesson);
    return index.wordAudio;
  });

  const routes = {};
  for (const name of Object.keys(index.durations)) routes[name + '.m4a'] = '/voice/' + lesson + '/' + name + '.wav';
  const resolver = 'const audioUrl = (name) => fileUrl(AUD + name);';
  const at = after(resolver);
  edits.push([at - resolver.length, at, 'const audioUrl = (name) => fileUrl((' + JSON.stringify(routes) + ')[name] ?? (AUD + name));']);
  for (const [a, b, value] of edits.sort((a, b) => b[0] - a[0])) code = code.slice(0, a) + value + code.slice(b);
  if (!keys.includes('p5')) code = code.replace("audio.src = audioUrl('p5.m4a');", "audio.src = audioUrl('p1.m4a');");
  return code;
}

// Validate the same release, source hashes and timings for both delivery modes.
export function readEnglishAudio() {
  const base = ['mobile', '.content', 'english'];
  const file = input([...base, 'index.json'], true);
  if (!file) return false;
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { fail('cannot read generated index'); }
  const lessons = new Set(visibleBooks.filter(book => book.id.startsWith('yingyu-')).flatMap(lessonsOf));
  if (!lessons.size || !sameKeys(manifest, [...lessons])) fail('regenerate audio for the current release');
  const sources = new Map(), tracks = [];
  for (const lesson of lessons) {
    if (!/^[A-Za-z0-9_-]+$/.test(lesson)) fail('invalid lesson identifier');
    const source = input(['src', 'lessons', lesson + '.js']);
    const index = manifest[lesson];
    if (createHash('sha256').update(fs.readFileSync(source)).digest('hex') !== index.source) {
      fail('regenerate audio for changed lesson: ' + lesson);
    }
    sources.set(source.replaceAll('\\', '/'), lesson);
    const keys = Object.keys(index.timings);
    if (!keys.length || !sameKeys(index.wordAudio, keys) ||
        !sameKeys(index.durations, keys.flatMap(k => [k, 'words_' + k]))) fail('track count mismatch: ' + lesson);
    for (const key of keys) {
      if (!/^p[1-9]\d*$/.test(key)) fail('invalid paragraph key');
      checkRanges(index.timings[key], index.durations[key]);
      // Numeric vocabulary keys are enumerated before strings in JavaScript.
      const offsets = Object.values(index.wordAudio[key]).sort((a, b) => a[0] - b[0]);
      checkRanges(offsets, index.durations['words_' + key]);
      for (const name of [key, 'words_' + key]) {
        const filename = name + '.wav';
        const parts = [...base, lesson, filename];
        const source = input(parts);
        checkWav(source, index.durations[name]);
        tracks.push({ parts, lesson, filename, source });
      }
    }
  }
  return { lessons, sources, manifest, tracks };
}

export function englishAudio(enabled = true, downloadable = false) {
  if (!enabled) return false;
  const catalog = readEnglishAudio();
  if (!catalog) {
    if (downloadable) fail('generate the audio index before building downloadable audio');
    return false;
  }
  const { lessons, sources, manifest, tracks } = catalog;
  const processed = new Set();
  return {
    name: 'livebook-android-english-audio',
    enforce: 'pre',
    transform(code, id) {
      const lesson = sources.get(id.replaceAll('\\', '/'));
      if (!lesson) return null;
      const patched = patchLesson(code, lesson, manifest[lesson]);
      processed.add(lesson);
      return { code: patched, map: null };
    },
    writeBundle({ dir }) {
      if (!dir || processed.size !== lessons.size) fail('not all English lessons were bundled');
      const out = path.resolve(dir);
      if (fs.realpathSync.native(out) !== out) fail('unexpected output link');
      if (downloadable) {
        if (fs.lstatSync(path.join(out, 'voice'), { throwIfNoEntry: false })) fail('unexpected bundled voice directory');
        console.log('Android English audio:', processed.size, 'lessons,', tracks.length, 'downloadable tracks.');
        return;
      }
      for (const { parts, lesson, filename } of tracks) {
        const folder = path.join(out, 'voice', lesson);
        for (const target of [path.dirname(folder), folder]) {
          const stat = fs.lstatSync(target, { throwIfNoEntry: false });
          if (!stat) fs.mkdirSync(target);
          else if (!stat.isDirectory() || stat.isSymbolicLink()) fail('unsafe output folder');
        }
        fs.copyFileSync(input(parts), path.join(folder, filename), fs.constants.COPYFILE_EXCL);
      }
      console.log('Android English audio:', processed.size, 'lessons,', tracks.length, 'WAV files.');
    },
  };
}
