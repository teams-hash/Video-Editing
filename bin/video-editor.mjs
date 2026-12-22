#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
const [maj, min] = process.versions.node.split(".").map(Number);
if (maj < 22 || (maj === 22 && min < 19)) { console.error(`Node.js 22.19 or newer is needed; this is ${process.versions.node}. Run the installer again.`); process.exit(1); }
const { HOME, WIN, config, setConfig, workspace, ensureWorkspace, readJson, writeJson, tool } = await import("../engine/lib/paths.mjs");

const argv = process.argv.slice(2), cmd = argv.shift() || "help", flags = {}, pos = [];
const BOOL = new Set(["draft", "quiet", "json", "force", "fix", "no-copy", "no-panel", "skip-skill", "with-stems", "no-path", "words", "all", "check", "yes"]);
for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === "-p") flags.project = argv[++i]; else if (a.startsWith("--")) { const [k, v] = a.slice(2).split(/=(.*)/s); flags[k] = v !== undefined ? v : BOOL.has(k) ? true : argv[++i]; } else pos.push(a); }
const say = (...a) => { if (!flags.quiet) console.log(...a); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ws = workspace(flags.workspace), S = await import("../engine/lib/store.mjs"), open = () => { const p = S.openProject(flags.project, ws); S.setLast(p.dir); return p; };
const t = (n) => `${Math.floor(n / 60)}:${(n % 60).toFixed(2).padStart(5, "0")}`;
const logger = (p) => { let last = ""; return (type, d) => { p.event(type, d); if (!d.quiet && type !== "transcript" && !(d.progress > 0 && d.progress < 1) && d.label !== last) say(`  ${(last = d.label)}`); }; };
const readInput = (a) => { const s = !a || a === "-" ? fs.readFileSync(0, "utf8") : /^\s*[[{]/.test(a) ? a : fs.readFileSync(a, "utf8"); try { return JSON.parse(s.replace(/^\uFEFF/, "")); } catch (e) { throw new Error(`That is not valid JSON: ${e.message}`); } };
const notes = (p) => { const n = p.takeNotes(); for (const x of n) console.log(`NOTE FROM THE USER${x.t != null ? ` at ${t(x.t)}` : ""}: ${x.text}`); if (p.control.paused) console.log("The user has PAUSED the edit in the panel."); return n.length; };
async function timeline(p) { const { timelineOf } = await import("../engine/lib/render.mjs"); return timelineOf(p); }

const C = {
  async help() { console.log(`video-editor: AI video editing engine with a live panel

Set up      setup [--with-stems] · doctor [--fix] · skill install|package|uninstall · config [key value]
Start       new <video> [--name N] [--client C] [--aspect 9:16] [--no-copy] · import <file...> · rebuild · projects · inbox
Clients     clients · client <name> · client new "<name>" · client set <name> '<json>' · client learn <name> -p <edit> · brand <name>
Look        transcript [--words] · status · show · frame <seconds> [--out f.jpg] · sheet [--n 12] · ops
Plan        plan <file.json|-> · step <n> doing|done|skipped
Edit        op '<json>' · apply <file.json|-> [--delay ms] · undo · redo
Listen      notes · wait [--seconds 600] · library sfx|music|broll|styles|effects|templates|captions|fonts|voices [search words]
Finish      render [--draft] [--preset reels|youtube|small] · check <file> · stems <source> · clean [--all]
Panel       panel · stop

Every command takes -p <project> (default: the last one used) and --workspace <folder>.`); },

  async setup() { const m = await import("../engine/lib/setup.mjs"); process.exitCode = (await m.setup({ ...flags, ws })) ? 0 : 1; },
  async doctor() { const m = await import("../engine/lib/doctor.mjs"); const r = await m.doctor({ ws, json: flags.json }); if (flags.fix && !r.ok) { const s = await import("../engine/lib/setup.mjs"); await s.setup({ ws, quietSkill: true }); return C.doctor.call(null, (flags.fix = false)); } process.exitCode = r.ok ? 0 : 1; },
  async config() { if (!pos.length) return console.log(JSON.stringify(config(), null, 1)); let v = pos[1]; try { v = JSON.parse(v); } catch {} setConfig({ [pos[0]]: v ?? null }); console.log(`${pos[0]} = ${JSON.stringify(v ?? "default")}`); },
  async skill() { const m = await import("../engine/lib/skill.mjs"); const f = m[pos[0]]; if (!f) throw new Error("skill install | package | uninstall"); console.log(await f()); },

  async new() {
    if (!pos.length) throw new Error("Which video? video-editor new <video>");
    ensureWorkspace(ws); const A = await import("../engine/lib/analyze.mjs"), { ASPECTS } = await import("../engine/lib/ops.mjs"), { ensureServer } = await import("../engine/lib/server.mjs");
    const file = [pos[0], path.join(ws.RAW, pos[0])].find((f) => fs.existsSync(f)); if (!file) throw new Error(`No file at ${pos[0]}`);
    const info = await A.describe(file); if (info.kind !== "video") throw new Error("Start a project from a video; import images and sounds afterwards");
    const name = flags.name || path.parse(file).name, base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "video"; let id = base; for (let n = 2; fs.existsSync(path.join(ws.PROJECTS, id)); n++) id = `${base}-${n}`;
    const who = flags.client && (await import("../engine/lib/clients.mjs")).needClient(ws.CLIENTS, flags.client), asp = flags.aspect || who?.aspect || config().aspect; let [w, h] = ASPECTS[asp] || []; if (!w) { if (asp !== "auto") throw new Error(`aspect is one of ${Object.keys(ASPECTS).join(", ")}`); const r = info.w / info.h; [w, h] = ASPECTS[Object.keys(ASPECTS).sort((a, b) => Math.abs(Math.log(ASPECTS[a][0] / ASPECTS[a][1] / r)) - Math.abs(Math.log(ASPECTS[b][0] / ASPECTS[b][1] / r)))[0]]; }
    const dir = path.join(ws.PROJECTS, id); fs.mkdirSync(path.join(dir, "analysis"), { recursive: true });
    writeJson(path.join(dir, "project.json"), S.newProjectData(id, name, { w, h, fps: Math.round(+flags.fps || config().fps) }));
    const p = new S.Project(dir); S.setLast(dir); p.event("status", { label: `New project: ${name}` });
    if (!flags["no-panel"]) { const s = await ensureServer(ws); console.log(`PANEL http://127.0.0.1:${s.port}/?p=${id}`); }
    if (who) p.op({ op: "client.set", client: who.id }, { force: true });
    try { await C.import(); if (who) await C.brand([who.id], p); } catch (e) { p.event("warn", { label: `Import stopped: ${e.message.slice(0, 200)}` }); throw new Error(`${e.message}\nThe project "${id}" is kept. When this is fixed, continue with: video-editor import "${file}"`); }
  },
  async import() {
    const p = open(), A = await import("../engine/lib/analyze.mjs"), list = cmd === "new" ? [pos[0]] : pos; if (!list.length) throw new Error("Which file?");
    for (const f0 of list) {
      const f = [f0, path.join(ws.RAW, f0)].find((x) => fs.existsSync(x)) || (await import("../engine/lib/library.mjs")).asset(f0, "broll"), full = path.isAbsolute(f) || fs.existsSync(f) ? f : path.join(HOME, f);
      const src = await A.importMedia(p, full, ws, { copy: !flags["no-copy"], role: flags.main ? "main" : cmd === "new" ? "main" : undefined, log: logger(p) });
      if (p.load().sources[src.id]) { say(`${src.name} is already in the project as "${src.id}"`); continue; }
      const an = p.analysis(src.id) || {}; if (an.face?.found) src.focus = { x: an.face.x, y: Math.min(1, an.face.y + (an.face.size || 0) * 0.15) };
      p.op({ op: "source.add", source: src, append: src.main }, { force: true });
      say(`Imported "${src.id}": ${src.kind}, ${src.w || "-"}x${src.h || "-"}, ${src.kind === "image" ? "still" : t(src.duration)}`);
      if (src.main) { const w = p.transcripts()[src.id]; say(`Speech ${an.speech ?? "-"} dB, background ${an.floor ?? "-"} dB, ${an.loudness?.lufs ?? "-"} LUFS${an.clipped > 5 ? `, CLIPPING in ${an.clipped} places` : ""}. ${w.length} words (${an.transcript?.model}, ${an.transcript?.language}). ${an.silences?.length || 0} quiet stretches. Face ${an.face?.found ? `found at ${an.face.x}, ${an.face.y}` : "not found"}.`); }
    }
  },
  // After moving a project to another computer, or when temporary files were lost: make previews and measurements again.
  async rebuild() {
    const p = open(), A = await import("../engine/lib/analyze.mjs"); for (const s of Object.values(p.load().sources)) { const f = A.sourcePath(s, ws); if (!fs.existsSync(f)) { console.log(`Missing: ${f}`); process.exitCode = 1; continue; } const af = p.p("analysis", `${s.id}.json`), an = readJson(af, {}); if (!an.proxy || !fs.existsSync(p.p("cache", an.proxy)) || flags.force) { delete an.proxy; writeJson(af, an); } await A.analyze(p, s, f, { log: logger(p), transcribe: s.main }); }
  },
  async projects() { for (const x of S.listProjects(ws)) if (!flags.client || x.client === flags.client) console.log(`${x.id}  "${x.name}"  ${x.clips} clips, revision ${x.rev}${x.client ? `  [${x.client}]` : ""}`); },
  async clients() { const K = await import("../engine/lib/clients.mjs"), all = K.listClients(ws.CLIENTS), ps = S.listProjects(ws); if (!all.length) return console.log('No clients yet. Add one with: client new "<name>"'); for (const c of all) console.log(`${c.id}  "${c.name}"  ${ps.filter((p) => p.client === c.id).length} edits, ${K.clientFiles(ws.CLIENTS, c.id, "reference").length + c.links.length} references`); },
  // Everything Claude needs to stay on brand for one client.
  async client() {
    const K = await import("../engine/lib/clients.mjs"), L = await import("../engine/lib/library.mjs"), R = ws.CLIENTS, verb = ["new", "set", "learn", "restore"].includes(pos[0]) ? pos.shift() : "show";
    if (verb === "new") { const c = K.newClient(R, pos[0]); return console.log(`Client "${c.name}" [${c.id}] is ready: ${K.clientDir(R, c.id)}`); } if (verb === "restore") { K.hideClient(R, pos[0], false); return console.log(`${pos[0]} is back`); }
    const c = K.needClient(R, pos[0] || "");
    if (verb === "set") { K.saveClient(R, c.id, readInput(pos[1]), { captions: L.captionStyles(), voices: L.voicePresets(), music: (r) => !!L.asset(r, "music") }); return console.log(`Saved ${c.name}`); }
    if (verb === "learn") { const p = open(); K.learnFrom(R, c.id, p.load()); return console.log(`${c.name}'s look now matches "${p.load().name}"`); }
    const ps = S.listProjects(ws).filter((p) => p.client === c.id), row = (k, v) => v && console.log(`${k.padEnd(12)}${v}`);
    console.log(`${c.name} [${c.id}]`); row("Colour", c.accent); row("Handle", c.handle); row("Captions", c.captionStyle ? `saved from an edit: ${c.captionStyle.font} ${c.captionStyle.size}px` : c.captions); row("Voice", c.voice); row("Music", c.music && `${c.music} at ${c.musicGain} dB`); row("Colour look", c.grade); row("Shape", c.aspect); row("Styles", c.styles && K.styleCodes(c.styles).map((s) => s.code + (s.ready ? "" : " (build)")).join(" ")); row("Logo", c.logoAt && c.logo && `${c.logo}, ${c.logoAt}`);
    if (c.notes) console.log(`\nRules from the user:\n${c.notes}`); if (c.learned) console.log(`\nLearned from the references:\n${c.learned}`);
    for (const [k, n] of [["reference", "References"], ["brand", "Brand files"]]) { const f = K.clientFiles(R, c.id, k); if (f.length) console.log(`\n${n}:\n${f.join("\n")}`); } if (c.links.length) console.log(`\nReference links:\n${c.links.join("\n")}`); if (ps.length) console.log(`\nEdits: ${ps.map((p) => p.id).join(", ")}`);
  },
  // Puts a client's look on an edit. The logo is imported first, because the edit needs it as a source.
  async brand(who = pos, p = open()) {
    const K = await import("../engine/lib/clients.mjs"), c = K.needClient(ws.CLIENTS, who[0] || p.load().client || ""), file = c.logo && c.logoAt && K.clientFiles(ws.CLIENTS, c.id, "brand").find((f) => path.basename(f) === c.logo); let logo;
    if (file) { const A = await import("../engine/lib/analyze.mjs"), src = await A.importMedia(p, file, ws, { copy: false, log: logger(p) }); if (src.kind === "image") { logo = src.id; if (!p.load().sources[logo]) p.op({ op: "source.add", source: src, append: false }, { force: true }); } }
    const r = p.op({ op: "brand.apply", client: c.id, logo }, { force: flags.force || who !== pos }); say(`✓ ${r.label}${r.note ? ` (${r.note})` : ""}`);
  },
  async inbox() { const f = path.join(ws.root, "projects-inbox.json"), a = readJson(f, []); if (!a.length) return console.log("Nothing new was dropped into the panel."); a.forEach((x) => console.log(`${x.file}${x.client ? `  --client ${x.client}` : ""}`)); fs.rmSync(f); },

  // One line per phrase, with the word index at its start; --words lists every index.
  async transcript() {
    const p = open(), tr = p.transcripts(), tl = await timeline(p), kept = new Set(tl.words.map((w) => `${w.src}:${w.i}`));
    for (const [id, W] of Object.entries(tr)) { if (!W.length) continue; console.log(`# ${id}  (word index, source time; ~~cut~~ means not in the edit)`); let line = [];
      const flush = () => { if (!line.length) return; const all = line.every((w) => !kept.has(`${id}:${w.i}`)), txt = line.map((w) => `${flags.words ? `[${w.i}]` : ""}${!all && !kept.has(`${id}:${w.i}`) ? `~~${w.w}~~` : w.w}${w.p < 0.45 ? "(?)" : ""}`).join(" "); console.log(`${String(line[0].i).padStart(4)}-${String(line.at(-1).i).padEnd(4)} ${t(line[0].s)}–${t(line.at(-1).e)}  ${all ? `~~${txt}~~` : txt}`); line = []; };
      W.forEach((w, i) => { const pr = W[i - 1]; if (pr && w.s - pr.e > 0.5) { flush(); if (w.s - pr.e > 0.8) console.log(`          … ${(w.s - pr.e).toFixed(1)}s pause`); } line.push(w); if (/[.!?]$/.test(w.w) || line.length >= 18) flush(); }); flush(); }
  },
  async status() {
    const p = open(), j = p.load(), tl = await timeline(p); if (flags.json) return console.log(JSON.stringify({ project: j, timeline: { ...tl, words: undefined } }, null, 1));
    if (j.client) console.log(`Client: ${j.client}. Stay on brand: video-editor client ${j.client}`);
    console.log(`${j.name} [${j.id}] revision ${j.rev} · ${t(tl.duration)} · ${j.canvas.w}x${j.canvas.h}@${j.canvas.fps}`);
    const T = p.transcripts(); for (const c of tl.clips) { const w = tl.words.filter((x) => x.clip === c.id); console.log(`${c.id.padEnd(4)} ${t(c.start)}–${t(c.end)}  ${c.src} ${c.in.toFixed(2)}–${c.out.toFixed(2)}${c.speed !== 1 ? ` ${c.speed}x` : ""}${c.zoom ? ` zoom ${c.zoom.from}${c.zoom.to !== c.zoom.from ? "→" + c.zoom.to : ""}` : ""}${c.transition ? ` ⟵${c.transition.type}` : ""}  ${w.length ? `[${w[0].i}-${w.at(-1).i}] ` : ""}${w.map((x) => x.text).join(" ").slice(0, 70)}`); }
    for (const [k, l] of [["b-roll", tl.broll], ["effect", tl.effects], ["graphic", tl.graphics], ["sfx", tl.sfx], ["music", tl.music]]) for (const x of l) console.log(`${k.padEnd(8)} ${x.id.padEnd(4)} ${t(x.start)}${x.end > x.start ? `–${t(x.end)}` : ""}  ${x.src || x.template || x.type || path.basename(x.file)} ${x.params ? JSON.stringify(x.params) : ""}${x.gain != null ? `${x.gain} dB` : ""}`);
    console.log(`captions ${j.captions.enabled ? `on: ${j.captions.style.font} ${j.captions.style.size}px, ${tl.captions.length} groups` : "off"} · voice ${j.audio.voice.preset} · ${j.audio.target.lufs} LUFS`); tl.warnings.forEach((w) => console.log(`! ${w}`)); notes(p);
  },
  async ops() { const { OPS } = await import("../engine/lib/ops.mjs"); for (const [k, v] of Object.entries(OPS)) if (k !== "source.add") console.log(`${k.padEnd(16)} ${v.help}`); },
  async frame() { const p = open(), { frameAt } = await import("../engine/lib/render.mjs"), out = path.resolve(flags.out || p.p("cache", `frame-${(+pos[0]).toFixed(2)}.jpg`)); await frameAt(p, ws, +pos[0], out); console.log(out); },
  // True frames of the edit on one image, so Claude can look before exporting.
  async sheet() {
    const p = open(), { frameAt } = await import("../engine/lib/render.mjs"), { pool, ffmpeg } = await import("../engine/lib/proc.mjs"), tl = await timeline(p), n = +flags.n || 12, times = flags.at ? String(flags.at).split(",").map(Number) : Array.from({ length: n }, (_, i) => ((i + 0.5) * tl.duration) / n), d = p.p("cache/sheet"); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
    await (await import("../engine/lib/render.mjs")).ensureGraphics(p, tl, logger(p)); await pool(times, 3, (x, i) => frameAt(p, ws, x, path.join(d, `${String(i).padStart(3, "0")}.jpg`), { preset: { scale: 0.34 } }));
    const cols = Math.min(times.length, tl.canvas.w > tl.canvas.h ? 3 : 6), out = p.p("cache", "sheet.jpg"); await ffmpeg(["-i", path.join(d, "%03d.jpg"), "-vf", `tile=${cols}x${Math.ceil(times.length / cols)}:padding=6`, "-frames:v", "1", "-update", "1", out]); console.log(`${out}\ntimes: ${times.map((x) => x.toFixed(2)).join(", ")}`);
  },
  async show() { return C.status(); },

  async plan() { const p = open(), x = readInput(pos[0]); if (!Array.isArray(x.steps) || !x.steps.length) throw new Error('A plan is {"goal": "...", "steps": [{"title": "...", "stage": "Cut", "detail": "..."}]}'); const ok = ["Brief", "Cut", "Hook", "Text", "Graphics", "Sound", "Final"]; for (const s of x.steps) if (s.stage && !ok.includes(s.stage)) throw new Error(`stage must be one of ${ok.join(", ")}`); p.setPlan({ ...x, steps: x.steps.map((s) => ({ state: "todo", ...s })) }); say(`Plan with ${x.steps.length} steps is in the panel`); },
  async step() { const p = open(), pl = p.plan, i = +pos[0] - 1; if (!pl?.steps[i]) throw new Error(`No step ${pos[0]}`); if (!["todo", "doing", "done", "skipped"].includes(pos[1])) throw new Error("State is doing, done, skipped or todo"); if (pos[1] === "doing") pl.steps.forEach((s) => s.state === "doing" && (s.state = "done")); pl.steps[i].state = pos[1]; p.setPlan(pl); say(`${pl.steps[i].title}: ${pos[1]}`); notes(p); },
  async op() { const p = open(), r = p.op(readInput(pos[0]), { force: flags.force }); say(`✓ ${r.label}${r.note ? ` (${r.note})` : ""}${r.touched?.length ? `  [${r.touched.slice(0, 12).join(" ")}]` : ""}`); notes(p); },
  // Applies a list one by one. Stops at the first problem or when the user pauses; what is done stays done.
  async apply() {
    const p = open(), list = readInput(pos[0]), ops = Array.isArray(list) ? list : list.ops, delay = +(flags.delay ?? config().opDelayMs);
    for (let i = 0; i < ops.length; i++) {
      if (ops[i].step) { pos.length = 0; pos.push(ops[i].step, ops[i].state || "doing"); await C.step(); if (!ops[i].op) continue; }
      if (ops[i].say) { p.event("say", { label: String(ops[i].say) }); if (!ops[i].op) continue; }
      const { step, state, say: _s, ...op } = ops[i];
      try { const r = p.op(op, { force: flags.force }); say(`✓ ${r.label}${r.note ? ` (${r.note})` : ""}${r.touched?.length ? `  [${r.touched.slice(0, 8).join(" ")}${r.touched.length > 8 ? " …" : ""}]` : ""}`); }
      catch (e) { if (!(e instanceof S.Paused)) notes(p); else for (const n of p.takeNotes()) console.log(`NOTE FROM THE USER${n.t != null ? ` at ${t(n.t)}` : ""}: ${n.text}`); throw Object.assign(new Error(`Stopped at item ${i + 1} of ${ops.length} (${op.op}): ${e.message}\n${i} item(s) before it were applied and stay in place.`), { paused: e instanceof S.Paused }); }
      if (delay && i < ops.length - 1) await sleep(delay);
    }
    notes(p);
  },
  async say() { open().event("say", { label: pos.join(" ") }); },
  async undo() { const l = open().step("undo"); say(l ? `Undid: ${l}` : "Nothing to undo"); }, async redo() { const l = open().step("redo"); say(l ? `Redid: ${l}` : "Nothing to redo"); },
  async notes() { if (!notes(open())) say("No new notes from the user."); },
  async wait() { const p = open(), end = Date.now() + (+flags.seconds || 600) * 1000; while (Date.now() < end) { if (readJson(p.p("notes.json"), []).some((n) => !n.read)) return notes(p); await sleep(400); } say("No notes yet."); },
  async library() {
    const L = await import("../engine/lib/library.mjs"), k = pos.shift() || "sfx", q = pos.join(" ");
    if (k === "styles") { for (const s of L.styles()) console.log(`${s.code.padEnd(4)} ${s.ready ? "ready " : "build "} ${s.name}${s.near ? ` (${s.near})` : ""}${s.media ? " [needs src]" : ""}`); return; }
    if (k === "effects") { const { EFFECTS } = await import("../engine/lib/resolve.mjs"); for (const [n, e] of Object.entries(EFFECTS)) console.log(`${n.padEnd(10)} ${e.name}. ${e.note}`); return; }
    if (k === "fonts") { for (const f of Object.values(L.fonts()).sort((a, b) => (a.kind || "").localeCompare(b.kind || ""))) console.log(`${(f.mine ? "Mine" : f.kind || "Other").padEnd(12)} ${f.family}`); return; }
    if (["templates", "voices", "captions"].includes(k)) { const o = { templates: L.templates, voices: L.voicePresets, captions: L.captionStyles }[k](); for (const [n, v] of Object.entries(o)) console.log(`${n.padEnd(14)} ${v.note || ""} ${v.params ? JSON.stringify(Object.fromEntries(Object.entries(v.params).map(([a, b]) => [a, b.default]))) : k === "captions" ? `${v.font}, ${v.size}px` : ""}`); return; }
    const r = q ? L.search(k, q) : L.list(k); console.log(r.slice(0, 60).map((f) => path.relative(HOME, f).startsWith("..") ? f : path.relative(HOME, f)).join("\n") || "Nothing found");
  },
  async mix() { const p = open(), { timelineOf } = await import("../engine/lib/render.mjs"), { mix } = await import("../engine/lib/audio.mjs"), j = p.load(), m = await mix(p, j, timelineOf(p, j), ws); say(`${m.file}  ${m.lufs} LUFS, peak ${m.truePeak} dBTP`); },
  async render() {
    const p = open(), { render } = await import("../engine/lib/render.mjs"); if (p.control.paused && !flags.force) { notes(p); throw new Error("The user paused the edit. Ask before rendering."); }
    const r = await render(p, ws, { presetName: flags.draft ? "draft" : flags.preset || "reels", name: flags.name, log: logger(p), shouldStop: () => p.control.paused && !flags.force });
    console.log(`${r.file}\n${r.width}x${r.height}, ${t(r.duration)}, ${(r.size / 1e6).toFixed(1)} MB, ${r.lufs} LUFS, peak ${r.truePeak} dBTP. ${r.rendered} parts rendered, ${r.reused} reused, ${r.seconds}s.\n${r.ok ? "Checks passed: frame count, picture/sound length, loudness, peak, black frames." : `PROBLEMS: ${r.problems.join("; ")}`}`); notes(p);
  },
  async check() { const p = open(), { verify } = await import("../engine/lib/render.mjs"); console.log(JSON.stringify(await verify(path.resolve(pos[0]), await timeline(p), p.load().audio.target), null, 1)); },
  async stems() { const m = await import("../engine/lib/stems.mjs"); const p = open(); console.log(await m.separate(p, pos[0] || "main", ws, logger(p))); },
  async clean() {
    const size = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0) : 0); let freed = 0;
    // Only rebuildable files. Footage, projects and exports are never touched.
    for (const x of flags.all ? S.listProjects(ws).map((q) => new S.Project(path.join(ws.PROJECTS, q.id))) : [open()]) for (const d of ["cache/chunks", "cache/audio", "cache/render", "cache/sheet"]) { freed += size(x.p(d)); fs.rmSync(x.p(d), { recursive: true, force: true }); }
    console.log(`Freed ${(freed / 1e6).toFixed(0)} MB of temporary files.`);
  },
  async panel() { ensureWorkspace(ws); const { ensureServer } = await import("../engine/lib/server.mjs"), s = await ensureServer(ws); let id = ""; try { id = path.basename(open().dir); } catch {} console.log(`http://127.0.0.1:${s.port}/${id ? `?p=${id}` : ""}`); },
  async serve() { (await import("../engine/lib/server.mjs")).serve(ws); await new Promise(() => {}); },
  async stop() { const { running } = await import("../engine/lib/server.mjs"), s = await running(); if (s) process.kill(s.pid); console.log(s ? "Panel stopped" : "The panel was not running"); },
};

try { if (!C[cmd]) throw new Error(`Unknown command "${cmd}". Run: video-editor help`); await C[cmd](); }
catch (e) {
  fs.mkdirSync(path.join(HOME, "logs"), { recursive: true }); fs.appendFileSync(path.join(HOME, "logs/errors.log"), `${new Date().toISOString()} ${process.argv.slice(2).join(" ").slice(0, 400)}\n${e.stack}\n\n`);
  console.error(`ERROR: ${e.message}`); process.exitCode = e instanceof S.Paused || e.paused ? 3 : 1;
}
