// Customize: the person's own hands on the edit. Everything here sends the same operations Claude uses.
import { EFFECTS, FRAMES, ANIMS, brollRect, framePad, clamp } from "/shared/resolve.mjs";

import { art, loadArt } from "./styleart.js";
import { sampleBox, fontPicker } from "./captions.js";
const TRANS = { dissolve: "Dissolve", blur: "Blur", zoomin: "Zoom through", slideleft: "Slide left", slideright: "Slide right", slideup: "Slide up", fadeblack: "Dip to black", flash: "Flash" };
const FRAME_NAMES = { none: "No frame", rounded: "Rounded", polaroid: "Polaroid", border: "White border", circle: "Circle" };
const ANIM_NAMES = { none: "None", fade: "Fade", pop: "Pop", slideup: "From below", slidedown: "From above", slideleft: "From the right", slideright: "From the left" };
const TABS = [["broll", "B-roll"], ["photo", "Photo overlay"], ["captions", "Captions"], ["text", "Text"], ["effects", "Effects"], ["sfx", "Sounds"], ["music", "Music"], ["styles", "Brand Nat styles"]];

export function custom(X) {
  const { $, el, api, toast, safe, sendOp, player } = X;
  let tab = "broll", files = null, how = { broll: "full", photo: "rounded" }, find = {}, pickFor = null, open = false;
  const snd = new Audio(); let playingRef = "", playBtn = null;
  const stopSound = () => { snd.pause(); playingRef = ""; if (playBtn) { playBtn.textContent = "▶"; playBtn = null; } }; snd.onended = stopSound;

  /* ---------- small builders ---------- */
  const btn = (label, f, cls = "", title) => { const b = el("button", cls, label); if (title) b.title = title; b.onclick = safe(async (e) => { b.disabled = true; try { await f(e); } finally { b.disabled = false; } }); return b; };
  const field = (label, input) => { const l = el("label", "f"); l.append(el("span", "", label), input); return l; };
  const select = (opts, val, f) => { const s = el("select"); for (const [v, n] of opts) { const o = el("option", "", n); o.value = v; o.selected = String(v) === String(val); s.append(o); } s.onchange = () => f(s.value); return s; };
  const slider = (min, max, step, val, show, f) => { const w = el("span", "sl"), i = el("input"), o = el("output", "", show(+val)); Object.assign(i, { type: "range", min, max, step, value: val }); i.oninput = () => (o.textContent = show(+i.value)); i.onchange = () => f(+i.value); w.append(i, o); return w; };
  const input = (val, f, type = "text") => { const i = el("input"); i.type = type; i.value = val ?? ""; if (type === "number") i.step = "0.1"; i.onchange = () => f(type === "number" ? +i.value : i.value); return i; };
  const secs = (v) => `${(+v).toFixed(1)} s`, pct = (v) => `${Math.round(v * 100)}%`, dB = (v) => `${v} dB`;
  const left = () => X.TL.duration - player.t;
  const added = (r) => { if (r?.touched?.[0]) { X.select(r.touched.at(-1) && r.touched[0], true); toast(`${r.label}. Drag it on the timeline to move it.`); } return r; };

  /* ---------- adding things ---------- */
  async function sourceId(ref) { const s = Object.values(X.S.project.sources).find((x) => ref === x.id); if (s) return s.id; toast("Preparing the file…"); const id = (await api(`import?p=${X.pid}`, { ref })).id; for (let i = 0; i < 40 && !X.S.project.sources[id]; i++) await new Promise((r) => setTimeout(r, 100)); return id; }
  async function addMedia(ref, at = player.t, mode = tab === "photo" ? "photo" : "broll") {
    const id = await sourceId(ref), s = X.S.project.sources[id]; if (!s) throw new Error("The file is still being prepared. Try again in a moment");
    if (pickFor) { const code = pickFor; pickFor = null; const r = await sendOp({ op: "style.apply", code, src: id, at }); shelf(); return added(r); }
    const dur = +Math.min(mode === "photo" ? 2.5 : 3, s.kind === "video" ? s.duration : 99, X.TL.duration - at).toFixed(3); if (dur < 0.2) throw new Error("There is no room here. Move the playhead back a little");
    const o = { op: "broll.add", src: id, at: +at.toFixed(3), dur }; if (mode === "photo") Object.assign(o, { mode: "overlay", frame: how.photo, rotate: how.photo === "polaroid" ? -4 : 0 }); else o.mode = how.broll;
    return added(await sendOp(o));
  }
  const addAt = (x, at) => x.k === "media" ? addMedia(x.ref, at, x.mode) : x.k === "sfx" ? sendOp({ op: "sfx.add", file: x.ref, at }).then(added) : x.k === "effect" ? sendOp({ op: "effect.add", type: x.ref, at, dur: Math.max(0.1, Math.min(EFFECTS[x.ref].dur, X.TL.duration - at)) }).then(added) : x.k === "text" ? addText(x.ref, at) : x.k === "music" ? sendOp({ op: "music.add", file: x.ref, gain: -16, start: +at.toFixed(3) }).then(added) : x.k === "trans" ? transit(x.ref, at) : null;
  const transit = (type, at) => { const c = X.Z.nearCut(at); if (!c) throw new Error("There is no cut yet. Split the clip first"); return sendOp({ op: "clip.transition", id: c.id, type, dur: 0.35 }).then((r) => { if (r) { player.seek(Math.max(0, c.start - 0.4)); player.play(); } return r; }); };
  const addText = (t, at = player.t) => { const T = X.lib.templates[t]; return sendOp({ op: "graphic.add", template: t, params: Object.fromEntries(Object.entries(T.params).filter(([k]) => !(X.S.project.brand && ["color", "accent", "ink", "handle"].includes(k))).map(([k, d]) => [k, d.default])), at, dur: Math.max(0.3, Math.min(T.dur || 3, X.TL.duration - at)) }).then(added); };
  const canDrag = (e, data) => { e.draggable = true; e.ondragstart = (v) => { v.dataTransfer.setData("application/x-ve", JSON.stringify(data)); v.dataTransfer.effectAllowed = "copy"; X.Z.setDrag({ k: data.k, name: data.name || e.innerText.replace(/^[▶■]\s*|\s*Add$/g, "").split("\n")[0], dur: data.dur || (data.k === "text" ? X.lib.templates[data.ref]?.dur : data.k === "effect" ? EFFECTS[data.ref]?.dur : data.k === "music" ? 99 : data.mode === "photo" ? 2.5 : 3) }); }; return e; };
  async function uploadMany(list, at) { for (const f of list) { const audio = /^audio\//.test(f.type) || /\.(wav|mp3|m4a|flac|ogg|aac)$/i.test(f.name), r = await X.upload(f, audio ? (tab === "music" ? "music" : "sfx") : "media"); files = null; if (audio) { await X.reload(); if (at != null) { const it = X.lib[tab === "music" ? "music" : "sfx"].find((s) => s.ref === r.file || r.file.replace(/\\/g, "/").endsWith(s.ref.replace(/\\/g, "/"))); if (it) await addAt({ k: tab === "music" ? "music" : "sfx", ref: it.ref }, at); } } else if (at != null) await addMedia(r.file, at); toast(`${r.name} is in your library`); } shelf(); }

  /* ---------- shelves ---------- */
  const uploader = (accept, label) => { const l = el("label", "up"), i = el("input"); Object.assign(i, { type: "file", accept, multiple: true, hidden: true }); i.onchange = safe(() => uploadMany([...i.files])); l.append(i, el("span", "", label)); l.tabIndex = 0; l.onkeydown = (e) => { if (e.key === "Enter") i.click(); }; return l; };
  const search = (key, draw, hint) => { const i = el("input", "q"); i.type = "search"; i.placeholder = hint; i.value = find[key] || ""; i.oninput = () => { find[key] = i.value; draw(); }; return i; };
  const hit = (key, ...t) => { const q = (find[key] || "").toLowerCase().split(/\s+/).filter(Boolean), s = t.join(" ").toLowerCase(); return q.every((w) => s.includes(w)); };

  async function media(box) {
    const photo = tab === "photo", key = photo ? "photo" : "broll", opts = photo ? FRAMES.map((f) => [f, FRAME_NAMES[f]]) : [["full", "Full screen"], ["split", "Split screen"], ["pip", "Small, in a corner"]];
    const seg = el("div", "seg"); for (const [v, n] of opts) { const b = el("button", how[key] === v ? "on" : "", n); b.onclick = () => { how[key] = v; shelf(); }; seg.append(b); }
    const grid = el("div", "media"); if (pickFor) box.append(el("p", "pick", `Choose the photo or clip for ${pickFor}`)); else box.append(seg);
    const bar = el("div", "bar"); bar.append(uploader("image/*,video/*", "＋ Add from computer")); box.append(bar, grid); files ??= await api(`files?p=${X.pid}`);
    const inProj = Object.values(X.S.project.sources).filter((s) => !s.main && s.kind !== "audio"), names = new Set(Object.values(X.S.project.sources).map((s) => s.name));
    const all = [...inProj.map((s) => ({ ref: s.id, name: s.name, kind: s.kind, src: s })), ...files.filter((f) => !names.has(f.name))].sort((a, b) => (photo ? (b.kind === "image") - (a.kind === "image") : 0));
    const draw = () => { const l = all.filter((f) => hit(key, f.name)); grid.replaceChildren(...l.slice(0, 80).map((f) => {
      const b = btn("", () => addMedia(f.ref), "", `Add ${f.name} at the playhead`), t = el("span", "th"); if (f.src) { if (f.kind === "image") t.style.backgroundImage = `url("${X.media(f.ref)}")`; else X.thumbCss(t, X.pid, X.S.analysis[f.ref]?.strip, f.ref); t.style.aspectRatio = ""; } else { const u = `/api/raw?ref=${encodeURIComponent(f.ref)}`; if (f.kind === "image") t.style.backgroundImage = `url("${u}")`; else { const v = document.createElement("video"); v.muted = true; v.preload = "metadata"; v.src = u + "#t=1"; t.append(v); } }
      b.append(t, el("small", "", f.name)); return canDrag(b, { k: "media", ref: f.ref, mode: key }); })); if (!l.length) grid.replaceChildren(el("p", "hint", all.length ? "Nothing matches" : "Add photos or clips from your computer, or drop them here.")); };
    bar.prepend(search(key, draw, "Search your clips")); draw();
  }
  function sounds(box) {
    const music = tab === "music", all = X.lib[tab], kinds = ["All", ...new Set(all.map((s) => s.kind))].sort((a, b) => (b === "All") - (a === "All") || (a === "Other") - (b === "Other")), list = el("div", "sounds"), chips = el("div", "chips sm");
    const draw = () => { const l = all.filter((s) => (music || (find.kind || "All") === "All" || s.kind === find.kind) && hit(tab, s.name, s.kind)); list.replaceChildren(...l.slice(0, 150).map((s) => {
      const d = el("div"), p = el("button", "ic", playingRef === s.ref ? "■" : "▶"); p.setAttribute("aria-label", `Listen to ${s.name}`); p.onclick = () => { const was = playingRef; stopSound(); if (was === s.ref) return; playingRef = s.ref; playBtn = p; p.textContent = "■"; snd.src = `/api/raw?ref=${encodeURIComponent(s.ref)}`; snd.volume = 0.6; snd.play().catch(() => { stopSound(); toast("This sound cannot be played here"); }); };
      d.append(p, el("span", "", s.name), btn("Add", () => { stopSound(); return music ? sendOp({ op: "music.add", file: s.ref, gain: -16, start: player.t < 1 ? 0 : +player.t.toFixed(3) }).then(added) : addAt({ k: "sfx", ref: s.ref }, player.t); }, "", "Add at the playhead")); return canDrag(d, { k: music ? "music" : "sfx", ref: s.ref, name: s.name }); })); if (!l.length) list.append(el("p", "hint", "Nothing matches")); };
    if (!music) for (const k of kinds) { const b = el("button", (find.kind || "All") === k ? "on" : "", k); b.onclick = () => { find.kind = k; [...chips.children].forEach((c) => c.classList.toggle("on", c === b)); draw(); }; chips.append(b); }
    const bar = el("div", "bar"); bar.append(search(tab, draw, `Search ${all.length} ${music ? "tracks" : "sounds"}`), uploader("audio/*", "＋ Add your own")); box.append(bar, chips, list); draw();
  }
  const cards = (items) => { const g = el("div", "cards"); for (const [name, note, f, data] of items) { const b = btn(name, f); b.append(el("small", "", note)); if (data) canDrag(b, data); g.append(b); } return g; };
  function text(box) { box.append(cards(Object.entries(X.lib.templates).map(([k, t]) => [k.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()), t.note || "", () => addText(k), { k: "text", ref: k }]))); }
  function effects(box) {
    const col = X.S.project.color, set = (k) => (v) => sendOp({ op: "color.set", [k]: v });
    box.append(el("h6", "", "At the playhead"), cards(Object.entries(EFFECTS).map(([k, e]) => [e.name, e.note, () => addAt({ k: "effect", ref: k }, player.t), { k: "effect", ref: k }])));
    box.append(el("h6", "", "Transition on the nearest cut"), cards(Object.entries(TRANS).map(([k, n]) => [n, "", () => transit(k, player.t), { k: "trans", ref: k, name: n }])));
    const f = el("div", "fields"); f.append(field("Brightness", slider(-0.3, 0.3, 0.01, col.brightness, (v) => v.toFixed(2), set("brightness"))), field("Contrast", slider(0.6, 1.6, 0.01, col.contrast, (v) => v.toFixed(2), set("contrast"))), field("Colour", slider(0, 2, 0.01, col.saturation, (v) => v.toFixed(2), set("saturation")))); box.append(el("h6", "", "Whole video"), f);
  }
  // Captions for the open video: pick a look, swap the font, adjust. Every change is one undoable step.
  const same = (a, b) => Object.keys(b).every((k) => k === "mine" || a[k] === b[k]);
  function captions(box) {
    const cap = X.S.project.captions, st = cap.style, set = (o) => sendOp({ op: "caption.style", ...o }), bar = el("div", "bar"), looks = el("div", "caplooks"), f = el("div", "fields"), color = (k, d) => input(st[k] || d, (v) => set({ [k]: v.toUpperCase() }), "color");
    const arrived = async (r) => { for (let i = 0; r && i < 40 && X.S.project.captions === cap; i++) await new Promise((d) => setTimeout(d, 50)); }, say = async (n) => { const r = await sendOp({ op: "caption.on", preset: n }); await arrived(r); if (r && X.TL.captions.length) { const c = X.TL.captions.find((c) => c.end > player.t) || X.TL.captions[0]; if (player.t < c.start) player.seek(c.start + 0.2); } shelf(); };
    bar.append(btn(cap.enabled ? "Turn captions off" : "Turn captions on", async () => { await arrived(await sendOp({ op: cap.enabled ? "caption.off" : "caption.on" })); shelf(); }), btn("＋ Create my own", () => X.makeLook(), "gold"));
    looks.append(...Object.entries(X.lib.captions).map(([n, s]) => { const b = btn("", () => say(n), cap.enabled && same(st, s) ? "on" : "", s.font), x = sampleBox(s, X); b.onpointerenter = b.onfocus = x.play; b.onpointerleave = b.onblur = x.stop; b.append(x, el("small", "", n.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()))); return b; }));
    f.append(field("Size", slider(30, 200, 2, st.size, (v) => v, (v) => set({ size: v }))), field("Height on screen", slider(0.15, 0.85, 0.01, st.y, pct, (v) => set({ y: v }))), field("Words at a time", slider(1, 10, 1, st.maxWords, (v) => v, (v) => set({ maxWords: v, maxChars: v * 6 + 6 }))), field("Text colour", color("color")), field("Spoken word", color("active")), field("Key words", color("emphasis")),
      field("Coloured box", select([["", "None"], ["word", "Behind the spoken word"], ["line", "Behind the whole line"]], st.box || "", (v) => set({ box: v }))), field("Box colour", color("boxColor", "#FF3B30")), field("Captions come in", select([["", "Straight away"], ["fade", "Fade in"], ["rise", "Rise up"], ["zoom", "Zoom in"]], st.move || "", (v) => set({ move: v }))));
    const fonts = fontPicker(X, { value: st.font, onPick: async (n, fresh) => { const r = await set({ font: n }); if (r) toast(`Captions now use ${n}`); if (fresh) { await arrived(r); shelf(); } } });
    box.append(bar, el("h6", "", "Style"), looks, el("h6", "", "Font"), fonts, el("h6", "", "Adjust"), f);
  }
  async function styles(box) {
    await loadArt(X.lib.guide);
    const all = X.lib.styles, known = new Map(all.map((s) => [s.code, s])), form = el("form", "bar"), i = el("input", "q"); i.placeholder = "Paste codes, for example H10 C1 X5 S2"; const cl = X.clients.find((c) => c.id === X.S.project.client); if (cl?.styles) { i.value = cl.styles; i.title = `${cl.name}'s styles`; } i.setAttribute("aria-label", "Style codes");
    const go = el("button", "gold", "Apply"); form.append(i, go); if (X.lib.guide) { const a = el("a", "up", "Open the style guide"); a.href = "/guide/index.html"; a.target = "_blank"; form.append(a); }
    form.onsubmit = safe(async (e) => { e.preventDefault(); const codes = [...new Set((i.value.toUpperCase().match(/\b[HCLPVBXMSG]\d{1,2}\b/g) || []))]; if (!codes.length) throw new Error("No style codes found. They look like H10 or C1"); const bad = codes.filter((c) => !known.has(c)), ask = [], need = []; let n = 0; const sorry = [];
      // Sounds last, so they land on everything the other styles added.
      go.disabled = true; try { for (const c of codes.filter((c) => known.has(c)).sort((a, b) => (a[0] === "S") - (b[0] === "S"))) { const s = known.get(c); if (!s.ready) ask.push(c); else if (s.media) need.push(c); else try { await api(`op?p=${X.pid}`, { op: "style.apply", code: c, ...("HCMSG".includes(c[0]) ? {} : { at: +player.t.toFixed(3) }) }); n++; } catch (e) { sorry.push(`${c}: ${e.message}`); } }
        if (ask.length) await askClaude(ask); } finally { go.disabled = false; }
      toast([`${n} applied`, ask.length && `${ask.join(", ")} sent to Claude`, need.length && `${need.join(", ")}: press Choose photo below`, bad.length && `${bad.join(", ")} not in the guide`, ...sorry].filter(Boolean).join(" · ")); });
    const groups = ["Ready", ...new Set(all.map((s) => s.group))], chips = el("div", "chips sm"), list = el("div", "styles"), q = search("styles", () => draw(), "Search styles");
    const draw = () => list.replaceChildren(...all.filter((s) => ((find.group ||= "Ready") === "Ready" ? s.ready : s.group === find.group) && hit("styles", s.code, s.name, s.note)).map((s) => {
      const d = el("article"), p = el("div", "pic"), t = el("div", "what"); p.innerHTML = art(s); t.append(el("i", "code", s.code), el("b", "", s.name), el("small", "", s.note)); t.title = s.note; if (s.near) t.append(el("small", "near", `One click: ${s.near}.`));
      d.append(p, t, s.ready ? btn(s.media ? "Choose photo" : "Apply", async () => { if (s.media) { pickFor = s.code; tab = "photo"; return shelf(); } added(await sendOp({ op: "style.apply", code: s.code, ...(s.code[0] === "H" ? {} : { at: +player.t.toFixed(3) }) })); }, "gold") : btn("Ask Claude", async () => { await askClaude([s.code]); toast(`Claude will build ${s.code} at this moment`); })); return d; }));
    for (const g of groups) { const b = el("button", (find.group || "Ready") === g ? "on" : "", g === "Ready" ? "One click" : g); b.onclick = () => { find.group = g; [...chips.children].forEach((c) => c.classList.toggle("on", c === b)); draw(); }; chips.append(b); }
    box.append(form, chips, q, list); draw();
  }
  const askClaude = (codes) => api(`note?p=${X.pid}`, { t: +player.t.toFixed(2), text: `Please build Brand Nat style ${codes.map((c) => `${c} (${X.lib.styles.find((s) => s.code === c)?.name || ""})`).join(", ")} here.` });

  let ticket = 0;
  async function shelf() {
    if (!X.S) return; const my = ++ticket, box = el("div"); $("#kinds").replaceChildren(...TABS.map(([k, n]) => { const b = el("button", tab === k ? "on" : "", n); b.onclick = () => { tab = k; pickFor = null; stopSound(); shelf(); }; return b; }));
    await { broll: media, photo: media, captions, text, effects, sfx: sounds, music: sounds, styles }[tab](box); if (my === ticket) $("#shelf").replaceChildren(box);
  }

  /* ---------- the selected item ---------- */
  function label(id) { const x = X.find(id), k = X.KIND(id); if (!x) return ""; return k === "clip" ? `clip ${id}` : k === "caption" ? "caption" : k === "effect" ? EFFECTS[x.type].name : k === "graphic" ? x.template.replace(/-/g, " ") : k === "broll" ? X.S.project.sources[x.src]?.name : (x.file || "").split(/[\\/]/).pop().replace(/\.\w+$/, ""); }
  function inspector() {
    const box = $("#insp"), id = X.sel, x = id && X.find(id); box.hidden = !x || X.KIND(id) === "caption"; if (box.hidden) return; if (box.contains(document.activeElement) && box.dataset.id === id && document.activeElement.matches("input[type=text],textarea")) return;
    const k = X.KIND(id), up = (o) => sendOp({ op: `${k}.update`, id, ...o }).then((r) => r || inspector()), f = el("div", "fields"), len = +(x.end - x.start).toFixed(2), head = el("div", "ihead"); box.dataset.id = id;
    head.append(el("b", "", label(id)), btn("Delete", () => { const e = $('.tltools [data-t="del"]'); e.disabled = false; e.click(); }), btn("Done", () => X.select(null)));
    const time = () => f.append(field("Length", input(len, (v) => up({ dur: v }), "number")));
    if (k === "broll") {
      const S = X.S.project.sources[x.src]; f.append(field("Show as", select([["full", "Full screen"], ["split", "Split screen"], ["pip", "Small, in a corner"], ["overlay", "Overlay"]], x.mode, (v) => up(v === "overlay" ? { mode: v, x: 0.5, y: 0.3, w: S.h > S.w ? 0.42 : 0.62, frame: x.frame || "rounded", anim: x.anim || "pop" } : { mode: v, ...(v === "pip" && { x: 0.74, y: 0.22 }) })))); time();
      if (S.kind === "video") f.append(field("Start in clip", input(x.in || 0, (v) => up({ in: v, dur: Math.min(len, +(S.duration - v).toFixed(3)) }), "number")));
      if (x.mode === "overlay") f.append(field("Size", slider(0.1, 1.2, 0.01, x.w ?? 0.6, pct, (v) => up({ w: v }))), field("Tilt", slider(-30, 30, 1, x.rotate || 0, (v) => `${v}°`, (v) => up({ rotate: v }))), field("Frame", select(FRAMES.map((n) => [n, FRAME_NAMES[n]]), x.frame || "none", (v) => up({ frame: v }))), field("Movement", select(ANIMS.map((n) => [n, ANIM_NAMES[n]]), x.anim || "pop", (v) => up({ anim: v }))), field("Opacity", slider(0.1, 1, 0.05, x.opacity ?? 1, pct, (v) => up({ opacity: v }))));
      else f.append(field("Fade", slider(0, 1, 0.05, x.fade || 0, secs, (v) => up({ fade: v }))));
      if (["overlay", "pip"].includes(x.mode)) box.dataset.tip = "Drag it on the preview to place it."; else delete box.dataset.tip;
    } else delete box.dataset.tip;
    if (k === "graphic") { const T = X.lib.templates[x.template]; for (const [n, d] of Object.entries(T.params)) { const v = x.params?.[n] ?? d.default, name = n.replace(/(\d)/, " $1").replace(/^./, (c) => c.toUpperCase()), set = (nv) => up({ params: { [n]: nv } });
      f.append(field(n === "y" ? "Height" : name, d.options ? select(d.options.map((o) => [o, o.replace(/-/g, " ")]), v, set) : /^#[0-9a-f]{6}$/i.test(v) ? input(v, set, "color") : n === "y" ? slider(0.08, 0.92, 0.01, v, pct, set) : n === "dim" ? slider(0, 1, 0.05, v, pct, set) : typeof d.default === "number" ? input(v, set, "number") : input(v, set))); } time(); }
    if (k === "effect") { f.append(field("Effect", select(Object.entries(EFFECTS).map(([a, e]) => [a, e.name]), x.type, (v) => up({ type: v }))), field("Strength", slider(0.1, 2, 0.05, x.amount ?? 1, pct, (v) => up({ amount: v })))); time(); }
    if (k === "sfx") f.append(field("Volume", slider(-40, 6, 1, x.gain, dB, (v) => up({ gain: v }))));
    if (k === "music") { f.append(field("Volume", slider(-40, 0, 1, x.gain, dB, (v) => up({ gain: v }))), field("Lower under speech", slider(0, 20, 1, x.duck ?? 8, dB, (v) => up({ duck: v }))), field("Fade out", slider(0, 5, 0.1, x.fadeOut ?? 1.5, secs, (v) => up({ fadeOut: v }))), field("Start in track", input(x.in || 0, (v) => up({ in: v }), "number"))); }
    if (k === "clip") { const op = (o) => sendOp({ id, ...o }); f.append(field("Zoom", slider(1, 2, 0.01, x.zoom?.from ?? 1, (v) => `${v.toFixed(2)}×`, (v) => op({ op: "clip.zoom", from: v }))), field("Speed", slider(0.5, 2, 0.05, x.speed || 1, (v) => `${v.toFixed(2)}×`, (v) => op({ op: "clip.speed", speed: v }))), field("Voice level", slider(-20, 12, 1, x.gain || 0, dB, (v) => op({ op: "clip.gain", db: v })))); if (x.index) f.append(field("Transition in", select([["none", "None"], ...Object.entries(TRANS)], x.transition?.type || "none", (v) => op({ op: "clip.transition", type: v, dur: 0.35 })))); }
    box.replaceChildren(head, f, ...(box.dataset.tip ? [el("p", "hint", box.dataset.tip)] : []));
  }

  /* ---------- placing an overlay straight on the preview ---------- */
  const H = $("#hold"); let mv = null;
  function hold() {
    const x = X.sel && X.find(X.sel), on = open && x && ["overlay", "pip"].includes(x.mode) && player.t >= x.start - 0.01 && player.t < x.end && !player.playing; H.hidden = !on; if (!on || mv) return;
    const { w, h } = X.S.project.canvas, R = brollRect(x, X.S.project.sources[x.src], w, h), P = x.mode === "overlay" ? framePad(x, R) : { a: 0, b: 0 }; Object.assign(H.style, { left: R.x - P.a + "px", top: R.y - P.a + "px", width: R.w + 2 * P.a + "px", height: R.h + P.a + P.b + "px", borderWidth: 2.5 / X.K + "px", transform: `rotate(${x.mode === "overlay" ? x.rotate || 0 : 0}deg)` }); H.firstChild.style.cssText = `width:${16 / X.K}px;height:${16 / X.K}px;margin:${-8 / X.K}px;display:${x.mode === "overlay" ? "block" : "none"}`;
  }
  H.onpointerdown = (e) => { const x = X.find(X.sel); if (!x) return; e.preventDefault(); H.setPointerCapture(e.pointerId); const r = H.getBoundingClientRect(); mv = { x, X: e.clientX, Y: e.clientY, size: e.target === H.firstChild, cx: r.left + r.width / 2, cy: r.top + r.height / 2, tr: H.style.transform }; mv.d0 = Math.hypot(e.clientX - mv.cx, e.clientY - mv.cy); };
  H.onpointermove = (e) => { if (!mv) return; if (mv.size) { mv.f = clamp(Math.hypot(e.clientX - mv.cx, e.clientY - mv.cy) / mv.d0, 0.1, 6); H.style.transform = `${mv.tr} scale(${mv.f})`; } else { mv.dx = (e.clientX - mv.X) / X.K; mv.dy = (e.clientY - mv.Y) / X.K; H.style.transform = `translate(${mv.dx}px,${mv.dy}px) ${mv.tr}`; } };
  H.onpointerup = safe(async () => { const m = mv; if (!m) return; const { w, h } = X.S.project.canvas; let o; if (m.size && m.f) o = { w: +clamp((m.x.w ?? 0.6) * m.f, 0.05, 1.5).toFixed(3) }; else if (m.dx != null && Math.hypot(m.dx, m.dy) > 3) { const d = m.x.mode === "pip" ? [0.74, 0.22] : [0.5, 0.3]; o = { x: +clamp((m.x.x ?? d[0]) + m.dx / w, -0.5, 1.5).toFixed(4), y: +clamp((m.x.y ?? d[1]) + m.dy / h, -0.5, 1.5).toFixed(4) }; } if (o) await sendOp({ op: "broll.update", id: m.x.id, ...o }); setTimeout(() => { mv = null; hold(); }, 60); });

  /* ---------- dropping on the timeline or the preview ---------- */
  for (const z of [$("#scroll"), $("#device")]) { const tl = z.id === "scroll"; z.ondragover = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; if (tl) X.Z.over(e); else z.classList.add("drop"); }; z.ondragleave = (e) => { if (z.contains(e.relatedTarget)) return; z.classList.remove("drop"); if (tl) X.Z.out(); };
    z.ondrop = safe(async (e) => { e.preventDefault(); z.classList.remove("drop"); const t = tl ? X.Z.over(e) : player.t, d = e.dataTransfer.getData("application/x-ve"), files = [...e.dataTransfer.files]; X.Z.out(); X.Z.setDrag(null); if (t == null) return; if (d) await addAt(JSON.parse(d), +t.toFixed(3)); else if (files.length) await uploadMany(files, t); }); }

  function show(on) { open = on; $("#custom").hidden = !on; $(".mid").classList.toggle("cust", on); document.querySelectorAll(".tabs button").forEach((b) => { b.classList.toggle("on", (b.dataset.v === "custom") === on); b.setAttribute("aria-selected", (b.dataset.v === "custom") === on); }); if (on) { shelf().catch((e) => toast(e.message)); inspector(); } else stopSound(); hold(); }
  document.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => show(b.dataset.v === "custom")));
  return { open(k) { tab = k; pickFor = null; show(true); $("#custom").scrollTop = 0; }, client() { files = null; if (open) shelf().catch((e) => toast(e.message)); }, label, hold, refresh(openIt) { if (openIt && !open) show(true); if (openIt) $("#custom").scrollTop = 0; if (open) { inspector(); if (["effects"].includes(tab) && !$("#shelf").contains(document.activeElement)) shelf(); } hold(); } };
}
