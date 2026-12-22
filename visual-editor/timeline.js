// The hands-on part of the timeline: zoom, snapping, dropping things on a lane, and editing the words of a caption.
import { clamp } from "/shared/resolve.mjs";
const LANES = { media: "#l-broll", text: "#l-text", sfx: "#l-sfx", music: "#l-music", effect: "#l-fx", trans: "#l-vid" };

export function timeline(X) {
  const { $, el, toast, sendOp, player } = X, sc = $("#scroll"), lanes = $("#lanes"), zoom = $("#zoom"), MAX = 420;
  const fit = () => (sc.clientWidth - 4) / Math.max(1, X.TL?.duration || 1);
  const scale = () => fit() * Math.max(2, MAX / fit()) ** (+zoom.value / 100);
  // Zoom keeps one moment still on screen: the one under the mouse, else the playhead, else the middle.
  function setZoom(v, clientX) {
    if (!X.TL) return; const box = sc.getBoundingClientRect(), head = player.t * X.pps - sc.scrollLeft, px = clientX != null ? clientX - box.left : head >= 0 && head <= sc.clientWidth ? head : sc.clientWidth / 2, t = (sc.scrollLeft + px) / X.pps;
    zoom.value = clamp(v, 0, 100); lanes.classList.add("still"); X.layout(); sc.scrollLeft = t * X.pps - px; X.layout(); requestAnimationFrame(() => lanes.classList.remove("still")); $("#zoomfit").disabled = +zoom.value === 0; place();
  }
  zoom.oninput = () => { const v = +zoom.value; zoom.value = last; setZoom(v); last = v; }; let last = 0;
  const step = (d, x) => { setZoom(+zoom.value + d, x); last = +zoom.value; };
  $("#zoomin").onclick = () => step(12); $("#zoomout").onclick = () => step(-12); $("#zoomfit").onclick = () => { setZoom(0); last = 0; sc.scrollLeft = 0; };
  sc.addEventListener("wheel", (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); step(clamp(-e.deltaY / 12, -12, 12), e.clientX); } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && sc.scrollWidth > sc.clientWidth + 2) { e.preventDefault(); sc.scrollLeft += e.deltaY; } }, { passive: false });
  let raf = 0; sc.addEventListener("scroll", () => { raf ||= requestAnimationFrame(() => { raf = 0; X.paint(); place(); }); });

  /* ---------- snapping ---------- */
  const line = el("i", "snap"), when = el("b", "when"); line.hidden = when.hidden = true; lanes.append(line, when);
  function snap(t, skip, off) { // the playhead, cuts and the edges of other items pull within 8 px
    if (off || !X.TL) return { t }; const TL = X.TL, pts = [0, TL.duration, player.t, ...TL.clips.flatMap((c) => [c.start, c.end]), ...[...TL.broll, ...TL.effects, ...TL.graphics, ...TL.captions, ...TL.music].filter((x) => x.id !== skip).flatMap((x) => [x.start, x.end])]; let best = null, d = 8 / X.pps; for (const p of pts) if (Math.abs(p - t) < d) { d = Math.abs(p - t); best = p; } return best == null ? { t } : { t: best, at: best };
  }
  function mark(t, at) { when.hidden = false; when.textContent = t < 60 ? `${t.toFixed(2)} s` : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`; when.style.left = clamp(t * X.pps, sc.scrollLeft + 24, sc.scrollLeft + sc.clientWidth - 30) + "px"; line.hidden = at == null; if (at != null) line.style.left = at * X.pps + "px"; }
  const unmark = () => { line.hidden = when.hidden = true; };
  const edge = (x) => { const r = sc.getBoundingClientRect(); if (x < r.left + 30) sc.scrollLeft -= 14; else if (x > r.right - 30) sc.scrollLeft += 14; };

  /* ---------- dragging something in ---------- */
  const ghost = el("div", "ghost"); let drag = null; const timeAt = (x) => clamp((x - lanes.getBoundingClientRect().left) / X.pps, 0, Math.max(0, X.TL.duration - 0.1));
  const nearCut = (t) => X.TL.clips.slice(1).sort((a, b) => Math.abs(a.start - t) - Math.abs(b.start - t))[0];
  function over(e) {
    if (!X.TL) return null; edge(e.clientX); const d = drag || { k: "media", dur: 3, name: "Your file" }; let s = snap(timeAt(e.clientX), null, e.altKey); if (d.k === "trans") { const c = nearCut(s.t); if (c) s = { t: c.start, at: c.start }; }
    const L = $(LANES[d.k] || "#l-text"); if (ghost.parentNode !== L) L.append(ghost); L.classList.add("aim"); for (const q of document.querySelectorAll(".lane.aim")) if (q !== L) q.classList.remove("aim"); ghost.textContent = d.name || ""; const w = d.k === "sfx" ? 60 : d.k === "trans" ? 14 : Math.max(24, Math.min(d.dur || 3, X.TL.duration - s.t) * X.pps); Object.assign(ghost.style, { left: s.t * X.pps - (d.k === "trans" ? 7 : 0) + "px", width: w + "px" }); mark(s.t, s.at); return +s.t.toFixed(3);
  }
  const out = () => { ghost.remove(); unmark(); document.querySelectorAll(".lane.aim").forEach((q) => q.classList.remove("aim")); };
  addEventListener("dragend", () => { drag = null; out(); });

  /* ---------- the words of a caption ---------- */
  const pop = $("#capedit"); let words = null;
  const key = (w) => `${w.src}:${w.i}`, hidden = (w) => { const c = X.S.project.captions; return c.fixes[key(w)] === "" || c.hide.some((h) => h.src === w.src && w.i >= h.from && w.i <= h.to); };
  // The caption's own words, plus the removed ones up to the next caption, so they can be put back.
  function wordsOf(cap) { const all = X.TL.words, k = X.TL.captions.indexOf(cap), next = X.TL.captions[k + 1]?.words[0].t0 ?? Infinity, from = k ? cap.words[0].t0 : -1; return all.filter((w) => w.t0 >= from - 1e-6 && w.t0 < next - 1e-6 && (hidden(w) || cap.words.some((q) => key(q) === key(w) && Math.abs(q.t0 - w.t0) < 1e-6))); }
  function openWords(cap) { words = wordsOf(cap); draw(); }
  function draw() {
    if (!words?.length) return close(); const fixes = X.S.project.captions.fixes, row = el("div", "cwords"), run = async (o) => { await sendOp(o); };
    row.append(...words.map((w) => { const gone = hidden(w), d = el("span", "cwd" + (gone ? " gone" : "")), text = fixes[key(w)] || w.text; if (gone) { const b = el("button", "", text); b.title = "Put this word back"; b.onclick = () => run({ op: "caption.show", src: w.src, words: [w.i] }); d.append(b); return d; }
      const i = el("input"); i.type = "text"; i.value = text; i.size = Math.max(2, text.length); i.dataset.w = key(w); i.setAttribute("aria-label", `Caption word ${text}`); i.oninput = () => (i.size = Math.max(2, i.value.length)); i.onkeydown = (e) => { if (e.key === "Enter") i.blur(); if (e.key === "Escape") { i.value = text; i.blur(); } }; i.onchange = () => { const v = i.value.trim(); run(v ? { op: "caption.fix", src: w.src, word: w.i, text: v } : { op: "caption.hide", src: w.src, from: w.i, to: w.i }); };
      const x = el("button", "", "×"); x.title = "Remove this word from the captions"; x.setAttribute("aria-label", `Remove ${text}`); x.onclick = () => run({ op: "caption.hide", src: w.src, from: w.i, to: w.i }); d.append(i, x); return d; }));
    const foot = el("div", "cfoot"), live = words.filter((w) => !hidden(w)), act = (label, f, title) => { const b = el("button", "", label); b.title = title || ""; b.onclick = f; return b; };
    if (live.length) foot.append(act("Remove caption", () => run({ op: "caption.hide", src: live[0].src, from: live[0].i, to: live.at(-1).i }), "The voice stays")); if (live.length < words.length) foot.append(act("Put all back", () => run({ op: "caption.show", src: words[0].src, words: words.filter(hidden).map((w) => w.i) })));
    foot.append(act("Fonts and styles", () => { close(); X.openCaptions(); }), act("Done", close)); const f = document.activeElement?.closest?.("#capedit") && document.activeElement.dataset.w; pop.replaceChildren(row, foot); pop.hidden = false; if (f) pop.querySelector(`[data-w="${f}"]`)?.focus(); place();
  }
  function place() { if (pop.hidden || !words) return; const c = words.map((w) => X.TL.captions.find((q) => q.words.some((x) => key(x) === key(w)))).find(Boolean), e = c && document.querySelector(`#l-text [data-id="${CSS.escape(c.id)}"]`), L = $("#l-text").getBoundingClientRect(), r = e ? e.getBoundingClientRect() : { left: L.left + words[0].t0 * X.pps, width: 0 }, b = sc.getBoundingClientRect(), W = pop.offsetWidth; pop.style.left = clamp(clamp(r.left + r.width / 2, b.left, b.right) - W / 2, 8, Math.max(8, innerWidth - W - 8)) + "px"; pop.style.top = Math.max(8, L.top - pop.offsetHeight - 8) + "px"; }
  const close = () => { words = null; pop.hidden = true; pop.replaceChildren(); };
  addEventListener("pointerdown", (e) => { if (!pop.hidden && !e.target.closest("#capedit, #l-text")) close(); }); addEventListener("resize", place);

  for (const b of document.querySelectorAll(".names button")) b.onclick = () => X.openShelf(b.dataset.k);
  return { scale, step, setDrag: (d) => (drag = d), over, out, snap, mark, unmark, edge, nearCut, openWords, closeWords: close, get wordsOpen() { return !pop.hidden; }, refresh() { if (words) { const w = words; words = w.filter((x) => X.TL.words.some((q) => key(q) === key(x))); draw(); } } };
}
