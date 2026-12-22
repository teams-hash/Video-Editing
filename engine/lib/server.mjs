// Local web server for the panel. Listens on this computer only. Watches project files, so any edit made anywhere shows up.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { HOME, USER_DIR, WIN, config, readJson, writeJson, workspace, ensureWorkspace } from "./paths.mjs";
import { Project, listProjects } from "./store.mjs";
import { saveLook, deleteLook } from "./looks.mjs";
import * as K from "./clients.mjs";
import { builtIn, fonts, fontList, addFont, FONT_EXT, templates, captionStyles, voicePresets, list, styles, soundKind, nice, guideDir, assetPath, VIDEO_EXT, IMAGE_EXT, AUDIO_EXT } from "./library.mjs";
import { composition } from "./graphics.mjs";
import { resolveTimeline } from "./resolve.mjs";
import { audioKey } from "./audio.mjs";
import { frameAt } from "./render.mjs";
import { lineHeight } from "./captions.mjs";

const PANEL = path.join(HOME, "visual-editor"), INFO = path.join(USER_DIR, "server.json");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".mp4": "video/mp4", ".webm": "video/webm", ".jpg": "image/jpeg", ".png": "image/png", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".otf": "font/otf", ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".flac": "audio/flac", ".aac": "audio/aac", ".mov": "video/mp4", ".m4v": "video/mp4", ".jpeg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml" };

export async function running() {
  const i = readJson(INFO, null); if (!i) return null;
  try { const r = await fetch(`http://127.0.0.1:${i.port}/api/ping`, { signal: AbortSignal.timeout(1500) }); const j = await r.json(); return j.app === "video-editor" ? { ...i, ...j } : null; } catch { return null; }
}
export async function ensureServer(ws) {
  const r = await running(); if (r && path.resolve(r.workspace) === ws.root) return r;
  if (r) { try { process.kill(r.pid); } catch {} await new Promise((s) => setTimeout(s, 300)); }
  fs.mkdirSync(path.join(HOME, "logs"), { recursive: true });
  const logf = fs.openSync(path.join(HOME, "logs/server.log"), "a");
  spawn(process.execPath, [path.join(HOME, "bin/video-editor.mjs"), "serve", "--workspace", ws.root], { detached: true, stdio: ["ignore", logf, logf], windowsHide: true, cwd: HOME }).unref();
  for (let i = 0; i < 60; i++) { await new Promise((s) => setTimeout(s, 150)); const x = await running(); if (x && path.resolve(x.workspace) === ws.root) return x; }
  throw new Error(`The panel server did not start. See ${path.join(HOME, "logs/server.log")}`);
}

function sendFile(req, res, file, cache = false) {
  let st; try { st = fs.statSync(file); if (!st.isFile()) throw 0; } catch { res.writeHead(404).end("Not found"); return; }
  const h = { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "accept-ranges": "bytes", "cache-control": cache ? "public, max-age=86400" : "no-cache" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ""); let a = 0, b = st.size - 1, code = 200;
  if (m && (m[1] || m[2])) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, st.size - +m[2]); if (a > b) { res.writeHead(416, { "content-range": `bytes */${st.size}` }).end(); return; } code = 206; h["content-range"] = `bytes ${a}-${b}/${st.size}`; }
  h["content-length"] = b - a + 1; res.writeHead(code, h); if (req.method === "HEAD") return res.end();
  const s = fs.createReadStream(file, { start: a, end: b }); s.on("error", () => res.destroy()); res.on("close", () => s.destroy()); s.pipe(res);
}
const inside = (root, rel) => { const p = path.resolve(root, "." + path.sep + rel); return p === root || p.startsWith(path.resolve(root) + path.sep) ? p : null; };
const body = (req, max = 2e6) => new Promise((ok, no) => { let s = "", n = 0; req.on("data", (d) => { n += d.length; if (n > max) { no(new Error("Too large")); req.destroy(); } else s += d; }); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch { no(new Error("Bad JSON")); } }); req.on("error", no); });

export function serve(ws = workspace()) {
  ensureWorkspace(ws);
  const watchers = new Map(); let lastUse = Date.now();
  const proj = (id) => { if (!/^[\w.-]+$/.test(id || "")) throw Object.assign(new Error("Bad project name"), { code: 400 }); return new Project(path.join(ws.PROJECTS, id)); };
  const stateOf = (p) => { const project = p.load(), analysis = {}; for (const id of Object.keys(project.sources)) { const a = p.analysis(id) || {}; analysis[id] = { strip: a.strip, proxy: a.proxy, peaks: undefined, face: a.face, loudness: a.loudness, floor: a.floor, clipped: a.clipped }; }
    return { project, analysis, plan: p.plan, control: p.control, notes: readJson(p.p("notes.json"), []), lastRender: readJson(p.p("last-render.json"), null) }; };

  // One watcher per open project: tails its event log and keeps the preview sound up to date.
  function watch(id) {
    if (watchers.has(id)) return watchers.get(id);
    const p = proj(id), ev = p.p("events.jsonl"), W = { clients: new Set(), pos: fs.existsSync(ev) ? fs.statSync(ev).size : 0, buf: "", rev: -1, stamp: "", mix: null, mixKey: "" };
    const send = (type, data) => { const m = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of W.clients) c.write(m); };
    const remix = (project) => {
      if (!project.clips.length) return; const tl = resolveTimeline(project, {}, {}), k = audioKey(project, tl); if (k === W.mixKey) return; W.mixKey = k; W.mix?.kill();
      const f = p.p("cache/audio", `mix-${k}.wav`); if (fs.existsSync(f) && fs.existsSync(f.replace(/wav$/, "json"))) return send("mix", { key: k, duration: tl.duration });
      send("mix", { pending: true }); const c = (W.mix = spawn(process.execPath, [path.join(HOME, "bin/video-editor.mjs"), "mix", "-p", p.dir, "--workspace", ws.root, "--quiet"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] })); let err = "";
      c.stderr.on("data", (d) => (err += d)); c.on("close", (code) => { if (W.mix !== c) return; W.mix = null; if (code === 0) send("mix", { key: k, duration: tl.duration }); else if (code !== null) { W.mixKey = ""; send("event", { ts: Date.now(), type: "warn", label: `Sound preview failed: ${err.slice(-300)}` }); } });
    };
    const poll = () => { try {
      if (fs.existsSync(ev)) { const size = fs.statSync(ev).size; if (size < W.pos) W.pos = 0; if (size > W.pos) { const fd = fs.openSync(ev, "r"), b = Buffer.alloc(size - W.pos); fs.readSync(fd, b, 0, b.length, W.pos); fs.closeSync(fd); W.pos = size; const parts = (W.tail ? Buffer.concat([W.tail, b]) : b); const cut = parts.lastIndexOf(10); W.tail = parts.subarray(cut + 1); for (const l of parts.subarray(0, cut + 1).toString().split("\n")) if (l) { const e = JSON.parse(l); if (e.type === "op") push(e); else send("event", e); } } }
      const st = ["project.json", "plan.json", "control.json", "notes.json"].map((f) => { try { return fs.statSync(p.p(f)).mtimeMs; } catch { return 0; } }).join(); if (st !== W.stamp) { W.stamp = st; push(); }
    } catch (e) { if (!fs.existsSync(p.file)) stop(); else if (!(e instanceof SyntaxError)) console.error(e.message); } };
    const push = (event) => { const s = stateOf(p); send("state", { ...s, event }); remix(s.project); };
    const timer = setInterval(poll, 100), stop = () => { clearInterval(timer); W.mix?.kill(); watchers.delete(id); };
    Object.assign(W, { send, stop, p, first: (res) => { const s = stateOf(p); res.write(`event: state\ndata: ${JSON.stringify(s)}\n\n`); W.mixKey = ""; remix(s.project); } });
    watchers.set(id, W); return W;
  }

  const exporting = new Set();
  const cli = (args) => new Promise((ok) => { const c = spawn(process.execPath, [path.join(HOME, "bin/video-editor.mjs"), ...args, "--workspace", ws.root], { windowsHide: true, env: { ...process.env, VIDEO_EDITOR_BY: "you" }, stdio: ["ignore", "pipe", "pipe"] }); let out = "", err = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (err += d)); c.on("error", (e) => ok({ code: 1, out, err: e.message })); c.on("close", (code) => ok({ code, out, err })); });
  const port = () => server.address().port;
  const server = http.createServer(async (req, res) => {
    lastUse = Date.now(); const u = new URL(req.url, "http://x"), seg = u.pathname.split("/").filter(Boolean).map(decodeURIComponent), json = (o, c = 200) => res.writeHead(c, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(o));
    try {
      // Only this computer's own pages may talk to the editor (blocks DNS rebinding and other websites).
      if (![`127.0.0.1:${port()}`, `localhost:${port()}`].includes(req.headers.host)) return json({ error: "Forbidden" }, 403);
      if (req.method === "POST" || req.method === "PUT") { const o = req.headers.origin; if (req.headers["x-video-editor"] !== "1" || (o && ![`http://127.0.0.1:${port()}`, `http://localhost:${port()}`].includes(o))) return json({ error: "Forbidden" }, 403); }
      else if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "Method" }, 405);
      if (seg[0] === "api") return await api(req, res, u, seg.slice(1), json);
      if (seg[0] === "shared" && seg[1] === "resolve.mjs") return sendFile(req, res, path.join(HOME, "engine/lib/resolve.mjs"));
      if (seg[0] === "fonts") { const f = Object.values(fonts()).find((x) => x.file === seg[1])?.path; return f ? sendFile(req, res, f, true) : json({ error: "No such font" }, 404); }
      if (seg[0] === "media") { const f = inside(proj(seg[1]).p("cache"), seg.slice(2).join("/")); return f ? sendFile(req, res, f) : json({ error: "Bad path" }, 400); }
      if (seg[0] === "guide") { const g = guideDir(), f = g && inside(path.join(g, "guide"), seg.slice(1).join("/") || "index.html"); return f ? sendFile(req, res, f) : json({ error: "The style guide is not installed on this computer" }, 404); }
      if (seg[0] === "exports") { const p = proj(seg[1]), r = readJson(p.p("last-render.json"), null); return r ? sendFile(req, res, r.file) : json({ error: "No render" }, 404); }
      if (seg[0] === "gfx") { const p = proj(seg[1]), project = p.load(), tl = resolveTimeline(project, p.transcripts(project), {}), g = tl.graphics.find((x) => x.id === seg[2]); if (!g) return json({ error: "No graphic" }, 404); const f = inside(composition(p, g, tl.canvas).dir, seg.slice(3).join("/") || "index.html"); return f ? sendFile(req, res, f) : json({ error: "Bad path" }, 400); }
      const f = inside(PANEL, seg.join("/") || "index.html"); return f ? sendFile(req, res, f) : json({ error: "Bad path" }, 400);
    } catch (e) { if (!res.headersSent) json({ error: e.message }, e.code === 400 ? 400 : /^No project/.test(e.message) ? 404 : 422); else res.destroy(); }
  });

  async function api(req, res, u, seg, json) {
    const id = u.searchParams.get("p");
    if (seg[0] === "ping") return json({ app: "video-editor", pid: process.pid, workspace: ws.root, version: readJson(path.join(HOME, "package.json")).version });
    if (seg[0] === "home") {
      const files = (d, re) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => re.test(f)).map((f) => { const s = fs.statSync(path.join(d, f)); return { name: f, size: s.size, modified: s.mtimeMs }; }).sort((a, b) => b.modified - a.modified).slice(0, 60) : []);
      const ps = listProjects(ws).map((p) => { const d = path.join(ws.PROJECTS, p.id), pr = readJson(path.join(d, "project.json")), a = pr.clips[0] && readJson(path.join(d, "analysis", `${pr.clips[0].src}.json`), null); return { ...p, strip: a?.strip && { ...a.strip, src: pr.clips[0].src }, in: pr.clips[0]?.in, rendered: fs.existsSync(path.join(d, "last-render.json")) }; });
      return json({ projects: ps, raw: files(ws.RAW, VIDEO_EXT), exports: [["", ws.EXPORTS], ...(fs.existsSync(ws.EXPORTS) ? fs.readdirSync(ws.EXPORTS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => [d.name, path.join(ws.EXPORTS, d.name)]) : [])].flatMap(([client, d]) => files(d, VIDEO_EXT).map((f) => ({ ...f, client }))).sort((a, b) => b.modified - a.modified), clients: K.listClients(ws.CLIENTS).map((c) => ({ id: c.id, name: c.name, accent: c.accent, logo: c.logo, styles: c.styles })), workspace: ws.root });
    }
    if (seg[0] === "library") return json({ sfx: list("sfx").map((f) => ({ ref: f, name: nice(f), kind: soundKind(f) })), music: list("music").map((f) => ({ ref: f, name: nice(f), kind: "Music" })), styles: styles(), guide: !!guideDir(), captions: captionStyles(), voices: voicePresets(), templates: templates(), fonts: fontList(), lineHeight });
    if (seg[0] === "look" && req.method === "POST") { const b = await body(req); if (b.remove) { deleteLook(b); return json({ ok: true }); } return json({ name: saveLook(b, { fonts: fonts(), builtIn: builtIn() }) }); }
    if (seg[0] === "client") {
      const R = ws.CLIENTS, cid = u.searchParams.get("id"), full = (c) => ({ ...c, codes: K.styleCodes(c.styles), grades: K.GRADES, folder: K.clientDir(R, c.id), ...Object.fromEntries(Object.keys(K.KINDS).map((k) => [k, K.clientFiles(R, c.id, k).map((f) => path.basename(f))])) });
      if (req.method === "GET") { const c = K.readClient(R, cid); if (!c || c.removed) return json({ error: "Unknown client" }, 404); if (!seg[1]) return json(full(c)); const f = K.clientFiles(R, cid, seg[1] in K.KINDS ? seg[1] : "brand").find((x) => path.basename(x) === u.searchParams.get("name")); return f ? sendFile(req, res, f) : json({ error: "No such file" }, 404); }
      const b = await body(req); if (seg[1] === "new") return json(full(K.newClient(R, b.name)));
      if (seg[1] === "save") return json(full(K.saveClient(R, cid, b, { captions: captionStyles(), voices: voicePresets(), music: (r) => list("music").includes(r) })));
      if (seg[1] === "learn") return json(full(K.learnFrom(R, cid, proj(b.project).load()))); if (seg[1] === "remove") { K.hideClient(R, cid); return json({ ok: true }); } if (seg[1] === "hide") { K.hideFile(R, cid, b.kind, b.name); return json(full(K.readClient(R, cid))); }
      return json({ error: "Unknown request" }, 404);
    }
    // Files the person can add: what is in RAW and the b-roll folders. Nothing outside those can be read or imported.
    const own = id && fs.existsSync(path.join(ws.PROJECTS, path.basename(id), "project.json")) ? K.readClient(ws.CLIENTS, readJson(path.join(ws.PROJECTS, path.basename(id), "project.json")).client) : null, brand = own ? K.clientFiles(ws.CLIENTS, own.id, "brand") : [];
    const pool = () => [...brand, ...["RAW"].flatMap((k) => fs.readdirSync(ws[k]).map((f) => path.join(ws[k], f))), ...list("broll")].filter((f) => VIDEO_EXT.test(f) || IMAGE_EXT.test(f));
    if (seg[0] === "files") return json(pool().map((f) => ({ ref: f, name: path.basename(f), kind: IMAGE_EXT.test(f) ? "image" : "video", brand: brand.includes(f), at: fs.statSync(f).mtimeMs })).sort((a, b) => b.brand - a.brand || b.at - a.at).slice(0, 400));
    if (seg[0] === "raw") { const r = u.searchParams.get("ref"); return pool().includes(r) || list("sfx").includes(r) || list("music").includes(r) ? sendFile(req, res, r) : json({ error: "Not in the library" }, 404); }
    if (seg[0] === "font" && req.method === "PUT") {
      const name = path.basename(u.searchParams.get("name") || ""); if (!FONT_EXT.test(name)) return json({ error: "Choose a .ttf or .otf font file" }, 415); const parts = []; let size = 0;
      for await (const c of req) { if ((size += c.length) > 2e7) return json({ error: "That font file is too big (20 MB at most)" }, 413); parts.push(c); }
      const tmp = path.join(os.tmpdir(), `ve-font-${process.pid}-${Date.now()}`); fs.writeFileSync(tmp, Buffer.concat(parts)); try { return json({ family: addFont(tmp, name) }); } finally { fs.rmSync(tmp, { force: true }); }
    }
    if (seg[0] === "upload" && req.method === "PUT") {
      const name = path.basename(u.searchParams.get("name") || "").replace(/[<>:"|?*\x00-\x1f]/g, ""); if (![VIDEO_EXT, IMAGE_EXT, AUDIO_EXT].some((r) => r.test(name)) && !(u.searchParams.get("to") in K.KINDS && /\.(pdf|txt|md)$/i.test(name))) return json({ error: "Not a video, image or audio file" }, 415);
      const to = u.searchParams.get("to"), who = u.searchParams.get("client"), cl = who ? K.readClient(ws.CLIENTS, who) : null; if (who && !cl) return json({ error: "Unknown client" }, 404); if (to in K.KINDS && !cl) return json({ error: "Choose a client first" }, 400);
      const dir = to in K.KINDS ? path.join(K.clientDir(ws.CLIENTS, who), K.KINDS[to]) : AUDIO_EXT.test(name) && ["sfx", "music"].includes(to) ? path.join(HOME, "assets", to === "sfx" ? "sound-effects/mine" : "music/mine") : ws.RAW; fs.mkdirSync(dir, { recursive: true });
      let dst = path.join(dir, name); for (let n = 2; fs.existsSync(dst); n++) dst = path.join(dir, `${path.parse(name).name}-${n}${path.extname(name)}`); const tmp = dst + ".part", w = fs.createWriteStream(tmp);
      req.pipe(w); req.on("aborted", () => { w.destroy(); fs.rmSync(tmp, { force: true }); }); await new Promise((ok, no) => { w.on("finish", ok); w.on("error", no); }); fs.renameSync(tmp, dst);
      if (to) return json({ ok: true, file: dst, name: path.basename(dst) });
      const inbox = path.join(ws.root, "projects-inbox.json"), a = readJson(inbox, []); a.push({ ts: Date.now(), file: dst, ...(cl && { client: cl.id }) }); writeJson(inbox, a); return json({ ok: true, file: dst, name: path.basename(dst) });
    }
    if (seg[0] === "events") { const w = watch(id); res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" }); res.write("retry: 1000\n\n"); w.clients.add(res); w.first(res); const hb = setInterval(() => res.write(": hi\n\n"), 15000); res.on("close", () => { clearInterval(hb); w.clients.delete(res); if (!w.clients.size) setTimeout(() => !w.clients.size && w.stop(), 5000); }); return; }
    const p = proj(id);
    if (req.method === "GET") {
      if (seg[0] === "state") return json(stateOf(p));
      if (seg[0] === "transcripts") return json(p.transcripts());
      if (seg[0] === "peaks") return json((p.analysis(u.searchParams.get("src")) || {}).peaks || []);
      if (seg[0] === "log") { const f = p.p("events.jsonl"); return json(fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").slice(-4000).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e && !e.quiet && !(e.type === "status" && e.progress > 0)).slice(-300) : []); }
      if (seg[0] === "frame") { const out = p.p("cache", "true-frame.jpg"); await frameAt(p, ws, +u.searchParams.get("t") || 0, out, { preset: { scale: 0.6 } }); return sendFile(req, res, out); }
    } else {
      const b = await body(req);
      if (seg[0] === "op") return json(p.op(b, { by: "you" }));
      if (seg[0] === "import") {
        if (!pool().includes(b.ref)) return json({ error: "That file is not in RAW or a b-roll folder" }, 404);
        const r = await cli(["import", b.ref, "-p", p.dir]), m = /(?:Imported|as) "([^"]+)"/.exec(r.out); if (r.code || !m) throw new Error(r.err.trim().split("\n").pop() || "The file could not be imported"); return json({ id: m[1] });
      }
      if (seg[0] === "brand") { const c = K.readClient(ws.CLIENTS, b.client); if (!c) return json({ error: "Unknown client" }, 404); const r = await cli(["brand", c.id, "--force", "-p", p.dir]); if (r.code) throw new Error(r.err.trim().split("\n").pop() || "The brand could not be applied"); return json({ ok: true, note: /\((could not[^)]*)\)/.exec(r.out)?.[1] }); }
      if (seg[0] === "export") {
        if (exporting.has(id)) return json({ error: "An export is already running" }, 409); if (!["reels", "youtube", "small", "draft"].includes(b.preset)) return json({ error: "Unknown preset" }, 400);
        exporting.add(id); cli(["render", "--preset", b.preset, "--force", "-p", p.dir]).then((r) => { exporting.delete(id); if (r.code) p.event("warn", { label: `Export stopped: ${r.err.trim().split("\n").pop().slice(0, 300)}` }); }); return json({ ok: true });
      }
      if (seg[0] === "undo" || seg[0] === "redo") return json({ label: p.step(seg[0]) });
      if (seg[0] === "pause") { p.setControl({ paused: !!b.paused }); p.event("control", { label: b.paused ? "You paused the edit" : "You resumed the edit", paused: !!b.paused }); return json({ ok: true }); }
      if (seg[0] === "note") { if (!b.text?.trim()) return json({ error: "Empty note" }, 400); p.addNote(b.text.trim(), b.t); return json({ ok: true }); }
      if (seg[0] === "verdict") { p.setControl({ verdict: b.approved ? "approved" : "changes", verdictRev: p.load().rev }); p.addNote(b.approved ? "Approved: this version is good to export." : "Sent back: please look at my notes and revise."); return json({ ok: true }); }
    }
    json({ error: "Not found" }, 404);
  }

  const start = (pt, tries) => { server.once("error", (e) => (e.code === "EADDRINUSE" && tries ? start(pt + 1, tries - 1) : (console.error(e.message), process.exit(1)))); server.listen(pt, "127.0.0.1", () => { writeJson(INFO, { port: port(), pid: process.pid }); console.log(new Date().toISOString(), `panel on http://127.0.0.1:${port()}`); }); };
  start(config().port, 20);
  setInterval(() => { if (![...watchers.values()].some((w) => w.clients.size) && Date.now() - lastUse > 2 * 3600e3) process.exit(0); }, 60000);
  return server;
}
