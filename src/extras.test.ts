import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveExtras, extraEntities, dailyMileage, wgs84ToGcj02, healthRows, settingsRows } from "./extras.ts";
import type { HassStates } from "./car-state.ts";

const SLUG = "demo_car";
const E = extraEntities(SLUG);

function states(o: Record<string, string | [string, Record<string, unknown>]>): HassStates {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => {
    const [state, attributes] = Array.isArray(v) ? v : [v, {}];
    return [k, { entity_id: k, state, attributes }];
  }));
}

const full = states({
  [E.cabinTemp]: "17.0",
  [E.targetTemp]: "23.0",
  [E.climate]: ["off", { current_temperature: 20 }],
  [E.battery]: "54",
  [E.scheduleOn]: "on",
  [E.scheduleStart]: "23:00:00",
  [E.scheduleEnd]: "07:00:00",
  [E.chargeStatus]: "未充电",
  [E.sentry]: "off",
  [E.monthKm]: "502.5",
  [E.tracker]: ["home", { latitude: 31.2304, longitude: 121.4737 }],
});

test("derives card values like the app", () => {
  const x = deriveExtras(full, SLUG);
  assert.equal(x.cabinTemp, 17);
  assert.equal(x.targetTemp, 23);
  assert.equal(x.acOn, false);
  assert.equal(x.battery, 54);
  assert.equal(x.chargeLine, "23:00 至 07:00");
  assert.equal(x.sentry, false);
  assert.equal(x.monthKm, 502.5);
  assert.deepEqual(x.position, { lat: 31.2304, lon: 121.4737 });
});

test("charge line falls back to the charging status when no schedule", () => {
  const x = deriveExtras(states({ [E.scheduleOn]: "off", [E.chargeStatus]: "充电中", [E.chargePower]: "6.6" }), SLUG);
  assert.equal(x.chargeLine, "充电中 · 6.6 kW");
  assert.equal(x.chargePhase, "charging");
  assert.equal(deriveExtras(states({}), SLUG).chargeLine, "—");
  assert.equal(deriveExtras(states({}), SLUG).chargePhase, "idle");
});

test("derives charge port cover, plug-in wait/done/idle, and charging phases", () => {
  const cover = deriveExtras(states({ [E.chargePortCover]: "on", [E.acGun]: "off", [E.dcGun]: "off", [E.scheduleOn]: "on", [E.scheduleStart]: "23:00:00" }), SLUG);
  assert.equal(cover.chargePhase, "cover_open");
  assert.equal(cover.chargeLabel, "充电盖已开");
  assert.equal(cover.chargeLine, "盖子已开 · 未插枪");

  const wait = deriveExtras(states({ [E.chargePortCover]: "on", [E.acGun]: "on", [E.chargeStatus]: "预约充电", [E.scheduleOn]: "on", [E.scheduleStart]: "23:00:00" }), SLUG);
  assert.equal(wait.chargePhase, "plugged_wait");
  assert.equal(wait.chargeLabel, "已插枪 · 待充");
  assert.equal(wait.chargeLine, "已插枪 · 23:00充");

  const done = deriveExtras(states({ [E.dcGun]: "on", [E.chargeStatus]: "充电完成", [E.chargeDone]: "已完成" }), SLUG);
  assert.equal(done.chargePhase, "plugged_done");
  assert.equal(done.chargeLabel, "已插枪 · 已充满");
  assert.equal(done.chargeLine, "已插枪 · 已充满");

  const idlePlug = deriveExtras(states({ [E.acGun]: "on", [E.chargeStatus]: "未充电", [E.scheduleOn]: "off" }), SLUG);
  assert.equal(idlePlug.chargePhase, "plugged_idle");
  assert.equal(idlePlug.chargeLabel, "已插枪 · 未充电");

  const charging = deriveExtras(states({ [E.acGun]: "on", [E.chargeStatus]: "充电中", [E.chargePower]: "6.5", [E.scheduleOn]: "on", [E.scheduleStart]: "23:00:00", [E.scheduleEnd]: "07:00:00" }), SLUG);
  assert.equal(charging.chargePhase, "charging");
  assert.equal(charging.chargeLabel, "充电中 · 6.5 kW");
  assert.equal(charging.chargeLine, "充电中 · 6.5 kW");
});

test("missing or unavailable values are null, never NaN", () => {
  const x = deriveExtras(states({ [E.cabinTemp]: "unavailable", [E.tracker]: ["unknown", {}] }), SLUG);
  assert.equal(x.cabinTemp, null);
  assert.equal(x.position, null);
  assert.equal(x.sentry, null);
  assert.equal(x.acOn, null);
});

test("ac is on for any hvac mode except off", () => {
  assert.equal(deriveExtras(states({ [E.climate]: "cool" }), SLUG).acOn, true);
  assert.equal(deriveExtras(states({ [E.climate]: "off" }), SLUG).acOn, false);
});

test("daily mileage from the last value of each day", () => {
  const pts = [
    { t: Date.parse("2026-12-01T09:00:00+08:00"), v: 4 },
    { t: Date.parse("2026-12-01T20:00:00+08:00"), v: 10 },
    { t: Date.parse("2026-12-03T12:00:00+08:00"), v: 35 },
  ];
  const days = dailyMileage(pts, new Date("2026-12-04T15:00:00+08:00"), 40, 8 * 60);
  assert.equal(days.length, 31);
  assert.deepEqual(days.slice(0, 5), [10, 0, 25, 5, 0]);
});

test("monthly reset on day 1 does not swallow the month", () => {
  const pts = [
    { t: Date.parse("2026-12-01T00:00:00+08:00"), v: 2616.1 },
    { t: Date.parse("2026-12-01T11:06:00+08:00"), v: 18.1 },
    { t: Date.parse("2026-12-01T22:00:00+08:00"), v: 260.1 },
    { t: Date.parse("2026-12-05T10:00:00+08:00"), v: 266.8 },
    { t: Date.parse("2026-12-05T10:30:00+08:00"), v: null },
  ];
  const days = dailyMileage(pts, new Date("2026-12-05T12:00:00+08:00"), null, 8 * 60);
  assert.deepEqual(days.slice(0, 5), [260.1, 0, 0, 0, 6.7]);
});

test("wgs84 to gcj02 matches the reference offset in China", () => {
  const [lon, lat] = wgs84ToGcj02(121.4737, 31.2304);
  assert.ok(Math.abs(lon - 121.478) < 0.002, String(lon));
  assert.ok(Math.abs(lat - 31.228) < 0.002, String(lat));
  assert.deepEqual(wgs84ToGcj02(-0.1, 51.5), [-0.1, 51.5]);
});

test("health and settings rows list readable entities", () => {
  const h = healthRows(states({ [`sensor.${SLUG}_tai_ya_zuo_qian`]: "250.25", [`binary_sensor.${SLUG}_tai_ya_gao_jing_zuo_qian`]: "on", [`sensor.${SLUG}_ji_you`]: "剩余 7984 km" }), SLUG);
  const tire = h.find((r) => r.entity === `sensor.${SLUG}_tai_ya_zuo_qian`)!;
  assert.equal(tire.value, "250 kPa");
  assert.equal(tire.alert, true);
  assert.equal(h.find((r) => r.entity === `sensor.${SLUG}_ji_you`)!.value, "剩余 7984 km");
  const s = settingsRows(states({ [`switch.${SLUG}_hou_shi_jing_jia_re`]: "off", [`number.${SLUG}_chong_dian_shang_xian`]: "100.0" }), SLUG);
  assert.equal(s.find((r) => r.entity === `switch.${SLUG}_hou_shi_jing_jia_re`)!.value, "关闭");
  assert.equal(s.find((r) => r.entity === `number.${SLUG}_chong_dian_shang_xian`)!.value, "100%");
});
