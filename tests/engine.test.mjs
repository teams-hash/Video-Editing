// Pure logic: fast, no media.
import test from "node:test";
import assert from "node:assert/strict";
import { applyOp } from "../engine/lib/ops.mjs";
import { resolveTimeline, viewRect, anchorToTime, layoutClips, overlayAt } from "../engine/lib/resolve.mjs";
import { STYLES } from "../engine/lib/styles.mjs";
import { newProjectData } from "../engine/lib/store.mjs";
import { opContext, fonts } from "../engine/lib/library.mjs";
import { toAss } from "../engine/lib/captions.mjs";

const words = "One two three. Um four five six seven. Eight nine ten.".split(" ").map((w, i) => ({ i, w, s: i + (i >= 3 ? 1 : 0), e: i + 0.6 + (i >= 3 ? 1 : 0), p: 1 }));
const T = { main: words }, A = { main: { silences: [[2.6, 4], [12, 14]] } };
const ctx = { ...opContext(), transcripts: T, analysis: (i) => A[i] };
const fresh = () => { const p = newProjectData("x", "x", { w: 1080, h: 1920, fps: 30 }); const s = { id: "main", name: "m", kind: "video", duration: 14, w: 1920, h: 1080, hasAudio: true, fingerprint: "f" }; applyOp(p, { op: "source.add", source: s }, ctx); applyOp(p, { op: "source.add", source: { ...s, id: "cut" }, append: false }, ctx); return p; };
const go = (p, ...ops) => { for (const o of ops) applyOp(p, o, ctx); return p; };
const R = (p) => resolveTimeline(p, T, fonts());

test("silence removal shortens the edit and never cuts into a word", () => {
  const p = go(fresh(), { op: "cut.silence" }), r = R(p);
  assert.ok(r.duration < 13); assert.equal(r.words.length, words.length);
  for (const w of words) assert.ok(p.clips.some((c) => c.in <= w.s && c.out >= w.e), `word ${w.i} is whole`);
});
test("b-roll and sounds stay on their word after earlier footage is cut", () => {
  const p = go(fresh(), { op: "broll.add", src: "cut", word: 7, dur: 1 }, { op: "sfx.add", file: "click", word: 7 }), at = (r) => r.words.find((w) => w.i === 7).t0;
  let r = R(p); assert.ok(Math.abs(r.broll[0].start - at(r)) < 0.034);
  go(p, { op: "cut.words", from: 0, to: 2 }, { op: "cut.fillers" }); const q = R(p);
  assert.ok(at(q) < at(r) - 2); assert.ok(Math.abs(q.broll[0].start - at(q)) < 0.034); assert.ok(Math.abs(q.sfx[0].start - at(q)) < 0.034);
});
test("an item whose word is cut moves on and says so", () => { const p = go(fresh(), { op: "sfx.add", file: "click", word: 4 }, { op: "cut.words", from: 4, to: 4 }), r = R(p); assert.equal(r.sfx.length, 1); assert.equal(r.warnings.length, 1); });
test("split, move, trim, speed and delete keep a gapless timeline", () => {
  const p = go(fresh(), { op: "clip.split", at: 5 }, { op: "clip.split", at: 9 }, { op: "clip.move", id: "c3", before: "c1" }, { op: "clip.speed", id: "c1", speed: 2 }, { op: "clip.trim", id: "c2", start: 0.5 }), L = layoutClips(p);
  assert.deepEqual(L.map((c) => c.id), ["c3", "c1", "c2"]); L.forEach((c, i) => assert.equal(c.f0, i ? L[i - 1].f1 : 0)); assert.equal(L[1].f1 - L[1].f0, 75);
  go(p, { op: "clip.delete", id: "c3" }); assert.equal(R(p).clips[0].id, "c1");
});
test("bad operations are refused with a reason", () => {
  const p = fresh(), no = (o, re) => assert.throws(() => applyOp(structuredClone(p), o, ctx), re);
  no({ op: "nope" }, /Unknown operation/); no({ op: "clip.trim", id: "c9" }, /No clip/); no({ op: "clip.delete", id: "c1" }, /whole edit/); no({ op: "broll.add", src: "cut", word: 1, dur: 99 }, /left after/); no({ op: "caption.style", sise: 4 }, /Unknown caption/); no({ op: "sfx.add", file: "zzz", word: 1 }, /No sfx/); no({ op: "broll.add", src: "cut", word: 999 }, /does not exist/);
  no({ op: "clip.speed", id: "c1", speed: "fast" }, /must be a number/); no({ op: "cut.words", from: 6, to: 3 }, /Bad word range/);
});
test("captions fit the width, never overlap, and keep up with fixes", () => {
  const p = go(fresh(), { op: "caption.on", preset: "bold-pop" }, { op: "caption.fix", word: 0, text: "Uno" }, { op: "caption.style", size: 140 }), r = R(p); assert.ok(r.captions.length > 2); assert.equal(r.captions[0].words[0].text, "UNO");
  r.captions.forEach((c, i) => i && assert.ok(c.start >= r.captions[i - 1].end - 1e-9)); const a = toAss(r, p.captions.style, fonts().Anton, 0, r.duration); assert.match(a, /UNO/); assert.equal(toAss({ ...r, captions: [] }, p.captions.style, fonts().Anton, 0, 1), null);
});
test("the crop window always stays inside the picture", () => { for (const z of [1, 1.3, 3]) for (const f of [0, 0.5, 1]) { const v = viewRect(1920, 1080, 1080, 1920, z, f, f); assert.ok(v.x >= 0 && v.y >= 0 && v.x + v.w <= 1920.001 && v.y + v.h <= 1080.001); assert.ok(Math.abs(v.w / v.h - 1080 / 1920) < 1e-6); } });
test("overlays and effects: placed, bounded, editable, and the preview maths settles", () => {
  const p = go(fresh(), { op: "broll.add", src: "cut", mode: "overlay", at: 1, dur: 2, frame: "polaroid", rotate: -5, w: 0.5, anim: "pop" }, { op: "effect.add", type: "zoom", at: 2, dur: 1 }, { op: "effect.add", type: "warm", whole: true }), r = R(p), b = r.broll[0];
  assert.equal(b.mode, "overlay"); assert.deepEqual(overlayAt(b, 2, 1080, 1920), { s: 1, o: 1, dx: 0, dy: 0 }); assert.ok(overlayAt(b, b.start, 1080, 1920).o === 0);
  assert.ok(r.effects.every((e) => e.end <= r.duration + 1e-6)); assert.ok(r.effects.some((e) => e.start === 0 && Math.abs(e.end - r.duration) < 0.04), "a whole-video look covers everything");
  go(p, { op: "broll.update", id: b.id, x: 0.2, y: 0.4, w: 0.3 }, { op: "effect.update", id: "e1", amount: 0.5 }, { op: "effect.remove", id: "e2" }); assert.equal(R(p).broll[0].x, 0.2); assert.equal(R(p).effects.length, 1);
  for (const o of [{ op: "effect.add", type: "sparkle", at: 1 }, { op: "broll.update", id: b.id, frame: "hexagon" }, { op: "broll.update", id: b.id, w: "big" }]) assert.throws(() => applyOp(structuredClone(p), o, ctx));
});
test("every one-click style has a picture", async () => { const { artCodes } = await import("../visual-editor/styleart.js"); assert.deepEqual(Object.keys(STYLES).filter((c) => !artCodes.includes(c)), []); });
test("every one-click style applies, and a new opening title replaces the old one", () => {
  for (const [code, s] of Object.entries(STYLES)) { const p = go(fresh(), { op: "clip.split", at: 5 }, { op: "graphic.add", template: "keyword", params: { text: "Hi" }, at: 3, dur: 1 }); go(p, { op: "style.apply", code, at: 4, ...(s.media && { src: "cut" }) }); R(p); }
  const p = go(fresh(), { op: "style.apply", code: "H10" }, { op: "style.apply", code: "H5" }, { op: "style.apply", code: "G5" }, { op: "style.apply", code: "G1" }); assert.deepEqual(p.graphics.map((g) => g.params.look), ["box"]); assert.ok(!p.effects.some((e) => e.type === "butter"));
  assert.throws(() => applyOp(fresh(), { op: "style.apply", code: "C9" }, ctx), /needs Claude/); assert.throws(() => applyOp(fresh(), { op: "style.apply", code: "V18" }, ctx), /photo or clip/);
});
test("your own looks are checked, saved apart from the built-in ones, and travel with the project", async () => {
  const { voiceChain, saveLook } = await import("../engine/lib/looks.mjs"), lib = { fonts: fonts(), builtIn: { captions: { clean: {} }, voices: { off: {} } } };
  assert.match(voiceChain({ noise: 12, warmth: 0, boxy: 2, clarity: 3, hiss: 0.4, even: 3 }), /^highpass=f=80,afftdn=nr=12.*acompressor/); assert.equal(voiceChain({ noise: 0, warmth: 0, boxy: 0, clarity: 0, hiss: 0, even: 1 }), "highpass=f=80");
  const bad = (o, re) => assert.throws(() => saveLook(o, lib), re); bad({ kind: "captions", name: "clean", look: {} }, /built-in/); bad({ kind: "voices", name: "../x", look: {} }, /name/); bad({ kind: "voices", name: "ok", look: { noise: "1,volume=9" } }, /Noise removal/); bad({ kind: "captions", name: "ok", look: { font: "Nope" } }, /font/);
  const own = { ...ctx, voicePresets: { ...ctx.voicePresets, mine: { chain: "highpass=f=99", mine: true } } }, p = fresh(); assert.match(applyOp(p, { op: "voice.set", preset: "mine" }, own).label, /mine/); assert.equal(p.audio.voice.chain, "highpass=f=99"); applyOp(p, { op: "voice.set", preset: "natural" }, own); assert.equal(p.audio.voice.chain, undefined);
});
test("client folders: brand is checked, applied, copied from an edit, and never deletes files", async () => {
  const K = await import("../engine/lib/clients.mjs"), fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), root = fs.mkdtempSync(path.join(os.tmpdir(), "ve-clients-")), lib = { captions: ctx.captionStyles, voices: ctx.voicePresets, music: () => true };
  const c = K.newClient(root, "Café Ünique & Co"); assert.equal(c.id, "cafe-unique-co"); assert.throws(() => K.newClient(root, "café ünique & co"), /already/); assert.throws(() => K.newClient(root, "../.."), /name/); assert.equal(K.readClient(root, "../x"), null);
  const bad = (o, re) => assert.throws(() => K.saveClient(root, c.id, o, lib), re); bad({ accent: "red" }, /colour/); bad({ captions: "nope" }, /does not exist/); bad({ logo: "../../x.png" }, /brand files/); bad({ hidden: [] }, /Unknown/);
  K.saveClient(root, c.id, { accent: "#c92625", captions: "clean", voice: "broadcast", grade: "warm", handle: "@cafe", styles: "h10, c1 zz", links: ["javascript:alert(1)", "https://example.com/r"] }, lib); const s = K.readClient(root, c.id); assert.equal(s.styles, "H10 C1"); assert.deepEqual(s.links, ["https://example.com/r"]);
  const cx = { ...ctx, client: (id) => K.readClient(root, id) }, p = fresh(); applyOp(p, { op: "graphic.add", template: "stat", params: { value: 5 }, at: 1, dur: 1 }, cx); applyOp(p, { op: "brand.apply", client: c.id }, cx); applyOp(p, { op: "graphic.add", template: "follow", params: {}, at: 3, dur: 1 }, cx);
  assert.equal(p.captions.style.font, ctx.captionStyles.clean.font); assert.equal(p.audio.voice.preset, "broadcast"); assert.deepEqual(p.graphics.map((g) => g.params.color), ["#C92625", "#C92625"]); assert.equal(p.graphics[1].params.handle, "@cafe"); assert.equal(p.graphics[1].params.ink, "#FFFFFF"); applyOp(p, { op: "brand.apply", client: c.id }, cx); assert.equal(p.effects.length, 1);
  applyOp(p, { op: "caption.style", size: 77 }, cx); const d = K.newClient(root, "Second"); K.learnFrom(root, d.id, p); const l = K.readClient(root, d.id); assert.equal(l.captionStyle.size, 77); assert.equal(l.accent, "#C92625"); assert.equal(l.grade, "warm");
  fs.writeFileSync(path.join(root, c.id, "brand", "logo.png"), "x"); K.saveClient(root, c.id, { logo: "logo.png" }, lib); K.hideFile(root, c.id, "brand", "logo.png"); assert.equal(K.readClient(root, c.id).logo, ""); assert.ok(fs.existsSync(path.join(root, c.id, "brand", "logo.png"))); K.hideClient(root, c.id); assert.deepEqual(K.listClients(root).map((x) => x.id), ["second"]); fs.rmSync(root, { recursive: true });
});
test("caption fonts and styles: every font has a licence, every style draws, boxes sit behind words", async () => {
  const fs = await import("node:fs"), { captionDraw, captionSteps, richCaption } = await import("../engine/lib/resolve.mjs"), { saveLook } = await import("../engine/lib/looks.mjs"), F = fonts(), kinds = Object.values(JSON.parse(fs.readFileSync(new URL("../config/caption-fonts.json", import.meta.url)))).flat();
  for (const n of kinds) assert.ok(F[n], `${n} is missing`); for (const f of Object.values(F).filter((x) => !x.mine)) { assert.ok(kinds.includes(f.family), `${f.family} has no kind`); const id = f.file.replace(/-.*|\.ttf/g, "").toLowerCase(); assert.ok(["OFL", "APACHE"].some((l) => fs.existsSync(new URL(`../assets/fonts/${l}-${id}.txt`, import.meta.url))), `${f.file} has no licence file`); }
  for (const [n, s] of Object.entries(ctx.captionStyles)) {
    assert.ok(F[s.font] && (!s.keyFont || F[s.keyFont]), n); const p = go(fresh(), { op: "caption.on", preset: n }), r = R(p), st = p.captions.style; assert.ok(r.captions.length, n); assert.match(toAss(r, st, F[st.font], 0, r.duration, F), /Dialogue/); if (!richCaption(st)) continue;
    for (const g of r.captions) { const s = captionSteps(g, st, 30); assert.equal(s[0][0], Math.round(g.start * 30)); s.forEach((x, i) => i && assert.equal(x[0], s[i - 1][1])); assert.equal(s.at(-1)[1], Math.round(g.end * 30)); const d = captionDraw(g, st, F, r.canvas, g.end - 0.01); if (st.box) assert.ok(d.boxes.length); for (const w of d.words) assert.ok(w.x > 0 && w.x < r.canvas.w, n); }
  }
  const p = go(fresh(), { op: "caption.on", preset: "clean" }); go(p, { op: "caption.style", box: "word", boxColor: "#ff0000", keyFont: "Pacifico" }); assert.equal(p.captions.style.box, "word");
  for (const o of [{ box: "x" }, { boxColor: "red}" }, { keyFont: "Nope" }, { glow: 900 }]) assert.throws(() => applyOp(p, { op: "caption.style", ...o }, ctx)); assert.throws(() => saveLook({ kind: "captions", name: "zz", look: { ...ctx.captionStyles.clean, glow: 99 } }, { fonts: F, builtIn: { captions: {}, voices: {} } }), /Glow/);
});
test("caption words can be removed and put back", () => {
  const p = go(fresh(), { op: "caption.on", preset: "clean" }), said = () => R(p).captions.flatMap((c) => c.words.map((w) => w.i)), all = said(); go(p, { op: "caption.hide", from: 0, to: 3 }); assert.deepEqual(said(), all.filter((i) => i > 3)); go(p, { op: "caption.show", words: [1, 2] }); assert.deepEqual(said(), all.filter((i) => i > 3 || i === 1 || i === 2)); assert.deepEqual(p.captions.hide.map((h) => [h.from, h.to]), [[0, 0], [3, 3]]);
  go(p, { op: "caption.fix", word: 5, text: "" }, { op: "caption.show", words: [0, 3, 5] }); assert.deepEqual(said(), all); assert.equal(p.captions.hide.length, 0); go(p, { op: "caption.fix", word: 1, text: "Kept" }, { op: "caption.hide", from: 1, to: 1 }, { op: "caption.show", words: [1] }); assert.equal(R(p).captions[0].words.find((w) => w.i === 1).text, "Kept");
});
test("cards and captions can be placed and resized, and wild numbers are refused", () => {
  const p = go(fresh(), { op: "graphic.add", template: "stat", params: {}, at: 0.5, dur: 1 }), id = p.graphics.at(-1).id; go(p, { op: "graphic.update", id, dx: 0.1, dy: -0.2, scale: 0.5 }); const g = R(p).graphics.find((x) => x.id === id); assert.deepEqual([g.dx, g.dy, g.scale], [0.1, -0.2, 0.5]);
  for (const o of [{ scale: 0 }, { scale: 50 }, { dx: 9 }, { dy: "x" }]) assert.throws(() => go(p, { op: "graphic.update", id, ...o }));
  go(p, { op: "caption.on", preset: "clean" }, { op: "caption.style", x: 0.3, y: 0.4 }, { op: "caption.on", preset: "neon" }); assert.deepEqual([p.captions.style.x, p.captions.style.y], [0.3, 0.4]); assert.throws(() => go(p, { op: "caption.style", x: 4 }));
});
