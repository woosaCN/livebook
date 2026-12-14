import path from 'node:path';
import { getTextbooks, stageTextbooks } from './textbooks.mjs';
import { englishAudio } from './english-audio.mjs';
import { build } from 'vite';
import web from '../vite.config.js';
import { offlineData } from '../tools/offline_data.mjs';
import { root, visibleBooks } from '../tools/release-books.mjs';
import { stageAssets, verifyAssets } from './assets.mjs';

const mode = 'android';
const withContent = process.argv.includes('--content');
const textbooks = await getTextbooks(withContent);
const voice = englishAudio(withContent);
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
          return html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="connect-src \'self\' blob: data:; object-src \'none\'">')
            .replace('</head>', '<script type="module" src="/mobile/entry.js"></script></head>');
        },
      },
    },
  ],
});
stageAssets(outDir);
await stageTextbooks(outDir, textbooks);
verifyAssets(outDir, textbooks);
