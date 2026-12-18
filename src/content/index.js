// 书架：三本书的“会动的图”清单由 tools/gen_content.py 从 PLAN.md 生成；实验代码在 src/lessons/<id>.js，按需加载。
import books from './books.json';
import OFF, { manifests as baseManifests } from 'virtual:offline';
import { FEATURES } from '../features.js';

// 构建时从每册 book.json 汇总。书架、搜索和单本教材共用这份目录。
const included = import.meta.env.MODE === 'android' && typeof __LIVEBOOK_PDFS__ !== 'undefined'
  ? __LIVEBOOK_PDFS__ : {};
export const manifests = { ...baseManifests };
for (const [id, entry] of Object.entries(included)) {
  manifests[id] = { ...baseManifests[id], ...entry.layout, included: true };
}

// Only the Android LAN entry installs this adapter, before the shelf or reader starts.
export let downloads = null;
export function attachDownloads(adapter) {
  downloads = adapter;
  for (const { id, kind } of adapter.items) {
    if (kind !== 'pdf') continue;
    const entry = adapter.pdf(id);
    manifests[id] = entry ? { ...baseManifests[id], ...entry.layout, downloaded: true } : baseManifests[id];
  }
}

// An existing personal import may still be the catalog's original printing.
export function manifestForSource(id, source) {
  const manifest = manifests[id];
  if (manifest?.editionSpots && !source.bundled && source.pageCount === baseManifests[id].pageCount) {
    return baseManifests[id];
  }
  return manifest;
}

const modules = import.meta.glob('../lessons/*.js');

const showDrafts = new URLSearchParams(location.search).has('draft');
export const BOOK_IDS = OFF?.bookIds ?? Object.keys(books).filter((id) =>
  (import.meta.env.DEV || !FEATURES.hiddenBooks?.includes(id)) && (!books[id].draft || showDrafts));

// 离线版（U 盘上双击打开）：封面等资源打包在 HTML 里；网站上按网址加载这些资源
export const OFFLINE = !!OFF;
export const OFFLINE_DATA = OFF;
export const ANDROID_LITE = import.meta.env.MODE === 'android';
/** 网站上的文件地址（封面、作者小签的图）；离线版换成打包好的那份 */
export const fileUrl = (p) => downloads?.voice(p) ?? OFF?.files[p] ?? p;

// 显示用的书名，前面带版本：“人教版 物理 八年级下册”（以后有别的版本也分得清）
const fullTitle = (b) => `${b.publisher || '人教版'} ${b.title}`;

export function getBook(id, manifest = manifests[id]) {
  const b = books[id] || books['wuli-8x'] || books[Object.keys(books)[0]];
  const lessons = {};
  for (const [lid, meta] of Object.entries(b.lessons)) {
    const load = modules[`../lessons/${lid}.js`];
    if (!import.meta.env.DEV && !showDrafts && FEATURES.hiddenLessons?.includes(lid)) continue;          // 还没准备好上线的单张活页（features.js）
    const revised = manifest?.editionSpots?.find(s => s.lesson === lid);
    if (load) lessons[lid] = { ...meta, ...(revised && { fig: revised.fig, sec: revised.sec }), load };          // 还没写的实验先不挂出来
  }
  return { ...b, full: fullTitle(b), lessons, spots: (manifest?.editionSpots ?? b.spots).filter((s) => lessons[s.lesson]), planned: Object.keys(b.lessons).length };
}

// 科目：书名“物理 八年级上册”的前半截。颜色取自课本封面（物理偏青蓝、化学偏紫、地理偏青绿），首页的分隔标签、书的侧边用它
export const SUBJECTS = {
  物理: { color: '#2f7bb5', side: 0x3f7cb0 },
  化学: { color: '#6a58b0', side: 0x5d58a6 },
  地理: { color: '#2f8f7a', side: 0x3f8c78 },
  数学: { color: '#1f93b8', side: 0x2f97bb },
  英语: { color: '#c9822c', side: 0xd0903a },          // 人教版初中英语封面是橙色
};
const OTHER = { color: '#7a6a4a', side: 0x8a7a5a };
export const subjectOf = (title) => title.split(' ')[0];

export function bookList() {
  return BOOK_IDS.map((id) => {
    const t = books[id].title, [subject, ...rest] = t.split(' ');
    return { id, title: t, full: fullTitle(books[id]), subject, vol: rest.join(' ') || t, publisher: books[id].publisher || '人教版', ...(SUBJECTS[subject] || OTHER) };
  });
}

// Keep public paths stable when the display titles change. PEP = People's Education Press.
const bookPaths = new Map([
  ['wuli-8s', '/physics/pep/grade-8-vol-1'],
  ['wuli-8x', '/physics/pep/grade-8-vol-2'],
  ['wuli-9', '/physics/pep/grade-9'],
  ['wuli-hs1', '/physics/pep/compulsory-1'],
  ['wuli-hs2', '/physics/pep/compulsory-2'],
  ['wuli-hs3', '/physics/pep/compulsory-3'],
  ['wuli-hsx1', '/physics/pep/selective-compulsory-1'],
  ['wuli-hsx2', '/physics/pep/selective-compulsory-2'],
  ['wuli-hsx3', '/physics/pep/selective-compulsory-3'],
  ['huaxue-9s', '/chemistry/pep/grade-9-vol-1'],
  ['huaxue-9x', '/chemistry/pep/grade-9-vol-2'],
  ['huaxue-hs1', '/chemistry/pep/compulsory-1'],
  ['huaxue-hs2', '/chemistry/pep/compulsory-2'],
  ['huaxue-hsx1', '/chemistry/pep/selective-compulsory-1'],
  ['huaxue-hsx2', '/chemistry/pep/selective-compulsory-2'],
  ['huaxue-hsx3', '/chemistry/pep/selective-compulsory-3'],
  ['dili-7s', '/geography/pep/grade-7-vol-1'],
  ['dili-8s', '/geography/pep/grade-8-vol-1'],
  ['dili-8x', '/geography/pep/grade-8-vol-2'],
  ['dili-bx1', '/geography/pep/compulsory-1'],
  ['dili-bx2', '/geography/pep/compulsory-2'],
  ['dili-xb1', '/geography/pep/selective-compulsory-1'],
  ['dili-xb2', '/geography/pep/selective-compulsory-2'],
  ['shuxue-7s', '/math/pep/grade-7-vol-1'],
  ['shuxue-8s', '/math/pep/grade-8-vol-1'],
  ['shuxue-8x', '/math/pep/grade-8-vol-2'],
  ['yingyu-7s', '/english/pep/grade-7-vol-1'],
  ['yingyu-8s', '/english/pep/grade-8-vol-1'],
  ['yingyu-7x', '/english/pep/grade-7-vol-2'],
  ['yingyu-8x', '/english/pep/grade-8-vol-2'],
  ['yingyu-9s', '/english/pep/grade-9-vol-1'],
]);

// Android 本地资源只有根入口，导入 PDF 后刷新也必须回到这里。
export const bookHref = (id) => {
  if (ANDROID_LITE) return `/?book=${encodeURIComponent(id)}`;
  return OFFLINE ? `?book=${id}` : bookPaths.get(id) ?? `/?book=${id}`;
};
export const shelfHref = () => OFFLINE ? location.pathname : '/';

export function currentBookId() {
  const path = location.pathname.replace(/\/$/, '');
  const legacy = new URLSearchParams(location.search);
  for (const [id, bookPath] of bookPaths) {
    if (!OFFLINE && path === bookPath) return BOOK_IDS.includes(id) ? id : null;          // 线上没放的书：回书桌
  }
  const id = legacy.get('book');
  if (!OFFLINE && !ANDROID_LITE && bookPaths.has(id)) {
    legacy.delete('book');
    const query = legacy.toString();
    history.replaceState(history.state, '', bookHref(id) + (query ? '?' + query : '') + location.hash);
  }
  return id && BOOK_IDS.includes(id) ? id : null;
}
