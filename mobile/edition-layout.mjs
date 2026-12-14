import { readFileSync } from 'node:fs';

const verified = JSON.parse(readFileSync(new URL('./verified-editions.json', import.meta.url), 'utf8'));

// Page 1 in this printing is at zero-based PDF index 7.
const offset = 6;
const chapter = (title, page, items = []) => ({
  title, page: page + offset,
  sections: items.map(([title, page]) => ({ title, page: page + offset })),
});

const math = {
  pageCount: 163,
  pageOffset: offset,
  chapters: [
    chapter('第二十一章 一元二次方程', 1, [
      ['21.1 一元二次方程', 2], ['21.2 解一元二次方程', 5], ['21.3 实际问题与一元二次方程', 19],
      ['数学活动', 23], ['小结', 24], ['复习题', 25],
    ]),
    chapter('第二十二章 二次函数', 27, [
      ['22.1 二次函数的图象和性质', 28], ['22.2 二次函数与一元二次方程', 43],
      ['22.3 实际问题与二次函数', 49], ['数学活动', 54], ['小结', 55], ['复习题', 56],
    ]),
    chapter('第二十三章 旋转', 58, [
      ['23.1 图形的旋转', 59], ['23.2 中心对称', 64], ['23.3 课题学习 图案设计', 72],
      ['数学活动', 74], ['小结', 75], ['复习题', 76],
    ]),
    chapter('第二十四章 圆', 78, [
      ['24.1 圆的有关性质', 79], ['24.2 点和圆、直线和圆的位置关系', 92],
      ['24.3 正多边形和圆', 105], ['24.4 弧长和扇形面积', 111],
      ['数学活动', 118], ['小结', 121], ['复习题', 122],
    ]),
    chapter('第二十五章 概率初步', 126, [
      ['25.1 随机事件与概率', 127], ['25.2 用列举法求概率', 136],
      ['25.3 用频率估计概率', 142], ['数学活动', 150], ['小结', 151], ['复习题', 152],
    ]),
    chapter('索引', 154),
  ],
  // Geometry uses PDF points from the upper left, with page numbers stored as PDF indices.
  editionSpots: [
    { lesson: 'peifang', page: 13, bbox: [82, 104, 388, 357], label: '配方法 · 翻开活页',
      fig: '配方法', sec: '21.2 解一元二次方程',
      summary: '把 x² + 6x + 4 = 0 配成 (x + 3)² = 5，得到 x = −3 ± √5。' },
    { lesson: 'touhu', page: 40, bbox: [152, 144, 342, 270], label: '图22.1-7 · 翻开活页',
      fig: '图22.1-7', sec: '22.1 二次函数的图象和性质',
      summary: '把 y = ax² 的顶点平移到 (h, k)，可得到 y = a(x − h)² + k。平移前后抛物线的形状不变。' },
    // This volume does not teach inverse proportionality. Keep the activity in the lesson list
    // and search, using the function review as a return point without marking a printed figure.
    { lesson: 'fanbili', page: 61, bbox: [120, 168, 398, 424], noFigure: true, supplement: true,
      fig: '拓展课', sec: '反比例函数', summary: '在 y = k/x 中，k ≠ 0。k 为正时，图象在第一、三象限；k 为负时，图象在第二、四象限。' },
    { lesson: 'inscribed', page: 92, bbox: [89, 209, 410, 319], label: '图24.1-12 · 翻开活页',
      fig: '图24.1-12', sec: '24.1 圆的有关性质',
      summary: '在同一个圆中，一条弧所对的圆周角等于它所对圆心角的一半。' },
    { lesson: 'zhanfang', page: 120, bbox: [328, 48, 433, 164], label: '图24.4-6 · 翻开活页',
      fig: '图24.4-6', sec: '24.4 弧长和扇形面积',
      summary: '圆锥的侧面展开后是扇形。扇形半径等于母线长，弧长等于底面周长。' },
  ],
};

export function layoutFor(id, sha256) {
  if (id === 'shuxue-9s' && verified[id].sha256 === sha256) return math;
  return null;
}
