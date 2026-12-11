// 按钮图标：按理想 App「车控」页截图描摹，24×24 视图框，线宽 1.9，圆角端点。
const svg = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  locked: svg(`<path d="M7.6 9.6V7.9a4.4 4.4 0 0 1 8.8 0v1.7"/><rect x="4.3" y="9.6" width="15.4" height="11.2" rx="3.4"/><path d="M10.4 15.4h3.2" stroke-width="2.3"/>`),
  unlocked: svg(`<path d="M7.6 9.6V7.9a4.4 4.4 0 0 1 8.6-1.3"/><rect x="4.3" y="9.6" width="15.4" height="11.2" rx="3.4"/><path d="M10.4 15.4h3.2" stroke-width="2.3"/>`),
  window: svg(`<path d="M4 8.3a3.6 3.6 0 0 1 3.6-3.6h5.6c1 0 1.9.4 2.5 1.1l3.3 3.6c.6.6.9 1.4.9 2.3v5.2a3.6 3.6 0 0 1-3.6 3.6H7.6A3.6 3.6 0 0 1 4 16.9z"/><path d="M4 11.9h15.9"/><path d="M13.3 15.6h1.9" stroke-width="2.3"/>`),
  tailgate: svg(`<path d="M3.2 6.3h8.3c2.6 0 4-3.2 9.3-3.2"/><path d="M19 9.6c1.3 4.3-2.2 9.9-7.4 9.6"/><circle cx="9.3" cy="19.1" r="2.4"/><path d="M3.6 19.1h3.3"/>`),
  authorize: svg(`<path d="M5.3 12.1V10a5 5 0 0 1 5-5h3.4a5 5 0 0 1 5 5v2.1"/><path d="M2.7 12.1h18.6"/><path d="M5.6 12.1v5.2a3.2 3.2 0 0 0 3.2 3.2h.8c.9 0 1.5-.5 1.9-1.3.3-.7 1.1-.7 1.4 0 .4.8 1 1.3 1.9 1.3h.8a3.2 3.2 0 0 0 3.2-3.2v-5.2"/>`),
  find: svg(`<path d="M6.4 9.1 10 11.1h11.4"/><path d="M21.4 13.6H10l-3.6 2"/><path d="M6.4 9.1C5 5.9 2.6 6.3 2.6 9.6v5.3c0 3.3 2.4 3.7 3.8.7"/><path d="M12.7 13.6a1.9 1.9 0 0 0 3.8 0"/><path d="M21.4 10v4.9"/>`),
  battery: `<svg viewBox="0 0 22 11" aria-hidden="true"><rect x="0.8" y="0.8" width="18" height="9.4" rx="3.2" fill="none" stroke="#7cc98a" stroke-width="1.3"/><rect x="2.6" y="2.6" width="8.2" height="5.8" rx="1.6" fill="#7cc98a"/><path d="M20.4 4v3" stroke="#7cc98a" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  drop: `<svg viewBox="0 0 10 13" aria-hidden="true"><path d="M5 .6C3.5 3 1 5.8 1 8.4a4 4 0 0 0 8 0C9 5.8 6.5 3 5 .6z" fill="#4b7bec"/></svg>`,
  // 下方卡片
  fan: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 10.6c-.5-2.9.4-5.6 2.3-6.6 1.4-.7 3 .3 2.8 1.9-.2 1.9-2 3.7-5.1 4.7z"/><path d="M13.4 12c2.9-.5 5.6.4 6.6 2.3.7 1.4-.3 3-1.9 2.8-1.9-.2-3.7-2-4.7-5.1z"/><path d="M12 13.4c.5 2.9-.4 5.6-2.3 6.6-1.4.7-3-.3-2.8-1.9.2-1.9 2-3.7 5.1-4.7z"/><path d="M10.6 12c-2.9.5-5.6-.4-6.6-2.3-.7-1.4.3-3 1.9-2.8 1.9.2 3.7 2 4.7 5.1z"/><circle cx="12" cy="12" r="1.3"/></svg>`,
  pin: svg(`<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>`),
  sentry: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2.1"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/></svg>`,
  health: svg(`<path d="M12 20.2s-8.2-4.9-8.2-11a4.6 4.6 0 0 1 8.2-2.9 4.6 4.6 0 0 1 8.2 2.9c0 6.1-8.2 11-8.2 11z"/><path d="M6.6 12.2h2.6l1.4-2.6 2.3 5 1.5-2.4h3"/>`),
  settings: svg(`<path d="M12 2.9 19.9 7.4v9.2L12 21.1l-7.9-4.5V7.4z"/><circle cx="12" cy="12" r="3.1"/>`),
  chevron: svg(`<path d="M9.5 6l6 6-6 6"/>`),
  close: svg(`<path d="M6 6l12 12M18 6 6 18"/>`),
  carTop: `<svg viewBox="0 0 64 30" aria-hidden="true"><defs><linearGradient id="ct" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3c40"/><stop offset=".5" stop-color="#151618"/><stop offset="1" stop-color="#2c2e31"/></linearGradient></defs><rect x="1" y="2" width="62" height="26" rx="9" fill="url(#ct)"/><rect x="18" y="5" width="26" height="20" rx="4" fill="#0b0c0d" opacity=".85"/><path d="M14 6.5c-3 2-3 15 0 17M50 6.5c2.5 2 2.5 15 0 17" stroke="#55585d" stroke-width="1.2" fill="none"/><rect x="58.5" y="5" width="3" height="5" rx="1.2" fill="#e8e9eb"/><rect x="58.5" y="20" width="3" height="5" rx="1.2" fill="#e8e9eb"/><rect x="2.4" y="6" width="2.2" height="18" rx="1" fill="#b3141a"/></svg>`,
  // 座椅插画：浅灰白渐变，仿 App 车控卡片
  seat: `<svg viewBox="0 0 120 150" aria-hidden="true"><defs><linearGradient id="sb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe1e4"/></linearGradient><linearGradient id="sc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfbfc"/><stop offset="1" stop-color="#d9dbdf"/></linearGradient></defs><rect x="62" y="2" width="30" height="26" rx="9" fill="url(#sb)" stroke="#e3e5e8"/><rect x="72" y="26" width="3" height="10" fill="#e3e5e8"/><rect x="80" y="26" width="3" height="10" fill="#e3e5e8"/><path d="M58 34h40c5 0 8 4 7 9l-9 62c-1 5-5 8-10 8H52c-5 0-8-4-7-9l6-62c1-5 3-8 7-8z" fill="url(#sb)" stroke="#e3e5e8"/><path d="M62 46c8 3 22 3 30 0" stroke="#eceef0" stroke-width="2" fill="none"/><path d="M18 112c0-6 4-10 10-10h66c7 0 11 5 10 11l-2 12c-1 6-5 9-11 9H26c-5 0-8-4-8-9z" fill="url(#sc)" stroke="#e1e3e6"/><path d="M30 138h62v8H30z" fill="#e6e8eb"/></svg>`,
} as const;
