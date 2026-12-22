// Every edit is one of these operations. Pure functions on the project data: no files, no rendering.
import { CAPTION_EXTRAS, layoutClips, anchorToTime, timeToAnchor, matchWord, clamp, FRAMES, ANIMS, EFFECTS } from "./resolve.mjs";
import { STYLES } from "./styles.mjs";
import { brandParams } from "./clients.mjs";
import { checkCaptionExtras } from "./looks.mjs";

const need = (v, msg) => { if (v === undefined || v === null || v === "") throw new Error(msg); return v; };
const num = (v, name) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`${name} must be a number`); return n; };
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const uid = (list, p) => { let n = 1; const ids = new Set(list.map((x) => x.id)); while (ids.has(p + n)) n++; return p + n; };
const get = (list, id, kind) => list.find((x) => x.id === id) || (() => { throw new Error(`No ${kind} "${id}". Existing: ${list.map((x) => x.id).join(", ") || "none"}`); })();
const secs = (n) => `${(+n).toFixed(2)}s`;
const total = (p) => { const c = layoutClips(p); return c.length ? c[c.length - 1].end : 0; };
const mainSrc = (p, src) => { if (src) { if (!p.sources[src]) throw new Error(`No source "${src}"`); return src; } const u = new Set(p.clips.map((c) => c.src)); return u.size === 1 ? [...u][0] : need(p.clips[0]?.src ?? Object.keys(p.sources)[0], "No footage yet"); };

// Where does something go? word (transcript index), srcT (source seconds) or at (timeline seconds).
function anchorFrom(p, a, ctx) {
  if (a.word != null) {
    const src = mainSrc(p, a.src);
    const w = ctx.transcripts[src]?.[a.word];
    if (!w) throw new Error(`Word ${a.word} does not exist in ${src}`);
    return { src, t: r4(w.s) };
  }
  if (a.srcT != null) return { src: mainSrc(p, a.src), t: num(a.srcT, "srcT") };
  if (a.at != null) { const t = num(a.at, "at"); if (t < 0 || t > total(p)) throw new Error(`at=${t} is outside the edit (0 to ${total(p).toFixed(2)}s)`); return timeToAnchor(layoutClips(p), t); }
  throw new Error("Say where: word, srcT or at");
}
// End of an item given as untilWord, else dur.
function durFrom(p, a, anchor, ctx, dflt) {
  if (a.untilWord != null) {
    const w = ctx.transcripts[mainSrc(p, a.src)]?.[a.untilWord];
    if (!w) throw new Error(`Word ${a.untilWord} does not exist`);
    const c = layoutClips(p);
    const t0 = anchorToTime(c, anchor).t, t1 = anchorToTime(c, { src: mainSrc(p, a.src), t: w.e - 0.001 }).t;
    if (t1 <= t0) throw new Error("untilWord is before the start");
    return r4(t1 - t0);
  }
  const d = num(a.dur ?? dflt, "dur");
  if (d <= 0) throw new Error("dur must be above 0");
  return d;
}

// Remove source ranges from every clip of a source, splitting clips where needed.
function removeRanges(p, src, ranges, minKeep = 0.08) {
  const touched = []; let removed = 0;
  const out = [];
  for (const c of p.clips) {
    if (c.src !== src) { out.push(c); continue; }
    let parts = [[c.in, c.out]];
    for (const [a, b] of ranges) parts = parts.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.min(a, y)], [Math.max(b, x), y]].filter(([m, n]) => n - m > 1e-4)));
    parts = parts.filter(([a, b]) => b - a >= minKeep);
    removed += (c.out - c.in) - parts.reduce((s, [a, b]) => s + b - a, 0);
    parts.forEach(([a, b], i) => {
      const n = { ...structuredClone(c), in: r4(a), out: r4(b) };
      if (i) { n.id = uid([...out, ...p.clips], "c"); delete n.transition; touched.push(n.id); }
      else if (a !== c.in || b !== c.out) touched.push(n.id);
      out.push(n);
    });
  }
  if (!out.length) throw new Error("That would remove the whole edit");
  p.clips = out;
  return { touched, removed };
}

export const ASPECTS = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080], "4:5": [1080, 1350] };
const TRANSITIONS = ["dissolve", "fadeblack", "flash", "slideleft", "slideright", "slideup", "zoomin", "blur"];
const FILLERS = ["um", "uh", "uhm", "umm", "erm", "hmm", "mm", "mhm"];

export const OPS = {
  "source.add": { help: "{source} register analysed footage", run(p, a) {
    const s = need(a.source, "source"); p.sources[s.id] = s;
    if (a.append !== false && s.kind === "video") p.clips.push({ id: uid(p.clips, "c"), src: s.id, in: 0, out: r4(s.duration), speed: 1 });
    return { label: `Added footage ${s.name}`, touched: [s.id] };
  } },
  "clip.append": { help: "{src,in,out,index?} put a source range on the main track", run(p, a) {
    const src = mainSrc(p, a.src), S = p.sources[src];
    const c = { id: uid(p.clips, "c"), src, in: r4(clamp(num(a.in ?? 0, "in"), 0, S.duration)), out: r4(clamp(num(a.out ?? S.duration, "out"), 0, S.duration)), speed: 1 };
    if (c.out <= c.in) throw new Error("out must be after in");
    p.clips.splice(a.index ?? p.clips.length, 0, c);
    return { label: `Placed ${S.name} ${secs(c.in)}–${secs(c.out)}`, touched: [c.id] };
  } },
  "clip.trim": { help: "{id,in?,out?} or {id,start?:+s,end?:-s} change a clip's edges (source seconds)", run(p, a) {
    const c = get(p.clips, a.id, "clip"), S = p.sources[c.src], was = c.out - c.in;
    const i = a.in != null ? num(a.in, "in") : c.in + num(a.start ?? 0, "start"), o = a.out != null ? num(a.out, "out") : c.out + num(a.end ?? 0, "end");
    if (clamp(o, 0, S.duration) - clamp(i, 0, S.duration) < 0.05) throw new Error("That leaves less than 0.05s of the clip; delete it instead");
    c.in = r4(clamp(i, 0, S.duration)); c.out = r4(clamp(o, 0, S.duration));
    return { label: `Trimmed ${c.id} from ${secs(was)} to ${secs(c.out - c.in)}`, touched: [c.id] };
  } },
  "clip.split": { help: "{at} or {word} split the clip there", run(p, a, ctx) {
    const an = anchorFrom(p, a, ctx), L = layoutClips(p);
    const c = L.find((x) => x.src === an.src && an.t > x.in + 0.03 && an.t < x.out - 0.03);
    if (!c) throw new Error("That point is at a clip edge or not in the edit");
    const o = p.clips[c.index], n = structuredClone(o);
    n.id = uid(p.clips, "c"); n.in = o.out = r4(an.t); delete n.transition;
    p.clips.splice(c.index + 1, 0, n);
    return { label: `Split ${o.id} at ${secs(c.start + (an.t - c.in) / c.speed)}`, touched: [o.id, n.id] };
  } },
  "clip.delete": { help: "{id|ids} remove clips, closing the gap", run(p, a) {
    const ids = a.ids || [need(a.id, "id")]; ids.forEach((i) => get(p.clips, i, "clip"));
    if (ids.length >= p.clips.length) throw new Error("That would remove the whole edit");
    p.clips = p.clips.filter((c) => !ids.includes(c.id));
    return { label: `Deleted ${ids.join(", ")}`, touched: [] };
  } },
  "clip.move": { help: "{id, before|after|index} reorder", run(p, a) {
    const c = get(p.clips, a.id, "clip"); const rest = p.clips.filter((x) => x !== c);
    const ref = a.before || a.after;
    if (ref === c.id) throw new Error("A clip cannot move next to itself");
    if (ref) get(rest, ref, "clip");
    const i = ref ? rest.findIndex((x) => x.id === ref) + (a.after ? 1 : 0) : clamp(num(a.index, "index"), 0, rest.length);
    rest.splice(i, 0, c); p.clips = rest;
    return { label: `Moved ${c.id} ${ref ? (a.before ? "before " : "after ") + ref : `to position ${i + 1}`}`, touched: [c.id] };
  } },
  "clip.speed": { help: "{id|ids|all, speed} 0.25 to 4, pitch kept", run(p, a) {
    const s = num(a.speed, "speed"); if (s < 0.25 || s > 4) throw new Error("speed must be 0.25 to 4");
    const ids = a.all ? p.clips.map((c) => c.id) : a.ids || [need(a.id, "id")];
    ids.forEach((i) => (get(p.clips, i, "clip").speed = s));
    return { label: `Speed ${s}x on ${a.all ? "every clip" : ids.join(", ")}`, touched: ids };
  } },
  "clip.zoom": { help: "{id|ids|all, from, to?, x?, y?} static punch-in (from) or slow push (from,to); x,y focus 0..1", run(p, a) {
    const ids = a.all ? p.clips.map((c) => c.id) : a.ids || [need(a.id, "id")];
    const f = num(a.from ?? 1, "from"), t = num(a.to ?? f, "to");
    if (Math.min(f, t) < 1 || Math.max(f, t) > 4) throw new Error("zoom must be 1 to 4");
    for (const i of ids) { const c = get(p.clips, i, "clip"); c.zoom = { from: f, to: t, ...(a.x != null && { x: clamp(num(a.x, "x"), 0, 1) }), ...(a.y != null && { y: clamp(num(a.y, "y"), 0, 1) }) }; }
    return { label: `${f === t ? `Zoom ${f}x` : `Push ${f}x to ${t}x`} on ${a.all ? "every clip" : ids.join(", ")}`, touched: ids };
  } },
  "clip.transition": { help: `{id, type, dur?} into this clip: ${TRANSITIONS.join(", ")}, none`, run(p, a) {
    const c = get(p.clips, a.id, "clip");
    if (a.type === "none") { delete c.transition; return { label: `Removed the transition into ${c.id}`, touched: [c.id] }; }
    if (!TRANSITIONS.includes(a.type)) throw new Error(`type must be one of ${TRANSITIONS.join(", ")}, none`);
    if (p.clips[0] === c && !["fadeblack", "flash"].includes(a.type)) throw new Error("The first clip can only use fadeblack or flash");
    const len = (c.out - c.in) / (c.speed || 1);
    c.transition = { type: a.type, dur: clamp(num(a.dur ?? 0.3, "dur"), 0.07, Math.min(2, len * 0.9)) };
    return { label: `${a.type} into ${c.id} (${secs(c.transition.dur)})`, touched: [c.id] };
  } },
  "clip.gain": { help: "{id, db} voice level of one clip; {id, mute:true}", run(p, a) {
    const c = get(p.clips, a.id, "clip"); if (a.mute != null) c.mute = !!a.mute; if (a.db != null) c.gain = clamp(num(a.db, "db"), -40, 20);
    return { label: c.mute ? `Muted ${c.id}` : `${c.id} level ${c.gain ?? 0} dB`, touched: [c.id] };
  } },
  "cut.range": { help: "{srcFrom, srcTo, src?} remove a stretch of source time", run(p, a) {
    const f = num(a.srcFrom, "srcFrom"), t = num(a.srcTo, "srcTo"); if (t <= f) throw new Error("srcTo must be after srcFrom");
    const r = removeRanges(p, mainSrc(p, a.src), [[f, t]]);
    return { label: `Cut ${secs(r.removed)}`, touched: r.touched };
  } },
  "cut.words": { help: "{from, to, src?} remove words by transcript index, inclusive", run(p, a, ctx) {
    const src = mainSrc(p, a.src), W = ctx.transcripts[src], A = W?.[a.from], B = W?.[a.to ?? a.from];
    if (!A || !B || B.i < A.i) throw new Error("Bad word range");
    const prev = W[A.i - 1], next = W[B.i + 1];
    // Cut in the middle of the gaps around the words, so neighbours keep their edges.
    const f = prev ? Math.max(prev.e, A.s - 0.06) : A.s, t = next ? Math.max(B.e, next.s - 0.06) : p.sources[src].duration;
    const r = removeRanges(p, src, [[f, t]]);
    return { label: `Cut “${W.slice(A.i, B.i + 1).map((w) => w.w).join(" ").slice(0, 60)}”`, touched: r.touched, note: `${secs(r.removed)} removed` };
  } },
  "cut.keep": { help: "{ranges:[[fromWord,toWord],...], src?, pad?} rebuild the edit from these word ranges, in this order", run(p, a, ctx) {
    const src = mainSrc(p, a.src), W = ctx.transcripts[src], S = p.sources[src], pad = num(a.pad ?? 0.08, "pad");
    const others = p.clips.filter((c) => c.src !== src);
    const made = need(a.ranges, "ranges").map(([x, y], k) => {
      const A = W[x], B = W[y ?? x]; if (!A || !B || B.i < A.i) throw new Error(`Bad range ${k + 1}: ${x}-${y}`);
      const lo = W[x - 1]?.e ?? 0, hi = W[B.i + 1]?.s ?? S.duration;
      return { id: `c${k + 1}`, src, in: r4(Math.max(lo, A.s - pad)), out: r4(Math.min(hi, B.e + pad + 0.04)), speed: 1 };
    });
    others.forEach((o, i) => (o.id = `c${made.length + i + 1}`));
    p.clips = [...made, ...others];
    return { label: `Built the sequence from ${made.length} selected moments`, touched: made.map((c) => c.id) };
  } },
  "cut.silence": { help: "{minGap?=0.35, pad?=0.09, src?} remove real pauses; never cuts inside a word", run(p, a, ctx) {
    const minGap = num(a.minGap ?? 0.35, "minGap"), pad = num(a.pad ?? 0.09, "pad"); let removed = 0, n = 0; const touched = [];
    for (const src of a.src ? [a.src] : [...new Set(p.clips.map((c) => c.src))]) {
      const an = ctx.analysis(src); if (!an) continue;
      const W = ctx.transcripts[src] || [], D = p.sources[src].duration, cuts = [];
      const gaps = W.length ? [[0, W[0].s], ...W.slice(1).map((w, i) => [W[i].e, w.s]), [W[W.length - 1].e, D]] : [[0, D]];
      for (const [gs, ge] of gaps) for (const [ss, se] of an.silences) {
        const s = Math.max(gs, ss), e = Math.min(ge, se); if (e - s < minGap) continue;
        const x = s <= 0.001 ? 0 : s + pad, y = e >= D - 0.001 ? D : e - pad;
        if (y - x > 0.05) cuts.push([x, y]);
      }
      if (!cuts.length) continue;
      const r = removeRanges(p, src, cuts); removed += r.removed; n += cuts.length; touched.push(...r.touched);
    }
    // Breaths and room tone left between two cuts are not worth a clip of their own.
    const speech = (c) => (ctx.transcripts[c.src] || []).some((w) => (w.s + w.e) / 2 >= c.in && (w.s + w.e) / 2 < c.out);
    const bits = p.clips.filter((c) => (ctx.transcripts[c.src] || []).length && c.out - c.in < 0.5 && !speech(c)); if (bits.length < p.clips.length) { removed += bits.reduce((s, c) => s + c.out - c.in, 0); p.clips = p.clips.filter((c) => !bits.includes(c)); }
    if (!touched.length) throw new Error(`No pauses longer than ${minGap}s are left in the edit`);
    return { label: `Removed ${n} pauses (${secs(removed)})`, touched: touched.filter((i) => p.clips.some((c) => c.id === i)) };
  } },
  "cut.fillers": { help: "{words?} remove um, uh and similar", run(p, a, ctx) {
    const list = (a.words || FILLERS).map(matchWord); const touched = []; let n = 0;
    for (const src of new Set(p.clips.map((c) => c.src))) {
      const W = ctx.transcripts[src] || [];
      const cuts = W.filter((w) => list.includes(matchWord(w.w))).map((w) => [Math.max(W[w.i - 1]?.e ?? 0, w.s - 0.03), Math.min(W[w.i + 1]?.s ?? Infinity, w.e + 0.03)]);
      if (cuts.length) { touched.push(...removeRanges(p, src, cuts).touched); n += cuts.length; }
    }
    if (!n) throw new Error("No filler words found");
    return { label: `Removed ${n} filler words`, touched };
  } },
  "pace.punch": { help: "{levels?=[1,1.14], y?} alternate framing on every cut so jump cuts read as intended", run(p, a) {
    const lv = a.levels || [1, 1.14]; if (lv.some((z) => !(z >= 1 && z <= 4))) throw new Error("levels must be 1 to 4");
    p.clips.forEach((c, i) => { const z = lv[i % lv.length]; c.zoom = { ...c.zoom, from: z, to: z, ...(a.y != null && { y: a.y }) }; });
    return { label: `Alternating framing ${lv.join(" / ")}`, touched: p.clips.map((c) => c.id) };
  } },
  "broll.add": { help: "{src, word|at|srcT, dur|untilWord, in?, mode?=full|split|pip|overlay, fade?, zoom?} cover the speaker; overlay floats a photo or clip: {x,y,w: 0..1, rotate, frame: none|rounded|polaroid|border|circle, anim: none|fade|pop|slideup|slidedown|slideleft|slideright, opacity}", run(p, a, ctx) {
    const S = p.sources[need(a.src, "src")]; if (!S) throw new Error(`Import "${a.src}" first (video-editor import <file>)`);
    const { src: brollSrc, ...where } = a; where.src = a.on;
    const anchor = anchorFrom(p, where, ctx), dur = durFrom(p, where, anchor, ctx, 2.5), mode = a.mode || "full";
    checkLook({ ...a, mode });
    const inn = num(a.in ?? 0, "in");
    if (S.kind === "video" && inn + dur > S.duration + 0.05) throw new Error(`${S.name} has ${secs(S.duration - inn)} left after in=${inn}; asked for ${secs(dur)}`);
    const b = { id: uid(p.broll, "b"), src: brollSrc, anchor, in: inn, dur, mode, fade: num(a.fade ?? 0, "fade"), zoom: { from: a.zoom?.from ?? 1, to: a.zoom?.to ?? (S.kind === "image" ? 1.08 : 1) }, ...(a.x != null && { x: a.x }), ...(a.y != null && { y: a.y }), ...(mode === "overlay" && { x: a.x ?? 0.5, y: a.y ?? 0.3, w: a.w ?? (S.h > S.w ? 0.42 : 0.62), rotate: a.rotate ?? 0, frame: a.frame ?? (S.alpha ? "none" : "rounded"), anim: a.anim ?? "pop", opacity: a.opacity ?? 1 }) };
    p.broll.push(b);
    return { label: `${mode === "overlay" ? "Overlay" : "B-roll"} ${S.name} for ${secs(dur)}`, touched: [b.id], note: a.why };
  } },
  "broll.update": { help: "{id, dur?, in?, mode?, fade?, x?, y?, w?, rotate?, frame?, anim?, opacity?, word|at|srcT?}", run(p, a, ctx) {
    const b = get(p.broll, a.id, "b-roll"), S = p.sources[a.src || b.src], n = { ...b, ...a }; checkLook(n);
    if (S?.kind === "video" && num(n.in ?? 0, "in") + num(n.dur, "dur") > S.duration + 0.05) throw new Error(`${S.name} is only ${secs(S.duration)} long`);
    return update(p, p.broll, a, ctx, "b-roll", ["dur", "in", "mode", "fade", "zoom", "x", "y", "src", "w", "rotate", "frame", "anim", "opacity"]);
  } },
  "broll.remove": { help: "{id}", run: (p, a) => remove(p.broll, a.id, "b-roll") },
  "effect.add": { help: `{type, word|at|srcT, dur?|untilWord, amount?=1 (0..2)} or {type, whole:true} types: ${Object.keys(EFFECTS).join(", ")}`, run(p, a, ctx) {
    const E = EFFECTS[a.type]; if (!E) throw new Error(`type must be one of ${Object.keys(EFFECTS).join(", ")}`);
    const anchor = a.whole ? { abs: 0 } : anchorFrom(p, a, ctx), list = (p.effects ??= []), e = { id: uid(list, "e"), type: a.type, anchor, dur: a.whole ? 3600 : durFrom(p, a, anchor, ctx, E.dur), amount: clamp(num(a.amount ?? 1, "amount"), 0, 2) };
    list.push(e); return { label: `Effect: ${E.name}`, touched: [e.id] };
  } },
  "effect.update": { help: "{id, amount?, dur?, type?, word|at|srcT?}", run(p, a, ctx) { if (a.type && !EFFECTS[a.type]) throw new Error("Unknown effect"); if (a.amount != null) a = { ...a, amount: clamp(num(a.amount, "amount"), 0, 2) }; return update(p, (p.effects ??= []), a, ctx, "effect", ["type", "amount", "dur"]); } },
  "effect.remove": { help: "{id}", run: (p, a) => remove((p.effects ??= []), a.id, "effect") },
  "style.apply": { help: "{code, word|at?, text?, text2?, src?} a Brand Nat style by its code, such as H10; see: video-editor library styles", run(p, a, ctx) {
    const code = String(need(a.code, "code")).toUpperCase(), st = STYLES[code]; if (!st) throw new Error(`${code} needs Claude to build it by hand. Ready to apply: ${Object.keys(STYLES).join(", ")}`);
    if (st.media && !a.src) throw new Error(`${code} needs a photo or clip: add src`);
    const S0 = p.sources[a.src]; if (st.media && !S0) throw new Error(`Import "${a.src}" first`);
    const tl = (list) => (list || []).map((x) => ({ ...x, start: anchorToTime(layoutClips(p), x.anchor)?.t })).filter((x) => x.start != null);
    const T = total(p), at = a.word != null || a.at != null || a.srcT != null ? anchorToTime(layoutClips(p), anchorFrom(p, { ...a, src: a.on }, ctx)).t : 0, touched = [];
    // A new opening title or colour look takes the place of the old one instead of piling on top.
    if (code[0] === "H") p.graphics = p.graphics.filter((g) => !(["title", "hook-title"].includes(g.template) && g.params?.look !== "banner" && (anchorToTime(layoutClips(p), g.anchor)?.t ?? 9) < at + 1 && (anchorToTime(layoutClips(p), g.anchor)?.t ?? 9) > at - 3));
    if (code[0] === "G") p.effects = (p.effects || []).filter((e) => e.dur < 3600);
    const L = layoutClips(p), said = L.flatMap((c) => (ctx.transcripts[c.src] || []).filter((w) => (w.s + w.e) / 2 >= c.in && (w.s + w.e) / 2 < c.out).map((w) => ({ w: w.w, i: w.i, src: c.src, t: c.start + (w.s - c.in) / c.speed, e: c.start + (w.e - c.in) / c.speed })));
    for (const op of st.ops({ p, at, T, a, said, left: Math.max(0.3, T - at), clips: L, fit: (d) => Math.max(0.2, Math.min(d, T - at, S0?.kind === "video" ? S0.duration : Infinity)), items: { graphics: tl(p.graphics), broll: tl(p.broll), effects: tl(p.effects), sfx: tl(p.audio.sfx) }, sound: (k) => ctx.sound?.(k), music: () => ctx.music?.() })) if (op) touched.push(...(OPS[op.op].run(p, op, ctx).touched || []));
    return { label: `${code} ${st.name}`, touched };
  } },
  "client.set": { help: "{client} which client folder this edit belongs to; null for none", run(p, a, ctx) {
    if (!a.client) { p.client = null; p.brand = null; return { label: "No client", touched: [] }; }
    const c = ctx.client?.(a.client); if (!c) throw new Error(`No client "${a.client}"`); p.client = c.id; p.brand = { accent: c.accent, handle: c.handle }; return { label: `Client: ${c.name}`, touched: [] };
  } },
  "brand.apply": { help: "{client, logo?: source id} give the edit this client's captions, voice, colours, music and logo; use: video-editor brand <client>", run(p, a, ctx) {
    OPS["client.set"].run(p, { client: need(a.client, "client") }, ctx); const c = ctx.client(p.client), touched = [], missing = [];
    const cap = c.captionStyle || ctx.captionStyles?.[c.captions]; if (cap) { const { mine, ...style } = cap; p.captions.style = { ...style }; p.captions.enabled = true; touched.push("captions"); } else if (c.captions) missing.push(`caption style ${c.captions}`);
    if (c.voiceChain) p.audio.voice = { preset: c.voice, chain: c.voiceChain }; else if (c.voice && ctx.voicePresets?.[c.voice]) OPS["voice.set"].run(p, { preset: c.voice }, ctx); else if (c.voice) missing.push(`voice look ${c.voice}`); if (c.voice) touched.push("voice");
    if (c.color) p.color = { ...c.color };
    if (c.grade) { p.effects = (p.effects || []).filter((e) => e.dur < 3600); touched.push(...OPS["effect.add"].run(p, { type: c.grade, whole: true, amount: c.gradeAmount }, ctx).touched); }
    if (c.music && !p.audio.music.length) try { touched.push(...OPS["music.add"].run(p, { file: c.music, gain: c.musicGain }, ctx).touched); } catch { missing.push("the music file"); }
    for (const g of p.graphics) { const b = brandParams(p.brand, ctx.templates?.[g.template]); if (Object.keys(b).length) { g.params = { ...g.params, ...b }; touched.push(g.id); } }
    if (a.logo) { const S = p.sources[a.logo]; if (!S || S.kind !== "image") throw new Error("The logo must be an imported picture"); p.broll = p.broll.filter((b) => !b.logo); const id = uid(p.broll, "b"); p.broll.push({ id, src: a.logo, anchor: { abs: 0 }, in: 0, dur: 3600, mode: "overlay", logo: true, fade: 0, zoom: { from: 1, to: 1 }, x: { left: 0.15, middle: 0.5, right: 0.85 }[c.logoAt || "right"], y: 0.165, w: p.canvas.w > p.canvas.h ? 0.09 : 0.17, rotate: 0, frame: "none", anim: "none", opacity: 1 }); touched.push(id); }
    return { label: `${c.name}'s brand`, touched, note: missing.length ? `could not find ${missing.join(", ")}` : undefined };
  } },
  "graphic.add": { help: "{template, params, word|at|srcT, dur|untilWord, hideCaptions?, dx?, dy?, scale?} animated HyperFrames overlay", run(p, a, ctx) {
    const tpl = ctx.templates?.[a.template]; if (ctx.templates && !tpl) throw new Error(`No template "${a.template}". Have: ${Object.keys(ctx.templates).join(", ")}`);
    const anchor = anchorFrom(p, a, ctx);
    const g = { id: uid(p.graphics, "g"), template: need(a.template, "template"), params: { ...brandParams(p.brand, tpl), ...a.params }, anchor, dur: durFrom(p, a, anchor, ctx, tpl?.dur ?? 3), hideCaptions: a.hideCaptions ?? tpl?.hideCaptions ?? false, ...placeOf(a) };
    p.graphics.push(g);
    return { label: `${g.template}: ${Object.values(g.params).filter((v) => typeof v === "string" && !v.startsWith("#"))[0] || ""}`.trim(), touched: [g.id] };
  } },
  "graphic.update": { help: "{id, params?, dur?, word|at|srcT?, dx?, dy?: move by a part of the frame (-1..1), scale?: 0.1 to 6}", run(p, a, ctx) {
    const g = get(p.graphics, a.id, "graphic"); if (a.params) a = { ...a, params: { ...g.params, ...a.params } };
    const at = placeOf(a), r = update(p, p.graphics, { ...a, ...at }, ctx, "graphic", ["params", "dur", "template", "hideCaptions", "dx", "dy", "scale"]);
    if (Object.keys(at).length === Object.keys(a).filter((k) => !["op", "id"].includes(k)).length) r.label = `${"scale" in at ? "Resized" : "Moved"} ${g.template} on the picture`; return r;
  } },
  "graphic.remove": { help: "{id}", run: (p, a) => remove(p.graphics, a.id, "graphic") },
  "caption.on": { help: "{preset?} turn captions on", run(p, a, ctx) {
    if (a.preset) { const s = ctx.captionStyles?.[a.preset]; if (!s) throw new Error(`No caption preset "${a.preset}". Have: ${Object.keys(ctx.captionStyles || {}).join(", ")}`); const { mine, ...look } = s, { x, y } = p.captions.style || {}; p.captions.style = x == null ? look : { ...look, x, y }; } // captions someone placed by hand stay there
    p.captions.enabled = true; return { label: `Captions on${a.preset ? ` (${a.preset})` : ""}`, touched: ["captions"] };
  } },
  "caption.off": { help: "{}", run(p) { p.captions.enabled = false; return { label: "Captions off", touched: ["captions"] }; } },
  "caption.style": { help: "{size?, y?, color?, active?, font?, maxWords?, uppercase?, box?:word|line, boxColor?, boxOpacity?, glow?, glowColor?, grow?, spacing?, keyFont?, keyScale?, autoKey?, move?:rise|zoom|fade} x?: 0..1, or {scale:1.2}", run(p, a, ctx) {
    const { op, scale, ...rest } = a, st = p.captions.style;
    for (const k of Object.keys(rest)) if (!(k in st) && !(k in CAPTION_EXTRAS)) throw new Error(`Unknown caption setting "${k}". Have: ${[...new Set([...Object.keys(st), ...Object.keys(CAPTION_EXTRAS)])].join(", ")}`);
    for (const f of [rest.font, rest.keyFont]) if (f && ctx.fonts && !ctx.fonts[f]) throw new Error(`No font "${f}". Have: ${Object.keys(ctx.fonts).join(", ")}`);
    checkCaptionExtras(rest); for (const [k, lo, hi] of [["y", 0, 1], ["size", 8, 600]]) if (rest[k] != null && (num(rest[k], k) < lo || rest[k] > hi)) throw new Error(`${k} must be ${lo} to ${hi}`);
    Object.assign(st, rest); if (scale) st.size = Math.round(st.size * num(scale, "scale"));
    return { label: `Caption style: ${[...Object.entries(rest).map(([k, v]) => `${k} ${v}`), ...(scale ? [`size ${st.size}`] : [])].join(", ")}`, touched: ["captions"] };
  } },
  "caption.fix": { help: "{word, text, src?} correct a caption word (empty text hides it)", run(p, a, ctx) {
    const src = mainSrc(p, a.src), w = ctx.transcripts[src]?.[a.word]; if (!w) throw new Error(`Word ${a.word} does not exist`);
    p.captions.fixes[`${src}:${a.word}`] = String(a.text ?? ""); return { label: `Caption “${w.w}” → “${a.text ?? ""}”`, touched: ["captions"] };
  } },
  "caption.emphasis": { help: "{words:[index,...], src?, off?} colour key words", run(p, a) {
    const src = mainSrc(p, a.src), k = need(a.words, "words").map((i) => `${src}:${i}`);
    p.captions.emphasis = a.off ? p.captions.emphasis.filter((x) => !k.includes(x)) : [...new Set([...p.captions.emphasis, ...k])];
    return { label: `Emphasis on ${k.length} words`, touched: ["captions"] };
  } },
  "caption.hide": { help: "{from,to,src?} hide captions for these words; {clear:true} undoes all", run(p, a) {
    if (a.clear) p.captions.hide = []; else p.captions.hide.push({ src: mainSrc(p, a.src), from: num(a.from, "from"), to: num(a.to, "to") });
    return { label: a.clear ? "Showing all captions" : "Hid captions on some words", touched: ["captions"] };
  } },
  "caption.show": { help: "{words:[index,...], src?} put removed caption words back", run(p, a) {
    const src = mainSrc(p, a.src), k = new Set(need(a.words, "words").map((i) => num(i, "word"))), c = p.captions;
    for (const i of k) if (c.fixes[`${src}:${i}`] === "") delete c.fixes[`${src}:${i}`];
    c.hide = c.hide.flatMap((h) => { if (h.src !== src || ![...k].some((i) => i >= h.from && i <= h.to)) return [h]; const out = []; let s = null; for (let i = h.from; i <= h.to + 1; i++) { const keep = i <= h.to && !k.has(i); if (keep && s === null) s = i; if (!keep && s !== null) { out.push({ ...h, from: s, to: i - 1 }); s = null; } } return out; });
    return { label: `Put back ${k.size} caption word${k.size === 1 ? "" : "s"}`, touched: ["captions"] };
  } },
  "music.add": { help: "{file, gain?=-12 (dB relative to the voice), start?=0, in?=0, duck?=8 (extra dB down under speech), fadeIn?, fadeOut?}", run(p, a, ctx) {
    const m = { id: uid(p.audio.music, "m"), file: ctx.asset ? ctx.asset(need(a.file, "file"), "music") : a.file, gain: num(a.gain ?? -12, "gain"), start: num(a.start ?? 0, "start"), in: num(a.in ?? 0, "in"), duck: num(a.duck ?? 8, "duck"), fadeIn: num(a.fadeIn ?? 0.5, "fadeIn"), fadeOut: num(a.fadeOut ?? 1.5, "fadeOut"), ...(a.dur && { dur: num(a.dur, "dur") }) };
    p.audio.music.push(m); return { label: `Music ${m.file.split(/[\\/]/).pop()} at ${m.gain} dB`, touched: [m.id] };
  } },
  "music.update": { help: "{id, gain?, start?, in?, duck?, fadeIn?, fadeOut?, dur?}", run: (p, a, ctx) => update(p, p.audio.music, a, ctx, "music", ["gain", "start", "in", "duck", "fadeIn", "fadeOut", "dur"]) },
  "music.remove": { help: "{id}", run: (p, a) => remove(p.audio.music, a.id, "music") },
  "sfx.add": { help: "{file, word|at|srcT, gain?=-12, offset?} sound effect; its hit lands on that moment", run(p, a, ctx) {
    const f = ctx.asset ? ctx.asset(need(a.file, "file"), "sfx") : a.file;
    const s = { id: uid(p.audio.sfx, "s"), file: f, anchor: anchorFrom(p, a, ctx), gain: num(a.gain ?? -12, "gain"), offset: num(a.offset ?? 0, "offset") };
    p.audio.sfx.push(s); return { label: `Sound ${f.split(/[\\/]/).pop().replace(/\.\w+$/, "")}`, touched: [s.id] };
  } },
  "sfx.update": { help: "{id, gain?, offset?, file?, word|at|srcT?}", run(p, a, ctx) { if (a.file && ctx.asset) a = { ...a, file: ctx.asset(a.file, "sfx") }; return update(p, p.audio.sfx, a, ctx, "sfx", ["gain", "offset", "file"]); } },
  "sfx.remove": { help: "{id}", run: (p, a) => remove(p.audio.sfx, a.id, "sfx") },
  "voice.set": { help: "{preset} dialogue clean-up: off, natural, broadcast, noisy-room", run(p, a, ctx) {
    if (ctx.voicePresets && !ctx.voicePresets[a.preset]) throw new Error(`No voice preset "${a.preset}". Have: ${Object.keys(ctx.voicePresets).join(", ")}`);
    p.audio.voice.preset = need(a.preset, "preset"); const v = ctx.voicePresets?.[a.preset]; if (v?.mine) p.audio.voice.chain = v.chain; else delete p.audio.voice.chain; return { label: `Voice: ${a.preset}`, touched: ["voice"] };
  } },
  "loudness.set": { help: "{lufs?, tp?}", run(p, a) {
    if (a.lufs != null) p.audio.target.lufs = clamp(num(a.lufs, "lufs"), -30, -9); if (a.tp != null) p.audio.target.tp = clamp(num(a.tp, "tp"), -9, -0.5);
    return { label: `Loudness ${p.audio.target.lufs} LUFS, peak ${p.audio.target.tp} dBTP`, touched: ["voice"] };
  } },
  "color.set": { help: "{brightness?(-1..1), contrast?, saturation?, temperature?(K)}", run(p, a) {
    const lim = { brightness: [-0.5, 0.5], contrast: [0.5, 2], saturation: [0, 3], temperature: [2500, 12000] }, did = [];
    for (const k in lim) if (a[k] != null) { p.color[k] = clamp(num(a[k], k), ...lim[k]); did.push(`${k} ${p.color[k]}`); }
    if (!did.length) throw new Error("Nothing to set"); return { label: `Colour: ${did.join(", ")}`, touched: p.clips.map((c) => c.id) };
  } },
  "canvas.set": { help: `{aspect: ${Object.keys(ASPECTS).join("|")}} or {w,h}; {fps}`, run(p, a) {
    if (a.aspect) { if (!ASPECTS[a.aspect]) throw new Error("Unknown aspect"); [p.canvas.w, p.canvas.h] = ASPECTS[a.aspect]; }
    if (a.w && a.h) { p.canvas.w = 2 * Math.round(a.w / 2); p.canvas.h = 2 * Math.round(a.h / 2); }
    if (a.fps) p.canvas.fps = clamp(Math.round(num(a.fps, "fps")), 10, 60);
    return { label: `Canvas ${p.canvas.w}×${p.canvas.h} at ${p.canvas.fps} fps`, touched: p.clips.map((c) => c.id) };
  } },
};

function checkLook(b) {
  if (!["full", "split", "pip", "overlay"].includes(b.mode)) throw new Error("mode must be full, split, pip or overlay");
  if (b.frame && !FRAMES.includes(b.frame)) throw new Error(`frame must be one of ${FRAMES.join(", ")}`);
  if (b.anim && !ANIMS.includes(b.anim)) throw new Error(`anim must be one of ${ANIMS.join(", ")}`);
  for (const [k, lo, hi] of [["x", -0.5, 1.5], ["y", -0.5, 1.5], ["w", 0.05, 1.5], ["rotate", -180, 180], ["opacity", 0, 1], ["fade", 0, 5]]) if (b[k] != null && !(num(b[k], k) >= lo && b[k] <= hi)) throw new Error(`${k} must be ${lo} to ${hi}`);
}
// Where a text card sits, checked: a wild number would lose it outside the frame.
const placeOf = (a) => Object.fromEntries([["dx", -1.5, 1.5], ["dy", -1.5, 1.5], ["scale", 0.1, 6]].flatMap(([k, lo, hi]) => { if (a[k] == null) return []; if (num(a[k], k) < lo || a[k] > hi) throw new Error(`${k} must be ${lo} to ${hi}`); return [[k, +a[k]]]; }));
const NUMERIC = ["dur", "in", "gain", "offset", "start", "duck", "fadeIn", "fadeOut"];
function update(p, list, a, ctx, kind, keys) {
  for (const k of NUMERIC) if (keys.includes(k) && a[k] !== undefined && a[k] !== null) { num(a[k], k); if (k === "dur" && a.dur < 0.05) throw new Error("That is too short"); if (["in", "start"].includes(k) && a[k] < 0) throw new Error(`${k} cannot be below 0`); }
  const x = get(list, a.id, kind), did = [];
  if (kind !== "music" && (a.word != null || a.at != null || a.srcT != null)) { x.anchor = anchorFrom(p, { ...a, src: a.on }, ctx); did.push("moved"); }
  for (const k of keys) if (a[k] !== undefined && !(kind === "b-roll" && k === "src" && !p.sources[a.src])) { x[k] = a[k]; did.push(k); }
  if (a.untilWord != null) { x.dur = durFrom(p, { ...a, src: a.on }, x.anchor, ctx); did.push("dur"); }
  if (!did.length) throw new Error("Nothing to change");
  return { label: `Updated ${kind} ${x.id} (${did.join(", ")})`, touched: [x.id] };
}
function remove(list, id, kind) { const x = get(list, id, kind); list.splice(list.indexOf(x), 1); return { label: `Removed ${kind} ${id}`, touched: [] }; }

export function applyOp(p, op, ctx) {
  const d = OPS[op?.op]; if (!d) throw new Error(`Unknown operation "${op?.op}". Run: video-editor ops`);
  const before = total(p), res = d.run(p, op, ctx), after = total(p);
  if (Math.abs(after - before) > 0.02 && before) res.note = [res.note, `${before.toFixed(1)}s → ${after.toFixed(1)}s`].filter(Boolean).join(" · ");
  return res;
}
