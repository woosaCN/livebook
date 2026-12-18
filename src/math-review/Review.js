import { h } from '../ui/Panel.js';
import { BOOK_IDS, bookHref, getBook, manifestForSource, manifests } from '../content/index.js';
import { getPdf } from '../book/pdfStore.js';
import { findBookSection } from '../book/sections.js';
import { reviewCards } from './seed.js';
import { reviewFigure } from './figures.js';
import { reviewCardHash as cardLink, textbookHref } from './routes.js';
import { makeReviewId, readPracticeDraft, readReview, savePracticeDraft, saveReviewAttempt, saveReviewQuestion } from './store.js';

const results = new Map([
  ['solved', '独立做出'],
  ['helped', '看解析后做出'],
  ['retry', '还需重练'],
]);
const reviewDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

const textField = (label, name, attrs, value) => h('label', {}, label,
  h('input', { type: 'text', name, ...attrs, value }));
const noteField = (label, name, attrs, value) => h('label', {}, label,
  h('textarea', { name, ...attrs }, value));

function report(status, message, error = false) {
  status.toggleAttribute('data-error', error);
  status.textContent = message;
}

function explanation(question) {
  if (!question.mistake && !question.steps.length && !question.answer) return null;
  return h('details', { class: 'review-explanation' }, h('summary', {}, '错因与解析'),
    h('div', { class: 'review-explanation-body' },
      question.mistake ? h('p', {}, h('strong', {}, '上次作答'), question.mistake) : null,
      question.steps.length ? h('ol', {}, question.steps.map((step) => h('li', {}, step))) : null,
      question.answer ? h('p', {}, h('strong', {}, '核对答案'), question.answer) : null));
}

function textbookView(references, catalog, source, practice) {
  const items = [];
  for (const { bookId, section, title, fallbackLesson } of references) {
    const manifest = catalog.get(bookId);
    if (!manifest) continue;
    const sectionTitle = `${section} ${title}`;
    const match = findBookSection(manifest, sectionTitle);
    const fallback = !match && fallbackLesson ? getBook(bookId, manifest).lessons[fallbackLesson] : null;
    if (!match && !fallback) continue;
    const target = match ? { section: sectionTitle } : { live: fallbackLesson };
    items.push(h('li', {}, h('a', {
      href: textbookHref(bookHref(bookId), target, location.href, source),
      onclick: () => savePracticeDraft(source.questionId, practice.elements.notes.value, practice.elements.result.value),
    },
      h('span', { class: 'review-textbook-location' },
        h('span', {}, manifest.title), match ? h('span', {}, match.chapter.title) : null),
      h('span', { class: 'review-textbook-section' }, match ? match.section.title : fallback.title),
      h('span', { class: 'review-textbook-page' },
        match ? `第 ${match.section.page - manifest.pageOffset} 页` : '拓展活页',
        h('span', { 'aria-hidden': 'true' }, '›')))));
  }
  return items.length ? h('section', { class: 'review-textbook', 'aria-labelledby': 'review-textbook-title' },
    h('h2', { id: 'review-textbook-title' }, '对应教材'), h('ul', {}, items)) : null;
}

function questionEditor(question, onSave) {
  const status = h('p', { class: 'review-status', role: 'status' });
  const form = h('form', { class: 'review-editor' },
    h('div', { class: 'review-editor-fields' },
      textField('题号或标题', 'label', { required: true, maxlength: 100 }, question?.label),
      textField('原题出处（选填）', 'source', { maxlength: 250 }, question?.source),
      noteField('题目', 'prompt', { required: true, maxlength: 4000, rows: 4 }, question?.prompt),
      noteField('错因（选填）', 'mistake', { maxlength: 1200, rows: 2 }, question?.mistake),
      noteField('解题步骤（选填，每行一步）', 'steps', { maxlength: 3500, rows: 3 }, question?.steps.join('\n')),
      noteField('核对答案（选填）', 'answer', { maxlength: 1200, rows: 2 }, question?.answer)),
    h('div', { class: 'review-actions' }, h('button', { class: 'review-primary', type: 'submit' }, '保存题目'), status));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = new FormData(form);
    const field = (key) => values.get(key).trim();
    if (!field('label') || !field('prompt')) {
      report(status, '请填写题号或标题和题目。', true);
      return;
    }
    try {
      onSave({ ...question, id: question?.id ?? makeReviewId(), label: field('label'),
        source: field('source'), prompt: field('prompt'), mistake: field('mistake'),
        steps: field('steps').split(/\r?\n/).map((line) => line.trim()).filter(Boolean), answer: field('answer') });
    } catch {
      report(status, '题目未保存，请检查浏览器存储权限或剩余空间。', true);
    }
  });
  return h('details', { class: 'review-add' },
    h('summary', {}, question ? '编辑本题' : '＋ 添加同类错题'), form);
}

function historyView(question, attempts) {
  const content = attempts.filter((attempt) => attempt.questionId === question.id);
  return content.length ? h('ul', {}, content.map((attempt) =>
    h('li', {}, h('div', { class: 'review-record-meta' },
      h('time', { datetime: attempt.createdAt }, reviewDate.format(new Date(attempt.createdAt))),
      h('strong', {}, results.get(attempt.result) ?? '已记录')),
    attempt.notes ? h('p', {}, attempt.notes) : null))) : h('p', { class: 'review-empty' }, '这道题还没有重做记录。');
}

function practiceForm(question, onSaved) {
  const status = h('p', { class: 'review-status', role: 'status' });
  const form = h('form', { class: 'review-practice' },
    h('h2', {}, '本次重做'),
    h('div', { class: 'review-practice-fields' },
      noteField('解题过程或卡住的步骤', 'notes', { maxlength: 4000, rows: 4 }),
      h('label', {}, '重做结果', h('select', { name: 'result', required: true },
        h('option', { value: '', disabled: true, selected: true }, '请选择'),
        [...results].map(([id, label]) => h('option', { value: id }, label))))),
    h('div', { class: 'review-actions' }, h('button', { class: 'review-primary', type: 'submit' }, '保存本次重做'), status));
  const draft = readPracticeDraft(question.id);
  if (typeof draft?.notes === 'string') form.elements.notes.value = draft.notes;
  if (results.has(draft?.result)) form.elements.result.value = draft.result;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = new FormData(form);
    const result = values.get('result');
    if (!results.has(result)) return;
    try {
      saveReviewAttempt(localStorage, question.id, result, values.get('notes').trim());
    } catch {
      report(status, '重做记录未保存，请检查浏览器存储权限或剩余空间。', true);
      return;
    }
    form.reset();
    savePracticeDraft(question.id, '', '');
    report(status, '已保存本次重做。');
    onSaved();
  });
  return form;
}

function loadReview() {
  try { return readReview(localStorage); }
  catch { return { questions: new Map(), attempts: [] }; }
}

export async function bootReview(shelfUrl) {
  const ids = new Set(reviewCards.flatMap((card) => card.textbook.map((entry) => entry.bookId)));
  const catalog = new Map(await Promise.all(BOOK_IDS.filter((id) => ids.has(id)).map(async (id) => {
    const manifest = manifests[id];
    // 内置教材和个人导入教材的版次不同时，页码以个人导入版本优先。
    if (!manifest?.editionSpots) return [id, manifest];
    const imported = await getPdf(id);
    return [id, manifestForSource(id, { pageCount: imported?.pages })];
  })));
  const main = h('main', { class: 'review-main' });
  const directory = h('nav', { id: 'review-directory', class: 'review-directory', 'aria-label': '知识点目录' });
  const layout = h('div', { class: 'review-layout' }, directory, main);
  const pager = h('div', { class: 'review-pager-inner' });
  const toggle = h('button', { type: 'button', class: 'review-directory-toggle',
    'aria-controls': 'review-directory', 'aria-expanded': 'false' }, '目录');
  const root = h('div', { id: 'review' }, h('header', { class: 'review-top' }, h('div', { class: 'review-top-inner' },
    h('a', { href: shelfUrl, class: 'review-back' }, '‹ 书桌'),
    h('div', { class: 'review-top-title' }, h('span', {}, '初三数学'), h('span', {}, '错题活页')), toggle)),
  layout, h('nav', { class: 'review-pager', 'aria-label': '活页翻页' }, pager));

  function showDirectory(open) {
    layout.toggleAttribute('data-directory-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '收起目录' : '目录';
  }
  toggle.addEventListener('click', () => showDirectory(!layout.hasAttribute('data-directory-open')));

  const groups = [...new Set(reviewCards.map((card) => card.group))];
  const directoryLinks = new Map();
  directory.append(h('h2', {}, '知识点目录'), ...groups.map((group) =>
    h('section', { class: 'review-directory-group' }, h('h3', {}, group),
      h('ul', {}, reviewCards.filter((card) => card.group === group).map((card) => {
        const link = h('a', { href: cardLink(card.id), onclick: () => {
          showDirectory(false);
          if (location.hash === cardLink(card.id)) main.querySelector('h1')?.focus({ preventScroll: true });
        } }, card.title);
        directoryLinks.set(card.id, link);
        return h('li', {}, link);
      })))));

  function showCard({ focus = false, savedMessage = '' } = {}) {
    const hash = new URLSearchParams(location.hash.slice(1));
    const current = reviewCards.find((card) => card.id === hash.get('card')) ?? reviewCards[0];
    const index = reviewCards.indexOf(current);
    const saved = loadReview();
    const localQuestions = [...saved.questions.values()].filter((entry) => entry.cardId === current.id)
      .map((entry) => entry.question);
    const questions = new Map(current.questions.map((question) => [question.id, question]));
    for (const question of localQuestions) questions.set(question.id, question);
    const activeQuestion = questions.get(hash.get('question')) ?? questions.get(current.questions[0].id);
    const heading = h('h1', { tabindex: '-1' }, current.title);
    const records = h('div', {}, historyView(activeQuestion, saved.attempts));
    const source = activeQuestion.source ? h('details', { class: 'review-source' },
      h('summary', {}, '原题出处'), h('p', {}, activeQuestion.source)) : null;
    const problem = h('section', { class: 'review-problem' },
      h('div', { class: 'review-section-head' }, h('h2', {}, activeQuestion.label), source),
      h('p', { class: 'review-prompt' }, activeQuestion.prompt), reviewFigure(activeQuestion.figure));
    const chooseQuestion = questions.size > 1 ? h('nav', { class: 'review-questions', 'aria-label': '同类错题' },
      [...questions.values()].map((question) => h('button', { type: 'button',
        'aria-pressed': String(question.id === activeQuestion.id), onclick: () => { location.hash = cardLink(current.id, question.id); } }, question.label))) : null;
    const saveQuestion = (question) => {
      saveReviewQuestion(localStorage, current.id, question);
      history.replaceState(history.state, '', cardLink(current.id, question.id));
      showCard({ focus: true, savedMessage: '已保存题目。' });
    };
    const practice = practiceForm(activeQuestion, () => records.replaceChildren(historyView(activeQuestion, loadReview().attempts)));
    const sourceQuestion = { cardId: current.id, questionId: activeQuestion.id };
    main.replaceChildren(h('article', { class: 'review-leaf' },
      h('header', { class: 'review-leaf-heading' }, h('span', { class: 'review-group' }, current.group), heading,
        savedMessage ? h('p', { class: 'review-status', role: 'status' }, savedMessage) : null),
      chooseQuestion, problem, textbookView(current.textbook, catalog, sourceQuestion, practice),
      practice,
      explanation(activeQuestion),
      h('section', { class: 'review-history' }, h('h2', {}, '重做记录'), records),
      questionEditor(activeQuestion, saveQuestion), questionEditor(null, saveQuestion)));

    for (const [id, link] of directoryLinks) {
      if (id === current.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    pager.replaceChildren(...[-1, 0, 1].map((offset) => {
      if (!offset) return h('span', {}, `${index + 1} / ${reviewCards.length}`);
      const label = offset < 0 ? '‹ 上一页' : '下一页 ›';
      const target = reviewCards[index + offset];
      return target ? h('a', { href: cardLink(target.id) }, label) : h('button', { type: 'button', disabled: true }, label);
    }));
    document.title = `${current.title} · 初三数学错题活页`;
    main.scrollTop = 0;
    if (hash.get('resume') === '1') practice.scrollIntoView({ block: 'start' });
    if (focus) heading.focus({ preventScroll: true });
  }

  document.body.classList.add('review-page');
  document.body.append(root);
  document.querySelector('#loader')?.classList.add('done');
  window.__dropSnap?.();
  showCard();
  addEventListener('hashchange', () => { showDirectory(false); showCard({ focus: true }); });
}
