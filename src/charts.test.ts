import { test } from "node:test";
import assert from "node:assert/strict";
import { niceTicks, monotonePath, barChart, lineChart, downsample } from "./charts.ts";

test("nice ticks cover the range with round steps", () => {
  assert.deepEqual(niceTicks(0, 97, 4), [0, 25, 50, 75, 100]);
  assert.deepEqual(niceTicks(16.2, 21.7, 4), [16, 17, 18, 19, 20, 21, 22]);
  assert.deepEqual(niceTicks(5, 5, 4), [4, 5, 6]);
});

test("monotone path passes through every point and never overshoots", () => {
  const pts: [number, number][] = [[0, 10], [10, 10], [20, 0], [30, 0]];
  const d = monotonePath(pts);
  assert.match(d, /^M0,10 C/);
  assert.ok(d.endsWith("30,0"));
  // 控制点 y 值必须落在相邻两点的 y 区间内（单调样条不越界）
  const ys = [...d.matchAll(/[\d.]+,([\d.-]+)/g)].map((m) => Number(m[1]));
  assert.ok(ys.every((y) => y >= 0 && y <= 10), ys.join(" "));
});

test("bar chart draws one bar per non-zero day and an axis label set", () => {
  const svg = barChart([0, 12.5, 0, 40], { width: 300, height: 160, labels: ["01", "02", "03", "04"], unit: "km", highlight: 3 });
  assert.equal((svg.match(/<path class="bar/g) ?? []).length, 2);
  assert.match(svg, /class="bar on"/);
  assert.match(svg, />01</);
  assert.match(svg, /data-i="1" data-v="12.5"/);
});

test("bar chart with all zeros still renders an empty axis", () => {
  const svg = barChart([0, 0, 0], { width: 300, height: 160, labels: ["a", "b", "c"], unit: "km" });
  assert.equal((svg.match(/<path class="bar/g) ?? []).length, 0);
  assert.match(svg, /<svg/);
});

test("line chart has an area fill, a line and the last value marker", () => {
  const now = Date.parse("2026-12-11T12:00:00+08:00");
  const pts = [0, 1, 2, 3].map((i) => ({ t: now - (3 - i) * 3600_000, v: 50 + i * 5 }));
  const svg = lineChart(pts, { width: 320, height: 160, unit: "%", start: now - 3 * 3600_000, end: now, color: "#2fb36d" });
  assert.match(svg, /class="area"/);
  assert.match(svg, /class="line"/);
  assert.match(svg, /class="last"/);
  assert.match(svg, />65%</);
});

test("line chart with no data shows a placeholder", () => {
  assert.match(lineChart([], { width: 320, height: 160, unit: "%", start: 0, end: 1, color: "#000" }), /暂无数据/);
});

test("downsample keeps first and last and caps the count", () => {
  const pts = Array.from({ length: 1000 }, (_, i) => ({ t: i, v: i % 7 }));
  const out = downsample(pts, 120);
  assert.ok(out.length <= 121);
  assert.equal(out[0].t, 0);
  assert.equal(out[out.length - 1].t, 999);
});
