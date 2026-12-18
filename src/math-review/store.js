const prefix = 'livebook.review.math.v1.';

// 每条记录独立保存，不同标签页添加练习时不会覆盖整份错题本。
export function readReview(storage) {
  const questions = new Map();
  const attempts = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix)) continue;
    try {
      const entry = JSON.parse(storage.getItem(key));
      if (!entry || typeof entry !== 'object') continue;
      if (typeof entry.question?.id === 'string' && key === `${prefix}question.${entry.question.id}` && typeof entry.cardId === 'string' &&
          typeof entry.question.label === 'string' && typeof entry.question.prompt === 'string' &&
          Array.isArray(entry.question.steps) && entry.question.steps.every((step) => typeof step === 'string')) {
        questions.set(entry.question.id, entry);
      } else if (typeof entry.id === 'string' && key === `${prefix}attempt.${entry.id}` && typeof entry.questionId === 'string' &&
          typeof entry.notes === 'string' && typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt))) {
        attempts.push(entry);
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  attempts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { questions, attempts };
}

export function makeReviewId() {
  const parts = crypto.getRandomValues(new Uint32Array(4));
  return Array.from(parts, (part) => part.toString(16).padStart(8, '0')).join('');
}

export function saveReviewQuestion(storage, cardId, question) {
  storage.setItem(`${prefix}question.${question.id}`, JSON.stringify({ cardId, question }));
}

export function saveReviewAttempt(storage, questionId, result, notes) {
  const id = makeReviewId();
  const attempt = { id, questionId, result, notes, createdAt: new Date().toISOString() };
  storage.setItem(`${prefix}attempt.${id}`, JSON.stringify(attempt));
}

export function readPracticeDraft(questionId) {
  try { return JSON.parse(sessionStorage.getItem(`${prefix}draft.${questionId}`)); }
  catch { return null; }
}

export function savePracticeDraft(questionId, notes, result) {
  try {
    const key = `${prefix}draft.${questionId}`;
    if (notes || result) sessionStorage.setItem(key, JSON.stringify({ notes, result }));
    else sessionStorage.removeItem(key);
  } catch { /* 浏览器禁用临时存储时仍可打开教材 */ }
}
