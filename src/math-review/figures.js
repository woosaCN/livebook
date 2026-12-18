const WIDTH = 420;
const INK = '#26393d';
const AXIS = '#758783';
const TEAL = '#176b62';
const FAINT = '#a3afaa';

const descriptions = {
  parabola: '抛物线与 x 轴交于 A、B，与 y 轴交于 C。P 在抛物线上并位于直线 BC 下方，AP 与 BC 交于 D。',
  'parabola-area': 'A、D、P 共线，D 在 BC 上。Q 在第一象限的抛物线上，A、P、G、Q 依次为平行四边形的顶点。',
  'fold-1': '矩形 ABCD 第一次折叠的折痕为 EF。沿第二条折痕 BM 折叠，A 与 EF 上的 N 重合。',
  'fold-2': 'BMHN 是平行四边形。CH 与 AD 交于 G，MNGH 是矩形。',
  'fold-3': 'E 在 AB 上，EF 平行于 BC。BMHN 是平行四边形，CH 与 AD、EF 分别交于 G、P。',
};

function drawing(ctx, height, [left, right, bottom, top], equalScale = false) {
  const margin = 24;
  let sx = (WIDTH - margin * 2) / (right - left);
  let sy = (height - margin * 2) / (top - bottom);
  if (equalScale) sx = sy = Math.min(sx, sy);
  const project = ([x, y]) => [
    WIDTH / 2 + (x - (left + right) / 2) * sx,
    height / 2 - (y - (top + bottom) / 2) * sy,
  ];

  function line(points, { color = INK, width = 1.8, dashed = false, fill } = {}) {
    ctx.beginPath();
    ctx.moveTo(...project(points[0]));
    for (const point of points.slice(1)) ctx.lineTo(...project(point));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dashed ? [5, 5] : []);
    ctx.stroke();
  }

  function label(value, point, dx, dy, { dot = false, color = INK } = {}) {
    const [x, y] = project(point);
    if (dot) {
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = dx < 0 ? 'right' : 'left';
    ctx.fillStyle = color;
    ctx.fillText(value, x + dx, y + dy);
  }

  return { line, label };
}

function drawParabola(ctx, height, showArea) {
  const range = showArea ? [-4.5, 11.5, -5.7, 9.6] : [-3.6, 5.5, -5.7, 5.7];
  const [minX, maxX, minY, maxY] = range;
  const { line, label } = drawing(ctx, height, range);
  const f = x => x * x / 2 - x - 4;
  const A = [-2, 0], B = [4, 0], C = [0, -4];
  const t = showArea ? 2.7 : 3;
  const P = [t, f(t)];
  const ratio = 6 / (6 - (P[1] - P[0] + 4));
  const D = [A[0] + (P[0] - A[0]) * ratio, P[1] * ratio];
  const Q = [6, 8], G = [P[0] + Q[0] - A[0], P[1] + Q[1]];

  line([[minX, 0], [maxX, 0]], { color: AXIS, width: 1.2 });
  line([[0, minY], [0, maxY]], { color: AXIS, width: 1.2 });
  const arrowX = (maxX - minX) / 56, arrowY = (maxY - minY) / 38;
  line([[maxX - arrowX, arrowY / 2], [maxX, 0], [maxX - arrowX, -arrowY / 2]], { color: AXIS, width: 1.2 });
  line([[-arrowX / 2, maxY - arrowY], [0, maxY], [arrowX / 2, maxY - arrowY]], { color: AXIS, width: 1.2 });

  if (showArea) {
    line([A, P, G, Q], { color: TEAL, fill: '#176b6216' });
    line([D, Q], { color: AXIS, dashed: true });
  } else {
    line([A, P], { color: TEAL });
  }
  line([C, B], { color: AXIS });
  const curve = [];
  for (let x = minX; x <= maxX; x += 0.04) {
    const y = f(x);
    if (y <= maxY) curve.push([x, y]);
  }
  line(curve);

  label('x', [maxX, 0], 6, 0, { color: AXIS });
  label('y', [0, maxY], 7, 0, { color: AXIS });
  label('A', A, -7, 12, { dot: true });
  label('B', B, 6, 12, { dot: true });
  label('C', C, -7, 9, { dot: true });
  label('D', D, -7, -10, { dot: true });
  label('P', P, 6, 12, { dot: true, color: TEAL });
  if (showArea) {
    label('Q', Q, 6, -7, { dot: true, color: TEAL });
    label('G', G, 7, 0, { dot: true, color: TEAL });
  }
}

function drawFold(ctx, height, step) {
  const h = Math.sqrt(3);
  const n = step === 3 ? 0.68 : h / 2;
  const u = Math.sqrt(h * h - n * n);
  const m = h * (h - n) / u;
  const width = u + m + (h + n) * n / u;
  const A = [0, h], B = [0, 0], C = [width, 0], D = [width, h];
  const E = [0, n], F = [width, n], M = [m, h], N = [u, n];
  const H = [m + u, h + n], G = [H[0] + n * n / u, h], P = [H[0] + h * n / u, n];
  const top = step === 1 ? h + 0.22 : h + n + 0.22;
  const { line, label } = drawing(ctx, height, [-0.22, width + 0.22, -0.22, top], true);

  line([A, B, C, D, A]);
  line([E, F], { color: FAINT, dashed: true });
  line([B, M, N, B], { color: TEAL });
  if (step > 1) {
    line([M, H, N], { color: TEAL });
    line([H, C]);
    line([N, G], { color: AXIS });
  }
  if (step === 3) line([N, C], { color: AXIS });

  label('A', A, -7, -8);
  label('B', B, -7, 9);
  label('C', C, 7, 9);
  label('D', D, 7, -8);
  label('E', E, -7, 0);
  label('F', F, 7, 0);
  label('M', M, -6, -13, { dot: true, color: TEAL });
  label('N', N, -7, 14, { dot: true, color: TEAL });
  if (step > 1) {
    label('G', G, 7, -10, { dot: true });
    label('H', H, 7, -8, { dot: true });
  }
  if (step === 3) label('P', P, -7, -9, { dot: true });
}

export function reviewFigure(key) {
  if (!Object.prototype.hasOwnProperty.call(descriptions, key)) return null;

  const figure = document.createElement('figure');
  figure.className = 'review-figure';
  const caption = document.createElement('figcaption');
  caption.textContent = `示意图 · ${descriptions[key]}`;
  const isParabola = key.startsWith('parabola');
  const step = isParabola ? 0 : Number(key.slice(-1));
  const height = isParabola ? 256 : step === 1 ? 205 : 245;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * 2;
  canvas.height = height * 2;
  canvas.style.width = '100%';
  canvas.style.maxWidth = `${WIDTH}px`;
  canvas.style.height = 'auto';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', descriptions[key]);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(2, 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isParabola) drawParabola(ctx, height, key === 'parabola-area');
    else drawFold(ctx, height, step);
    figure.append(canvas);
  }
  figure.append(caption);
  return figure;
}
