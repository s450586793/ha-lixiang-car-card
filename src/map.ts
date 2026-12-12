// 高德 JS API：只在配置了 key 时加载；与仪表盘里已有的高德卡片共用 window.AMap。
// 坐标先由 WGS-84 转为 GCJ-02；逆地理编码结果按坐标缓存到 localStorage。
import { wgs84ToGcj02 } from "./extras.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AMapNS = any;
const w = window as unknown as { AMap?: AMapNS; _AMapSecurityConfig?: { securityJsCode: string }; __lixiangAMap?: Promise<AMapNS> };

export function loadAMap(key: string, securityJsCode?: string): Promise<AMapNS> {
  if (securityJsCode && !w._AMapSecurityConfig) w._AMapSecurityConfig = { securityJsCode };
  if (w.AMap?.Map) return Promise.resolve(w.AMap);
  w.__lixiangAMap ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
    s.async = true;
    s.onload = () => (w.AMap?.Map ? resolve(w.AMap) : reject(new Error("AMap 未就绪")));
    s.onerror = () => { w.__lixiangAMap = undefined; reject(new Error("AMap 加载失败")); };
    document.head.append(s);
  });
  return w.__lixiangAMap;
}

/** 高德把样式插在 document.head；卡片在 shadow DOM 里，需要复制一份进来。 */
export function adoptAMapStyles(root: ShadowRoot): void {
  for (const node of document.head.querySelectorAll("style, link[rel=stylesheet]")) {
    const text = node instanceof HTMLLinkElement ? node.href : node.textContent ?? "";
    if (!/amap/i.test(text)) continue;
    const id = `amap-${text.length}-${text.slice(0, 40)}`;
    if (root.querySelector(`[data-amap-copy="${CSS.escape(id)}"]`)) continue;
    const copy = node.cloneNode(true) as HTMLElement;
    copy.dataset.amapCopy = id;
    root.prepend(copy);
  }
}

const CACHE = "lixiang-car-address-v1";

export function reverseGeocode(AMap: AMapNS, lon: number, lat: number): Promise<string | null> {
  const key = `${lon.toFixed(4)},${lat.toFixed(4)}`;
  try {
    const cache = JSON.parse(localStorage.getItem(CACHE) ?? "{}") as Record<string, string>;
    if (cache[key]) return Promise.resolve(cache[key]);
  } catch { /* 缓存损坏时忽略 */ }
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 8000);
    AMap.plugin("AMap.Geocoder", () => {
      const geocoder = new AMap.Geocoder({ radius: 300, extensions: "base" });
      geocoder.getAddress(wgs84ToGcj02(lon, lat), (status: string, result: any) => {
        clearTimeout(timer);
        const address: string | undefined = status === "complete" ? result?.regeocode?.formattedAddress : undefined;
        if (address) {
          try {
            const cache = JSON.parse(localStorage.getItem(CACHE) ?? "{}") as Record<string, string>;
            const keys = Object.keys(cache);
            if (keys.length > 200) delete cache[keys[0]];
            cache[key] = address;
            localStorage.setItem(CACHE, JSON.stringify(cache));
          } catch { /* 存储满时忽略 */ }
        }
        resolve(address ?? null);
      });
    });
  });
}

export class MiniMap {
  private map: AMapNS | null = null;
  private marker: AMapNS | null = null;
  private dark = false;

  constructor(private AMap: AMapNS, private container: HTMLElement, private carSvg: string) {}

  show(lon: number, lat: number, heading: number, dark = this.dark): void {
    this.dark = dark;
    const center = wgs84ToGcj02(lon, lat);
    const shadow = dark ? "drop-shadow(0 2px 4px rgba(0,0,0,.65))" : "drop-shadow(0 2px 3px rgba(0,0,0,.35))";
    const content = `<div style="width:46px;height:22px;transform:rotate(${(heading - 90).toFixed(1)}deg);filter:${shadow}">${this.carSvg}</div>`;
    if (!this.map) {
      this.map = new this.AMap.Map(this.container, {
        zoom: 16.5, center, mapStyle: dark ? "amap://styles/dark" : "amap://styles/whitesmoke", viewMode: "2D",
        dragEnable: false, zoomEnable: false, doubleClickZoom: false, keyboardEnable: false, scrollWheel: false, touchZoom: false, jogEnable: false,
      });
      this.marker = new this.AMap.Marker({ position: center, content, anchor: "center", zIndex: 10 });
      this.map.add(this.marker);
    } else {
      this.map.setCenter(center);
      this.marker.setPosition(center);
      this.marker.setContent(content);
      this.map.setMapStyle(dark ? "amap://styles/dark" : "amap://styles/whitesmoke");
    }
  }

  setDark(dark: boolean): void {
    if (this.dark === dark) return;
    this.dark = dark;
    this.map?.setMapStyle(dark ? "amap://styles/dark" : "amap://styles/whitesmoke");
  }

  destroy(): void {
    this.map?.destroy();
    this.map = null;
    this.marker = null;
  }
}
