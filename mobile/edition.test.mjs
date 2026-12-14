import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { layoutFor } from './edition-layout.mjs';
import { getTextbooks } from './textbooks.mjs';
import { books } from '../tools/release-books.mjs';

const known = JSON.parse(fs.readFileSync(new URL('./verified-editions.json', import.meta.url)));
const id = 'shuxue-9s';
const layout = layoutFor(id, known[id].sha256);

test('Alternate layout is specific to one verified math edition', () => {
  assert.equal(layoutFor(id, '0'.repeat(64)), null);
  assert.equal(layoutFor('huaxue-9s', known[id].sha256), null);
  assert.equal(layout.pageCount, 163);
  assert.equal(layout.pageOffset, 6);
  assert.deepEqual(layout.chapters.map(c => c.page), [7, 33, 64, 84, 132, 160]);
  for (const [i, chapter] of layout.chapters.entries()) {
    let last = chapter.page;
    for (const sec of chapter.sections) {
      assert.ok(sec.page > last && sec.page < (layout.chapters[i + 1]?.page ?? layout.pageCount));
      last = sec.page;
    }
  }
});

test('Verified math edition keeps all lessons without pointing to unrelated diagrams', () => {
  const book = books.find(b => b.id === id);
  assert.deepEqual(layout.editionSpots.map(s => s.lesson).sort(), Object.keys(book.lessons).sort());
  const figures = layout.editionSpots.filter(s => !s.supplement);
  assert.deepEqual(figures.map(s => s.page - layout.pageOffset), [7, 34, 86, 114]);
  for (const s of figures) {
    const [x, y, right, bottom] = s.bbox;
    assert.ok(x >= 0 && x < right && right <= 522 && y >= 0 && y < bottom && bottom <= 738);
    assert.ok(s.fig && s.sec && s.summary);
  }
  const extra = layout.editionSpots.find(s => s.lesson === 'fanbili');
  assert.ok(extra.noFigure && extra.supplement);
});

const staged = new URL('./.content/textbooks/', import.meta.url);
test('PDF.js validates staged textbooks against the selected layouts', { skip: !fs.existsSync(staged) }, async () => {
  const index = await getTextbooks(true);
  for (const [key, file] of Object.entries(index)) {
    const alternate = layoutFor(key, file.sha256);
    if (alternate) assert.equal(file.pages, alternate.pageCount);
    else assert.equal(file.layout, undefined);
  }
});
