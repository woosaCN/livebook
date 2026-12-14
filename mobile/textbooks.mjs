import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { layoutFor } from './edition-layout.mjs';
import { root, visibleBooks } from '../tools/release-books.mjs';

const folder = path.join(root, 'mobile/.content/textbooks');
const ids = new Set(visibleBooks.map(book => book.id));

function digest(data) {
  return createHash('sha256').update(data).digest('hex');
}

function readRegular(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size < 64) throw new Error('Invalid textbook file');
  return fs.readFileSync(file);
}

export async function getTextbooks(enabled) {
  const index = {};
  if (!enabled) return index;
  for (const dir of [path.dirname(folder), folder]) {
    const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!stat) return index;
    if (!stat.isDirectory()) throw new Error('Expected a local textbook directory');
  }
  const files = fs.readdirSync(folder).filter(file => !file.startsWith('.'));
  if (!files.length) return index;
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  for (const file of files) {
    const id = file.slice(0, -4);
    if (!/^[a-zA-Z0-9_-]+\.pdf$/.test(file) || !ids.has(id)) throw new Error('Unrecognized textbook in staged directory');
    const data = readRegular(path.join(folder, file));
    if (data.toString('ascii', 0, 5) !== '%PDF-') throw new Error('Invalid PDF header: ' + id);
    const base = JSON.parse(fs.readFileSync(path.join(root, 'public/books', id, 'book.json')));
    const sha256 = digest(data);
    const layout = layoutFor(id, sha256);
    const pageCount = layout?.pageCount ?? base.pageCount;
    const bytes = data.length;
    const task = getDocument({ data: new Uint8Array(data), isEvalSupported: false, verbosity: 0, stopAtErrors: true });
    try {
      const doc = await task.promise;
      if (doc.numPages !== pageCount) throw new Error('Page count mismatch for ' + id + ': expected ' + pageCount + ', got ' + doc.numPages);
      for (const n of [1, Math.ceil(pageCount / 2), pageCount]) {
        const page = await doc.getPage(n);
        if (!page.view || page.view.length !== 4) throw new Error('Unreadable page in ' + id);
        page.cleanup();
      }
      index[id] = { pages: pageCount, bytes, sha256, ...(layout && { layout }) };
    } finally {
      await task.destroy();
    }
  }
  return index;
}

async function renderCovers(pdf, folder) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const assets = path.join(root, 'node_modules/pdfjs-dist');
  const task = getDocument({ data: new Uint8Array(readRegular(pdf)), isEvalSupported: false, verbosity: 0,
    cMapUrl: path.join(assets, 'cmaps/'), cMapPacked: true, standardFontDataUrl: path.join(assets, 'standard_fonts/'),
    wasmUrl: path.join(assets, 'wasm/'), iccUrl: path.join(assets, 'iccs/') });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    for (const [key, width] of [['lo', 225], ['mid', 375], ['hi', 750]]) {
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const target = doc.canvasFactory.create(width, Math.ceil(viewport.height));
      try {
        await page.render({ canvas: target.canvas, viewport, background: '#ffffff' }).promise;
        fs.writeFileSync(path.join(folder, key, '000.jpg'), target.canvas.toBuffer('image/jpeg', 90));
      } finally { doc.canvasFactory.destroy(target); }
    }
  } finally { await task.destroy(); }
}

export async function stageTextbooks(out, index) {
  if (!Object.keys(index).length) return;
  const dest = path.join(out, 'textbooks');
  fs.mkdirSync(dest);
  for (const id of Object.keys(index)) {
    if (!ids.has(id)) throw new Error('Unrecognized book');
    const name = id + '.pdf';
    const pdf = path.join(dest, name);
    fs.copyFileSync(path.join(folder, name), pdf, fs.constants.COPYFILE_EXCL);
    const bookDir = path.join(out, 'books', id);
    await renderCovers(pdf, bookDir);
    if (index[id].layout) {
      const manifest = path.join(bookDir, 'book.json');
      const base = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      fs.writeFileSync(manifest, JSON.stringify({ ...base, ...index[id].layout }));
    }
  }
}

export function verifyTextbooks(out, index) {
  const allowed = new Set();
  for (const [id, expected] of Object.entries(index)) {
    if (!ids.has(id) || !fs.lstatSync(path.join(out, 'textbooks')).isDirectory()) throw new Error('Invalid textbook entry');
    const name = 'textbooks/' + id + '.pdf';
    const bytes = readRegular(path.join(out, name));
    if (bytes.length !== expected.bytes || digest(bytes) !== expected.sha256) throw new Error('Mismatched textbook: ' + id);
    allowed.add(name);
  }
  return allowed;
}
