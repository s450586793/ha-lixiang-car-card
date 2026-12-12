// ha-lixiang-car-card：理想汽车 3D 车控卡片（配合 ha-lixiang 集成使用）。
import { carEntities, deriveCar, detectVehicleSlug, planActions, unknownTitle, watchedEntities, type ButtonKey, type CarState, type HassStates, type PlannedAction } from "./car-state.ts";
import { ICONS } from "./icons.ts";
import type { CarScene } from "./car-scene.ts";
import { CarCards, CARDS_STYLE } from "./cards.ts";
import { dailyMileage, deriveExtras, extraEntities, extrasWatched, type Extras, type Point } from "./extras.ts";
import { adoptAMapStyles, loadAMap, MiniMap, reverseGeocode } from "./map.ts";

interface Hass {
  states: HassStates;
  themes?: { darkMode?: boolean; theme?: string };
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
.shell { position: relative; height: 100%; color: var(--text-primary);
  --bg-page: radial-gradient(120% 60% at 50% 78%, #f1f2f4 0%, #fafbfc 45%, #ffffff 70%);
  --text-primary: #111111;
  --text-secondary: #66686d;
  --text-muted: #9a9ca1;
  --text-sub: #9b9da2;
  --btn-bg: #f4f4f5;
  --btn-active-bg: #ebebed;
  --btn-color: #222326;
  --btn-on-bg: #e6f6ec;
  --btn-on-color: #1f9d55;
  --btn-unknown-color: #a3a5aa;
  --btn-ring: #2fb36d;
  --mask-bg: rgba(0,0,0,.32);
  --dialog-bg: #ffffff;
  --dialog-shadow: 0 12px 40px rgba(0,0,0,.18);
  --dialog-cancel-bg: #f2f3f5;
  --dialog-cancel-color: #333333;
  --dialog-ok-bg: #111111;
  --dialog-ok-color: #ffffff;
  --toast-bg: rgba(17,17,17,.82);
  --toast-color: #ffffff;
  --card-bg: linear-gradient(160deg, #ffffff 0%, #f8f8f9 100%);
  --card-ring: #eff0f2;
  --fan-bg: #ffffff;
  --fan-color: #8e9095;
  --fan-shadow: 0 2px 10px rgba(0,0,0,.07);
  --map-box-bg: #eef0f2;
  --row-icon-color: #1d1e21;
  --sheet-mask-bg: rgba(0,0,0,.28);
  --sheet-bg: #f6f7f9;
  --sheet-shadow: -8px 0 30px rgba(0,0,0,.12);
  --sheet-close-bg: #ebecee;
  --sheet-close-color: #111111;
  --sheet-item-bg: #ffffff;
  --sheet-item-val: #6b6d72;
  --chevron-color: #b9bbc0;
  --alert-color: #e5484d;
  --detail-card-bg: #ffffff;
  --detail-card-shadow: 0 2px 10px rgba(0,0,0,.04);
  --detail-sub: #8c8e94;
  --detail-tip: #5d6168;
  --detail-link-color: #333333;
  --chart-grid: #f0f1f3;
  --chart-detail-grid: #eef0f2;
  --chart-zero: #c9cbcf;
  --chart-detail-zero: #d0d2d6;
  --chart-bar: #1a1b1e;
  --chart-detail-bar: #2b2d31;
  --chart-label: #a4a6ab;
  --seat-top: #ffffff;
  --seat-bot: #dfe1e4;
  --seat-cush-top: #fbfbfc;
  --seat-cush-bot: #d9dbdf;
  --seat-stroke: #e3e5e8;
  --seat-seam: #eceef0;
  --seat-cush-stroke: #e1e3e6;
  --seat-base: #e6e8eb;
  --chg-green-bg: #e6f6ec;
  --chg-green-ring: #a7f3d0;
  --chg-blue-bg: #e0f2fe;
  --chg-blue-color: #0369a1;
  --chg-blue-ring: #bae6fd;
  --chg-amber-bg: #fef3c7;
  --chg-amber-color: #b45309;
  --chg-amber-ring: #fcd34d;
  --charge-bolt-cutout: #ffffff;
}
.shell.dark { color-scheme: dark;
  --bg-page: radial-gradient(120% 60% at 50% 78%, #282b33 0%, #181a1f 45%, #111111 72%);
  --text-primary: #f0f1f3;
  --text-secondary: #9a9da6;
  --text-muted: #7f838d;
  --text-sub: #8b8f99;
  --btn-bg: #25272d;
  --btn-active-bg: #31343c;
  --btn-color: #e4e6eb;
  --btn-on-bg: rgba(47, 179, 109, 0.22);
  --btn-on-color: #34c774;
  --btn-unknown-color: #6b6f78;
  --btn-ring: #34c774;
  --mask-bg: rgba(0,0,0,.58);
  --dialog-bg: #23252b;
  --dialog-shadow: 0 14px 44px rgba(0,0,0,.55), inset 0 0 0 1px rgba(255,255,255,.08);
  --dialog-cancel-bg: #32353d;
  --dialog-cancel-color: #d6d8de;
  --dialog-ok-bg: #f0f1f3;
  --dialog-ok-color: #111111;
  --toast-bg: rgba(42,44,50,.94);
  --toast-color: #f0f1f3;
  --card-bg: linear-gradient(160deg, #22242a 0%, #1a1c20 100%);
  --card-ring: rgba(255,255,255,.07);
  --fan-bg: #2c2f37;
  --fan-color: #a0a4ad;
  --fan-shadow: 0 2px 10px rgba(0,0,0,.35), inset 0 0 0 1px rgba(255,255,255,.06);
  --map-box-bg: #252830;
  --row-icon-color: #d8dae0;
  --sheet-mask-bg: rgba(0,0,0,.56);
  --sheet-bg: #16181c;
  --sheet-shadow: -8px 0 32px rgba(0,0,0,.5);
  --sheet-close-bg: #292c33;
  --sheet-close-color: #e4e6eb;
  --sheet-item-bg: #22242a;
  --sheet-item-val: #9a9da6;
  --chevron-color: #5e626c;
  --alert-color: #ff6369;
  --detail-card-bg: #22242a;
  --detail-card-shadow: 0 2px 12px rgba(0,0,0,.3), inset 0 0 0 1px rgba(255,255,255,.06);
  --detail-sub: #8b8f99;
  --detail-tip: #a0a4ad;
  --detail-link-color: #e4e6eb;
  --chart-grid: rgba(255,255,255,.08);
  --chart-detail-grid: rgba(255,255,255,.08);
  --chart-zero: #4f535d;
  --chart-detail-zero: #4f535d;
  --chart-bar: #e4e6eb;
  --chart-detail-bar: #d4d7de;
  --chart-label: #7a7e88;
  --seat-top: #383b44;
  --seat-bot: #24262c;
  --seat-cush-top: #343740;
  --seat-cush-bot: #22242a;
  --seat-stroke: #464a54;
  --seat-seam: #3e424b;
  --seat-cush-stroke: #464a54;
  --seat-base: #2a2c33;
  --chg-green-bg: rgba(52, 199, 116, 0.2);
  --chg-green-ring: rgba(52, 199, 116, 0.36);
  --chg-blue-bg: rgba(56, 189, 248, 0.18);
  --chg-blue-color: #38bdf8;
  --chg-blue-ring: rgba(56, 189, 248, 0.34);
  --chg-amber-bg: rgba(245, 158, 11, 0.18);
  --chg-amber-color: #fbbf24;
  --chg-amber-ring: rgba(245, 158, 11, 0.34);
  --charge-bolt-cutout: #1a1c20;
}
* { box-sizing: border-box; }
.root { position: relative; height: 100%; min-height: 520px; overflow: hidden; color: var(--text-primary); display: grid; grid-template-columns: 1fr auto;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  background: var(--bg-page); -webkit-tap-highlight-color: transparent; transition: background .25s, color .25s; }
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
h1 { margin: 0; font-size: 22px; line-height: 30px; font-weight: 600; letter-spacing: .5px; color: var(--text-primary); }
.ranges { display: flex; align-items: center; gap: 12px; margin-top: 8px; height: 20px; }
.range { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 600; color: var(--text-primary); font-variant-numeric: tabular-nums; }
.range svg { display: block; }
.range .bat { width: 17px; height: 9px; }
.range .drop { width: 8px; height: 11px; margin: 0 1px 0 2px; }
.parked { margin-top: 3px; font-size: 13px; line-height: 18px; color: var(--text-muted); display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.charge-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 600; line-height: 16px; }
.charge-pill svg { width: 12px; height: 12px; display: block; flex: none; }
.charge-pill.phase-charging, .charge-pill.phase-plugged_done { background: var(--chg-green-bg); color: var(--btn-on-color); }
.charge-pill.phase-plugged_wait, .charge-pill.phase-plugged_idle { background: var(--chg-blue-bg); color: var(--chg-blue-color); }
.charge-pill.phase-cover_open { background: var(--chg-amber-bg); color: var(--chg-amber-color); }
.charge-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--btn-on-color); animation: pulseDot 1.6s ease-in-out infinite; }
@keyframes pulseDot { 0%, 100% { opacity: 0.4; transform: scale(0.88); } 50% { opacity: 1; transform: scale(1.08); } }
nav { position: absolute; left: 50%; bottom: 28px; z-index: 2; display: flex; width: 362px; justify-content: space-between;
  transform-origin: 50% 100%; transform: translateX(-50%) scale(var(--s, 1)); }
nav button { all: unset; cursor: pointer; display: flex; flex-direction: column; align-items: center; width: 64px; }
.dialog button { all: unset; cursor: pointer; box-sizing: border-box; }
@media (orientation: portrait) { nav { bottom: 22px; } }
.circle { position: relative; width: 56px; height: 56px; border-radius: 50%; background: var(--btn-bg); color: var(--btn-color);
  display: grid; place-items: center; transition: background .2s, color .2s, transform .12s; }
.circle svg { width: 24px; height: 24px; display: block; }
nav button:active .circle { transform: scale(.94); background: var(--btn-active-bg); }
nav button:focus-visible .circle { box-shadow: 0 0 0 2px var(--btn-ring); }
nav button.on .circle { background: var(--btn-on-bg); color: var(--btn-on-color); }
nav button.unknown .circle { color: var(--btn-unknown-color); }
.label { margin-top: 11px; font-size: 12px; line-height: 17px; color: var(--text-secondary); font-weight: 500; white-space: nowrap; }
.circle svg.ring { position: absolute; inset: -3px; width: 62px; height: 62px; animation: spin 1s linear infinite; display: none; }
nav button.pending .circle svg.ring { display: block; }
nav button.pending { pointer-events: none; }
@keyframes spin { to { transform: rotate(360deg); } }
.mask { position: absolute; inset: 0; z-index: 5; display: none; align-items: center; justify-content: center; background: var(--mask-bg); }
.mask.show { display: flex; }
.dialog { width: 280px; border-radius: 16px; background: var(--dialog-bg); padding: 22px 20px 16px; text-align: center; box-shadow: var(--dialog-shadow); }
.dialog p { margin: 0 0 20px; font-size: 16px; line-height: 22px; font-weight: 600; color: var(--text-primary); }
.dialog .acts { display: flex; gap: 10px; }
.dialog button { flex: 1; width: auto; height: 42px; border-radius: 21px; justify-content: center; font-size: 15px; display: flex; align-items: center; }
.dialog .cancel { background: var(--dialog-cancel-bg); color: var(--dialog-cancel-color); }
.dialog .ok { background: var(--dialog-ok-bg); color: var(--dialog-ok-color); }
.toast { position: absolute; left: 50%; bottom: 150px; z-index: 6; transform: translateX(-50%); padding: 9px 16px; border-radius: 18px;
  background: var(--toast-bg); color: var(--toast-color); font-size: 13px; opacity: 0; transition: opacity .2s; pointer-events: none; white-space: nowrap; }
.toast.show { opacity: 1; }
.fallback { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; color: var(--text-muted); font-size: 13px; }
.fallback.show { display: flex; }
` + CARDS_STYLE;

const RING = `<svg class="ring" viewBox="0 0 62 62" aria-hidden="true"><circle cx="31" cy="31" r="29.5" fill="none" stroke="var(--btn-on-color, #1f9d55)" stroke-width="2" stroke-linecap="round" stroke-dasharray="46 140"/></svg>`;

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
  private dark = false;
  private mediaQuery: MediaQueryList | null = null;
  private onMediaChange = (): void => this.applyTheme();

  static getStubConfig(): Config { return { type: "custom:lixiang-car-card" }; }

  setConfig(config: Config): void {
    this.config = config;
    if (!this.shadowRoot) this.build();
  }

  getCardSize(): number { return 12; }

  set hass(hass: Hass) {
    this._hass = hass;
    this.applyTheme();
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
    this.mediaQuery = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    this.mediaQuery?.addEventListener?.("change", this.onMediaChange);
    this.applyTheme();
    this.resizeObserver = new ResizeObserver(() => this.fitToHost());
    this.resizeObserver.observe(this);
    // 切换视图回来时复用已加载的场景，只恢复渲染循环
    if (this.scene) { this.scene.resume(); this.fitToHost(); }
    else void this.ensureScene();
    void this.refreshStats(true);
    this.statsTimer = window.setInterval(() => void this.refreshStats(true), 10 * 60_000);
  }

  disconnectedCallback(): void {
    this.mediaQuery?.removeEventListener?.("change", this.onMediaChange);
    this.mediaQuery = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.scene?.pause();
    this.closeDialog(-1);
    this.cards?.closeSheet();
    clearInterval(this.statsTimer);
  }

  private applyTheme(): void {
    const dark = this._hass?.themes?.darkMode ?? (this.mediaQuery?.matches ?? false);
    this.dark = dark;
    if (!this.shadowRoot) return;
    this.$(".shell").classList.toggle("dark", dark);
    this.cards?.setDark(dark);
    this.miniMap?.setDark(dark);
    this.scene?.setDark(dark);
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
    this.applyTheme();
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
      scene.setDark(this.dark);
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
    this.renderStatusLine();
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
      cards.mapBox.classList.toggle("map-invert", !this.config?.amap_security);
      const heading = Number(tracker?.attributes?.["朝向"]);
      this.miniMap.show(pos.lon, pos.lat, Number.isFinite(heading) ? heading : 90, this.dark);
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
    this.renderStatusLine();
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

  private renderStatusLine(): void {
    if (!this.shadowRoot) return;
    const el = this.$("[data-parked]");
    const car = this.car;
    const text = !this.slug && this._hass ? "未检测到理想车辆实体" : car?.offline ? "车辆离线" : car?.parked ?? "";
    el.textContent = text;
    const x = this.extras;
    if (!this.slug || car?.offline || !x || x.chargePhase === "idle" || !x.chargeLabel) return;
    const pill = document.createElement("span");
    pill.className = `charge-pill phase-${x.chargePhase}`;
    if (x.chargePhase === "charging") {
      const dot = document.createElement("span");
      dot.className = "charge-dot";
      pill.append(dot);
    }
    const icon = document.createElement("span");
    icon.innerHTML = x.chargePhase === "charging"
      ? ICONS.bolt
      : x.chargePhase === "cover_open"
        ? ICONS.portOpen
        : ICONS.plug;
    if (icon.firstElementChild) pill.append(icon.firstElementChild);
    pill.append(document.createTextNode(x.chargeLabel));
    el.append(pill);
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
