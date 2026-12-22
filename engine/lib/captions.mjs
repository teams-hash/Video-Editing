const col = (hex) => { const [r, g, b] = hex.replace("#", "").match(/../g); return `&H${b}${g}${r}&`.toUpperCase(); };
const cs = (t) => { const c = Math.max(0, Math.floor(t * 100 + 1e-4)); return `${Math.floor(c / 360000)}:${String(Math.floor(c / 6000) % 60).padStart(2, "0")}:${String(Math.floor(c / 100) % 60).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; };
const esc = (s) => s.replace(/\\/g, "＼").replace(/[{}]/g, (m) => (m === "{" ? "(" : ")"));
export const lineHeight = 1.14;

// ASS subtitles for captions between t0 and t1, with times relative to t0. Returns null when there are none.
export function toAss(tl, style, font, t0, t1) {
  const { w: W, h: H, fps } = tl.canvas, q = (t) => Math.round(t * fps) / fps, ev = [];
  const ax = font?.assScale || 1.4, size = (style.size * ax).toFixed(2);
  for (const g of tl.captions) {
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
          const al = style.dim && x.n > k ? Math.round((1 - style.dim) * 255).toString(16).padStart(2, "0").toUpperCase() : "00";
          return `{\\1c${col(c)}\\alpha&H${al}&}${esc(x.text)}`;
        }).join(" ");
        const pop = style.pop && k === 0 && a === g.start && a >= t0 ? "\\fscx88\\fscy88\\t(0,90,\\fscx100\\fscy100)" : "";
        ev.push(`Dialogue: 0,${cs(a - t0)},${cs(b - t0)},C,,0,0,0,,{\\an5\\pos(${(W / 2).toFixed(1)},${y.toFixed(1)})${pop}}${txt}`);
      });
    });
  }
  if (!ev.length) return null;
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 2\nScaledBorderAndShadow: yes\nYCbCr Matrix: TV.709\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: C,${style.font},${size},&H00FFFFFF,&H00FFFFFF,${col(style.outlineColor).replace("&H", "&H00").replace(/&$/, "")},&H80000000,0,0,0,0,100,100,0,0,1,${style.outline},${style.shadow},5,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${ev.join("\n")}\n`;
}
