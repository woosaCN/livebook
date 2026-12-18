// 同名小节换版后可能改了节号和页码，用标题定位实际打开的教材。
function sectionName(title) {
  return title.normalize('NFKC').trim().replace(/^\*?\d+(?:\.\d+)+\s*/, '').replace(/\s+/g, '');
}

export function findBookSection(manifest, title) {
  if (!title) return null;
  const name = sectionName(title);
  for (const chapter of manifest?.chapters ?? []) {
    const section = chapter.sections?.find((item) =>
      Number.isInteger(item.page) && sectionName(item.title) === name);
    if (section) return { chapter, section };
  }
  return null;
}
