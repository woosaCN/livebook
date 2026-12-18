import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findBookSection } from '../src/book/sections.js';
import { PageTextures } from '../src/book/PageTextures.js';
import { reviewCards } from '../src/math-review/seed.js';
import { layoutFor } from '../mobile/edition-layout.mjs';

const readJson = (relativePath) => JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf8'));

test('Math review references resolve to the listed section in the default textbook', () => {
  const books = new Map();
  for (const card of reviewCards) {
    assert.ok(card.textbook.length > 0, card.title);
    for (const { bookId, section, title } of card.textbook) {
      if (!books.has(bookId)) books.set(bookId, readJson(`../public/books/${bookId}/book.json`));
      const manifest = books.get(bookId);
      const match = findBookSection(manifest, `${section} ${title}`);
      assert.equal(match?.section.title.trim().split(/\s+/)[0], section);
      assert.ok(match.section.page > manifest.pageOffset && match.section.page < manifest.pageCount);
    }
  }
});

test('Textbook links follow the section title across chapter and page changes', () => {
  const id = 'shuxue-9s';
  const primary = readJson(`../public/books/${id}/book.json`);
  const verified = readJson('../mobile/verified-editions.json');
  const alternate = layoutFor(id, verified[id].sha256);
  const target = '26.4 实际问题与二次函数';
  assert.equal(findBookSection(primary, target).section.page - primary.pageOffset, 51);
  const resolved = findBookSection(alternate, target).section;
  assert.equal(resolved.title, '22.3 实际问题与二次函数');
  assert.equal(resolved.page - alternate.pageOffset, 49);
  assert.equal(findBookSection(alternate, '27.2 反比例函数的图象和性质'), null);
});

test('A missing cover does not prevent opening a textbook section', async () => {
  const textures = Object.assign(Object.create(PageTextures.prototype), {
    count: 4, lo: Array(4).fill(null), hi: new Map(), blank: '纸张',
    listeners: new Set(),
    async _load(_kind, page) {
      if (page === 0) throw new Error('封面缺失');
      return `页 ${page}`;
    },
  });
  const initialPages = [];
  await textures.preload([0, 3], (_progress, ready) => {
    if (ready) initialPages.push([textures.get(0), textures.get(3)]);
  });
  assert.ok(initialPages.length);
  assert.deepEqual(initialPages[0], ['纸张', '页 3']);
});
