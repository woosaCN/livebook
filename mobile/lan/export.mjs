import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { root, visibleBooks } from '../../tools/release-books.mjs';
import { exportVoicePacks } from '../voice-packs.mjs';

const mobile = path.join(root, 'mobile');

// Write only validated staged PDFs and generated audio. Never share the project or pdf/ itself.
export function exportLibrary(books) {
  const out = path.join(mobile, 'lan-share');
  for (const dir of [out, path.join(out, 'books')]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 });
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('Unsafe LAN output directory');
  }
  const put = (name, data, mode = 0o600) => {
    const file = path.join(out, name);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('Unsafe LAN output file');
    const temp = fs.mkdtempSync(path.join(out, '.stage-'));
    fs.writeFileSync(path.join(temp, 'file'), data, { flag: 'wx', mode });
    fs.renameSync(path.join(temp, 'file'), file);
    fs.rmdirSync(temp);
  };
  const catalog = {};
  for (const [id, book] of Object.entries(books)) {
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || !visibleBooks.some(b => b.id === id)) throw new Error('Unknown book');
    const file = 'books/' + id + '.pdf';
    const data = fs.readFileSync(path.join(mobile, '.content/textbooks', id + '.pdf'), {
      flag: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW,
    });
    if (data.length !== book.bytes || createHash('sha256').update(data).digest('hex') !== book.sha256)
      throw new Error('Source PDF changed during export');
    put(file, data);
    catalog[id] = { kind: 'pdf', file, ...book };
  }
  const packs = exportVoicePacks(out);
  for (const [id, pack] of Object.entries(packs)) {
    if (catalog[id]) throw new Error('Duplicate resource ID: ' + id);
    catalog[id] = pack;
  }
  for (const [id, item] of Object.entries(catalog)) {
    item.title = visibleBooks.find(book => book.id === id).title;
  }
  for (const file of ['serve.py', '启动教材服务.command', '使用说明.txt']) {
    const src = path.join(mobile, 'lan', file);
    if (!fs.lstatSync(src).isFile()) throw new Error('Unsafe LAN launcher');
    put(file, fs.readFileSync(src), file.endsWith('.command') ? 0o700 : 0o600);
  }
  const json = JSON.stringify(catalog);
  put('catalog.json', json);
  console.log('LAN share:', Object.keys(catalog).length, 'resources in mobile/lan-share/');
  return json;
}
