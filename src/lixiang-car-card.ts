// ha-lixiang-car-card：理想汽车 3D 车控卡片（配合 ha-lixiang 集成使用）。
import { carEntities, deriveCar, detectVehicleSlug, planActions, unknownTitle, watchedEntities, type ButtonKey, type CarState, type HassStates, type PlannedAction } from "./car-state.ts";
import { ICONS } from "./icons.ts";
import type { CarScene } from "./car-scene.ts";
import { CarCards, CARDS_STYLE } from "./cards.ts";
import { dailyMileage, deriveExtras, extraEntities, extrasWatched, type Extras, type Point } from "./extras.ts";
import { adoptAMapStyles, loadAMap, MiniMap, reverseGeocode } from "./map.ts";

interface Hass {
  states: HassStates;
  callService(domain: string, service: string, data: Record<string, unknown>): Promise<unknown>;
  callWS?<T>(msg: Record<string, unknown>): Promise<T>;
}
interface Config { type: string; vehicle?: string; name?: string; paint_color?: string; model_url?: string; amap_key?: string; amap_security?: string }

const PENDING_TIMEOUT_MS = 30_000;
const PRESS_SPIN_MS = 2_500;
const BUTTONS: { key: ButtonKey; label: string }[] = [
  { key: "lock", label: "车锁" },
  { key: "windows", label: "车窗" },
  { key: "tailgate", label: "尾门" },
  { key: "authorize", label: "授权驾驶" },
  { key: "find", label: "寻车" },
];

const STYLE = `
:host { display: block; height: 100%; }
.shell { position: relative; height: 100%; }
* { box-sizing: border-box; }
.root { position: relative; height: 100%; min-height: 520px; overflow: hidden; color: #111; display: grid; grid-template-columns: 1fr auto;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  background: radial-gradient(120% 60% at 50% 78%, #f1f2f4 0%, #fafbfc 45%, #ffffff 70%); -webkit-tap-highlight-color: transparent; }
.main { position: relative; min-width: 0; min-height: 0; }
.stage { position: absolute; inset: 0; }
.cards { align-self: center; padding: 20px 28px 20px 4px; zoom: var(--c, 1); }
@media (orientation: portrait) {
  .root { display: block; overflow-y: auto; overflow-x: hidden; }
  .main { height: var(--main-h, 600px); }
  .cards { padding: 4px 0 28px; display: flex; justify-content: center; }
  canvas { touch-action: pan-y; }
}
canvas { width: 100%; height: 100%; display: block; touch-action: none; outline: none; }
header { position: absolute; left: 20px; top: 22px; z-index: 2; pointer-events: none; transform-origin: 0 0; transform: scale(var(--s, 1)); }
h1 { margin: 0; font-size: 22px; line-height: 30px; font-weight: 600; letter-spacing: .5px; color: #111; }
.ranges { display: flex; align-items: center; gap: 12px; margin-top: 8px; height: 20px; }
.range { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 600; color: #111; font-variant-numeric: tabular-nums; }
.range svg { display: block; }
.range .bat { width: 17px; height: 9px; }
.range .drop { width: 8px; height: 11px; margin: 0 1px 0 2px; }
.parked { margin-top: 3px; font-size: 13px; line-height: 18px; color: #9a9ca1; }
nav { position: absolute; left: 50%; bottom: 28px; z-index: 2; display: flex; width: 362px; justify-content: space-between;
  transform-origin: 50% 100%; transform: translateX(-50%) scale(var(--s, 1)); }
nav button { all: unset; cursor: pointer; display: flex; flex-direction: column; align-items: center; width: 64px; }
.dialog button { all: unset; cursor: pointer; box-sizing: border-box; }
@media (orientation: portrait) { nav { bottom: 22px; } }
.circle { position: relative; width: 56px; height: 56px; border-radius: 50%; background: #f4f4f5; color: #222326;
  display: grid; place-items: center; transition: background .2s, color .2s, transform .12s; }
.circle svg { width: 24px; height: 24px; display: block; }
nav button:active .circle { transform: scale(.94); background: #ebebed; }
nav button:focus-visible .circle { box-shadow: 0 0 0 2px #2fb36d; }
nav button.on .circle { background: #e6f6ec; color: #1f9d55; }
nav button.unknown .circle { color: #a3a5aa; }
.label { margin-top: 11px; font-size: 12px; line-height: 17px; color: #66686d; font-weight: 500; white-space: nowrap; }
.circle svg.ring { position: absolute; inset: -3px; width: 62px; height: 62px; animation: spin 1s linear infinite; display: none; }
nav button.pending .circle svg.ring { display: block; }
nav button.pending { pointer-events: none; }
@keyframes spin { to { transform: rotate(360deg); } }
.mask { position: absolute; inset: 0; z-index: 5; display: none; align-items: center; justify-content: center; background: rgba(0,0,0,.32); }
.mask.show { display: flex; }
.dialog { width: 280px; border-radius: 16px; background: #fff; padding: 22px 20px 16px; text-align: center; box-shadow: 0 12px 40px rgba(0,0,0,.18); }
.dialog p { margin: 0 0 20px; font-size: 16px; line-height: 22px; font-weight: 600; color: #111; }
.dialog .acts { display: flex; gap: 10px; }
.dialog button { flex: 1; width: auto; height: 42px; border-radius: 21px; justify-content: center; font-size: 15px; display: flex; align-items: center; }
.dialog .cancel { background: #f2f3f5; color: #333; }
.dialog .ok { background: #111; color: #fff; }
.toast { position: absolute; left: 50%; bottom: 150px; z-index: 6; transform: translateX(-50%); padding: 9px 16px; border-radius: 18px;
  background: rgba(17,17,17,.82); color: #fff; font-size: 13px; opacity: 0; transition: opacity .2s; pointer-events: none; white-space: nowrap; }
.toast.show { opacity: 1; }
.fallback { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; color: #9a9ca1; font-size: 13px; }
.fallback.show { display: flex; }
` + CARDS_STYLE;

const RING = `<svg class="ring" viewBox="0 0 62 62" aria-hidden="true"><circle cx="31" cy="31" r="29.5" fill="none" stroke="#1f9d55" stroke-width="2" stroke-linecap="round" stroke-dasharray="46 140"/></svg>`;

export class LixiangCarCard extends HTMLElement {
  private _hass: Hass | null = null;
  private config: Config | null = null;
  private car: CarState | null = null;
  private scene: CarScene | null = null;
  private sceneLoading = false;
  private sceneReady = false;
  private slug: string | null = null;
  private firstState = true;
  private lastKey = "";
  /** 每次按键一个 token，旧请求的回调不能清掉新请求的 pending */
  private pending = new Map<ButtonKey, { action: PlannedAction; token: number }>();
  private nextToken = 1;
  private dialogResolve: ((choice: number) => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private toastTimer = 0;
  private sceneGeneration = 0;
  private cards: CarCards | null = null;
  private extras: Extras | null = null;
  private extrasKey = "";
  private acPending: { token: number; want: boolean } | null = null;
  private statsAt = 0;
  private statsKm: number | null = null;
  private statsTimer = 0;
  private miniMap: MiniMap | null = null;
  private mapLoading = false;
  private lastPos = "";

  static getStubConfig(): Config { return { type: "custom:lixiang-car-card" }; }

  setConfig(config: Config): void {
    this.config = config;
    if (!this.shadowRoot) this.build();
  }

  getCardSize(): number { return 12; }

  set hass(hass: Hass) {
    this._hass = hass;
    const slug = this.config?.vehicle?.trim() || detectVehicleSlug(hass.states);
    if (!slug) {
      if (this.slug !== null || !this.car) this.render();
      return;
    }
    if (slug !== this.slug) {
      this.slug = slug;
      this.lastKey = "";
      this.extrasKey = "";
      this.statsAt = 0;
      const e = extraEntities(slug);
      this.cards?.setEntities(slug, { climate: e.climate, tracker: e.tracker, monthKm: e.monthKm, battery: e.battery, sentry: e.sentry });
      void this.refreshStats(true);
    }
    this.updateExtras(hass, slug);
    const ids = watchedEntities(slug);
    const key = `${slug}|${this.config?.name ?? ""}|` + ids.map((id) => hass.states[id]?.state ?? "").join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.car = deriveCar(hass.states, slug, this.config?.name);
    this.render();
    this.checkPending();
  }

  connectedCallback(): void {
    if (!this.shadowRoot) this.build();
    this.resizeObserver = new ResizeObserver(() => this.fitToHost());
    this.resizeObserver.observe(this);
    // 切换视图回来时复用已加载的场景，只恢复渲染循环
    if (this.scene) { this.scene.resume(); this.fitToHost(); }
    else void this.ensureScene();
    void this.refreshStats(true);
    this.statsTimer = window.setInterval(() => void this.refreshStats(true), 10 * 60_000);
  }

  disconnectedCallback(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.scene?.pause();
    this.closeDialog(-1);
    this.cards?.closeSheet();
    clearInterval(this.statsTimer);
  }

  private $(sel: string): HTMLElement { return this.shadowRoot!.querySelector(sel) as HTMLElement; }

  private build(): void {
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${STYLE}</style>
      <div class="shell"><div class="root"><section class="main">
        <div class="stage"><canvas aria-label="理想汽车 3D 模型"></canvas><div class="fallback">3D 模型加载失败</div></div>
        <header>
          <h1 data-name>理想汽车</h1>
          <div class="ranges">
            <span class="range"><span class="bat">${ICONS.battery}</span><span data-ev>—</span></span>
            <span class="range"><span class="drop">${ICONS.drop}</span><span data-fuel>—</span></span>
          </div>
          <div class="parked" data-parked></div>
        </header>
        <nav>${BUTTONS.map((b) => `<button data-key="${b.key}" aria-label="${b.label}"><span class="circle">${RING}<span class="icon"></span></span><span class="label">${b.label}</span></button>`).join("")}</nav>
        </section><section class="cards"></section></div>
        <div class="mask"><div class="dialog" role="dialog" aria-modal="true"><p data-msg></p><div class="acts"></div></div></div>
        <div class="toast" role="status"></div>
      </div>`;
    this.cards = new CarCards(this.$(".cards"), this.$(".shell"), {
      moreInfo: (entityId) => this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true })),
      toggleAc: () => void this.toggleAc(),
      loadHistory: (kind) => this.loadHistory(kind),
    }, { climate: "", tracker: "", monthKm: "", battery: "", sentry: "" });
    root.querySelectorAll<HTMLButtonElement>("nav button").forEach((el) => el.addEventListener("click", () => void this.press(el.dataset.key as ButtonKey)));
    this.$(".mask").addEventListener("click", (e) => { if (e.target === e.currentTarget) this.closeDialog(-1); });
    this.$(".mask").addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Escape") this.closeDialog(-1); });
    this.render();
  }

  private modelUrl(): string {
    return this.config?.model_url ?? new URL("./lixiang-l8.glb", import.meta.url).href;
  }

  private async ensureScene(): Promise<void> {
    if (this.scene || this.sceneLoading || !this.shadowRoot) return;
    this.sceneLoading = true;
    const generation = ++this.sceneGeneration;
    let scene: CarScene | null = null;
    try {
      const { CarScene } = await import("./car-scene.ts");
      if (generation !== this.sceneGeneration) return;
      scene = new CarScene(this.$("canvas") as HTMLCanvasElement, this.modelUrl(), this.config?.paint_color);
      this.scene = scene;
      if (!this.isConnected) scene.pause();
      this.fitToHost();
      await scene.ready;
      if (generation !== this.sceneGeneration || this.scene !== scene) return;
      this.sceneReady = true;
      this.$(".fallback").classList.remove("show");
      if (this.car) { scene.setState(this.car, false); this.firstState = false; }
    } catch (error) {
      if (generation !== this.sceneGeneration) return;
      console.error("lixiang-car-card: 3D 初始化失败", error);
      scene?.dispose();
      if (this.scene === scene) this.scene = null;
      this.$(".fallback").classList.add("show");
    } finally {
      if (generation === this.sceneGeneration) this.sceneLoading = false;
    }
  }

  // 注意：HA 会给卡片元素设置 layout 属性，方法名不能叫 layout
  private fitToHost(): void {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const root = this.$(".root") as HTMLElement;
    const portrait = rect.height > rect.width;
    // 卡片区：横屏放右侧并按高度缩放；竖屏按宽度缩放（App 以 393pt 宽为基准，两列 175pt + 间距）
    const cardsH = 177 + 178 + 82 + 24 + 40;
    const c = portrait ? Math.min(1.6, rect.width / 393) : Math.max(0.8, Math.min(1.4, (rect.height - 8) / cardsH, (rect.width * 0.42) / 394));
    root.style.setProperty("--c", c.toFixed(3));
    // 竖屏时主区（车 + 按钮）高度
    root.style.setProperty("--main-h", `${Math.round(Math.max(440, Math.min(rect.height * 0.72, rect.width * 1.18)))}px`);
    const main = (this.$(".main") as HTMLElement).getBoundingClientRect();
    // 以 App 的 393pt 宽为基准，大屏适度放大
    const s = Math.max(1, Math.min(1.5, Math.min(main.width / 393, main.height / 760)));
    root.style.setProperty("--s", s.toFixed(3));
    this.scene?.resize(main.width, main.height);
  }

  private updateExtras(hass: Hass, slug: string): void {
    const E = extraEntities(slug);
    const key = `${slug}|` + extrasWatched(slug).map((id) => hass.states[id]?.state ?? "").join("|")
      + `|${String(hass.states[E.tracker]?.attributes?.latitude)}|${String(hass.states[E.tracker]?.attributes?.longitude)}`
      + `|${String(hass.states[E.climate]?.attributes?.current_temperature)}`;
    if (key === this.extrasKey) return;
    this.extrasKey = key;
    const x = deriveExtras(hass.states, slug);
    this.extras = x;
    if (this.acPending && x.acOn === this.acPending.want) this.acPending = null;
    this.cards?.update(x, hass.states, !!this.acPending);
    if (x.monthKm !== this.statsKm) void this.refreshStats(false);
    void this.updateMap(hass, slug);
  }

  /** 详情页近 24 小时历史：电量或车内温度。 */
  private async loadHistory(kind: "battery" | "temp"): Promise<Point[]> {
    const hass = this._hass, slug = this.slug;
    if (!hass?.callWS || !slug) return [];
    const E = extraEntities(slug);
    const entity = kind === "battery" ? E.battery : E.cabinTemp;
    const start = new Date(Date.now() - 24 * 3600_000).toISOString();
    try {
      const res = await hass.callWS<Record<string, { s: string; lu: number }[]>>({
        type: "history/history_during_period", start_time: start, entity_ids: [entity],
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      });
      return (res[entity] ?? []).map((r) => ({ t: r.lu * 1000, v: Number.isFinite(Number(r.s)) && r.s !== "" ? Number(r.s) : null }));
    } catch (error) {
      console.warn("lixiang-car-card: 历史读取失败", error);
      return [];
    }
  }

  /** 本月每日里程：读取本月历史（月度累计里程每天最后一个值做差），最多 5 分钟取一次。 */
  private async refreshStats(force: boolean): Promise<void> {
    const hass = this._hass, slug = this.slug;
    if (!hass?.callWS || !this.cards || !slug) return;
    if (!force && Date.now() - this.statsAt < 5 * 60_000) return;
    this.statsAt = Date.now();
    this.statsKm = this.extras?.monthKm ?? null;
    const entity = extraEntities(slug).monthKm;
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    try {
      const res = await hass.callWS<Record<string, { s: string; lu: number }[]>>({
        type: "history/history_during_period", start_time: start.toISOString(), entity_ids: [entity],
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      });
      const stats: Point[] = (res[entity] ?? []).map((r) => ({ t: r.lu * 1000, v: Number.isFinite(Number(r.s)) && r.s !== "" ? Number(r.s) : null }));
      this.cards.setChart(dailyMileage(stats, now, this.extras?.monthKm ?? null, -now.getTimezoneOffset()));
    } catch (error) {
      console.warn("lixiang-car-card: 里程统计读取失败", error);
      this.cards.setChart(dailyMileage([], now, null, -now.getTimezoneOffset()));
    }
  }

  /** 位置卡：高德小地图 + 逆地理地址；没有 key 或加载失败时显示区域名/坐标。 */
  private async updateMap(hass: Hass, slug: string): Promise<void> {
    const cards = this.cards, pos = this.extras?.position;
    if (!cards) return;
    const tracker = hass.states[extraEntities(slug).tracker];
    const zone = tracker?.state === "home" ? "家" : tracker && !["not_home", "unknown", "unavailable"].includes(tracker.state) ? tracker.state : null;
    if (!pos) { cards.setAddress(zone ?? "位置未知"); return; }
    const posKey = `${pos.lon.toFixed(4)},${pos.lat.toFixed(4)}`;
    if (posKey === this.lastPos && this.miniMap) return;
    this.lastPos = posKey;
    cards.setAddress(zone ?? `${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}`);
    const key = this.config?.amap_key;
    if (!key || this.mapLoading) return;
    this.mapLoading = true;
    try {
      const AMap = await loadAMap(key, this.config?.amap_security);
      adoptAMapStyles(this.shadowRoot!);
      this.miniMap ??= new MiniMap(AMap, cards.mapBox, ICONS.carTop);
      const heading = Number(tracker?.attributes?.["朝向"]);
      this.miniMap.show(pos.lon, pos.lat, Number.isFinite(heading) ? heading : 90);
      const address = await reverseGeocode(AMap, pos.lon, pos.lat);
      if (address && posKey === this.lastPos) cards.setAddress(address);
    } catch (error) {
      console.warn("lixiang-car-card: 地图加载失败", error);
    } finally {
      this.mapLoading = false;
    }
  }

  /** 空调卡风扇按钮：开/关空调（不涉及安全，直接执行）；转圈直到状态变化或 30 s。 */
  private async toggleAc(): Promise<void> {
    const hass = this._hass, x = this.extras, slug = this.slug;
    if (!hass || !x || !slug || this.acPending) return;
    const want = x.acOn !== true;
    const token = this.nextToken++;
    this.acPending = { token, want };
    this.cards?.update(x, hass.states, true);
    const clear = (msg?: string) => {
      if (this.acPending?.token !== token) return;
      this.acPending = null;
      if (this.extras && this._hass) this.cards?.update(this.extras, this._hass.states, false);
      if (msg) this.toast(msg);
    };
    window.setTimeout(() => clear("车辆未响应"), PENDING_TIMEOUT_MS);
    try {
      await hass.callService("climate", want ? "turn_on" : "turn_off", { entity_id: extraEntities(slug).climate });
      this.toast(want ? "已发送开启空调指令" : "已发送关闭空调指令");
    } catch (error) {
      clear(`指令失败：${error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error)}`);
    }
  }

  private render(): void {
    if (!this.shadowRoot) return;
    const car = this.car;
    const km = (v: number | null) => (v === null ? "—" : `${Math.round(v)}km`);
    this.$("[data-name]").textContent = car?.name ?? (this.config?.name?.trim() || "理想汽车");
    this.$("[data-ev]").textContent = km(car?.evRange ?? null);
    this.$("[data-fuel]").textContent = km(car?.fuelRange ?? null);
    this.$("[data-parked]").textContent = !this.slug && this._hass ? "未检测到理想车辆实体" : car?.offline ? "车辆离线" : car?.parked ?? "";
    for (const b of BUTTONS) {
      const el = this.shadowRoot.querySelector<HTMLButtonElement>(`button[data-key="${b.key}"]`)!;
      const { on, unknown, icon } = this.buttonState(b.key, car);
      el.classList.toggle("on", on);
      el.classList.toggle("unknown", unknown);
      el.classList.toggle("pending", this.pending.has(b.key));
      el.querySelector(".icon")!.innerHTML = icon;
      el.querySelector(".label")!.textContent = unknown ? `${b.label}·未知` : b.label;
      el.setAttribute("aria-pressed", String(on));
    }
    if (this.scene && this.sceneReady && car) {
      this.scene.setState(car, !this.firstState);
      this.firstState = false;
    }
  }

  private buttonState(key: ButtonKey, car: CarState | null): { on: boolean; unknown: boolean; icon: string } {
    const offline = !!car?.offline;
    switch (key) {
      case "lock": return { on: car?.locked === false, unknown: offline || car?.locked == null, icon: car?.locked === false ? ICONS.unlocked : ICONS.locked };
      case "windows": return { on: car?.anyWindowOpen === true, unknown: offline || car?.anyWindowOpen == null, icon: ICONS.window };
      case "tailgate": return { on: car?.tailgate === true, unknown: offline || car?.tailgate == null, icon: ICONS.tailgate };
      case "authorize": return { on: false, unknown: false, icon: ICONS.authorize };
      case "find": return { on: false, unknown: false, icon: ICONS.find };
    }
  }

  /**
   * 弹框：choices 为按钮文字（最后一个为主操作），返回所选下标；取消/关闭返回 -1。
   * 弹框期间车控按钮行设为 inert，键盘也无法触发其他指令。
   */
  private dialog(message: string, choices: string[]): Promise<number> {
    this.closeDialog(-1);
    this.$("[data-msg]").textContent = message;
    const acts = this.$(".dialog .acts");
    acts.innerHTML = "";
    const cancel = document.createElement("button");
    cancel.className = "cancel"; cancel.textContent = "取消";
    cancel.addEventListener("click", () => this.closeDialog(-1));
    acts.append(cancel);
    choices.forEach((text, i) => {
      const b = document.createElement("button");
      b.className = i === choices.length - 1 ? "ok" : "cancel";
      b.textContent = text;
      b.addEventListener("click", () => this.closeDialog(i));
      acts.append(b);
    });
    this.$("nav").toggleAttribute("inert", true);
    this.$(".mask").classList.add("show");
    cancel.focus();
    return new Promise((resolve) => { this.dialogResolve = resolve; });
  }

  private closeDialog(choice: number): void {
    if (!this.shadowRoot) return;
    this.$(".mask").classList.remove("show");
    this.$("nav").toggleAttribute("inert", false);
    const resolve = this.dialogResolve;
    this.dialogResolve = null;
    resolve?.(choice);
  }

  private toast(text: string): void {
    const el = this.$(".toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove("show"), 2600);
  }

  private async press(key: ButtonKey): Promise<void> {
    if (!this._hass || !this.car || !this.slug || this.pending.has(key) || this.dialogResolve) return;
    const options = planActions(key, this.car, this.slug);
    let action = options[0];
    if (options.length > 1) {
      const i = await this.dialog(unknownTitle(key), options.map((a) => a.label));
      if (i < 0) return;
      action = options[i];
      // 方向由用户明确选择；危险方向仍需二次确认
      if (action.confirm && (await this.dialog(action.confirm, ["确认"])) < 0) return;
    } else if (action.confirm) {
      if ((await this.dialog(action.confirm, ["确认"])) < 0) return;
      // 弹框期间车辆状态可能已变化：以最新状态重算，方向不同则放弃
      const latest = this.car && this.slug ? planActions(key, this.car, this.slug) : [];
      if (!latest.some((a) => a.service === action.service && a.entity_id === action.entity_id)) {
        this.toast("车辆状态已变化，请重试");
        return;
      }
    }
    const hass = this._hass;
    if (!hass || this.pending.has(key)) return;
    await this.send(key, action, hass);
  }

  private async send(key: ButtonKey, action: PlannedAction, hass: Hass): Promise<void> {
    const token = this.nextToken++;
    const mine = () => this.pending.get(key)?.token === token;
    const finish = () => { if (mine()) { this.pending.delete(key); this.render(); } };
    this.pending.set(key, { action, token });
    this.render();
    const started = Date.now();
    // 总超时：无论服务调用是否返回，30 s 后都结束转圈并提示
    window.setTimeout(() => { if (mine()) { finish(); this.toast("车辆未响应"); } }, PENDING_TIMEOUT_MS);
    try {
      await hass.callService(action.domain, action.service, { entity_id: action.entity_id });
    } catch (error) {
      finish();
      this.toast(`指令失败：${error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error)}`);
      return;
    }
    if (!action.target) {
      // 按钮类指令：至少转满 PRESS_SPIN_MS，且必须等服务调用返回后才解除，避免重复下发
      window.setTimeout(finish, Math.max(0, PRESS_SPIN_MS - (Date.now() - started)));
      this.toast(key === "find" ? "已发送寻车指令" : "指令已发送");
      return;
    }
    if (this.car && action.target(this.car)) finish();
  }

  private checkPending(): void {
    if (!this.car) return;
    let changed = false;
    for (const [key, p] of this.pending) {
      if (p.action.target && p.action.target(this.car)) {
        this.pending.delete(key);
        changed = true;
      }
    }
    if (changed) this.render();
  }
}

if (!customElements.get("lixiang-car-card")) customElements.define("lixiang-car-card", LixiangCarCard);
(window as unknown as { customCards?: unknown[] }).customCards ??= [];
(window as unknown as { customCards: unknown[] }).customCards.push({ type: "lixiang-car-card", name: "理想汽车 3D 车控", description: "理想 L 系列 3D 车控与状态卡片（配合 ha-lixiang 使用）" });
