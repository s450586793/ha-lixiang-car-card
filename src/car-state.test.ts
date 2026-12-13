import { test } from "node:test";
import assert from "node:assert/strict";
import { carEntities, deriveCar, detectVehicleSlug, planActions, resolveCarName, type HassStates, type ButtonKey } from "./car-state.ts";

const SLUG = "demo_car";
const E = carEntities(SLUG);

function base(overrides: Record<string, string> = {}): HassStates {
  const s: Record<string, string> = {
    [E.lock]: "locked",
    [E.windowsCover]: "closed",
    [E.tailgateCover]: "closed",
    [E.tailgateDoor]: "off",
    [E.doors.fl]: "off", [E.doors.fr]: "off", [E.doors.rl]: "off", [E.doors.rr]: "off",
    [E.windows.fl]: "0", [E.windows.fr]: "0", [E.windows.rl]: "0", [E.windows.rr]: "0",
    [E.battery]: "54", [E.evRange]: "98", [E.fuelRange]: "239",
    [E.drive]: "已驻车（P 档）", [E.online]: "在线",
    ...overrides,
  };
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { entity_id: k, state: v, attributes: {} }]));
}
const car = (o: Record<string, string> = {}) => deriveCar(base(o), SLUG);
const one = (b: ButtonKey, o: Record<string, string> = {}) => {
  const list = planActions(b, car(o), SLUG);
  assert.equal(list.length, 1, `expected single action for ${b}`);
  return list[0];
};

test("auto-detects vehicle slug and resolves display name", () => {
  const s = base();
  assert.equal(detectVehicleSlug(s), SLUG);
  assert.equal(resolveCarName(s, SLUG), "理想汽车");
  s[E.battery]!.attributes = { 昵称: "我的L8" };
  assert.equal(resolveCarName(s, SLUG), "我的L8");
  assert.equal(resolveCarName(s, SLUG, "自定义车名"), "自定义车名");
});

test("derives header values", () => {
  const c = car();
  assert.equal(c.battery, 54);
  assert.equal(c.evRange, 98);
  assert.equal(c.fuelRange, 239);
  assert.equal(c.parked, "已驻车");
  assert.equal(c.locked, true);
  assert.equal(c.anyWindowOpen, false);
  assert.equal(c.offline, false);
  assert.equal(c.charging, false);
  assert.equal(c.plugged, false);
  assert.equal(c.chargePortOpen, false);
  assert.equal(c.chargeDone, false);
  assert.equal(car({ [E.chargePortCover]: "on" }).chargePortOpen, true);
  assert.equal(car({ [E.acGun]: "on" }).plugged, true);
  assert.equal(car({ [E.dcGun]: "on", [E.chargeDone]: "已完成" }).chargeDone, true);
  assert.equal(car({ [E.chargeStatus]: "充电中" }).charging, true);
  assert.equal(car({ [E.chargeStatus]: "充电中" }).plugged, true);
});

test("unknown, unavailable and transitional states map to null", () => {
  const c = car({ [E.doors.fl]: "unknown", [E.lock]: "unavailable", [E.battery]: "unknown" });
  assert.equal(c.doors.fl, null);
  assert.equal(c.locked, null);
  assert.equal(c.battery, null);
  assert.equal(car({ [E.lock]: "locking" }).locked, null);
  assert.equal(car({ [E.lock]: "unlocking" }).locked, null);
});

test("missing entities do not throw", () => {
  const c = deriveCar({}, SLUG);
  assert.equal(c.locked, null);
  assert.equal(c.windows.fl, null);
  assert.equal(c.anyWindowOpen, null);
  assert.equal(c.tailgate, null);
});

test("window values are clamped; non-numeric become unknown", () => {
  const c = car({ [E.windows.fl]: "abc", [E.windows.fr]: "150", [E.windows.rl]: "-3", [E.windows.rr]: "40.5" });
  assert.deepEqual(c.windows, { fl: null, fr: 100, rl: 0, rr: 40.5 });
  assert.equal(c.anyWindowOpen, true);
});

test("an unavailable window sensor makes the window state unknown, not closed", () => {
  assert.equal(car({ [E.windows.rl]: "unavailable" }).anyWindowOpen, null);
  assert.equal(car({ [E.windows.rl]: "unavailable", [E.windowsCover]: "open" }).anyWindowOpen, true);
});

test("tailgate: door sensor or a settled open cover; opening does not count", () => {
  assert.equal(car({ [E.tailgateDoor]: "on" }).tailgate, true);
  assert.equal(car({ [E.tailgateCover]: "open" }).tailgate, true);
  assert.equal(car().tailgate, false);
  assert.equal(car({ [E.tailgateDoor]: "unavailable", [E.tailgateCover]: "opening" }).tailgate, null);
});

test("lock: locked -> unlock with confirm; unlocked -> lock without confirm", () => {
  const a = one("lock");
  assert.deepEqual([a.domain, a.service, a.entity_id], ["lock", "unlock", E.lock]);
  assert.ok(a.confirm);
  const b = one("lock", { [E.lock]: "unlocked" });
  assert.deepEqual([b.service, b.confirm], ["lock", null]);
});

test("unknown direction offers both choices instead of guessing", () => {
  for (const [b, o, services] of [
    ["lock", { [E.lock]: "unknown" }, ["lock", "unlock"]],
    ["lock", { [E.lock]: "locking" }, ["lock", "unlock"]],
    ["windows", { [E.windows.fl]: "unavailable" }, ["close_cover", "open_cover"]],
    ["tailgate", { [E.tailgateDoor]: "unavailable", [E.tailgateCover]: "unavailable" }, ["close_cover", "open_cover"]],
  ] as [ButtonKey, Record<string, string>, string[]][]) {
    const list = planActions(b, car(o), SLUG);
    assert.deepEqual(list.map((a) => a.service), services, b);
    assert.ok(list.every((a) => a.label));
  }
});

test("windows: all closed -> open with confirm; any open -> close directly", () => {
  const a = one("windows");
  assert.deepEqual([a.domain, a.service, a.entity_id], ["cover", "open_cover", E.windowsCover]);
  assert.ok(a.confirm);
  const b = one("windows", { [E.windows.rr]: "20" });
  assert.deepEqual([b.service, b.confirm], ["close_cover", null]);
});

test("tailgate: closed -> open with confirm; open -> close directly", () => {
  const a = one("tailgate");
  assert.deepEqual([a.domain, a.service, a.entity_id], ["cover", "open_cover", E.tailgateCover]);
  assert.ok(a.confirm);
  const b = one("tailgate", { [E.tailgateDoor]: "on" });
  assert.deepEqual([b.service, b.confirm], ["close_cover", null]);
});

test("authorize asks to confirm; find does not", () => {
  const a = one("authorize");
  assert.deepEqual([a.domain, a.service, a.entity_id], ["button", "press", E.authorize]);
  assert.ok(a.confirm);
  const b = one("find");
  assert.deepEqual([b.domain, b.service, b.entity_id, b.confirm], ["button", "press", E.find, null]);
});

test("offline: every action requires confirmation with a notice", () => {
  for (const b of ["lock", "windows", "tailgate", "authorize", "find"] as ButtonKey[]) {
    for (const a of planActions(b, car({ [E.online]: "离线" }), SLUG)) assert.match(a.confirm ?? "", /离线/);
  }
});

test("pending target ignores intermediate bounce-back values", () => {
  const unlock = one("lock");
  assert.equal(unlock.target!(car({ [E.lock]: "unlocking" })), false);
  assert.equal(unlock.target!(car({ [E.lock]: "locked" })), false);
  assert.equal(unlock.target!(car({ [E.lock]: "unlocked" })), true);
  const close = one("windows", { [E.windows.fl]: "100" });
  assert.equal(close.target!(car({ [E.windows.fl]: "60" })), false);
  assert.equal(close.target!(car({ [E.windows.fl]: "unavailable" })), false);
  assert.equal(close.target!(car()), true);
  const openTail = one("tailgate");
  assert.equal(openTail.target!(car({ [E.tailgateCover]: "opening" })), false);
});

test("button presses have no state target", () => {
  assert.equal(one("find").target, null);
});
