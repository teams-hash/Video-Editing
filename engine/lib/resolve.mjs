// Shared by the FFmpeg renderer (Node) and the visual panel (browser). No imports, no I/O.
// Turns a project (source ranges + anchored items) into exact timeline positions, in whole frames.

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const EPS = 1e-6;

export function layoutClips(project) {
  const { fps } = project.canvas;
  let f = 0;
  return project.clips.map((c, index) => {
    const speed = c.speed || 1;
    const frames = Math.max(1, Math.round(((c.out - c.in) / speed) * fps));
    const r = { ...c, speed, index, f0: f, f1: f + frames, start: f / fps, end: (f + frames) / fps };
    f += frames;
    // Nothing comes before the first clip, so only a fade in makes sense there.
    if (!index && r.transition && !["fadeblack", "flash"].includes(r.transition.type)) delete r.transition;
    return r;
  });
}

// Source moment -> timeline second. If that moment was cut, snap to the next kept moment of the same source.
export function anchorToTime(clips, anchor) {
  if (anchor.abs != null) return { t: anchor.abs, displaced: false };
  let next = null, last = null;
  for (const c of clips) {
    if (c.src !== anchor.src) continue;
    if (anchor.t >= c.in - EPS && anchor.t < c.out - EPS) return { t: c.start + (anchor.t - c.in) / c.speed, displaced: false };
    if (c.in > anchor.t && (!next || c.in < next.in)) next = c;
    if (c.out <= anchor.t + EPS && (!last || c.out > last.out)) last = c;
  }
  if (next) return { t: next.start, displaced: true };
  if (last) return { t: last.end, displaced: true };
  return null;
}

export function timeToAnchor(clips, t) {
  const c = clips.find((k) => t >= k.start - EPS && t < k.end - EPS) || clips[clips.length - 1];
  if (!c) return { abs: t };
  return { src: c.src, t: +(c.in + clamp(t - c.start, 0, c.end - c.start) * c.speed).toFixed(4) };
}

// Which rectangle of the source fills the canvas (cover fit) at a zoom, centred on a focus point (0..1).
export function viewRect(srcW, srcH, W, H, zoom = 1, fx = 0.5, fy = 0.5) {
  const s = Math.max(W / srcW, H / srcH) * zoom;
  const w = W / s, h = H / s;
  return { x: clamp(fx * srcW - w / 2, 0, srcW - w), y: clamp(fy * srcH - h / 2, 0, srcH - h), w, h, scale: s };
}

export function clipZoomAt(clip, t) {
  const z = clip.zoom || {};
  const a = z.from ?? 1, b = z.to ?? a;
  const d = clip.end - clip.start;
  return a === b || d <= 0 ? a : a + (b - a) * clamp((t - clip.start) / d, 0, 1);
}

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

export function timelineWords(clips, transcripts) {
  const out = [];
  for (const c of clips) {
    if (c.mute) continue;
    for (const w of transcripts[c.src] || []) {
      const mid = (w.s + w.e) / 2;
      if (mid < c.in || mid >= c.out) continue;
      out.push({
        src: c.src, i: w.i, clip: c.id, text: w.w,
        t0: c.start + (Math.max(w.s, c.in) - c.in) / c.speed,
        t1: c.start + (Math.min(w.e, c.out) - c.in) / c.speed,
      });
    }
  }
  return out;
}

export function textWidth(font, text, size) {
  if (!font) return text.length * size * 0.55;
  let u = 0;
  for (const ch of text) u += font.adv[ch] ?? font.adv["n"] ?? font.upm * 0.55;
  return (u / font.upm) * size;
}

// Extra caption settings. A style that uses none of them is drawn exactly as before.
export const CAPTION_EXTRAS = { box: "", boxColor: "#FF3B30", boxOpacity: 1, glow: 0, glowColor: "#00E5FF", grow: 1, spacing: 0, keyFont: "", keyScale: 1, autoKey: false, move: "", x: null };
// Where a person or Claude put a text card: dx and dy are parts of the frame, scale is around the card's own spot.
export const placeCss = (g, W, H) => (g.dx || g.dy || (g.scale ?? 1) !== 1 ? `translate(${+((g.dx || 0) * W).toFixed(2)}px,${+((g.dy || 0) * H).toFixed(2)}px) scale(${g.scale ?? 1})` : "none");
export const richCaption = (st) => !!(st.box || st.glow > 0 || (st.grow || 1) !== 1 || st.spacing || st.keyFont || (st.keyScale || 1) !== 1 || st.move);
const wordFont = (w, st, fonts) => { const k = w.emph && st.keyFont && fonts?.[st.keyFont] ? st.keyFont : st.font; return { name: k, font: fonts?.[k], size: st.size * (w.emph ? st.keyScale || 1 : 1) }; };
const wordWidth = (w, st, fonts) => { const f = wordFont(w, st, fonts); return textWidth(f.font, w.text, f.size) + (st.spacing || 0) * [...w.text].length; };
const wordGap = (st, fonts) => textWidth(fonts?.[st.font], " ", st.size) + (st.spacing || 0) + (st.box === "word" ? st.size * 0.14 : 0) + st.size * 1.2 * ((st.grow || 1) - 1);

// Everything needed to draw one caption at time t, in canvas pixels. The panel and the export both draw from this.
export function captionDraw(g, st, fonts, canvas, t) {
  const { w: W, h: H, fps } = canvas, q = (x) => Math.round(x * fps) / fps, S = st.size, base0 = fonts?.[st.font], cap = (base0?.cap || 0.7) * S, up = S * (st.box ? 0.24 : 0), down = st.box ? S * (st.uppercase ? 0.24 : 0.32) : 0, line = st.box ? cap + up + down + S * 0.1 : S * 1.14;
  let on = 0; g.words.forEach((w, i) => { if (i && t >= q(w.t0) - EPS) on = i; });
  const since = t - g.start, k = clamp(since / 0.14, 0, 1), ease = 1 - (1 - k) ** 2, pop = st.pop ? 0.88 + 0.12 * clamp(since / 0.09, 0, 1) : 1, dy = st.move === "rise" ? (1 - ease) * S * 0.5 : 0, all = st.move === "rise" || st.move === "fade" ? ease : 1, zoom = st.move === "zoom" ? 1.35 - 0.35 * ease : 1;
  const words = [], boxes = [], gap = wordGap(st, fonts), cy = (g.y ?? st.y) * H, cx = (st.x ?? 0.5) * W;
  g.lines.forEach((l, li) => {
    const base = cy + (li - (g.lines.length - 1) / 2) * line + cap / 2, ws = l.map((w) => wordWidth(w, st, fonts)), total = ws.reduce((a, b) => a + b, 0) + gap * (l.length - 1); let x = cx - total / 2;
    if (st.box === "line") boxes.push({ x: x - S * 0.32, y: base - cap - up, w: total + S * 0.64, h: cap + up + down, alpha: (st.boxOpacity ?? 1) * all });
    l.forEach((w, i) => {
      const f = wordFont(w, st, fonts), A = (f.font?.winAscent || 1050) / (f.font?.upm || 1000), D = (f.font?.winDescent || 350) / (f.font?.upm || 1000), now = w.n === on, first = w.n === 0 ? g.start : q(w.t0), g1 = now ? 1 + ((st.grow || 1) - 1) * clamp((t - first) / 0.1, 0, 1) : 1;
      if (st.box === "word" && now) boxes.push({ x: x - S * 0.2, y: base - cap - up, w: ws[i] + S * 0.4, h: cap + up + down, alpha: (st.boxOpacity ?? 1) * all });
      words.push({ text: w.text, font: f.name, size: f.size, lh: A + D, x: x + ws[i] / 2, y: base - ((A - D) / 2) * f.size, scale: g1, color: w.emph && !(st.box === "word" && now) ? st.emphasis : now ? st.active : st.color, alpha: (st.dim && w.n > on ? (st.dim <= 0.02 ? 0 : st.dim) : 1) * all });
      x += ws[i] + gap;
    });
  });
  const z = pop * zoom, put = (v, c) => c + (v - c) * z;
  for (const w of words) { w.x = put(w.x, cx); w.y = put(w.y, cy) + dy; w.scale *= z; }
  for (const b of boxes) { b.x = put(b.x, cx); b.y = put(b.y, cy) + dy; b.w *= z; b.h *= z; b.r = Math.min(S * 0.18 * z, b.h / 2); }
  return { words, boxes };
}
// Moments when the drawing changes: every frame while something moves, otherwise only at each word.
export function captionSteps(g, st, fps) {
  const F = (x) => Math.round(x * fps), a = F(g.start), b = F(g.end), s = new Set([a]), run = (from, dur) => { for (let f = Math.max(a, from); f <= from + Math.ceil(dur * fps) && f < b; f++) s.add(f); };
  if (st.pop || st.move) run(a, 0.14); g.words.forEach((w, i) => { const f = i ? F(w.t0) : a; if (f < b) { s.add(Math.max(a, f)); if ((st.grow || 1) !== 1) run(f, 0.1); } }); return [...s].sort((x, y) => x - y).map((f, i, l) => [f, l[i + 1] ?? b]);
}

export function captionGroups(project, words, fonts, hideWindows = [], splits = []) {
  const cap = project.captions;
  if (!cap?.enabled) return [];
  const st = cap.style, { w: W, fps } = project.canvas;
  const hidden = (w) => (cap.hide || []).some((h) => h.src === w.src && w.i >= h.from && w.i <= h.to);
  const shown = [];
  for (const w of words) {
    if (hidden(w)) continue;
    let text = cap.fixes?.[`${w.src}:${w.i}`] ?? w.text;
    if (text === "") continue;
    if (st.stripPunct) text = text.replace(/[.,;:]+$/u, "");
    if (st.uppercase) text = text.toUpperCase();
    shown.push({ ...w, raw: w.text, text, emph: (cap.emphasis || []).includes(`${w.src}:${w.i}`) });
  }
  const groups = [];
  let g = null;
  const chars = (x) => x.words.reduce((n, w) => n + w.text.length + 1, 0);
  for (const w of shown) {
    const prev = g && g.words[g.words.length - 1];
    if (!g || g.words.length >= st.maxWords || chars(g) + w.text.length > st.maxChars || w.t0 - prev.t1 > 0.6 || /[.!?]$/.test(prev.raw))
      groups.push((g = { words: [] }));
    g.words.push(w);
  }
  // A lone very short word flashes; fold it back into the previous group of the same sentence.
  for (let k = groups.length - 1; k > 0; k--) {
    const a = groups[k - 1], b = groups[k];
    const last = a.words[a.words.length - 1];
    if (b.words.length === 1 && b.words[0].t1 - b.words[0].t0 < 0.3 && !/[.!?]$/.test(last.raw) && b.words[0].t0 - last.t1 < 0.3) {
      a.words.push(b.words[0]); groups.splice(k, 1);
    }
  }
  const q = (t) => Math.round(t * fps) / fps;
  const maxW = W * (st.maxWidth || 0.82);
  const rich = richCaption(st);
  // With "find key words", a caption without a chosen key word highlights its longest one.
  if (st.autoKey) for (const x of groups) if (!x.words.some((w) => w.emph)) { const len = (w) => w.text.replace(/[^\p{L}\p{N}]/gu, "").length, best = [...x.words].sort((a, b) => len(b) - len(a))[0]; if (len(best) > 3 && x.words.length > 1) best.emph = true; }
  const font = fonts?.[st.font];
  return groups.map((x, k) => {
    const nextStart = groups[k + 1]?.words[0].t0 ?? Infinity;
    const lastW = x.words[x.words.length - 1];
    let start = q(x.words[0].t0), end = q(Math.min(nextStart, lastW.t1 + 0.35));
    if (end <= start) end = start + 1 / fps;
    for (const [a, b] of hideWindows) {
      if (start >= a && end <= b) return null;
      if (start < a && end > a) end = q(a);
      else if (start < b && end > b) start = q(b);
    }
    // Explicit line breaks, measured with the real font, so preview and export wrap identically.
    const lines = [[]];
    let width = 0;
    const space = rich ? wordGap(st, fonts) : textWidth(font, " ", st.size);
    for (const w of x.words) {
      const ww = rich ? wordWidth(w, st, fonts) : textWidth(font, w.text, st.size);
      if (width && width + space + ww > maxW) { lines.push([]); width = 0; }
      lines[lines.length - 1].push(w); width += (width ? space : 0) + ww;
    }
    // In split screen the caption sits on the seam, off the speaker's face, unless someone placed the captions themselves.
    const y = st.x == null && splits.some(([a, b]) => Math.min(b, end) - Math.max(a, start) > (end - start) / 2) ? 0.5 : st.y;
    let n = 0;
    lines.forEach((l) => l.forEach((w) => { w.n = n++; }));
    return { id: `cap-${x.words[0].src}-${x.words[0].i}-${x.words[0].clip}`, start, end, lines, words: x.words, y };
  }).filter((x) => x && x.end > x.start);
}

export function resolveTimeline(project, transcripts = {}, fonts = {}) {
  const { fps, w, h } = project.canvas;
  const clips = layoutClips(project);
  const frames = clips.length ? clips[clips.length - 1].f1 : 0;
  const duration = frames / fps;
  const q = (t) => Math.round(t * fps) / fps;
  const warnings = [];
  const place = (list, kind, needDur) => (list || []).flatMap((it) => {
    const a = anchorToTime(clips, it.anchor);
    if (!a || !clips.length) { warnings.push(`${kind} ${it.id} is anchored to footage that is no longer in the edit`); return []; }
    if (a.displaced) warnings.push(`${kind} ${it.id} was anchored to a moment that has been cut; it moved to the next kept moment`);
    const start = q(Math.max(0, a.t + (it.offset || 0)));
    const end = needDur ? Math.min(duration, q(start + it.dur)) : start;
    if (start >= duration || (needDur && end <= start)) return [];
    return [{ ...it, start, end, displaced: a.displaced }];
  });
  const broll = place(project.broll, "b-roll", true).sort((a, b) => !!a.logo - !!b.logo || a.start - b.start); // a client logo stays on top
  const effects = place(project.effects, "effect", true).sort((a, b) => a.start - b.start);
  const graphics = place(project.graphics, "graphic", true).sort((a, b) => a.start - b.start);
  const sfx = place(project.audio?.sfx, "sfx", false).sort((a, b) => a.start - b.start);
  const music = (project.audio?.music || []).map((m) => ({ ...m, start: m.start || 0, end: Math.min(duration, m.dur ? (m.start || 0) + m.dur : duration) }))
    .filter((m) => m.end > m.start);
  const words = timelineWords(clips, transcripts);
  const captions = captionGroups(project, words, fonts, graphics.filter((g) => g.hideCaptions).map((g) => [g.start, g.end]), broll.filter((b) => b.mode === "split").map((b) => [b.start, b.end]));
  if (project.captions?.enabled && Object.keys(fonts).length) for (const f of [project.captions.style.font, project.captions.style.keyFont]) if (f && !fonts[f]) warnings.push(`The caption font "${f}" is not on this computer; add it again or choose another`);
  return { canvas: { w, h, fps }, frames, duration, clips, broll, effects, graphics, sfx, music, words, captions, warnings };
}

export const matchWord = norm;

// Where a b-roll item sits on the canvas, in pixels.
export function brollRect(b, src, W, H) {
  if (b.mode === "split") return { x: 0, y: 0, w: W, h: 2 * Math.round(H / 4) };
  if (b.mode === "overlay") {
    const ar = b.frame === "circle" ? 1 : src.h / src.w, w = 2 * Math.round((W * clamp(b.w ?? 0.6, 0.05, 1.5)) / 2), h = 2 * Math.round((w * ar) / 2);
    return { x: Math.round((b.x ?? 0.5) * W - w / 2), y: Math.round((b.y ?? 0.3) * H - h / 2), w, h };
  }
  if (b.mode === "pip") {
    const w = 2 * Math.round((W * clamp(b.w ?? (W > H ? 0.3 : 0.46), 0.05, 0.92)) / 2), h = 2 * Math.round((w * src.h) / src.w / 2);
    return { x: Math.round(clamp((b.x ?? 0.74) * W - w / 2, W * 0.04, W * 0.96 - w)), y: Math.round(clamp((b.y ?? 0.22) * H - h / 2, H * 0.04, H * 0.96 - h)), w, h };
  }
  return { x: 0, y: 0, w: W, h: H };
}
// In split mode the speaker moves to the lower half: which canvas row ends up in its middle.
export const splitSpeakerY = (focusY, H) => clamp(focusY * H, H / 4, (H * 3) / 4);

/* ---------- photo and video overlays ---------- */
export const FRAMES = ["none", "rounded", "polaroid", "border", "circle"];
export const ANIMS = ["none", "fade", "pop", "slideup", "slidedown", "slideleft", "slideright"];
export const ANIM_IN = 0.32, ANIM_OUT = 0.2;
// Border sizes in pixels: left/right/top, then the thicker bottom of a polaroid.
export const framePad = (b, R) => (b.frame === "polaroid" ? { a: Math.round(R.w * 0.045), b: Math.round(R.w * 0.17) } : b.frame === "border" ? { a: Math.round(R.w * 0.025), b: Math.round(R.w * 0.025) } : { a: 0, b: 0 });
export const frameRadius = (b, R) => (b.frame === "circle" ? R.w / 2 : b.frame === "rounded" ? R.w * 0.07 : 0);
// Where an overlay is at a moment: size factor, opacity, and offset in pixels.
export function overlayAt(b, t, W, H) {
  const an = b.anim || "pop", p = clamp((t - b.start) / ANIM_IN, 0, 1), q = clamp((b.end - t) / ANIM_OUT, 0, 1), k = p - 1, e = 1 + k * k * k;
  if (an === "none") return { s: 1, o: 1, dx: 0, dy: 0 };
  const go = { slideup: [0, 1], slidedown: [0, -1], slideleft: [1, 0], slideright: [-1, 0] }[an];
  return { s: an === "pop" ? 0.6 + 0.4 * (1 + 2.7 * k * k * k + 1.7 * k * k) : 1, o: Math.min(go ? 1 : p, q), dx: go ? go[0] * (1 - e) * W : 0, dy: go ? go[1] * (1 - e) * H : 0 };
}

/* ---------- effects: a treatment of the picture for a stretch of time ---------- */
const mix3 = (m, a) => m.map((v, i) => +((i % 4 === 0 ? 1 : 0) * (1 - a) + v * a).toFixed(4));
export const EFFECTS = {
  zoom: { name: "Digital zoom", note: "Fast push into the face, then a hard snap back", dur: 1.2 },
  push: { name: "Slow push", note: "Drifts closer over the whole stretch", dur: 3 },
  shake: { name: "Camera shake", note: "For an impact; fades out by itself", dur: 0.5 },
  flash: { name: "White flash", note: "Camera flash that fades", dur: 0.35 },
  glitch: { name: "Colour split", note: "Red and blue pull apart", dur: 0.4 },
  blur: { name: "Blur", note: "Soft picture behind text", dur: 2 },
  vignette: { name: "Vignette", note: "Darker corners", dur: 4 },
  letterbox: { name: "Cinema bars", note: "Black bars, top and bottom", dur: 3 },
  grain: { name: "Film grain", note: "Moving grain", dur: 4 },
  dim: { name: "Dim", note: "Darkens the picture behind text", dur: 2.5, m: [0.45, 0, 0, 0, 0.45, 0, 0, 0, 0.45] },
  mono: { name: "Black and white", note: "", dur: 3, m: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722] },
  warm: { name: "Warm grade", note: "", dur: 4, m: [1.1, 0.03, 0, 0.01, 1, 0, 0, 0, 0.84] },
  cool: { name: "Cool teal grade", note: "", dur: 4, m: [0.86, 0, 0, 0, 0.98, 0.03, 0, 0.05, 1.08] },
  butter: { name: "Soft sepia", note: "", dur: 4, m: [0.8, 0.24, 0.04, 0.12, 0.84, 0.04, 0.1, 0.18, 0.58] },
};
export const effectMatrix = (e) => (EFFECTS[e.type]?.m ? mix3(EFFECTS[e.type].m, e.amount ?? 1) : null);
// Movement of the whole picture: size factor around a focus point, and a shift in pixels.
export function effectMotion(e, t, W) {
  if (t < e.start || t >= e.end) return { z: 1, dx: 0, dy: 0 };
  const a = e.amount ?? 1, u = t - e.start, p = u / (e.end - e.start);
  if (e.type === "zoom") { const k = clamp(u / 0.22, 0, 1) - 1; return { z: 1 + 0.45 * a * (1 + k * k * k), dx: 0, dy: 0 }; }
  if (e.type === "push") return { z: 1 + 0.18 * a * p, dx: 0, dy: 0 };
  if (e.type === "shake") { const A = W * 0.016 * a * (1 - p); return { z: 1 + 0.05 * a, dx: A * Math.sin(82 * u), dy: A * Math.sin(67 * u + 1) }; }
  return { z: 1, dx: 0, dy: 0 };
}
export const isMotion = (e) => ["zoom", "push", "shake"].includes(e.type);
