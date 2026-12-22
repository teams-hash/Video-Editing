// Editing on the picture itself: click a text card, a caption or a photo, drag it anywhere, pull a corner to resize it.
// While dragging, the preview draws from the changed numbers, so what you see is what the export makes.
import { brollRect, framePad, clamp } from "/shared/resolve.mjs";

export function onPicture(X) {
  const { $, toast, safe, sendOp, player } = X, view = $("#view"), H = $("#hold"), hov = $("#hov"), gx = $("#gx"), gy = $("#gy"), natural = new WeakMap(); let mv = null;
  const canvas = () => X.S.project.canvas, now = (x) => player.t >= x.start - 0.01 && player.t < x.end;
  const toStage = (e) => { const r = $("#stage").getBoundingClientRect(); return { x: (e.clientX - r.left) / X.K, y: (e.clientY - r.top) / X.K }; };
  const union = (l) => { l = l.filter((r) => r.width > 0.5 && r.height > 0.5); if (!l.length) return null; const x = Math.min(...l.map((r) => r.left)), y = Math.min(...l.map((r) => r.top)); return { x, y, w: Math.max(...l.map((r) => r.right)) - x, h: Math.max(...l.map((r) => r.bottom)) - y }; };

  /* ---------- where things are, in canvas pixels ---------- */
  // A card's own box when it has settled, before it was moved or resized. A full-screen background does not count.
  function own(g) {
    const fr = player.frame(g), d = fr?.contentDocument, put = d?.getElementById("put"), tl = fr?.contentWindow?.__timelines?.main; if (!put || !tl || !fr.dataset.ready) return null; if (natural.has(fr)) return natural.get(fr);
    const len = g.end - g.start, was = tl.time(), tr = put.style.transform, win = fr.contentWindow, clear = (c) => c === "transparent" || /, 0\)$/.test(c), rects = []; put.style.transform = "none"; tl.time(Math.max(len * 0.6, len - 0.4));
    for (const e of put.querySelectorAll("*")) { if (/^(STYLE|SCRIPT)$/.test(e.tagName)) continue; const s = win.getComputedStyle(e); if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) continue; if (!clear(s.backgroundColor) || s.backgroundImage !== "none" || parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth) > 0 || /^(svg|IMG)$/.test(e.tagName)) rects.push(e.getBoundingClientRect()); for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim()) { const r = d.createRange(); r.selectNodeContents(n); rects.push(r.getBoundingClientRect()); } }
    const o = win.getComputedStyle(put).transformOrigin.split(" ").map(parseFloat), b = union(rects); tl.time(was); put.style.transform = tr; if (b) natural.set(fr, (b.o = { x: o[0], y: o[1] }, b)); return b || null;
  }
  function boxOf(x, kind) {
    const { w: W, h } = canvas();
    if (kind === "graphic") { const b = own(x); if (!b) return null; const s = x.scale ?? 1; return { x: b.o.x + (b.x - b.o.x) * s + (x.dx || 0) * W, y: b.o.y + (b.y - b.o.y) * s + (x.dy || 0) * h, w: b.w * s, h: b.h * s, r: 0 }; }
    if (kind === "broll") { const R = brollRect(x, X.S.project.sources[x.src], W, h), P = x.mode === "overlay" ? framePad(x, R) : { a: 0, b: 0 }; return { x: R.x - P.a, y: R.y - P.a, w: R.w + 2 * P.a, h: R.h + P.a + P.b, r: x.mode === "overlay" ? x.rotate || 0 : 0 }; }
    const s = $("#stage").getBoundingClientRect(), b = union([...document.querySelectorAll("#caps .cbox, #caps .cw, #caps .cl span")].filter((e) => e.style.opacity !== "0").map((e) => e.getBoundingClientRect())); return b && { x: (b.x - s.left) / X.K, y: (b.y - s.top) / X.K, w: b.w / X.K, h: b.h / X.K, r: 0 };
  }
  // Everything that can be moved at this moment, front to back.
  function items() {
    const TL = X.TL; if (!TL?.frames) return []; const cap = TL.captions.find((c) => now(c) && player.t < c.end - 1e-6);
    return [...(cap ? [[cap, "caption"]] : []), ...TL.graphics.filter(now).reverse().map((g) => [g, "graphic"]), ...TL.broll.filter((b) => now(b) && ["overlay", "pip"].includes(b.mode)).reverse().map((b) => [b, "broll"])].map(([x, kind]) => ({ x, kind, b: boxOf(x, kind) })).filter((i) => i.b);
  }
  const chosen = (l) => { const k = X.KIND(X.sel); return l.find((i) => (k === "caption" ? i.kind === "caption" : i.x.id === X.sel)); };
  const inside = (b, p, pad = 0) => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2, a = (-b.r * Math.PI) / 180, dx = p.x - cx, dy = p.y - cy; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= b.w / 2 + pad && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= b.h / 2 + pad; };
  const put = (e, b, px) => Object.assign(e.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px", borderWidth: px / X.K + "px", transform: b.r ? `rotate(${b.r}deg)` : "" });

  function draw() {
    if (!X.S || player.playing) { H.hidden = hov.hidden = true; return; }
    const i = X.sel ? chosen(items()) : null; H.hidden = !i; if (!i) return; hov.hidden = true;
    put(H, i.b, 2.5); const s = 15 / X.K; for (const c of H.children) Object.assign(c.style, { width: s + "px", height: s + "px", margin: -s / 2 - 1.25 / X.K + "px" });
  }

  /* ---------- moving and resizing ---------- */
  const values = (x, kind) => { const st = X.S.project.captions.style; return kind === "graphic" ? { dx: x.dx || 0, dy: x.dy || 0, scale: x.scale ?? 1 } : kind === "broll" ? { x: x.x ?? (x.mode === "pip" ? 0.74 : 0.5), y: x.y ?? (x.mode === "pip" ? 0.22 : 0.3), w: x.w ?? (x.mode === "pip" ? (canvas().w > canvas().h ? 0.3 : 0.46) : 0.6) } : { x: st.x ?? 0.5, y: x.y ?? st.y, size: st.size }; };
  // The state can be replaced while dragging (Claude may be working), so the numbers always go onto the current one.
  function apply(v) { if (mv.kind === "caption") { Object.assign(X.S.project.captions.style, v); X.reflow(); } else { const x = X.find(mv.id); if (x) Object.assign(x, v); } player.redraw(); }
  function start(i, e, size) {
    const b = i.b, r = $("#stage").getBoundingClientRect(), c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }; mv = { id: i.x.id, kind: i.kind, size, base: values(i.x, i.kind), c, o: i.kind === "graphic" ? own(i.x).o : null, X: e.clientX, Y: e.clientY, cx: r.left + c.x * X.K, cy: r.top + c.y * X.K, had: X.S.project.captions.style.x, pid: e.pointerId };
    mv.d0 = Math.max(8, Math.hypot(e.clientX - mv.cx, e.clientY - mv.cy)); view.setPointerCapture(e.pointerId); e.preventDefault(); hov.hidden = true;
  }
  view.addEventListener("pointerdown", (e) => {
    if (e.button || !X.TL?.frames) return; const l = items(), p = toStage(e), s = chosen(l); if (e.target.parentNode === H && s) return start(s, e, true);
    if (s && !player.playing && inside(s.b, p)) { start(s, e, false); const q = l.find((i) => i !== s && inside(i.b, p) && i.b.w * i.b.h < s.b.w * s.b.h); mv.under = q; return; }
    const hit = l.find((i) => inside(i.b, p)); if (player.playing) { if (!hit) return; player.pause(); }
    if (!hit) { if (X.sel) X.select(null); return; } X.select(hit.x.id); start(hit, e, false);
  });
  view.addEventListener("pointermove", (e) => {
    if (!mv) { if (player.playing || !X.TL?.frames || e.pointerType === "touch") return; const l = items(), p = toStage(e), s = chosen(l), h = l.find((i) => inside(i.b, p)); hov.hidden = !h || h === s; if (!hov.hidden) put(hov, h.b, 1.5); view.style.cursor = h ? "move" : ""; return; }
    const { w: W, h } = canvas(), dX = e.clientX - mv.X, dY = e.clientY - mv.Y; if (!mv.go && Math.hypot(dX, dY) < 4) return; mv.go = true; const B = mv.base;
    if (mv.size) {
      let f = Math.hypot(e.clientX - mv.cx, e.clientY - mv.cy) / mv.d0;
      if (mv.kind === "graphic") { f = clamp(B.scale * f, 0.15, 5) / B.scale; mv.v = { scale: +(B.scale * f).toFixed(4), dx: +(((1 - f) * (mv.c.x - mv.o.x)) / W + f * B.dx).toFixed(5), dy: +(((1 - f) * (mv.c.y - mv.o.y)) / h + f * B.dy).toFixed(5) }; }
      else mv.v = mv.kind === "broll" ? { w: +clamp(B.w * f, 0.05, 1.5).toFixed(4) } : { size: Math.round(clamp(B.size * f, 20, 400)) };
    } else { // the middle of the item stays inside the frame, and settles on the middle lines
      let x = clamp(mv.c.x + dX / X.K, 0, W), y = clamp(mv.c.y + dY / X.K, 0, h); const near = 7 / X.K, sx = !e.altKey && Math.abs(x - W / 2) < near, sy = !e.altKey && Math.abs(y - h / 2) < near; if (sx) x = W / 2; if (sy) y = h / 2; gx.hidden = !sx; gy.hidden = !sy; gx.style.borderLeftWidth = gy.style.borderTopWidth = 1.5 / X.K + "px";
      const a = +((x - mv.c.x) / W).toFixed(5), b = +((y - mv.c.y) / h).toFixed(5); mv.v = mv.kind === "graphic" ? { dx: B.dx + a, dy: B.dy + b } : { x: +(B.x + a).toFixed(5), y: +(B.y + b).toFixed(5) };
    }
    apply(mv.v);
  });
  const stop = async (e, keep) => {
    if (!mv) return; const m = mv; gx.hidden = gy.hidden = true;
    if (!m.go) { mv = null; if (keep && m.under) X.select(m.under.x.id); return; }
    const undo = { ...m.base, ...(m.kind === "caption" && { x: m.had }) }; let ok = null;
    if (keep) { mv = null; ok = await sendOp(m.kind === "caption" ? { op: "caption.style", ...m.v } : { op: `${m.kind}.update`, id: m.id, ...m.v }); if (ok && m.kind === "caption" && !told) { told = true; toast("This changes every caption in the video."); } }
    if (!ok && !mv) { mv = m; apply(undo); } if (mv === m) { if (!keep) apply(undo); mv = null; } draw();
  };
  let told = false; view.addEventListener("pointerup", safe((e) => stop(e, true))); view.addEventListener("pointercancel", safe((e) => stop(e, false)));
  view.addEventListener("pointerleave", () => { if (!mv) hov.hidden = true; });
  view.addEventListener("dblclick", () => { const i = chosen(items()); if (i) i.kind === "caption" ? X.openWords(i.x) : X.select(i.x.id, true); });
  $("#true").onclick = () => ($("#true").hidden = true);
  return { draw };
}
