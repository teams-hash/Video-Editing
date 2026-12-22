// Brand Nat style codes that can be applied with one click. Each is a short list of ordinary operations, so
// everything it makes can be selected and changed afterwards. Codes not listed here are built by Claude on request.
// `near` says honestly where a one-click version is simpler than the style in the guide.
const tidy = (s) => s.replace(/[.,;:!?]+$/, "");
const hook = (said, n = 8) => { const w = []; for (const x of said) { w.push(tidy(x.w)); if (w.length >= n || /[.!?]$/.test(x.w)) break; } return w; };
const two = ({ a, said }) => { if (a.text) return [a.text, a.text2 || ""]; const w = hook(said), k = Math.ceil(w.length / 2); return [w.slice(0, k).join(" ") || "Your hook", w.slice(k).join(" ")]; };
const near = ({ said, at }) => said.find((x) => x.e > at && tidy(x.w).length > 3) || said.find((x) => x.e > at);
const one = (c) => c.a.text || tidy(near(c)?.w || "Word");
const line = (c, n = 7) => { if (c.a.text) return c.a.text; const w = []; for (const x of c.said) if (x.e > c.at) { w.push(x.w); if (w.length >= n || /[.!?]$/.test(x.w)) break; } return w.join(" ") || "Your line"; };
const g = (c, template, params, dur, more = {}) => ({ op: "graphic.add", template, params, at: c.at, dur: Math.min(dur, c.left), ...more });
const fx = (c, type, dur, amount = 1) => ({ op: "effect.add", type, at: c.at, dur: Math.min(dur, c.left), amount });
const whole = (type, amount) => ({ op: "effect.add", type, whole: true, amount });
const snd = (c, kind, gain = -14, at = c.at) => { const file = c.sound(kind); return file && { op: "sfx.add", file, at: Math.min(at, c.T - 0.05), gain }; };
const title = (look, dur, extra = {}) => (c) => { const [line1, line2] = two(c), k = { ...c, at: c.a.at != null || c.a.word != null ? c.at : 0 }; return [g({ ...k, left: c.T - k.at }, "title", { look, line1, line2, ...extra }, dur), snd(k, "whoosh")]; };
const over = (c, look) => ({ op: "broll.add", src: c.a.src, mode: "overlay", at: c.at, dur: c.fit(2.5), ...look });
const SOUND_FOR = { stat: "count", keyword: "hit", title: "whoosh", "hook-title": "whoosh", notification: "notify", "comment-cta": "pop", checklist: "tick", "ring-timer": "count", follow: "click", quote: "type", kinetic: "whoosh", counter: "pop", "lower-third": "whoosh" };
const allSounds = (big) => (c) => {
  const v = [...c.items.graphics.map((x) => ({ t: x.start, k: SOUND_FOR[x.template] || "pop", w: ["keyword", "stat", "title", "hook-title"].includes(x.template) })), ...c.items.broll.map((x) => ({ t: x.start, k: x.mode === "overlay" ? (x.frame === "polaroid" ? "shutter" : "pop") : "whoosh", w: false })), ...c.items.effects.filter((x) => ["zoom", "shake", "flash", "glitch"].includes(x.type)).map((x) => ({ t: x.start, k: { zoom: "whoosh", shake: "hit", flash: "shutter", glitch: "glitch" }[x.type], w: true }))].sort((a, b) => a.t - b.t);
  const have = c.items.sfx.map((s) => s.start), out = [];
  for (const x of v) { if (big && !x.w) continue; if (have.some((t) => Math.abs(t - x.t) < (big ? 1.5 : 0.25))) continue; have.push(x.t); out.push(snd(c, x.k, big ? -13 : -16, x.t)); }
  if (!out.length) throw new Error("There are no visuals without a sound. Add graphics, photos or b-roll first"); return out;
};
const emphasis = (c) => { const w = [], G = []; let k = []; for (const x of c.said) { k.push(x); if (k.length >= 5 || /[.!?,]$/.test(x.w)) { G.push(k); k = []; } } for (const s of G) { const b = [...s].sort((x, y) => tidy(y.w).length - tidy(x.w).length)[0]; if (b && tidy(b.w).length > 4) w.push(b); } const by = {}; w.forEach((x) => (by[x.src] ??= []).push(x.i)); return Object.entries(by).map(([src, words]) => ({ op: "caption.emphasis", src, words })); };

export const STYLES = {
  H2: { name: "Sticker title", fields: ["text", "text2"], near: "without the brand logos", ops: title("sticker", 3) },
  H3: { name: "Warm typewriter caps", fields: ["text", "text2"], near: "without the emoji stickers", ops: title("warm", 3) },
  H4: { name: "Scrapbook stack", fields: ["text", "text2"], ops: title("scrapbook", 3) },
  H5: { name: "Title box", fields: ["text", "text2"], ops: title("box", 3) },
  H8: { name: "Handwritten label title", fields: ["text", "text2"], near: "the title only, not the yellow canvas", ops: title("handwritten", 3) },
  H10: { name: "Two-weight title", fields: ["text", "text2"], ops: title("two-weight", 3) },
  C1: { name: "Phrases, yellow keyword", ops: (c) => [{ op: "caption.on", preset: "phrase-yellow" }, ...emphasis(c)] },
  C2: { name: "One bold word", ops: () => [{ op: "caption.on", preset: "one-word" }] },
  C3: { name: "No captions", ops: () => [{ op: "caption.off" }] },
  C8: { name: "Small caps under the chin", ops: () => [{ op: "caption.on", preset: "small-caps" }] },
  L2: { name: "Split screen", media: true, ops: (c) => [{ op: "broll.add", src: c.a.src, mode: "split", at: c.at, dur: c.fit(3) }] },
  P2: { name: "Demo footage", media: true, ops: (c) => [{ op: "broll.add", src: c.a.src, mode: "full", at: c.at, dur: c.fit(3) }] },
  P3: { name: "Giant count-up number", fields: ["text", "text2"], near: "in front of you, not behind your head", ops: (c) => { const n = c.said.find((x) => x.e > c.at - 0.5 && /\d/.test(x.w)), m = /^(\D*)([\d.,]+)(.*)$/.exec(c.a.text || tidy(n?.w || "100")) || [0, "", "100", ""]; return [g(c, "stat", { value: +m[2].replace(/,/g, "") || 100, prefix: m[1], suffix: m[3], label: c.a.text2 || "" }, 2.5), snd(c, "count")]; } },
  P4: { name: "Social post card", media: true, near: "uses your screenshot of the post", ops: (c) => [over(c, { frame: "rounded", anim: "slideup", w: 0.8, y: 0.27 }), snd(c, "pop")] },
  P6: { name: "Personal archive", media: true, ops: (c) => [{ op: "broll.add", src: c.a.src, mode: "full", at: c.at, dur: c.fit(2.5), fade: 0.15 }] },
  V3: { name: "One chunky word", fields: ["text"], ops: (c) => [g(c, "keyword", { text: one(c), dim: 0, y: 0.24 }, 1.4), snd(c, "pop")] },
  V6: { name: "Big payoff word", fields: ["text"], ops: (c) => [g(c, "keyword", { text: one(c), dim: 0.4 }, 1.6), snd(c, "hit", -12)] },
  V7: { name: "Kinetic text card", fields: ["text"], near: "without inline emoji", ops: (c) => [g(c, "kinetic", { text: line(c, 12) }, 3), snd(c, "whoosh")] },
  V8: { name: "Quote card", fields: ["text", "text2"], ops: (c) => [g(c, "quote", { text: line(c, 10), by: c.a.text2 || "" }, 3), snd(c, "type", -18)] },
  V9: { name: "Real-life clip", media: true, near: "one clip at a time", ops: (c) => [{ op: "broll.add", src: c.a.src, mode: "full", at: c.at, dur: c.fit(2) }] },
  V13: { name: "Ring timer", fields: ["text", "text2"], ops: (c) => [g(c, "ring-timer", { value: parseFloat(c.a.text) || 30, label: c.a.text2 || "seconds" }, 2.4), snd(c, "count")] },
  V15: { name: "Phone notification", fields: ["text", "text2"], ops: (c) => [g(c, "notification", { title: c.a.text || "Reminder", body: c.a.text2 || line(c) }, 2.8), snd(c, "notify")] },
  V17: { name: "Comment card", fields: ["text"], ops: (c) => [g(c, "comment-cta", { keyword: c.a.text || "GUIDE" }, 3), snd(c, "pop")] },
  V18: { name: "Photo polaroid", media: true, ops: (c) => [over(c, { frame: "polaroid", anim: "pop", rotate: -5, w: 0.5, y: 0.3 }), fx(c, "flash", 0.3, 0.8), snd(c, "shutter")] },
  V20: { name: "Numbered counter", fields: ["text", "text2"], ops: (c) => [g(c, "counter", { label: c.a.text || "First thing", series: c.a.text2 || "" }, 3), snd(c, "pop")] },
  V22: { name: "Pinned comment banner", fields: ["text"], ops: (c) => [g({ ...c, at: 0, left: c.T }, "title", { look: "banner", line1: c.a.text || "comment for the guide", y: 0.13 }, 3600)] },
  X5: { name: "Digital zoom", ops: (c) => [fx(c, "zoom", 1.2), fx(c, "vignette", 1.2, 0.7), snd(c, "whoosh")] },
  X7: { name: "Checklist ticks", fields: ["text"], near: "separate the steps with |", ops: (c) => [g(c, "checklist", { items: c.a.text || "First step|Second step|Third step", y: 0.24 }, 4), snd(c, "tick")] },
  M1: { name: "Punch-in cuts", ops: () => [{ op: "pace.punch", levels: [1, 1.12, 1.2] }] },
  M2: { name: "Blur transition", near: "at the cut nearest the playhead", ops: (c) => { const k = c.clips.slice(1).sort((a, b) => Math.abs(a.start - c.at) - Math.abs(b.start - c.at))[0]; if (!k) throw new Error("There is no cut to put a transition on yet"); return [{ op: "clip.transition", id: k.id, type: "blur", dur: 0.3 }, snd(c, "whoosh", -14, k.start)]; } },
  M4: { name: "Calm and still", ops: () => [{ op: "clip.zoom", all: true, from: 1, to: 1.06 }] },
  M5: { name: "Two-framing jump cuts", ops: () => [{ op: "pace.punch", levels: [1, 1.25] }] },
  M6: { name: "Face-centred zoom", ops: () => [{ op: "pace.punch", levels: [1, 1.17] }] },
  S1: { name: "Sound on every visual", ops: allSounds(false) },
  S2: { name: "Light sound effects", ops: allSounds(true) },
  S3: { name: "Music bed", ops: (c) => { const file = c.music(); if (!file) throw new Error("No music in the library yet"); return [{ op: "music.add", file, gain: -16 }]; } },
  G1: { name: "Warm cinematic", near: "without the blurred room", ops: () => [whole("warm", 0.8), whole("vignette", 0.6)] },
  G5: { name: "Soft warm sepia", near: "the colour only", ops: () => [whole("butter", 0.75)] },
  G6: { name: "Cool editorial", near: "the whole picture is graded, you are not lit separately", ops: () => [whole("cool", 1), whole("vignette", 0.9)] },
};
