import { Capacitor, registerPlugin } from '@capacitor/core';
import { attachDownloads } from '../../src/content/index.js';
import { clearLo } from '../../src/book/pdfStore.js';
import { createLibrary } from './library.js';
import './library.css';

const native = registerPlugin('LiveBookLan');

async function startLibrary() {
  const catalog = await (await fetch('/lan-catalog.json')).json();
  const items = Object.entries(catalog).map(([id, item]) => ({ id, ...item, count: item.tracks?.length }));
  const paths = new Map(), voices = new Map();
  let changed = false;
  const apply = ({ paths: saved }) => {
    paths.clear();
    voices.clear();
    for (const item of items) {
      if (!saved[item.id]) continue;
      const folder = Capacitor.convertFileSrc(saved[item.id]);
      paths.set(item.id, folder);
      for (const track of item.tracks ?? []) voices.set('/' + track.path, folder + '/' + track.path);
    }
    attachDownloads({
      items, open: library.open,
      kind: id => catalog[id]?.kind,
      installed: id => paths.has(id),
      voice: path => voices.get(path),
      pdf: id => paths.has(id) && catalog[id]?.kind === 'pdf'
        ? { ...catalog[id], url: paths.get(id) + '/book.pdf' } : null,
    });
  };
  const library = createLibrary({
    items, installed: id => paths.has(id),
    async download({ id, host, code, onProgress }) {
      const listener = await native.addListener('progress', event => {
        if (event.id === id) onProgress(event.bytes);
      });
      try { apply(await native.download({ id, host, code })); }
      finally { await listener.remove(); }
    },
    async remove(id) {
      apply(await native.remove({ id }));
      const item = catalog[id];
      if (item.kind === 'pdf') await clearLo(`builtin:${id}:${item.sha256}`).catch(() => {});
    },
    cancel: () => native.cancel(),
    onChange() { changed = true; },
    onDismiss() {
      // Rebuild search, edition-specific page numbers and any open reader together.
      if (changed) location.reload();
    },
  });
  apply(await native.installed());
}

startLibrary().catch(() => {
  // A storage issue must never prevent access to the built-in activities.
  const note = document.createElement('div');
  note.className = 'lan-unavailable';
  note.textContent = '下载目录暂时不可用，互动课仍可使用。';
  document.body.append(note);
  setTimeout(() => note.remove(), 7000);
}).then(() => import('../../src/main.js')).catch(() => window.__lbFail?.('load'));
