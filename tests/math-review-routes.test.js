import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewCardHash, reviewReturnHref, textbookHref } from '../src/math-review/routes.js';

const cardId = 'profit-maximum';
const questionId = '0123456789abcdef0123456789abcdef';
const section = '26.4 实际问题与二次函数';

test('a textbook reference keeps its book query, section and selected review question', () => {
  const base = 'http://127.0.0.1:5188/?review=math#card=profit-maximum';
  const textbook = new URL(textbookHref('/?book=shuxue-9s&ui=page', { section }, base, { cardId, questionId }), base);

  assert.equal(textbook.origin, new URL(base).origin);
  assert.equal(textbook.pathname, '/');
  assert.equal(textbook.searchParams.get('book'), 'shuxue-9s');
  assert.equal(textbook.searchParams.get('ui'), 'page');
  assert.equal(textbook.searchParams.get('reviewCard'), cardId);
  assert.equal(textbook.searchParams.get('reviewQuestion'), questionId);
  assert.equal(new URLSearchParams(textbook.hash.slice(1)).get('section'), section);

  assert.equal(reviewReturnHref('/', textbook.searchParams),
    `/?review=math#card=${cardId}&question=${questionId}&resume=1`);
  assert.equal(reviewCardHash(cardId, questionId), `#card=${cardId}&question=${questionId}`);
});

test('an offline textbook reference and return keep the local HTML pathname', () => {
  const base = 'file:///library/Live%20Book.html?review=math#card=profit-maximum';
  const textbook = new URL(textbookHref('?book=shuxue-9s', { live: 'fanbili' }, base, { cardId, questionId }), base);

  assert.equal(textbook.protocol, 'file:');
  assert.equal(textbook.pathname, '/library/Live%20Book.html');
  assert.equal(textbook.searchParams.get('book'), 'shuxue-9s');
  assert.equal(textbook.searchParams.has('review'), false);
  assert.equal(textbook.hash, '#live=fanbili');
  assert.equal(reviewReturnHref(textbook.pathname, textbook.searchParams),
    `${textbook.pathname}?review=math${reviewCardHash(cardId, questionId, true)}`);
});

test('a reader return requires a valid card and never uses external URLs as provenance', () => {
  assert.equal(reviewReturnHref('/', new URLSearchParams({ reviewQuestion: questionId })), null);
  assert.equal(reviewReturnHref('/', new URLSearchParams('reviewCard=https%3A%2F%2Fexample.invalid')), null);
  assert.equal(reviewReturnHref('/', new URLSearchParams({ reviewCard: '%2F%2Fexample.invalid' })), null);

  const params = new URLSearchParams({ reviewCard: cardId, reviewQuestion: 'https://example.invalid' });
  assert.equal(reviewReturnHref('/', params), `/?review=math#card=${cardId}&resume=1`);
});
