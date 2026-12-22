import { captionDraw, captionSteps, richCaption } from "./resolve.mjs";
const col = (hex) => { const [r, g, b] = hex.replace("#", "").match(/../g); return `&H${b}${g}${r}&`.toUpperCase(); };
const cs = (t) => { const c = Math.max(0, Math.floor(t * 100 + 1e-4)); return `${Math.floor(c / 360000)}:${String(Math.floor(c / 6000) % 60).padStart(2, "0")}:${String(Math.floor(c / 100) % 60).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; };
const esc = (s) => s.replace(/\\/g, "＼").replace(/[{}]/g, (m) => (m === "{" ? "(" : ")"));
export const lineHeight = 1.14;

// ASS subtitles for captions between t0 and t1, with times relative to t0. Returns null when there are none.
const hx = (a) => `&H${Math.round((1 - a) * 255).toString(16).padStart(2, "0").toUpperCase()}&`, n1 = (v) => v.toFixed(1);
const rect = (w, h, r) => { const c = r * 0.45, p = (...v) => v.map(n1).join(" "); return `m ${p(r, 0)} l ${p(w - r, 0)} b ${p(w - c, 0, w, c, w, r)} l ${p(w, h - r)} b ${p(w, h - c, w - c, h, w - r, h)} l ${p(r, h)} b ${p(c, h, 0, h - c, 0, h - r)} l ${p(0, r)} b ${p(0, c, c, 0, r, 0)}`; };
// Boxes, glow, growing words and mixed fonts: each word is placed on its own, from the same numbers as the preview.
function richEvents(tl, st, fonts, t0, t1) {
  const { fps } = tl.canvas, ev = [];
  for (const g of tl.captions) {
    if (g.end <= t0 || g.start >= t1) continue;
    for (const [f0, f1] of captionSteps(g, st, fps)) {
      const a = Math.max(f0 / fps, t0), b = Math.min(f1 / fps, t1); if (b - a < 1e-6) continue; const d = captionDraw(g, st, fonts, tl.canvas, f0 / fps), add = (layer, tags, text) => ev.push(`Dialogue: ${layer},${cs(a - t0)},${cs(b - t0)},C,,0,0,0,,{${tags}}${text}`);
      for (const x of d.boxes) if (x.alpha > 0) add(0, `\\an7\\pos(${n1(x.x)},${n1(x.y)})\\bord0\\shad0\\fscx100\\fscy100\\1c${col(st.boxColor)}\\1a${hx(x.alpha)}\\p1`, rect(x.w, x.h, x.r));
      for (const w of d.words) {
        if (w.alpha <= 0) continue; const sc = (w.scale * 100).toFixed(1), at = `\\an5\\pos(${n1(w.x)},${n1(w.y)})\\fn${w.font}\\fs${(w.size * w.lh).toFixed(2)}\\fscx${sc}\\fscy${sc}\\fsp${st.spacing || 0}`, A = hx(w.alpha);
        if (st.glow > 0) { const c = col(st.glowColor); add(1, `${at}\\1c${c}\\3c${c}\\1a${A}\\3a${A}\\shad0\\bord${((st.outline + st.glow * 0.5) * w.scale).toFixed(2)}\\blur${st.glow}`, esc(w.text)); }
        add(2, `${at}\\1c${col(w.color)}\\1a${A}\\3a${A}\\4a${hx(w.alpha * 0.5)}\\bord${(st.outline * w.scale).toFixed(2)}\\shad${(st.shadow * w.scale).toFixed(2)}`, esc(w.text));
      }
    }
  }
  return ev;
}
export function toAss(tl, style, font, t0, t1, fonts = {}) {
  const { w: W, h: H, fps } = tl.canvas, q = (t) => Math.round(t * fps) / fps, ev = [];
  const ax = font?.assScale || 1.4, size = (style.size * ax).toFixed(2);
  if (richCaption(style)) ev.push(...richEvents(tl, style, fonts, t0, t1));
  else for (const g of tl.captions) {
    if (g.end <= t0 || g.start >= t1) continue;
    const words = g.words;
    words.forEach((w, k) => {
      let a = k ? q(w.t0) : g.start, b = k + 1 < words.length ? q(words[k + 1].t0) : g.end;
      a = Math.max(a, g.start); b = Math.min(b, g.end);
      if (b <= t0 || a >= t1 || b <= a) return;
      g.lines.forEach((line, li) => {
        const y = (g.y ?? style.y) * H + (li - (g.lines.length - 1) / 2) * style.size * lineHeight;
        const txt = line.map((x) => {
          const c = x.emph ? style.emphasis : x.n === k ? style.active : style.color;
          const al = style.dim && x.n > k ? Math.round((1 - (style.dim <= 0.02 ? 0 : style.dim)) * 255).toString(16).padStart(2, "0").toUpperCase() : "00";
          return `{\\1c${col(c)}\\alpha&H${al}&}${esc(x.text)}`;
        }).join(" ");
        const pop = style.pop && k === 0 && a === g.start && a >= t0 ? "\\fscx88\\fscy88\\t(0,90,\\fscx100\\fscy100)" : "";
        ev.push(`Dialogue: 0,${cs(a - t0)},${cs(b - t0)},C,,0,0,0,,{\\an5\\pos(${((style.x ?? 0.5) * W).toFixed(1)},${y.toFixed(1)})${pop}}${txt}`);
      });
    });
  }
  if (!ev.length) return null;
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 2\nScaledBorderAndShadow: yes\nKerning: yes\nYCbCr Matrix: TV.709\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: C,${style.font},${size},&H00FFFFFF,&H00FFFFFF,${col(style.outlineColor).replace("&H", "&H00").replace(/&$/, "")},&H80000000,0,0,0,0,100,100,0,0,1,${style.outline},${style.shadow},5,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${ev.join("\n")}\n`;
}
