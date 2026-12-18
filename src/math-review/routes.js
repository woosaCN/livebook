const reviewId = /^[a-z0-9-]{1,80}$/;

export function reviewCardHash(cardId, questionId, resume = false) {
  const hash = new URLSearchParams({ card: cardId });
  if (questionId) hash.set('question', questionId);
  if (resume) hash.set('resume', '1');
  return `#${hash}`;
}

export function textbookHref(bookUrl, destination, baseUrl, { cardId, questionId }) {
  const url = new URL(bookUrl, baseUrl);
  url.searchParams.set('reviewCard', cardId);
  if (questionId) url.searchParams.set('reviewQuestion', questionId);
  url.hash = new URLSearchParams(destination).toString();
  return url.href;
}

export function reviewReturnHref(shelfUrl, readerParams) {
  const cardId = readerParams.get('reviewCard');
  if (!cardId || !reviewId.test(cardId)) return null;
  const questionId = readerParams.get('reviewQuestion');
  const hash = reviewCardHash(cardId, questionId && reviewId.test(questionId) ? questionId : null, true);
  return `${shelfUrl}?review=math${hash}`;
}
