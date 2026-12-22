// A small picture for each style. When the person has the Brand Nat guide installed, its own drawings are used
// straight from there. Without it, the simple drawings below cover the one-click styles.
const r = (x, y, w, h, c, k = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${k}" fill="${c}"/>`;
const t = (y, s, z, c = "#fff", o = "") => `<text x="45" y="${y}" font-size="${z}" text-anchor="middle" fill="${c}" ${o}>${s}</text>`;
const who = (x = 45, y = 92, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#a8988f"><circle r="12"/><path d="M-27 70V44C-27 26-15 19 0 19S27 26 27 44V70Z"/></g>`;
const room = r(0, 0, 90, 160, "#d9cdc4", 0), man = room + who(), Y = "#ffc52e", K = "#241a18", R = "#c92625", W = "#fff";
const serif = 'font-family="Instrument Serif,serif" font-style="italic"', hand = 'font-family="Patrick Hand,cursive"', line = 'stroke="#3b2417" stroke-width="2.4" paint-order="stroke"';
const pic = (x, y, w, h) => r(x, y, w, h, "#bcd3e6") + `<path d="M${x} ${y + h}l${w * 0.35} ${-h * 0.5} ${w * 0.25} ${h * 0.3} ${w * 0.15} ${-h * 0.2} ${w * 0.25} ${h * 0.4}Z" fill="#6f9a80"/>`;
const steps = (z) => room + z.map((s, i) => `<svg x="${3 + i * 29}" y="45" width="26" height="60" viewBox="0 0 26 60">${r(0, 0, 26, 60, "#c6b7ad")}${who(13, 30, 0.42 * s)}</svg>`).join("");
const wave = (c, y) => Array.from({ length: 17 }, (_, i) => { const h = 4 + 14 * Math.abs(Math.sin(i * 1.7)); return r(7 + i * 4.6, y - h / 2, 2.4, h, c, 1); }).join("");
const cap = r(17, 128, 56, 10, "#0000", 0), tint = (c, o) => `<rect width="90" height="160" fill="${c}" opacity="${o}"/>`;
const vig = '<radialGradient id="ve-v"><stop offset=".5" stop-opacity="0"/><stop offset="1" stop-opacity=".75"/></radialGradient><rect x="-20" y="-20" width="130" height="200" fill="url(#ve-v)"/>';
const ART = {
  H2: man + r(17, 26, 56, 14, K, 7) + r(18, 27, 54, 12, W, 6) + t(36, "Sticker", 8, K) + r(12, 39, 66, 14, K, 7) + r(13, 40, 64, 12, Y, 6) + t(49, "title", 8, K), H3: man + t(40, "WARM", 15, "#fff3dc", line) + t(52, "CAPS", 9, "#e2a868", line), H4: man + t(38, "a soft line", 9, W, serif) + t(52, "word", 16), H5: man + r(11, 26, 68, 27, Y, 3) + t(38, "Title", 10, K) + t(49, "box", 10, K),
  H8: man + t(36, "THE TRICK TO", 7, W, hand) + t(50, "a title", 14), H10: man + t(39, "TWO WEIGHT", 13, W, 'font-family="Anton" font-weight="400"') + t(52, "TITLE", 13, W, 'font-family="Instrument Serif" font-weight="400"'),
  C1: man + `<text x="45" y="137" font-size="8" text-anchor="middle" fill="#fff" stroke="#241a18" stroke-width="1.4" paint-order="stroke">with a <tspan fill="${Y}">keyword</tspan></text>`, C2: man + t(138, "WORD", 19, W, 'font-family="Anton" stroke="#241a18" stroke-width="2" paint-order="stroke"'), C3: man, C8: man + t(126, "SMALL CAPS HERE", 5.5, W, 'letter-spacing=".6"'),
  L2: room + pic(0, 0, 90, 80) + `<svg y="80" width="90" height="80" viewBox="0 0 90 80">${who(45, 30)}</svg>`, P2: pic(0, 0, 90, 160) + r(18, 44, 54, 36, W, 4) + r(24, 52, 30, 4, K) + r(24, 62, 40, 3, "#999"), P3: man + t(50, "100", 34, Y, line), P4: man + r(10, 24, 70, 36, W, 5) + `<circle cx="19" cy="33" r="4" fill="${R}"/>` + r(27, 31, 28, 4, K) + r(16, 43, 56, 3, "#999") + r(16, 50, 40, 3, "#999"), P6: pic(0, 0, 90, 160) + tint("#a0672e", 0.3),
  V3: man + t(46, "Word", 19, Y, line), V6: man + tint("#000", 0.45) + t(92, "BIG", 38, Y), V7: r(0, 0, 90, 160, K, 0) + t(70, "Say it", 15) + t(88, "word by", 15) + t(106, "word", 15, Y), V8: man + t(42, "“A quote”", 13, W, serif) + t(52, "Name", 5, Y), V9: pic(0, 0, 90, 160), V13: man + `<circle cx="45" cy="42" r="21" fill="#241a18"/><circle cx="45" cy="42" r="17" fill="none" stroke="${Y}" stroke-width="3" pathLength="100" stroke-dasharray="70 100" transform="rotate(-90 45 42)"/>` + t(47, "30", 14),
  V15: man + r(8, 20, 74, 20, W, 7) + r(12, 24, 12, 12, "#5b8cff", 3) + r(28, 26, 24, 3, K) + r(28, 32, 42, 3, "#999"), V17: man + r(15, 28, 60, 30, W, 7) + t(39, "Comment", 6.5, K) + t(52, "GUIDE", 12, "#d62976"), V18: man + `<g transform="rotate(-6 45 44)">${r(20, 20, 50, 48, W, 1) + pic(23, 23, 44, 34)}</g>`, V20: man + r(34, 22, 22, 9, K, 4.5) + t(28.8, "01/05", 6) + t(48, "First", 16, Y), V22: man + t(28, "comment for the guide", 7.5, W, hand),
  X5: room + who(45, 80, 1.7) + vig + `<path d="M8 20V10H18M72 10H82V20M82 140V150H72M18 150H8V140" fill="none" stroke="${Y}" stroke-width="2"/>`, X7: man + [24, 38, 52].map((y, i) => r(12, y, 66, 11, W, 4) + (i < 2 ? `<path d="M17 ${y + 5.500}l2.500 2.500 4-5" fill="none" stroke="#2e9e4f" stroke-width="1.8"/>` : "") + r(28, y + 4, 38, 3, K)).join(""),
  M1: steps([1, 1.25, 1.5]), M2: room + `<filter id="ve-b"><feGaussianBlur stdDeviation="6 1"/></filter><g filter="url(#ve-b)">${who(30) + who(62)}</g>`, M4: man + `<rect x="8" y="14" width="74" height="132" rx="4" fill="none" stroke="#fff" stroke-dasharray="4 3"/>`, M5: steps([1, 1.6, 1]), M6: man + `<circle cx="45" cy="92" r="21" fill="none" stroke="${Y}" stroke-width="2"/><path d="M45 64V71M45 113V120M17 92H24M66 92H73" stroke="${Y}" stroke-width="2"/>`,
  S1: r(0, 0, 90, 160, K, 0) + wave(Y, 80) + [15, 33, 52, 70].map((x) => `<circle cx="${x}" cy="48" r="4" fill="${R}"/>`).join(""), S2: r(0, 0, 90, 160, K, 0) + wave(Y, 80) + `<circle cx="33" cy="48" r="4" fill="${R}"/>`, S3: r(0, 0, 90, 160, K, 0) + wave(Y, 66) + wave("#7d6a64", 98) + t(128, "♪", 18), G1: man + tint("#ff9a3c", 0.22) + vig, G5: man + tint("#a87436", 0.32), G6: man + tint("#1c5f78", 0.35) + vig,
};
const wrap = (body, name) => `<svg class="vart" viewBox="0 0 90 160" role="img" aria-label="What ${name} looks like">${body}</svg>`;
let ready;
// The guide's page holds the colours for its drawings, so only those rules and its fonts are taken over.
export const loadArt = (guide) => (ready ??= !guide ? Promise.resolve(false) : (async () => {
  const page = new DOMParser().parseFromString(await (await fetch("/guide/index.html")).text(), "text/html"), css = [...page.querySelectorAll("style")].map((s) => s.textContent).join("\n");
  await new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"), { src: "/guide/sketches.js", onload: ok, onerror: no })));
  if (!window.sketchSVG) return false;
  const st = document.createElement("style"); st.textContent = [...(css.match(/@font-face\{[^}]*\}/g) || []).map((f) => f.replace(/url\((['"]?)(?!data:|\/)/g, "url($1/guide/")), ...(css.match(/\.skv[^{}]*\{[^}]*\}/g) || []).filter((x) => !/^\.skv\{/.test(x))].join("\n"); document.head.append(st);
  if (window.SKETCH_DEFS) document.body.insertAdjacentHTML("beforeend", window.SKETCH_DEFS); return true;
})().catch(() => false));
export const art = (s) => { const n = String(s.name).replace(/[&<>"]/g, ""); return (window.sketchSVG && window.sketchSVG(s.code, n)) || (ART[s.code] ? wrap(ART[s.code], n) : wrap(room + who() + t(40, s.code, 16, K), n)); };
export const artCodes = Object.keys(ART);
