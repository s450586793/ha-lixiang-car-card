// 下方卡片的数据：空调、位置、本月里程、电量/预约充电、哨兵、车辆健康、车辆设置。纯函数，便于单测。
import type { HassStates } from "./car-state.ts";

export interface ExtraEntities {
  cabinTemp: string;
  targetTemp: string;
  climate: string;
  battery: string;
  scheduleOn: string;
  scheduleStart: string;
  scheduleEnd: string;
  chargeStatus: string;
  chargeDone: string;
  chargePower: string;
  chargePortCover: string;
  acGun: string;
  dcGun: string;
  sentry: string;
  monthKm: string;
  tracker: string;
}

export function extraEntities(slug: string): ExtraEntities {
  return {
    cabinTemp: `sensor.${slug}_che_nei_wen_du`,
    targetTemp: `number.${slug}_kong_diao_she_ding_wen_du`,
    climate: `climate.${slug}_kong_diao`,
    battery: `sensor.${slug}_dian_chi_dian_liang`,
    scheduleOn: `binary_sensor.${slug}_yu_yue_chong_dian`,
    scheduleStart: `time.${slug}_chong_dian_kai_shi_shi_jian`,
    scheduleEnd: `time.${slug}_chong_dian_jie_shu_shi_jian`,
    chargeStatus: `sensor.${slug}_chong_dian_zhuang_tai`,
    chargeDone: `sensor.${slug}_chong_dian_wan_cheng_zhuang_tai`,
    chargePower: `sensor.${slug}_chong_dian_gong_lu`,
    chargePortCover: `binary_sensor.${slug}_chong_dian_kou_gai`,
    acGun: `binary_sensor.${slug}_jiao_liu_chong_dian_qiang`,
    dcGun: `binary_sensor.${slug}_zhi_liu_chong_dian_qiang`,
    sentry: `switch.${slug}_shao_bing_mo_shi`,
    monthKm: `sensor.${slug}_ben_yue_li_cheng`,
    tracker: `device_tracker.${slug}_che_liang_wei_zhi`,
  };
}

export type ChargePhase = "charging" | "plugged_done" | "plugged_wait" | "plugged_idle" | "cover_open" | "idle";

export interface Extras {
  cabinTemp: number | null;
  targetTemp: number | null;
  acOn: boolean | null;
  battery: number | null;
  chargePhase: ChargePhase;
  chargeLabel: string;
  chargeLine: string;
  sentry: boolean | null;
  monthKm: number | null;
  position: { lat: number; lon: number } | null;
}

const DEAD = new Set(["unknown", "unavailable", ""]);
const raw = (s: HassStates, id: string): string | null => {
  const v = s[id]?.state;
  return v === undefined || DEAD.has(v) ? null : v;
};
const num = (s: HassStates, id: string): number | null => {
  const v = raw(s, id);
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null);

function deriveChargeDisplay(s: HassStates, slug: string): { chargePhase: ChargePhase; chargeLabel: string; chargeLine: string } {
  const E = extraEntities(slug);
  const start = hhmm(raw(s, E.scheduleStart)), end = hhmm(raw(s, E.scheduleEnd));
  const status = raw(s, E.chargeStatus);
  const done = raw(s, E.chargeDone);
  const power = num(s, E.chargePower);
  const powerSuffix = power && power > 0 ? ` · ${power} kW` : "";
  const plugged = raw(s, E.acGun) === "on" || raw(s, E.dcGun) === "on";
  const coverOpen = raw(s, E.chargePortCover) === "on";
  const scheduled = raw(s, E.scheduleOn) === "on";

  if (status === "充电中") {
    const label = `充电中${powerSuffix}`;
    return { chargePhase: "charging", chargeLabel: label, chargeLine: label };
  }
  if (plugged) {
    if (status === "充电完成" || done === "已完成") {
      return { chargePhase: "plugged_done", chargeLabel: "已插枪 · 已充满", chargeLine: "已插枪 · 已充满" };
    }
    if (status === "预约充电" || scheduled) {
      const cardLine = start ? `已插枪 · ${start}充` : "已插枪 · 待充";
      return { chargePhase: "plugged_wait", chargeLabel: "已插枪 · 待充", chargeLine: cardLine };
    }
    return { chargePhase: "plugged_idle", chargeLabel: "已插枪 · 未充电", chargeLine: "已插枪 · 未充电" };
  }
  if (coverOpen) {
    return { chargePhase: "cover_open", chargeLabel: "充电盖已开", chargeLine: "盖子已开 · 未插枪" };
  }
  const chargeLine = scheduled && start && end ? `${start} 至 ${end}`
    : status ? `${status}${powerSuffix}` : "—";
  return { chargePhase: "idle", chargeLabel: "", chargeLine };
}

export function deriveExtras(s: HassStates, slug: string): Extras {
  const E = extraEntities(slug);
  const climate = raw(s, E.climate);
  const { chargePhase, chargeLabel, chargeLine } = deriveChargeDisplay(s, slug);
  const t = s[E.tracker];
  const lat = Number(t?.attributes?.latitude), lon = Number(t?.attributes?.longitude);
  const sentry = raw(s, E.sentry);
  return {
    cabinTemp: num(s, E.cabinTemp),
    targetTemp: num(s, E.targetTemp),
    acOn: climate === null ? null : climate !== "off",
    battery: num(s, E.battery),
    chargePhase,
    chargeLabel,
    chargeLine,
    sentry: sentry === null ? null : sentry === "on",
    monthKm: num(s, E.monthKm),
    position: t && !DEAD.has(t.state) && Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0) ? { lat, lon } : null,
  };
}

export interface Point { t: number; v: number | null }

/**
 * 每日里程：取月度累计里程每天最后一个值做差（tzOffsetMinutes 为本地相对 UTC 的分钟数，北京 +480）。
 * 累计值变小视为月初清零，当天里程即为新值。不用每日最大值：1 日清零前的上月总数会污染最大值。
 * 返回当月每一天（长度 = 当月天数），未来的日子为 0。
 */
export function dailyMileage(points: Point[], now: Date, current: number | null, tzOffsetMinutes: number): number[] {
  const local = (ms: number) => new Date(ms + tzOffsetMinutes * 60_000);
  const n = local(now.getTime());
  const year = n.getUTCFullYear(), month = n.getUTCMonth(), today = n.getUTCDate();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lastByDay = new Map<number, number>();
  for (const p of [...points].sort((a, b) => a.t - b.t)) {
    if (p.v === null || !Number.isFinite(p.v)) continue;
    const d = local(p.t);
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month) continue;
    lastByDay.set(d.getUTCDate(), p.v);
  }
  if (current !== null && Number.isFinite(current)) lastByDay.set(today, current);
  const out = new Array<number>(daysInMonth).fill(0);
  let prev = 0;
  for (let d = 1; d <= Math.min(today, daysInMonth); d++) {
    const v = lastByDay.get(d);
    if (v === undefined) continue;
    const inc = v >= prev ? v - prev : v;
    out[d - 1] = Math.max(0, Math.round(inc * 10) / 10);
    prev = v;
  }
  return out;
}

/** WGS-84 → GCJ-02（高德坐标），中国境外原样返回。 */
export function wgs84ToGcj02(lon: number, lat: number): [number, number] {
  if (lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lon, lat];
  const a = 6378245.0, ee = 0.00669342162296594323;
  const x = lon - 105.0, y = lat - 35.0;
  let dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  dLat += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
  dLat += (20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin(y / 3.0 * Math.PI)) * 2.0 / 3.0;
  dLat += (160.0 * Math.sin(y / 12.0 * Math.PI) + 320 * Math.sin(y * Math.PI / 30.0)) * 2.0 / 3.0;
  let dLon = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  dLon += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
  dLon += (20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin(x / 3.0 * Math.PI)) * 2.0 / 3.0;
  dLon += (150.0 * Math.sin(x / 12.0 * Math.PI) + 300.0 * Math.sin(x / 30.0 * Math.PI)) * 2.0 / 3.0;
  const radLat = lat / 180.0 * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / ((a * (1 - ee)) / (magic * sqrtMagic) * Math.PI);
  dLon = (dLon * 180.0) / (a / sqrtMagic * Math.cos(radLat) * Math.PI);
  return [lon + dLon, lat + dLat];
}

export interface Row { entity: string; label: string; value: string; alert: boolean }

const TIRES: [string, string][] = [
  ["zuo_qian", "左前"], ["you_qian", "右前"], ["zuo_hou", "左后"], ["you_hou", "右后"],
];

function text(s: HassStates, id: string): string {
  return raw(s, id) ?? "未知";
}

/** 车辆健康：胎压、保养、低压电源等（只读，点击打开 HA 详情）。 */
export function healthRows(s: HassStates, slug: string): Row[] {
  const rows: Row[] = TIRES.map(([k, label]) => {
    const p = num(s, `sensor.${slug}_tai_ya_${k}`);
    return { entity: `sensor.${slug}_tai_ya_${k}`, label: `胎压 ${label}`, value: p === null ? "未知" : `${Math.round(p)} kPa`, alert: raw(s, `binary_sensor.${slug}_tai_ya_gao_jing_${k}`) === "on" };
  });
  const maint: [string, string][] = [
    [`sensor.${slug}_bao_yang_er_ji`, "保养"], [`sensor.${slug}_ji_you`, "机油"], [`sensor.${slug}_kong_diao_lu_xin`, "空调滤芯"],
    [`sensor.${slug}_cha_che_you`, "刹车油"], [`sensor.${slug}_leng_que_ye`, "冷却液"], [`sensor.${slug}_huo_hua_sai`, "火花塞"],
    [`sensor.${slug}_di_ya_dian_yuan_zhuang_tai`, "低压电源"],
  ];
  for (const [id, label] of maint) rows.push({ entity: id, label, value: text(s, id), alert: false });
  const odo = num(s, `sensor.${slug}_zong_li_cheng`);
  rows.push({ entity: `sensor.${slug}_zong_li_cheng`, label: "总里程", value: odo === null ? "未知" : `${odo.toLocaleString("zh-CN")} km`, alert: false });
  return rows;
}

/** 车辆设置：开关类与充电设置（显示当前值，点击打开 HA 详情进行操作）。 */
export function settingsRows(s: HassStates, slug: string): Row[] {
  const sw: [string, string][] = [
    [`switch.${slug}_hou_shi_jing_zhe_die`, "后视镜折叠"], [`switch.${slug}_hou_shi_jing_jia_re`, "后视镜加热"],
    [`switch.${slug}_fang_xiang_pan_jia_re`, "方向盘加热"], [`switch.${slug}_chu_xue_chu_bing`, "除雪除冰"],
    [`switch.${slug}_kong_diao_kuai_su_zhi_re`, "快速制热"], [`switch.${slug}_kong_diao_kuai_su_zhi_leng`, "快速制冷"],
    [`switch.${slug}_dian_chi_bao_wen`, "电池保温"], [`switch.${slug}_chong_dian_gai`, "充电口盖"],
  ];
  const rows: Row[] = sw.map(([id, label]) => {
    const v = raw(s, id);
    return { entity: id, label, value: v === "on" ? "开启" : v === "off" ? "关闭" : "未知", alert: false };
  });
  const limit = num(s, `number.${slug}_chong_dian_shang_xian`);
  rows.push({ entity: `number.${slug}_chong_dian_shang_xian`, label: "充电上限", value: limit === null ? "未知" : `${Math.round(limit)}%`, alert: false });
  rows.push({ entity: `select.${slug}_chong_dian_mo_shi`, label: "充电模式", value: text(s, `select.${slug}_chong_dian_mo_shi`), alert: false });
  return rows;
}

export function extrasWatched(slug: string): string[] {
  return Object.values(extraEntities(slug));
}
