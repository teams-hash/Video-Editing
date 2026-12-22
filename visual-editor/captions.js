// Draws captions in the page from the same numbers the export uses, for the player, the style cards and the font list.
import { captionGroups, captionDraw, richCaption, clamp } from "/shared/resolve.mjs";
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function paintCaption(box, g, st, fonts, canvas, t, lineHeight) {
  const H = canvas.h, q = (x) => Math.round(x * canvas.fps) / canvas.fps;
  if (richCaption(st)) {
    const d = captionDraw(g, st, fonts, canvas, t), out = [];
    for (const b of d.boxes) { const e = el("div", "cbox"); Object.assign(e.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px", borderRadius: b.r + "px", background: st.boxColor, opacity: b.alpha }); out.push(e); }
    const word = (w, glow) => { const e = el("div", "cw", w.text), o = st.outline + (glow ? st.glow * 0.5 : 0); Object.assign(e.style, { left: w.x + "px", top: w.y + "px", font: `${w.size}px/${w.lh} "${w.font}"`, letterSpacing: (st.spacing || 0) + "px", transform: `translate(-50%,-50%) scale(${w.scale})`, opacity: w.alpha, color: glow ? st.glowColor : w.color, webkitTextStroke: o ? `${o * 2}px ${glow ? st.glowColor : st.outlineColor}` : "", textShadow: !glow && st.shadow ? `${st.shadow}px ${st.shadow}px 0 #00000080` : "", filter: glow ? `blur(${st.glow * 0.85}px)` : "" }); return e; };
    if (st.glow > 0) for (const w of d.words) if (w.alpha > 0) out.push(word(w, true)); for (const w of d.words) if (w.alpha > 0) out.push(word(w)); return box.replaceChildren(...out);
  }
  let k = 0; g.words.forEach((w, i) => { if (i && t >= q(w.t0) - 1e-6) k = i; }); const pop = st.pop ? clamp((t - g.start) / 0.09, 0, 1) : 1, f = fonts[st.font], lh = f ? f.assScale : 1.4;
  box.replaceChildren(...g.lines.map((l, li) => { const d = el("div", "cl"), o = st.outline, y = (g.y ?? st.y) * H + (li - (g.lines.length - 1) / 2) * st.size * lineHeight; Object.assign(d.style, { left: ((st.x ?? 0.5) - 0.5) * canvas.w + "px", right: (0.5 - (st.x ?? 0.5)) * canvas.w + "px", font: `${st.size}px/${lh} "${st.font}"`, top: y - (st.size * lh) / 2 + "px", webkitTextStroke: `${o * 2}px ${st.outlineColor}`, textShadow: st.shadow ? `${st.shadow}px ${st.shadow}px 0 #00000080` : "", transform: pop < 1 ? `scale(${0.88 + 0.12 * pop})` : "" }); l.forEach((w, i) => { const s = el("span", "", w.text); s.style.color = w.emph ? st.emphasis : w.n === k ? st.active : st.color; if (st.dim && w.n > k) s.style.opacity = st.dim <= 0.02 ? 0 : st.dim; d.append(i ? " " : "", s); }); return d; }));
}

const SAY = "This is how your captions will look on every video".split(" ").map((text, i) => ({ text, src: "x", i, clip: "c", t0: i * 0.4, t1: i * 0.4 + 0.34 }));
// A small live picture of a caption style. Returns a function that draws it at a moment in time.
export function sample(box, st, X, { w = 1080, h = 440, y = 0.5, width, zoom = 1 } = {}) {
  const fonts = X.lib.fonts, canvas = { w, h, fps: 30 }, groups = captionGroups({ canvas, captions: { enabled: true, style: { ...st, y }, emphasis: ["x:4"] } }, SAY, fonts), inner = el("div", "sin"), long = groups.at(-1).end; box.replaceChildren(inner);
  Object.assign(inner.style, { width: w + "px", height: h + "px" }); const fit = () => { const W = width || box.clientWidth; if (W) inner.style.transform = `translateX(${(-(zoom - 1) / 2) * W}px) translateY(${(-(zoom - 1) / 2) * W * (h / w)}px) scale(${(W / w) * zoom})`; }; fit(); if (!width) new ResizeObserver(fit).observe(box);
  return (t) => { const s = t % long, g = groups.findLast((x) => s >= x.start - 1e-6) || groups[0]; paintCaption(inner, g, { ...st, y }, fonts, canvas, Math.min(s, g.end - 0.01), X.lib.lineHeight); };
}
export function sampleBox(st, X) {
  const b = el("span", "capsamp"), draw = sample(b, st, X, { zoom: 1.16 }); let timer; draw(0.75);
  b.play = () => { clearInterval(timer); const t0 = performance.now(); timer = setInterval(() => { if (!b.isConnected) return clearInterval(timer); draw((performance.now() - t0) / 1000); }, 40); }; b.stop = () => { clearInterval(timer); draw(0.75); }; return b;
}

// Fonts shown in their own letters, by kind, with the person's own first.
export function fontPicker(X, { value, onPick, none }) {
  const wrap = el("div", "fontpick"), chips = el("div", "chips sm"), list = el("div", "fontlist"), all = Object.values(X.lib.fonts).map((f) => ({ ...f, kind: f.mine ? "Mine" : f.kind || "Other" })), kinds = ["All", ...["Mine", "Bold", "Clean", "Fun", "Handwritten", "Elegant", "Retro", "Other"].filter((k) => all.some((f) => f.kind === k))]; let kind = "All", cur = value;
  const draw = () => list.replaceChildren(...(none ? [["", none]] : []).concat(all.filter((f) => kind === "All" || f.kind === kind).sort((a, b) => !!b.mine - !!a.mine).map((f) => [f.family, f.family])).map(([v, n]) => { const b = el("button", v === cur ? "on" : "", n); b.type = "button"; if (v) b.style.fontFamily = `"${v}"`; b.setAttribute("aria-pressed", v === cur); b.onclick = X.safe(async () => { cur = v; draw(); await onPick(v); }); return b; }));
  for (const k of kinds) { const b = el("button", k === kind ? "on" : "", k); b.type = "button"; b.onclick = () => { kind = k; [...chips.children].forEach((c) => c.classList.toggle("on", c === b)); draw(); }; chips.append(b); }
  const up = el("label", "up"), i = el("input"); Object.assign(i, { type: "file", accept: ".ttf,.otf", hidden: true }); up.tabIndex = 0; up.onkeydown = (e) => { if (e.key === "Enter") i.click(); }; up.append(i, el("span", "", "＋ Add your own font"));
  i.onchange = X.safe(async () => { const f = i.files[0]; i.value = ""; if (!f) return; const r = await fetch(`/api/font?name=${encodeURIComponent(f.name)}`, { method: "PUT", headers: { "x-video-editor": "1" }, body: f }), j = await r.json(); if (!r.ok) throw new Error(j.error); await X.reload(); X.toast(`${j.family} is ready to use`); await onPick(j.family, true); });
  chips.append(up); wrap.append(chips, list); draw(); return wrap;
}
