// 详情页图表绘制：柱状图（每日里程）与平滑折线图（电量、车内温度），纯函数输出 SVG。
import type { Point } from "./extras.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const fmt = (n: number) => Number(n.toFixed(1)).toString();

/** 生成整齐的刻度数组，覆盖 [min, max]。 */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min > max) [min, max] = [max, min];
  if (Math.abs(max - min) < 1e-9) {
    const c = Math.round(min);
    return [c - 1, c, c + 1];
  }
  const raw = (max - min) / Math.max(1, count);
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  const step = (f < 1.5 ? 1 : f < 2.25 ? 2 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * exp;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step * 1e-6; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** Fritsch-Carlson 单调三次样条：经过所有点且控制点不越过相邻点纵坐标区间。 */
export function monotonePath(pts: [number, number][]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${fmt(pts[0][0])},${fmt(pts[0][1])}`;
  const n = pts.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const x = pts[i + 1][0] - pts[i][0];
    const y = pts[i + 1][1] - pts[i][1];
    dx.push(x);
    dy.push(y);
    slope.push(x === 0 ? 0 : y / x);
  }
  const m = new Array<number>(n).fill(0);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
    }
  }
  // 限制斜率保证单调不越界
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slope[i]) < 1e-12) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / slope[i];
      const b = m[i + 1] / slope[i];
      const s = a * a + b * b;
      if (s > 9) {
        const k = 3 / Math.sqrt(s);
        m[i] = k * a * slope[i];
        m[i + 1] = k * b * slope[i];
      }
    }
  }
  let d = `M${fmt(pts[0][0])},${fmt(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const x1 = pts[i][0] + h;
    const y1 = pts[i][1] + m[i] * h;
    const x2 = pts[i + 1][0] - h;
    const y2 = pts[i + 1][1] - m[i + 1] * h;
    d += ` C${fmt(x1)},${fmt(y1)} ${fmt(x2)},${fmt(y2)} ${fmt(pts[i + 1][0])},${fmt(pts[i + 1][1])}`;
  }
  return d;
}

/** 保留首尾，按时间桶采样并保留每桶极值，总点数不超过 maxCount + 1。 */
export function downsample(points: Point[], maxCount: number): Point[] {
  const valid = points.filter((p) => p.v !== null && Number.isFinite(p.v));
  if (valid.length <= maxCount) return valid;
  const out: Point[] = [valid[0]];
  const inner = valid.slice(1, -1);
  const buckets = Math.max(1, Math.floor((maxCount - 2) / 2));
  const step = inner.length / buckets;
  for (let b = 0; b < buckets; b++) {
    const lo = Math.floor(b * step);
    const hi = Math.min(inner.length, Math.floor((b + 1) * step));
    if (lo >= hi) continue;
    let minP = inner[lo], maxP = inner[lo];
    for (let i = lo + 1; i < hi; i++) {
      if (inner[i].v! < minP.v!) minP = inner[i];
      if (inner[i].v! > maxP.v!) maxP = inner[i];
    }
    if (minP === maxP) {
      out.push(minP);
    } else if (minP.t <= maxP.t) {
      out.push(minP, maxP);
    } else {
      out.push(maxP, minP);
    }
  }
  out.push(valid[valid.length - 1]);
  return out;
}

export interface BarChartOpts {
  width: number;
  height: number;
  labels: string[];
  unit: string;
  highlight?: number;
}

/** 每日柱状图：顶部圆角，高亮当天/选中柱，带刻度线与数据属性。 */
export function barChart(values: number[], opts: BarChartOpts): string {
  const { width: W, height: H, labels, unit, highlight } = opts;
  const padL = 34, padR = 10, padT = 14, padB = 24;
  const plotW = Math.max(40, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);
  const maxVal = Math.max(1, ...values);
  const ticks = niceTicks(0, maxVal, 3);
  const topVal = ticks[ticks.length - 1] || 1;
  const yOf = (v: number) => padT + plotH - (v / topVal) * plotH;

  const grid = ticks.map((t) => {
    const y = fmt(yOf(t));
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--chart-detail-grid, #eef0f2)" stroke-width="1"/>`
      + `<text x="${padL - 6}" y="${fmt(yOf(t) + 3.5)}" text-anchor="end" font-size="10" fill="var(--chart-label, #a4a6ab)">${t}</text>`;
  }).join("");

  const n = Math.max(1, values.length);
  const step = plotW / n;
  const barW = Math.max(3, Math.min(14, step * 0.54));
  const r = Math.min(3.5, barW / 2);

  const bars = values.map((v, i) => {
    const cx = padL + (i + 0.5) * step;
    if (v <= 0) {
      return `<circle cx="${fmt(cx)}" cy="${fmt(padT + plotH - 1)}" r="1.2" fill="var(--chart-detail-zero, #d0d2d6)"/>`;
    }
    const h = Math.max(3, (v / topVal) * plotH);
    const x = cx - barW / 2;
    const y = padT + plotH - h;
    const rr = Math.min(r, h / 2);
    const d = `M${fmt(x)},${fmt(padT + plotH)} L${fmt(x)},${fmt(y + rr)} Q${fmt(x)},${fmt(y)} ${fmt(x + rr)},${fmt(y)} L${fmt(x + barW - rr)},${fmt(y)} Q${fmt(x + barW)},${fmt(y)} ${fmt(x + barW)},${fmt(y + rr)} L${fmt(x + barW)},${fmt(padT + plotH)} Z`;
    const cls = i === highlight ? "bar on" : "bar";
    return `<path class="${cls}" data-i="${i}" data-v="${Number(v.toFixed(1))}" d="${d}"><title>${esc(labels[i] ?? String(i + 1))} · ${Number(v.toFixed(1))} ${esc(unit)}</title></path>`;
  }).join("");

  // X 轴标签：若过密则抽稀显示
  const maxLabels = Math.max(2, Math.floor(plotW / 32));
  const stride = Math.max(1, Math.ceil(n / maxLabels));
  const xLabels = labels.map((lb, i) => {
    if (i % stride !== 0 && i !== n - 1) return "";
    const cx = padL + (i + 0.5) * step;
    return `<text x="${fmt(cx)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--chart-label, #a4a6ab)">${esc(lb)}</text>`;
  }).join("");

  return `<svg class="svg-bar" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${grid}${bars}${xLabels}</svg>`;
}

export interface LineChartOpts {
  width: number;
  height: number;
  unit: string;
  start: number;
  end: number;
  color: string;
  decimals?: number;
}

/** 平滑折线图：面积渐变 + 单调曲线 + 末点标记与数值标签。 */
export function lineChart(points: Point[], opts: LineChartOpts): string {
  const { width: W, height: H, unit, start, end, color, decimals = 0 } = opts;
  const valid = downsample(points, 140);
  if (valid.length === 0) {
    return `<svg class="svg-line" viewBox="0 0 ${W} ${H}"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="13" fill="var(--text-sub, #9b9da2)">暂无数据</text></svg>`;
  }
  const padL = 36, padR = 16, padT = 18, padB = 24;
  const plotW = Math.max(40, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);
  const vals = valid.map((p) => p.v!);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const ticks = niceTicks(minV, maxV, 3);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const spanV = Math.max(1e-6, hi - lo);
  const spanT = Math.max(1, end - start);

  const xOf = (t: number) => padL + Math.max(0, Math.min(1, (t - start) / spanT)) * plotW;
  const yOf = (v: number) => padT + plotH - ((v - lo) / spanV) * plotH;

  const coords: [number, number][] = valid.map((p) => [xOf(p.t), yOf(p.v!)]);
  const lineD = monotonePath(coords);
  const first = coords[0], last = coords[coords.length - 1];
  const base = padT + plotH;
  const areaD = coords.length === 1
    ? `M${fmt(first[0])},${fmt(base)} L${fmt(first[0])},${fmt(first[1])} L${fmt(first[0])},${fmt(base)} Z`
    : `${lineD} L${fmt(last[0])},${fmt(base)} L${fmt(first[0])},${fmt(base)} Z`;

  const gradId = `lg-${color.replace(/[^a-z0-9]/gi, "")}`;
  const grid = ticks.map((t) => {
    const y = fmt(yOf(t));
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--chart-detail-grid, #eef0f2)" stroke-width="1"/>`
      + `<text x="${padL - 6}" y="${fmt(yOf(t) + 3.5)}" text-anchor="end" font-size="10" fill="var(--chart-label, #a4a6ab)">${t}</text>`;
  }).join("");

  // X 轴时间刻度（4 个）
  const timeTicks = [0, 0.333, 0.666, 1].map((r) => {
    const d = new Date(start + spanT * r);
    const label = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const anchor = r === 0 ? "start" : r === 1 ? "end" : "middle";
    return `<text x="${fmt(padL + plotW * r)}" y="${H - 6}" text-anchor="${anchor}" font-size="10" fill="var(--chart-label, #a4a6ab)">${label}</text>`;
  }).join("");

  const lastVal = valid[valid.length - 1].v!;
  const lastText = `${lastVal.toFixed(decimals)}${unit}`;
  const lx = Math.min(W - padR - 4, Math.max(padL + 28, last[0] - 8));
  const ly = last[1] < padT + 18 ? last[1] + 16 : last[1] - 8;

  return `<svg class="svg-line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
    <defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${esc(color)}" stop-opacity="0.22"/><stop offset="100%" stop-color="${esc(color)}" stop-opacity="0.01"/></linearGradient></defs>
    ${grid}${timeTicks}
    <path class="area" d="${areaD}" fill="url(#${gradId})"/>
    <path class="line" d="${lineD}" fill="none" stroke="${esc(color)}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle class="last" cx="${fmt(last[0])}" cy="${fmt(last[1])}" r="4" fill="var(--detail-card-bg, #fff)" stroke="${esc(color)}" stroke-width="2.2"/>
    <text class="last-val" x="${fmt(lx)}" y="${fmt(ly)}" text-anchor="end" font-size="11" font-weight="600" fill="${esc(color)}">${esc(lastText)}</text>
  </svg>`;
}
