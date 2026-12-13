// 纯状态逻辑：从 HA 状态推导车辆状态，并决定按钮要调用的服务。无 DOM、无 Three，便于单测。

export interface HassEntity { entity_id: string; state: string; attributes: Record<string, unknown> }
export type HassStates = Record<string, HassEntity | undefined>;
export type DoorKey = "fl" | "fr" | "rl" | "rr";
export type ButtonKey = "lock" | "windows" | "tailgate" | "authorize" | "find";

export interface CarEntities {
  lock: string;
  windowsCover: string;
  tailgateCover: string;
  tailgateDoor: string;
  authorize: string;
  find: string;
  doors: Record<DoorKey, string>;
  windows: Record<DoorKey, string>;
  battery: string;
  evRange: string;
  fuelRange: string;
  drive: string;
  online: string;
  chargeStatus: string;
  chargeDone: string;
  chargePortCover: string;
  acGun: string;
  dcGun: string;
}

/** 根据车辆实体前缀生成 ha-lixiang 实体映射；fl = 主驾（左前），fr = 副驾，rl = 左后，rr = 右后。 */
export function carEntities(slug: string): CarEntities {
  return {
    lock: `lock.${slug}_che_suo`,
    windowsCover: `cover.${slug}_che_chuang`,
    tailgateCover: `cover.${slug}_wei_men`,
    tailgateDoor: `binary_sensor.${slug}_hou_bei_xiang_men`,
    authorize: `button.${slug}_shou_quan_jia_shi`,
    find: `button.${slug}_xun_che`,
    doors: {
      fl: `binary_sensor.${slug}_zhu_jia_che_men`,
      fr: `binary_sensor.${slug}_fu_jia_che_men`,
      rl: `binary_sensor.${slug}_zuo_hou_che_men`,
      rr: `binary_sensor.${slug}_you_hou_che_men`,
    },
    windows: {
      fl: `sensor.${slug}_zhu_jia_che_chuang`,
      fr: `sensor.${slug}_fu_jia_che_chuang`,
      rl: `sensor.${slug}_zuo_hou_che_chuang`,
      rr: `sensor.${slug}_you_hou_che_chuang`,
    },
    battery: `sensor.${slug}_dian_chi_dian_liang`,
    // App 车控页显示的是 WLTC 续航
    evRange: `sensor.${slug}_chun_dian_xu_hang_wltc`,
    fuelRange: `sensor.${slug}_ran_you_xu_hang_wltc`,
    drive: `sensor.${slug}_xing_shi_zhuang_tai`,
    online: `sensor.${slug}_zai_xian_zhuang_tai`,
    chargeStatus: `sensor.${slug}_chong_dian_zhuang_tai`,
    chargeDone: `sensor.${slug}_chong_dian_wan_cheng_zhuang_tai`,
    chargePortCover: `binary_sensor.${slug}_chong_dian_kou_gai`,
    acGun: `binary_sensor.${slug}_jiao_liu_chong_dian_qiang`,
    dcGun: `binary_sensor.${slug}_zhi_liu_chong_dian_qiang`,
  };
}

/** 自动发现 ha-lixiang 车辆前缀（优先匹配 lock.*_che_suo）。 */
export function detectVehicleSlug(states: HassStates): string | null {
  for (const id of Object.keys(states)) {
    const m = id.match(/^lock\.([a-z0-9_]+)_che_suo$/);
    if (m) return m[1];
  }
  for (const id of Object.keys(states)) {
    const m = id.match(/^sensor\.([a-z0-9_]+)_dian_chi_dian_liang$/);
    if (m) return m[1];
  }
  return null;
}

/** 动态解析车辆显示名称：配置优先，其次读实体属性「昵称」或 friendly_name。 */
export function resolveCarName(states: HassStates, slug: string | null, override?: string): string {
  if (override?.trim()) return override.trim();
  if (!slug) return "理想汽车";
  const e = carEntities(slug);
  const nick = states[e.battery]?.attributes?.["昵称"];
  if (typeof nick === "string" && nick.trim()) return nick.trim();
  const fn = states[e.lock]?.attributes?.friendly_name;
  if (typeof fn === "string" && fn.trim()) {
    const stripped = fn.replace(/\s*车锁\s*$/, "").trim();
    if (stripped) return stripped;
  }
  return "理想汽车";
}

export interface CarState {
  name: string;
  battery: number | null;
  evRange: number | null;
  fuelRange: number | null;
  parked: string;
  locked: boolean | null;
  doors: Record<DoorKey, boolean | null>;
  tailgate: boolean | null;
  /** 0 = 关闭，100 = 全开；null = 传感器不可用 */
  windows: Record<DoorKey, number | null>;
  /** true = 至少一扇开着；false = 四扇都确认关闭；null = 无法确定 */
  anyWindowOpen: boolean | null;
  /** 明确报告离线时为 true */
  offline: boolean;
  /** 正在充电时为 true */
  charging: boolean;
  /** 已插充电枪（交流或直流）时为 true */
  plugged: boolean;
  /** 充电口盖打开或已插枪时为 true */
  chargePortOpen: boolean;
  /** 已插枪且已充满时为 true */
  chargeDone: boolean;
}

export interface PlannedAction {
  /** 状态未知、需要用户选方向时，弹框按钮上的文字 */
  label: string;
  domain: string;
  service: string;
  entity_id: string;
  /** 需要确认时为弹框文案，否则 null */
  confirm: string | null;
  /** 指令完成的判定；按钮类实体没有可等待的状态，为 null */
  target: ((car: CarState) => boolean) | null;
}

const KEYS: DoorKey[] = ["fl", "fr", "rl", "rr"];
const DEAD = new Set(["unknown", "unavailable", ""]);

function raw(states: HassStates, id: string): string | null {
  const s = states[id]?.state;
  return s === undefined || DEAD.has(s) ? null : s;
}

function num(states: HassStates, id: string): number | null {
  const s = raw(states, id);
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function onOff(states: HassStates, id: string): boolean | null {
  const s = raw(states, id);
  return s === null ? null : s === "on" || s === "open" || s === "opening";
}

export function deriveCar(states: HassStates, slug: string, nameOverride?: string): CarState {
  const E = carEntities(slug);
  const doors = Object.fromEntries(KEYS.map((k) => [k, onOff(states, E.doors[k])])) as Record<DoorKey, boolean | null>;
  const windows = Object.fromEntries(KEYS.map((k) => {
    const n = num(states, E.windows[k]);
    return [k, n === null ? null : Math.min(100, Math.max(0, n))];
  })) as Record<DoorKey, number | null>;
  const cover = raw(states, E.windowsCover);
  const values = KEYS.map((k) => windows[k]);
  const anyWindowOpen = values.some((v) => v !== null && v > 0) || cover === "open" ? true
    : values.every((v) => v === 0) && cover !== "opening" ? false : null;
  const lock = raw(states, E.lock);
  // 尾门：后备箱门传感器为准；cover 只认稳定的 open/closed，opening/closing 不算到位
  const tailDoor = raw(states, E.tailgateDoor);
  const tailCover = raw(states, E.tailgateCover);
  const tailgate = tailDoor === "on" || tailCover === "open" ? true
    : tailDoor === "off" || (tailDoor === null && tailCover === "closed") ? false : null;
  const drive = raw(states, E.drive);
  const chargeStatus = raw(states, E.chargeStatus);
  const charging = chargeStatus === "充电中";
  const plugged = charging || raw(states, E.acGun) === "on" || raw(states, E.dcGun) === "on";
  const chargePortOpen = plugged || raw(states, E.chargePortCover) === "on";
  const chargeDone = plugged && !charging && (chargeStatus === "充电完成" || raw(states, E.chargeDone) === "已完成");
  return {
    name: resolveCarName(states, slug, nameOverride),
    battery: num(states, E.battery),
    evRange: num(states, E.evRange),
    fuelRange: num(states, E.fuelRange),
    parked: drive === null ? "" : drive.replace(/[（(].*[)）]\s*$/, "").trim(),
    // locking/unlocking/jammed 等过渡态视为未知，避免转圈提前结束
    locked: lock === "locked" ? true : lock === "unlocked" || lock === "open" ? false : null,
    doors,
    tailgate,
    windows,
    anyWindowOpen,
    offline: raw(states, E.online) === "离线",
    charging,
    plugged,
    chargePortOpen,
    chargeDone,
  };
}

const OFFLINE = "车辆当前离线，指令可能不会生效。";

/**
 * 按钮对应的候选动作。正常只有 1 个；状态未知时返回 2 个（先「关/锁」后「开/解锁」），由用户在弹框里选择方向，
 * 绝不替用户猜方向。离线时所有动作都要求确认。
 */
export function planActions(button: ButtonKey, car: CarState, slug: string): PlannedAction[] {
  const E = carEntities(slug);
  const lock: PlannedAction = { label: "上锁", domain: "lock", service: "lock", entity_id: E.lock, confirm: null, target: (c) => c.locked === true };
  const unlock: PlannedAction = { label: "解锁", domain: "lock", service: "unlock", entity_id: E.lock, confirm: "确认解锁车辆？", target: (c) => c.locked === false };
  const closeWin: PlannedAction = { label: "关闭车窗", domain: "cover", service: "close_cover", entity_id: E.windowsCover, confirm: null, target: (c) => c.anyWindowOpen === false };
  const openWin: PlannedAction = { label: "打开车窗", domain: "cover", service: "open_cover", entity_id: E.windowsCover, confirm: "确认打开全部车窗？", target: (c) => c.anyWindowOpen === true };
  const closeTail: PlannedAction = { label: "关闭尾门", domain: "cover", service: "close_cover", entity_id: E.tailgateCover, confirm: null, target: (c) => c.tailgate === false };
  const openTail: PlannedAction = { label: "打开尾门", domain: "cover", service: "open_cover", entity_id: E.tailgateCover, confirm: "确认打开尾门？", target: (c) => c.tailgate === true };
  let out: PlannedAction[];
  switch (button) {
    case "lock": out = car.locked === null ? [lock, unlock] : car.locked ? [unlock] : [lock]; break;
    case "windows": out = car.anyWindowOpen === null ? [closeWin, openWin] : car.anyWindowOpen ? [closeWin] : [openWin]; break;
    case "tailgate": out = car.tailgate === null ? [closeTail, openTail] : car.tailgate ? [closeTail] : [openTail]; break;
    case "authorize": out = [{ label: "授权驾驶", domain: "button", service: "press", entity_id: E.authorize, confirm: "确认授权驾驶？", target: null }]; break;
    case "find": out = [{ label: "寻车", domain: "button", service: "press", entity_id: E.find, confirm: null, target: null }]; break;
  }
  if (car.offline) out = out.map((a) => ({ ...a, confirm: `${OFFLINE}${a.confirm ?? `确认${a.label}？`}` }));
  return out;
}

/** 弹框标题：方向未知时使用。 */
export function unknownTitle(button: ButtonKey): string {
  return button === "lock" ? "车锁状态未知，请选择要执行的操作" : button === "windows" ? "车窗状态未知，请选择要执行的操作" : "尾门状态未知，请选择要执行的操作";
}

/** 监听的实体列表（用于判断 hass 更新是否需要重绘）。 */
export function watchedEntities(slug: string): string[] {
  const E = carEntities(slug);
  return [
    E.lock, E.windowsCover, E.tailgateCover, E.tailgateDoor, E.battery,
    E.evRange, E.fuelRange, E.drive, E.online, E.chargeStatus,
    E.chargeDone, E.chargePortCover, E.acGun, E.dcGun,
    ...Object.values(E.doors), ...Object.values(E.windows),
  ];
}
