// 下方 7 张卡片：按理想 App 车控页排布（两列，175pt 宽）。只负责 DOM 与交互回调，数据来自 extras.ts。
import { ICONS } from "./icons.ts";
import { barChart, lineChart } from "./charts.ts";
import { healthRows, settingsRows, type Extras, type Point, type Row } from "./extras.ts";
import type { HassStates } from "./car-state.ts";

export const CARDS_STYLE = `
.cards { box-sizing: border-box; }
.grid { display: grid; grid-template-columns: 175px 175px; grid-template-rows: 177px 178px 82px; gap: 12px; }
.card { position: relative; overflow: hidden; border-radius: 20px; background: var(--card-bg);
  box-shadow: inset 0 0 0 1px var(--card-ring); cursor: pointer; -webkit-tap-highlight-color: transparent; transition: transform .12s, background .2s, box-shadow .2s; }
.card:active { transform: scale(.985); }
.card .big { position: absolute; left: 21px; top: 20px; font-size: 28px; line-height: 34px; font-weight: 600; color: var(--text-primary); letter-spacing: -.3px; font-variant-numeric: tabular-nums; }
.card .big small { font-size: 13px; font-weight: 600; margin-left: 2px; letter-spacing: 0; }
.card .sub { position: absolute; left: 21px; top: 56px; font-size: 13.5px; line-height: 19px; color: var(--text-sub); white-space: nowrap; }
.ac .seat { position: absolute; right: -6px; bottom: -4px; width: 104px; height: 130px; }
.ac .seat svg { width: 100%; height: 100%; display: block; }
.ac .fan { position: absolute; left: 15px; bottom: 15px; width: 47px; height: 47px; border-radius: 50%; background: var(--fan-bg); color: var(--fan-color);
  box-shadow: var(--fan-shadow); display: grid; place-items: center; border: 0; padding: 0; cursor: pointer; transition: background .2s, color .2s; }
.ac .fan svg { width: 22px; height: 22px; }
.ac .fan.on { color: var(--btn-on-color); }
.ac .fan.on svg { animation: spin 1.6s linear infinite; }
.ac .fan.pending { box-shadow: 0 0 0 2px var(--btn-on-color); }
.map .box { position: absolute; left: 0; right: 0; top: 0; height: 120px; background: var(--map-box-bg); isolation: isolate; z-index: 0; overflow: hidden; }
.shell.dark .map .box.map-invert .amap-layer { filter: invert(.92) hue-rotate(180deg) brightness(.92) contrast(.95) saturate(.7); }
.shell.dark .map .box .amap-logo { filter: drop-shadow(0 0 2px rgba(255,255,255,.4)); opacity: .85; }
.shell.dark .map .box .amap-copyright { color: rgba(255,255,255,.55) !important; text-shadow: none !important; }
.map .box .placeholder { position: absolute; inset: 0; display: grid; place-items: center; }
.map .box .placeholder svg { width: 52px; height: 25px; }
.map .addr { position: absolute; left: 14px; right: 12px; top: 127px; display: flex; gap: 6px; color: var(--text-sub); font-size: 13px; line-height: 18px; }
.map .addr svg { flex: none; width: 15px; height: 15px; margin-top: 2px; }
.map .addr span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.km .chart { position: absolute; left: 14px; right: 14px; bottom: 12px; height: 84px; }
.km .chart svg { width: 100%; height: 100%; display: block; overflow: visible; }
.col { display: grid; grid-template-rows: 1fr 1fr; gap: 12px; }
.row { display: flex; align-items: center; gap: 12px; padding: 0 20px; height: 100%; }
.row .t { font-size: 16px; line-height: 22px; font-weight: 600; color: var(--text-primary); }
.row .s { font-size: 13.5px; line-height: 19px; color: var(--text-sub); margin-top: 2px; white-space: nowrap; }
.row .i { flex: none; width: 24px; height: 24px; color: var(--row-icon-color); }
.row .i svg { width: 100%; height: 100%; display: block; }
.bat .row { padding: 0 16px; gap: 10px; }
.bat .i { width: 26px; height: 14px; display: flex; align-items: center; justify-content: center; }
.bat .t { font-size: 18px; font-variant-numeric: tabular-nums; }
.bat .t small { font-size: 12px; font-weight: 600; margin-left: 1px; }
.bat .s { font-size: 12.5px; }
.bat.phase-charging { box-shadow: inset 0 0 0 1.2px var(--chg-green-ring); }
.bat.phase-charging .i, .bat.phase-charging .s, .bat.phase-plugged_done .i, .bat.phase-plugged_done .s { color: var(--btn-on-color); }
.bat.phase-charging .s { font-weight: 500; }
.bat.phase-plugged_done { box-shadow: inset 0 0 0 1.2px var(--chg-green-ring); }
.bat.phase-plugged_wait, .bat.phase-plugged_idle { box-shadow: inset 0 0 0 1.2px var(--chg-blue-ring); }
.bat.phase-plugged_wait .i, .bat.phase-plugged_wait .s, .bat.phase-plugged_idle .i, .bat.phase-plugged_idle .s { color: var(--chg-blue-color); }
.bat.phase-cover_open { box-shadow: inset 0 0 0 1.2px var(--chg-amber-ring); }
.bat.phase-cover_open .s { color: var(--chg-amber-color); }
.bat.phase-plugged_done .i svg, .bat.phase-plugged_wait .i svg, .bat.phase-plugged_idle .i svg { width: 21px; height: 21px; }
.bat .chg-fill { transform-box: fill-box; transform-origin: left center; animation: chargeSweep 1.6s ease-in-out infinite; }
@keyframes chargeSweep { 0% { transform: scaleX(0.28); } 80% { transform: scaleX(1); } 100% { transform: scaleX(1); } }
.sentry.on .i { color: var(--btn-on-color); }
.navcard .row { gap: 10px; padding-left: 26px; }
.sheet { position: absolute; inset: 0; z-index: 20; display: none; background: var(--sheet-mask-bg); }
.sheet.show { display: block; }
.sheet .panel { position: absolute; right: 0; top: 0; bottom: 0; width: min(380px, 100%); background: var(--sheet-bg); color: var(--text-primary); display: flex; flex-direction: column;
  box-shadow: var(--sheet-shadow); }
.sheet header { position: static; transform: none; display: flex; align-items: center; justify-content: space-between; padding: 20px 20px 12px; pointer-events: auto; }
.sheet h2 { margin: 0; font-size: 19px; font-weight: 600; color: var(--text-primary); }
.sheet .x { all: unset; cursor: pointer; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--sheet-close-bg); color: var(--sheet-close-color); }
.sheet .x svg { width: 16px; height: 16px; }
.sheet ul { list-style: none; margin: 0; padding: 0 16px 20px; overflow: auto; }
.sheet li { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 52px; padding: 0 14px; margin-bottom: 8px;
  border-radius: 14px; background: var(--sheet-item-bg); color: var(--text-primary); cursor: pointer; font-size: 15px; }
.sheet li .v { color: var(--sheet-item-val); display: flex; align-items: center; gap: 4px; text-align: right; font-size: 14px; }
.sheet li .v svg { width: 14px; height: 14px; color: var(--chevron-color); }
.sheet li.alert .v { color: var(--alert-color); }
.sheet .detail { padding: 4px 18px 22px; overflow: auto; display: none; flex-direction: column; gap: 14px; }
.sheet.is-detail ul { display: none; }
.sheet.is-detail .detail { display: flex; }
.detail-card { border-radius: 18px; background: var(--detail-card-bg); padding: 16px 16px 12px; box-shadow: var(--detail-card-shadow); }
.detail-hero { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.detail-hero .num { font-size: 30px; line-height: 36px; font-weight: 600; color: var(--text-primary); font-variant-numeric: tabular-nums; }
.detail-hero .num small { font-size: 14px; font-weight: 600; margin-left: 2px; }
.detail-hero .sub { font-size: 13px; color: var(--detail-sub); }
.detail-tip { font-size: 12px; color: var(--detail-tip); min-height: 18px; margin-bottom: 4px; font-variant-numeric: tabular-nums; }
.detail-chart svg { width: 100%; height: auto; display: block; }
.svg-bar .bar { fill: var(--chart-detail-bar); cursor: pointer; transition: fill .15s, opacity .15s; }
.svg-bar .bar:hover, .svg-bar .bar.on { fill: var(--btn-on-color); }
.detail-link { all: unset; cursor: pointer; display: flex; align-items: center; justify-content: space-between; padding: 14px 16px;
  border-radius: 14px; background: var(--detail-card-bg); font-size: 14px; color: var(--detail-link-color); }
.detail-link svg { width: 14px; height: 14px; color: var(--chevron-color); }
@media (orientation: portrait) { .sheet .panel { top: auto; width: 100%; max-height: 78%; border-radius: 20px 20px 0 0; } }
`;

export type DetailKind = "mileage" | "battery" | "temp";

export interface CardsCallbacks {
  moreInfo(entityId: string): void;
  toggleAc(): void;
  loadHistory(kind: "battery" | "temp"): Promise<Point[]>;
}

const fmt1 = (v: number | null) => (v === null ? "—" : v.toFixed(1));

export class CarCards {
  private sheet: HTMLElement;
  private sheetKind: "health" | "settings" | DetailKind | null = null;
  private states: HassStates = {};
  private slug = "";
  private lastExtras: Extras | null = null;
  private lastDays: number[] = [];
  private selectedDay: number | null = null;
  private dark = false;
  private lastDetailPts: { kind: "battery" | "temp"; pts: Point[] } | null = null;

  constructor(private root: HTMLElement, private sheetHost: HTMLElement, private cb: CardsCallbacks, private ids: { climate: string; tracker: string; monthKm: string; battery: string; sentry: string }) {
    root.innerHTML = `<div class="grid">
      <article class="card ac" data-detail="temp">
        <div class="big" data-temp>—<small>°C</small></div><div class="sub" data-target>目标温度 —</div>
        <div class="seat">${ICONS.seat}</div>
        <button class="fan" aria-label="空调开关">${ICONS.fan}</button>
      </article>
      <article class="card map" data-info="${ids.tracker}">
        <div class="box"><div class="placeholder">${ICONS.carTop}</div></div>
        <div class="addr">${ICONS.pin}<span data-addr>—</span></div>
      </article>
      <article class="card km" data-detail="mileage">
        <div class="big" data-km>—<small>km</small></div><div class="sub">本月陪伴里程</div>
        <div class="chart" data-chart></div>
      </article>
      <div class="col">
        <article class="card bat" data-detail="battery"><div class="row"><span class="i">${ICONS.battery}</span><div><div class="t" data-bat>—</div><div class="s" data-charge>—</div></div></div></article>
        <article class="card sentry" data-info="${ids.sentry}"><div class="row"><span class="i">${ICONS.sentry}</span><div><div class="t">哨兵模式</div><div class="s" data-sentry>—</div></div></div></article>
      </div>
      <article class="card navcard" data-sheet="health"><div class="row"><span class="i">${ICONS.health}</span><div class="t">车辆健康</div></div></article>
      <article class="card navcard" data-sheet="settings"><div class="row"><span class="i">${ICONS.settings}</span><div class="t">车辆设置</div></div></article>
    </div>`;
    this.sheet = document.createElement("div");
    this.sheet.className = "sheet";
    this.sheet.innerHTML = `<div class="panel" role="dialog" aria-modal="true"><header><h2 data-sheet-title></h2><button class="x" aria-label="关闭">${ICONS.close}</button></header><ul></ul><div class="detail"></div></div>`;
    sheetHost.append(this.sheet);
    this.sheet.addEventListener("click", (e) => { if (e.target === this.sheet) this.closeSheet(); });
    this.sheet.querySelector(".x")!.addEventListener("click", () => this.closeSheet());
    this.sheet.querySelector("ul")!.addEventListener("click", (e) => {
      const li = (e.target as HTMLElement).closest("li");
      if (li?.dataset.entity) cb.moreInfo(li.dataset.entity);
    });
    root.querySelector(".fan")!.addEventListener("click", (e) => { e.stopPropagation(); cb.toggleAc(); });
    root.addEventListener("click", (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
      if (!card) return;
      if (card.dataset.sheet) this.openSheet(card.dataset.sheet as "health" | "settings");
      else if (card.dataset.detail) void this.openDetail(card.dataset.detail as DetailKind);
      else if (card.dataset.info) cb.moreInfo(card.dataset.info);
    });
  }

  setDark(dark: boolean): void {
    if (this.dark === dark) return;
    this.dark = dark;
    if ((this.sheetKind === "battery" || this.sheetKind === "temp") && this.lastDetailPts?.kind === this.sheetKind) {
      this.renderLineDetail(this.sheetKind, this.lastDetailPts.pts);
    }
  }

  get mapBox(): HTMLElement { return this.root.querySelector(".map .box") as HTMLElement; }

  setEntities(slug: string, ids: { climate: string; tracker: string; monthKm: string; battery: string; sentry: string }): void {
    this.slug = slug;
    this.ids = ids;
    (this.root.querySelector(".card.map") as HTMLElement).dataset.info = ids.tracker;
    (this.root.querySelector(".card.sentry") as HTMLElement).dataset.info = ids.sentry;
  }

  update(x: Extras, states: HassStates, acPending: boolean): void {
    this.states = states;
    this.lastExtras = x;
    const q = (s: string) => this.root.querySelector(s) as HTMLElement;
    q("[data-temp]").innerHTML = `${fmt1(x.cabinTemp)}<small>°C</small>`;
    q("[data-target]").textContent = `目标温度 ${x.targetTemp === null ? "—" : `${x.targetTemp.toFixed(1)}°C`}`;
    const fan = q(".fan");
    fan.classList.toggle("on", x.acOn === true);
    fan.classList.toggle("pending", acPending);
    fan.setAttribute("aria-pressed", String(x.acOn === true));
    q("[data-km]").innerHTML = `${fmt1(x.monthKm)}<small>km</small>`;
    q("[data-bat]").innerHTML = x.battery === null ? "—" : `${Math.round(x.battery)}<small>%</small>`;
    const batCard = q(".card.bat");
    batCard.className = `card bat phase-${x.chargePhase}`;
    batCard.querySelector(".i")!.innerHTML = x.chargePhase === "charging"
      ? ICONS.batteryCharging
      : x.chargePhase === "plugged_done" || x.chargePhase === "plugged_wait" || x.chargePhase === "plugged_idle"
        ? ICONS.plug
        : ICONS.battery;
    q("[data-charge]").textContent = x.chargeLine;
    q("[data-sentry]").textContent = x.sentry === null ? "未知" : x.sentry ? "已激活" : "未激活";
    q(".sentry").classList.toggle("on", x.sentry === true);
    if (this.sheetKind === "health" || this.sheetKind === "settings") this.renderSheet();
    else if (this.sheetKind === "mileage") this.renderMileageDetail();
  }

  setAddress(text: string): void {
    (this.root.querySelector("[data-addr]") as HTMLElement).textContent = text;
  }

  /** 每日里程柱状图：01/08/15/22/29 刻度，零值日画成虚线点，与 App 一致。 */
  setChart(days: number[]): void {
    this.lastDays = days;
    if (this.sheetKind === "mileage") this.renderMileageDetail();
    const W = 147, H = 84, top = 6, base = 66, n = days.length;
    const max = Math.max(1, ...days);
    const step = W / n;
    const grid = [0, 1, 2, 3, 4].map((i) => `<line x1="${(i * W / 4).toFixed(1)}" y1="${top}" x2="${(i * W / 4).toFixed(1)}" y2="${base}" stroke="var(--chart-grid, #f0f1f3)" stroke-width="1"/>`).join("")
      + `<line x1="0" y1="${top}" x2="${W}" y2="${top}" stroke="var(--chart-grid, #f0f1f3)"/><line x1="0" y1="${(top + base) / 2}" x2="${W}" y2="${(top + base) / 2}" stroke="var(--chart-grid, #f0f1f3)"/>`;
    const bars = days.map((v, i) => {
      const x = (i + 0.5) * step;
      if (v <= 0) return `<line x1="${(x - 1).toFixed(1)}" y1="${base - 0.6}" x2="${(x + 1).toFixed(1)}" y2="${base - 0.6}" stroke="var(--chart-zero, #c9cbcf)" stroke-width="1.2" stroke-linecap="round"/>`;
      const h = Math.max(3, (v / max) * (base - top - 2));
      return `<rect x="${(x - 1).toFixed(1)}" y="${(base - h).toFixed(1)}" width="2" height="${h.toFixed(1)}" rx="1" fill="var(--chart-bar, #1a1b1e)"><title>${i + 1} 日 ${v} km</title></rect>`;
    }).join("");
    const labels = [1, 8, 15, 22, 29].filter((d) => d <= n).map((d) => `<text x="${((d - 0.5) * step).toFixed(1)}" y="${H - 2}" text-anchor="middle" font-size="10" fill="var(--chart-label, #a4a6ab)">${String(d).padStart(2, "0")}</text>`).join("");
    (this.root.querySelector("[data-chart]") as HTMLElement).innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${bars}${labels}</svg>`;
  }

  private openSheet(kind: "health" | "settings"): void {
    this.sheetKind = kind;
    this.sheet.classList.remove("is-detail");
    this.renderSheet();
    this.sheet.classList.add("show");
    (this.sheet.querySelector(".x") as HTMLElement).focus();
  }

  private async openDetail(kind: DetailKind): Promise<void> {
    this.sheetKind = kind;
    this.selectedDay = null;
    this.sheet.classList.add("is-detail", "show");
    (this.sheet.querySelector(".x") as HTMLElement).focus();
    if (kind === "mileage") {
      this.renderMileageDetail();
      return;
    }
    const title = kind === "battery" ? "电量趋势（近 24 小时）" : "车内温度（近 24 小时）";
    (this.sheet.querySelector("[data-sheet-title]") as HTMLElement).textContent = title;
    const box = this.sheet.querySelector(".detail") as HTMLElement;
    box.innerHTML = `<div class="detail-card"><div class="detail-tip">加载历史中…</div></div>`;
    const pts = await this.cb.loadHistory(kind);
    if (this.sheetKind !== kind) return;
    this.lastDetailPts = { kind, pts };
    this.renderLineDetail(kind, pts);
  }

  private renderLineDetail(kind: "battery" | "temp", pts: Point[]): void {
    const box = this.sheet.querySelector(".detail") as HTMLElement;
    const now = Date.now(), start = now - 24 * 3600_000;
    const x = this.lastExtras;
    const heroNum = kind === "battery"
      ? `${x?.battery === null || x?.battery === undefined ? "—" : Math.round(x.battery)}<small>%</small>`
      : `${fmt1(x?.cabinTemp ?? null)}<small>°C</small>`;
    const heroSub = kind === "battery" ? (x?.chargeLine ?? "—") : `目标温度 ${x?.targetTemp === null || x?.targetTemp === undefined ? "—" : `${x.targetTemp.toFixed(1)}°C`}`;
    const svg = lineChart(pts, {
      width: 340, height: 170,
      unit: kind === "battery" ? "%" : "°C",
      start, end: now,
      color: kind === "battery" ? (this.dark ? "#34c774" : "#1f9d55") : (this.dark ? "#60a5fa" : "#3b82f6"),
      decimals: kind === "battery" ? 0 : 1,
    });
    const entity = kind === "battery" ? this.ids.battery : this.ids.climate;
    const linkLabel = kind === "battery" ? "查看 HA 原始历史" : "打开空调控制与原始历史";
    box.innerHTML = `<div class="detail-card">
      <div class="detail-hero"><div class="num">${heroNum}</div><div class="sub">${heroSub}</div></div>
      <div class="detail-chart">${svg}</div>
    </div>
    <button class="detail-link" type="button"><span>${linkLabel}</span>${ICONS.chevron}</button>`;
    box.querySelector(".detail-link")!.addEventListener("click", () => this.cb.moreInfo(entity));
  }

  private renderMileageDetail(): void {
    (this.sheet.querySelector("[data-sheet-title]") as HTMLElement).textContent = "本月陪伴里程";
    const box = this.sheet.querySelector(".detail") as HTMLElement;
    const days = this.lastDays;
    const todayIdx = new Date().getDate() - 1;
    const hi = this.selectedDay ?? (days[todayIdx] > 0 ? todayIdx : days.reduce((best, v, i) => (v >= (days[best] ?? 0) ? i : best), 0));
    const maxVal = days.length ? Math.max(...days) : 0;
    const labels = days.map((_, i) => String(i + 1).padStart(2, "0"));
    const tipText = (i: number) => `${i + 1} 日：${(days[i] ?? 0).toFixed(1)} km`;
    const svg = barChart(days, { width: 340, height: 170, labels, unit: "km", highlight: hi });
    box.innerHTML = `<div class="detail-card">
      <div class="detail-hero"><div class="num">${fmt1(this.lastExtras?.monthKm ?? null)}<small>km</small></div><div class="sub">单日最高 ${maxVal.toFixed(1)} km</div></div>
      <div class="detail-tip" data-bar-tip>${days.length ? tipText(hi) : "暂无数据"}</div>
      <div class="detail-chart">${svg}</div>
    </div>
    <button class="detail-link" type="button"><span>查看 HA 原始历史</span>${ICONS.chevron}</button>`;
    const tipEl = box.querySelector("[data-bar-tip]") as HTMLElement;
    box.querySelectorAll<SVGPathElement>(".svg-bar .bar").forEach((bar) => {
      const select = () => {
        const idx = Number(bar.dataset.i);
        this.selectedDay = idx;
        box.querySelectorAll(".svg-bar .bar.on").forEach((el) => el.classList.remove("on"));
        bar.classList.add("on");
        tipEl.textContent = tipText(idx);
      };
      bar.addEventListener("mouseenter", select);
      bar.addEventListener("click", select);
    });
    box.querySelector(".detail-link")!.addEventListener("click", () => this.cb.moreInfo(this.ids.monthKm));
  }

  closeSheet(): void {
    this.sheetKind = null;
    this.sheet.classList.remove("show");
  }

  private renderSheet(): void {
    const rows: Row[] = this.sheetKind === "health" ? healthRows(this.states, this.slug) : settingsRows(this.states, this.slug);
    (this.sheet.querySelector("[data-sheet-title]") as HTMLElement).textContent = this.sheetKind === "health" ? "车辆健康" : "车辆设置";
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
    this.sheet.querySelector("ul")!.innerHTML = rows.map((r) => `<li data-entity="${esc(r.entity)}" class="${r.alert ? "alert" : ""}"><span>${esc(r.label)}</span><span class="v">${esc(r.value)}${ICONS.chevron}</span></li>`).join("");
  }
}
