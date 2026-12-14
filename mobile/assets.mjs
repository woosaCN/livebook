import fs from 'node:fs';
import { verifyTextbooks } from './textbooks.mjs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, visibleBooks, coverSizes, checkCovers } from '../tools/release-books.mjs';

export const pdfDirs = ['cmaps', 'standard_fonts', 'wasm', 'iccs'];

function source(relative, optional = false) {
  let file = root;
  for (const name of relative.split('/')) {
    if (!name || name === '.' || name === '..' || /[\\:]/.test(name)) throw new Error('Invalid asset path');
    file = path.join(file, name);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat && optional) return null;
    if (!stat || stat.isSymbolicLink()) throw new Error('Missing asset or unexpected symbolic link: ' + relative);
  }
  return file;
}

// The public directory may also contain locally generated textbook pages and website downloads.
export function stageAssets(out) {
  function copy(from, to) {
    const dest = path.join(out, to);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(from, dest, fs.constants.COPYFILE_EXCL);
  }
  function tree(from, to, pattern) {
    for (const item of fs.readdirSync(source(from), { withFileTypes: true })) {
      if (item.name.startsWith('.')) continue;
      const child = from + '/' + item.name, dest = to + '/' + item.name;
      if (item.isDirectory()) tree(child, dest, pattern);
      else if (item.isFile() && pattern.test(item.name)) copy(source(child), dest);
      else if (item.isSymbolicLink()) throw new Error('Unexpected media link');
    }
  }
  for (const kind of ['audio', 'english']) {
    tree('public/' + kind, kind, /\.(?:m4a|ogg|mp3|wav|webp|png|jpe?g|glb|json)$/i);
  }
  for (const kind of pdfDirs) {
    tree('node_modules/pdfjs-dist/' + kind, 'pdfjs/' + kind, /^(?:LICENSE.*|.*\.(?:bcmap|pfb|ttf|otf|wasm|js|icc|icm))$/i);
  }
  const rows = [];
  for (const book of visibleBooks) {
    if (!/^[a-zA-Z0-9_-]+$/.test(book.id) || book.base !== '/books/' + book.id + '/') {
      throw new Error('Unexpected book directory');
    }
    const folder = 'books/' + book.id;
    copy(source('public/' + folder + '/book.json'), folder + '/book.json');
    for (const size of coverSizes) {
      const rel = folder + '/' + size + '/000.jpg';
      const file = source('public/' + rel, true);
      if (file && fs.statSync(file).size) copy(file, rel);
    }
    rows.push(book.id + '\t' + book.title.replace(/\s+/g, ' ').trim());
  }
  execFileSync('java', ['-Djava.awt.headless=true', path.join(root, 'mobile/Covers.java'), path.join(out, 'books')],
    { input: rows.join('\n') + '\n', stdio: ['pipe', 'inherit', 'inherit'] });
  checkCovers(out);
}

export function verifyAssets(out, textbooks = {}) {
  const allowedPdfs = verifyTextbooks(out, textbooks);
  checkCovers(out);
  for (const book of visibleBooks) {
    const manifest = path.join(out, 'books', book.id, 'book.json');
    if (!fs.statSync(manifest).size) throw new Error('Missing book metadata');
  }
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  const entry = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
  if (!entry.length || entry.some(([, file]) => !fs.existsSync(path.join(out, file)))) throw new Error('Missing app bundle');
  for (const kind of pdfDirs) {
    if (!fs.readdirSync(path.join(out, 'pdfjs', kind)).some(f => !/^license/i.test(f))) throw new Error('Missing PDF.js assets: ' + kind);
  }
  for (const f of fs.readdirSync(out, { recursive: true })) {
    const file = f.split(path.sep).join('/');
    if (allowedPdfs.has(file)) continue;
    if (/(?:^|\/)(?:_worker\.js|_routes\.json|_headers|\.env.*|offline[^/]*\.(?:zip|html)|.*\.(?:pdf|zip|jks|pem|keystore))$/i.test(file)) {
      throw new Error('Unexpected file in Android output: ' + file);
    }
    if (/^books\/[^/]+\/(?:hi|mid|lo)\/.+/.test(file) && !file.endsWith('/000.jpg')) throw new Error('Unexpected book page');
  }
  console.log('Android assets verified:', visibleBooks.length, 'books,', coverSizes.length * visibleBooks.length, 'covers,', allowedPdfs.size, 'bundled textbooks.');
}
