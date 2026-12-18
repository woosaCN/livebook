import path from 'node:path';
import fs from 'node:fs';
import { exportLibrary } from './lan/export.mjs';
import { getTextbooks, stageTextbooks } from './textbooks.mjs';
import { englishAudio } from './english-audio.mjs';
import { build } from 'vite';
import web from '../vite.config.js';
import { offlineData } from '../tools/offline_data.mjs';
import { root, visibleBooks } from '../tools/release-books.mjs';
import { stageAssets, verifyAssets } from './assets.mjs';

const mode = 'android';
const withContent = process.argv.includes('--content');
const lan = process.argv.includes('--lan');
if (withContent && lan) throw new Error('Select one Android variant');
const textbooks = await getTextbooks(withContent);
const catalog = lan ? exportLibrary(await getTextbooks(true)) : null;
const voice = englishAudio(withContent || lan, lan);
if (withContent && !voice) throw new Error('Missing English audio. Run npm run voice:android first.');
const { define, build: { target } } = web({ command: 'build', mode });
const outDir = path.join(root, 'mobile/www');
await build({
  root, mode, configFile: false, envFile: false, publicDir: false,
  define: { ...define, __LIVEBOOK_PDFS__: JSON.stringify(textbooks) },
  build: { target, outDir, emptyOutDir: true },
  plugins: [
    voice,
    // Select only released lessons. Keep lazy JS chunks and the normal PDF import path.
    offlineData(false, visibleBooks.map(book => book.id).join(',')),
    {
      name: 'android-entry',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          if (lan) html = html.replace('src="/src/main.js"', 'src="/mobile/lan/entry.js"');
          return html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="connect-src \'self\' blob: data:; object-src \'none\'">')
            .replace('</head>', '<script type="module" src="/mobile/entry.js"></script></head>');
        },
      },
    },
  ],
});
stageAssets(outDir);
if (lan) fs.writeFileSync(path.join(outDir, 'lan-catalog.json'), catalog, { flag: 'wx' });
await stageTextbooks(outDir, textbooks);
verifyAssets(outDir, textbooks);
