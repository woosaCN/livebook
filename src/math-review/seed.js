const paper = '2026 年下学期初三第一次错题回练试卷';

export const reviewCards = [
  {
    id: 'pie-chart-percentage',
    group: '统计',
    title: '扇形统计图中的百分数',
    textbook: [
      { bookId: 'shuxue-7x', section: '12.2', title: '用统计图描述数据' },
    ],
    questions: [
      {
        id: 'q19-2',
        label: '第 19（2）题',
        source: `${paper} · PDF 题面第 1 页 · 答题卡第 3 页`,
        prompt: '某次抽样中，6、7、8、9、10 分的人数分别占 10%、20%、m%、20%、10%。其中得 7 分的有 20 人。求得 8 分的人数、m 的值和 8 分对应的扇形圆心角。',
        mistake: '答题卡把 m 填成了 40%。图上已经有百分号，m 的值应写 40。',
        steps: [
          '用人数除以占比，求得样本总人数为 20 ÷ 20% = 100。',
          '从 100% 中减去其他分数的占比，得 m% = 40%，所以 m = 40，得 8 分的有 100 × 40% = 40 人。',
          '对应的扇形圆心角为 360° × 40% = 144°。',
        ],
        answer: '得 8 分的有 40 人，m = 40，圆心角为 144°。',
      },
    ],
  },
  {
    id: 'coordinate-triangle-area',
    group: '函数',
    title: '坐标三角形的底与高',
    textbook: [
      { bookId: 'shuxue-7x', section: '9.1', title: '用坐标描述平面内点的位置' },
      { bookId: 'shuxue-8x', section: '23.2', title: '一次函数的图象和性质' },
    ],
    questions: [
      {
        id: 'q21-2',
        label: '第 21（2）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 3 页`,
        prompt: '在平面直角坐标系中，直线 y = −x − 1 经过 A(−4, 3)、B(3, −4)，与 x 轴交于 C，O 为原点。求 △AOC 的面积。',
        mistake: '把 A、B 的纵坐标差 7 当成了高。用 x 轴上的 OC 作底时，高是 A 到 x 轴的距离。',
        steps: [
          '令 y = 0，得到 C(−1, 0)，所以 OC = 1。',
          '从 A 向 x 轴作垂线，垂线段的长度是 |3| = 3。',
          'S(△AOC) = 1/2 × 1 × 3 = 3/2。',
        ],
        answer: '△AOC 的面积为 3/2。',
      },
    ],
  },
  {
    id: 'linear-inverse-inequality',
    group: '函数',
    title: '一次函数与反比例函数的不等式',
    textbook: [
      { bookId: 'shuxue-8x', section: '23.3', title: '一次函数与方程 （组）、不等式' },
      { bookId: 'shuxue-9s', section: '27.2', title: '反比例函数的图象和性质', fallbackLesson: 'fanbili' },
    ],
    questions: [
      {
        id: 'q21-3',
        label: '第 21（3）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 3 页`,
        prompt: '一次函数 y = −x − 1 与反比例函数 y = −12/x 的图像交于 A(−4, 3)、B(3, −4)。根据图像或计算，写出 −x − 1 > −12/x 时 x 的取值范围。',
        mistake: '答题卡把左侧区间写成了 x > −4。可代入 x = −5 检验方向。x = 0 处反比例函数无定义，要单独作为分界点。',
        steps: [
          '两图像的交点横坐标是 −4 和 3，再加入分界点 0，将数轴分为四段。',
          '在每段判断差值 (−x − 1) − (−12/x) = −(x + 4)(x − 3)/x 的正负，或观察直线在双曲线上方的部分。',
          '差值在 x < −4 和 0 < x < 3 时为正。严格不等式的区间不包含两个交点。',
        ],
        answer: 'x < −4 或 0 < x < 3。',
      },
    ],
  },
  {
    id: 'profit-maximum',
    group: '函数',
    title: '利润最大值与实际售价',
    textbook: [
      { bookId: 'shuxue-9s', section: '26.4', title: '实际问题与二次函数' },
    ],
    questions: [
      {
        id: 'q22-3',
        label: '第 22（3）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 4 页`,
        prompt: '某商品的进货价为每件 30 元。售价为每件 40 元时，每月售出 600 件。在此基础上，售价每提高 1 元，月销量就减少 10 件。实际售价定为多少元时，月利润最大？最大月利润是多少？',
        mistake: '求出了涨价额 25 元和最大月利润，漏写了题目所求的实际售价。',
        steps: [
          '设每件涨价 x 元。售价为 40 + x 元，每件利润为 10 + x 元，月销量为 600 − 10x 件。',
          '月利润 W = (10 + x)(600 − 10x) = −10(x − 25)² + 12 250。',
          'x = 25 在 0 ≤ x ≤ 60 的范围内，此时月利润最大。实际售价为 40 + 25 = 65 元。',
        ],
        answer: '实际售价为每件 65 元时，最大月利润为 12 250 元。',
      },
    ],
  },
  {
    id: 'triangle-area-ratio',
    group: '函数',
    title: '同底三角形的面积比',
    textbook: [
      { bookId: 'shuxue-9s', section: '26.2', title: '二次函数的图象和性质' },
      { bookId: 'shuxue-8x', section: '23.2', title: '一次函数的图象和性质' },
    ],
    questions: [
      {
        id: 'q23-2',
        label: '第 23（2）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 4 页`,
        prompt: '抛物线 y = ax² + bx + c 经过 A(−2, 0)、B(4, 0)、C(0, −4)。点 P 在抛物线上且位于直线 BC 的下方，线段 AP 与 BC 相交于 D。已知 △ABP 与 △ABD 的面积比为 5∶4，求 P 的坐标。',
        figure: 'parabola',
        mistake: '答题卡列出了面积比和直线方程。重做时补完联立求解，并把两个符合范围的横坐标都代回抛物线。',
        steps: [
          '由 A、B 两个零点和 C 的坐标，求得抛物线 f(x) = x²/2 − x − 4。直线 BC 为 y = x − 4。',
          '设 P(t, f(t))。由 f(t) < t − 4，得 0 < t < 4。',
          '两三角形同底 AB，且 A、D、P 共线，故 AD/AP = 4/5。D 的坐标为 (−2 + 4(t + 2)/5, 4f(t)/5)。',
          '把 D 代入 y = x − 4 得 f(t) = t − 11/2。代入抛物线并化简，得 (t − 1)(t − 3) = 0。两个解都在范围内。',
        ],
        answer: 'P 的坐标为 (1, −9/2) 或 (3, −5/2)。',
      },
    ],
  },
  {
    id: 'parabola-area-maximum',
    group: '函数',
    title: '等面积找平行与面积最值',
    textbook: [
      { bookId: 'shuxue-9s', section: '26.2', title: '二次函数的图象和性质' },
      { bookId: 'shuxue-9s', section: '26.4', title: '实际问题与二次函数' },
    ],
    questions: [
      {
        id: 'q23-3',
        label: '第 23（3）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 4 页`,
        prompt: '抛物线 y = ax² + bx + c 经过 A(−2, 0)、B(4, 0)、C(0, −4)。点 P 在抛物线上且位于直线 BC 的下方，线段 AP 与 BC 相交于 D。点 Q 在抛物线的第一象限部分，到 x 轴的距离为 m。以 AP、AQ 为邻边作平行四边形 APGQ。若 △ADQ 的面积为 3m，求平行四边形 APGQ 面积的最大值。',
        figure: 'parabola-area',
        mistake: '先用 3m 找出与 △ADQ 同面积的 △ABQ。把面积写成二次函数后，还要检验顶点的横坐标是否在 P 的范围内。',
        steps: [
          'AB = 6，Q 到 x 轴的距离为 m，故 △ABQ 的面积也是 3m。△ABQ 与 △ADQ 同底 AQ，且 B、D 在 AQ 同侧，所以 AQ ∥ BD。',
          'BD 所在的直线 BC 斜率为 1，所以 AQ 为 y = x + 2。与抛物线 f(x) = x²/2 − x − 4 联立，求得第一象限的交点 Q(6, 8)。',
          '设 P 的横坐标为 t，过 P 的竖线交 AQ 于 T。以 PT 为底拆分 △APQ，两部分的高之和为 6 − (−2) = 8，所以平行四边形面积为 8PT。',
          'PT = (t + 2) − f(t)，面积为 64 − 4(t − 2)²。因 0 < t < 4，t = 2 时可取到最大值。',
        ],
        answer: '最大面积为 64，此时 P(2, −4)。',
      },
    ],
  },
  {
    id: 'folding-equal-lengths',
    group: '几何',
    title: '折叠中的等距与 30°',
    textbook: [
      { bookId: 'shuxue-8s', section: '15.1', title: '图形的轴对称' },
      { bookId: 'shuxue-8s', section: '15.3', title: '等腰三角形' },
    ],
    questions: [
      {
        id: 'q24-1',
        label: '第 24（1）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 4 页`,
        prompt: '折叠矩形 ABCD，使边 AD 和 BC 重合，折痕 EF 分别与 AB、CD 相交于 E、F。把纸片展开，再沿过点 B 的折痕 BM 折叠，使点 A 落在 EF 上的点 N 处，其中 M 在 AD 上。求证 ∠CBN = 30°。',
        figure: 'fold-1',
        mistake: '答题卡已有等边三角形的订正思路。重做时分别写明两次折叠给出的等长关系。',
        steps: [
          '第一次折叠得到 AB 的垂直平分线 EF。N 在 EF 上，所以 AN = BN。',
          '第二次折叠中，B 在折痕上，A 和 N 关于 BM 对称，所以 BA = BN。',
          '△ABN 三边相等，∠ABN = 60°。由 ∠ABC = 90°，得 ∠CBN = 30°。',
        ],
        answer: '由 AN = BN = AB 得 ∠ABN = 60°，因此 ∠CBN = 30°。',
      },
    ],
  },
  {
    id: 'folding-coordinates',
    group: '几何',
    title: '用坐标求折叠图形的边长',
    textbook: [
      { bookId: 'shuxue-8x', section: '21.3', title: '特殊的平行四边形' },
      { bookId: 'shuxue-8x', section: '21.2', title: '平行四边形' },
      { bookId: 'shuxue-7x', section: '9.1', title: '用坐标描述平面内点的位置' },
    ],
    questions: [
      {
        id: 'q24-2',
        label: '第 24（2）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 4 页`,
        prompt: '在矩形 ABCD 中，折叠使 AD 与 BC 重合，得到折痕 EF。展开后沿过点 B 的折痕 BM 折叠，使 A 落到 EF 上的 N，其中 M 在 AD 上。以 BM、BN 为邻边作平行四边形 BMHN。直线 CH 交 AD 于 G，四边形 MNGH 是矩形。若 AB = √3，求 AD 的长。',
        figure: 'fold-2',
        mistake: '答题卡已用到角度和三角函数。继续利用 GH ∥ MN，才能用折叠得出的坐标确定 C 的位置。',
        steps: [
          '折叠给出 AN = BN = AB，故 ∠CBN = 30°。令 B 为原点，BC、BA 分别为 x、y 轴正方向。由 BN = √3，得 N(3/2, √3/2)。',
          'BM 平分 ∠ABN，故 ∠ABM = 30°。在直角三角形 ABM 中得 AM = 1，所以 M(1, √3)。',
          '由平行四边形 BMHN 得 H(5/2, 3√3/2)。矩形 MNGH 的对边 GH ∥ MN，所以直线 CH 的斜率为 −√3。',
          '过 H 作斜率为 −√3 的直线，与 x 轴相交于 C(4, 0)。所以 AD = BC = 4。',
        ],
        answer: 'AD = 4。',
      },
    ],
  },
  {
    id: 'equal-areas-parallel-lines',
    group: '几何',
    title: '用面积等量关系证明平行',
    textbook: [
      { bookId: 'shuxue-8x', section: '21.2', title: '平行四边形' },
      { bookId: 'shuxue-8s', section: '13.2', title: '与三角形有关的线段' },
    ],
    questions: [
      {
        id: 'q24-3',
        label: '第 24（3）题',
        source: `${paper} · PDF 题面第 2 页 · 答题卡第 4 页`,
        prompt: '在矩形 ABCD 的边 AB 上任取一点 E（E 与 A、B 不重合），过 E 作 BC 的平行线交 CD 于 F。沿过 B 的折痕 BM 折叠，使 A 落到 EF 上的 N，其中 M 在 AD 上。以 BM、BN 为邻边作平行四边形 BMHN。直线 CH 分别交 AD、EF 于 G、P。若四边形 MNGH 的面积等于 △CNG 的面积，求证 MN ∥ CH。',
        figure: 'fold-3',
        mistake: '由同底等面积证平行时，写明公共底边，并确认两个顶点在底边的同侧。',
        steps: [
          '由平行四边形 BMHN，H 到直线 AD 的距离为 BE，所以 GH/GC = BE/AB。△NGH 与 △NCG 在 CH 上取底，共用从 N 作出的高，面积之比也是 BE/AB。',
          '用 NP 把 △NCG 分为两个三角形，两者以 NP 为底，高相加为 AB，所以 △NCG 的面积为 NP × AB/2。',
          '由所给的等面积关系减去 △NGH，得 △MNH 的面积为 NP × (AB − BE)/2 = NP × AE/2。这等于 △MNP 的面积。',
          'BM 平分锐角 ∠ABN，故 ∠AMB > 45°。折叠给出 ∠AMN = 2∠AMB > 90°，所以 N 在 M 的右下方。H 在 M 的右上方，P 在 N 的右侧，故 H、P 在 MN 同侧。',
          '△MNH 与 △MNP 同底等面积，因而 HP ∥ MN。H、P、C 共线，所以 CH ∥ MN。',
        ],
        answer: '△MNH 与 △MNP 同底等面积，且 H、P 在 MN 的同侧，故 MN ∥ CH。',
      },
    ],
  },
];
