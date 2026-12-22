// Project files on disk are the single source of truth. The CLI and the panel both go through here.
import fs from "node:fs";
import path from "node:path";
import { readJson, writeJson, sleepSync, USER_DIR, workspace, HOME } from "./paths.mjs";
import { applyOp } from "./ops.mjs";
import { opContext } from "./library.mjs";
import { readClient } from "./clients.mjs";

export class Paused extends Error {}
const MAX_UNDO = 200;

export class Project {
  constructor(dir) {
    this.dir = path.resolve(dir);
    this.file = path.join(this.dir, "project.json");
    if (!fs.existsSync(this.file)) throw new Error(`No project at ${this.dir}`);
  }
  p(...a) { return path.join(this.dir, ...a); }
  load() { return readJson(this.file); }
  get control() { return readJson(this.p("control.json"), { paused: false }); }
  setControl(patch) { writeJson(this.p("control.json"), { ...this.control, ...patch }); }

  lock(fn) {
    const l = this.p(".lock");
    for (let i = 0; ; i++) {
      try { fs.writeFileSync(l, String(process.pid), { flag: "wx" }); break; }
      catch (e) {
        if (!["EEXIST", "EPERM"].includes(e.code)) throw e;
        try { if (Date.now() - fs.statSync(l).mtimeMs > 10000) fs.rmSync(l, { force: true }); } catch {}
        if (i > 1000) throw new Error("Project is locked by another process");
        sleepSync(15);
      }
    }
    try { return fn(); } finally { fs.rmSync(l, { force: true }); }
  }

  event(type, data = {}) {
    fs.appendFileSync(this.p("events.jsonl"), JSON.stringify({ ts: Date.now(), type, ...data }) + "\n");
  }

  // Applies one operation, or fails and changes nothing.
  op(op, { by = process.env.VIDEO_EDITOR_BY || "claude", force = false } = {}) {
    return this.lock(() => {
      if (by === "claude" && !force && this.control.paused)
        throw new Paused("The user pressed Pause in the panel. Stop, read their notes (video-editor notes) and ask what they want.");
      const before = this.load();
      const next = structuredClone(before);
      const res = applyOp(next, op, { ...opContext(), client: (id) => readClient(path.join(this.dir, "../../clients"), id), transcripts: this.transcripts(before), analysis: (id) => this.analysis(id) });
      next.rev = before.rev + 1;
      const h = readJson(this.p("history.json"), { undo: [], redo: [] });
      h.undo.push({ rev: before.rev, label: res.label, state: before });
      if (h.undo.length > MAX_UNDO) h.undo.shift();
      h.redo = [];
      writeJson(this.p("history.json"), h);
      writeJson(this.file, next);
      this.event("op", { rev: next.rev, by, op: op.op, label: res.label, touched: res.touched || [], note: res.note });
      return { ...res, rev: next.rev };
    });
  }

  step(dir) {
    return this.lock(() => {
      const h = readJson(this.p("history.json"), { undo: [], redo: [] });
      const e = h[dir].pop();
      if (!e) return null;
      const cur = this.load();
      h[dir === "undo" ? "redo" : "undo"].push({ rev: cur.rev, label: e.label, state: cur });
      writeJson(this.p("history.json"), h);
      writeJson(this.file, { ...e.state, rev: cur.rev + 1 });
      this.event("op", { rev: cur.rev + 1, op: dir, label: `${dir === "undo" ? "Undo" : "Redo"}: ${e.label}`, touched: [] });
      return e.label;
    });
  }

  analysis(id) { return readJson(this.p("analysis", `${id}.json`), null); }
  transcripts(proj = this.load()) {
    const t = {};
    for (const id of Object.keys(proj.sources)) t[id] = readJson(this.p("analysis", `${id}.words.json`), []);
    return t;
  }

  get plan() { return readJson(this.p("plan.json"), null); }
  setPlan(plan) { writeJson(this.p("plan.json"), plan); this.event("plan", { label: "Plan updated" }); }

  addNote(text, t) {
    const n = { ts: Date.now(), text: String(text).slice(0, 4000), t, read: false };
    this.lock(() => { const a = readJson(this.p("notes.json"), []); a.push(n); writeJson(this.p("notes.json"), a); });
    this.event("note", { label: n.text, t });
  }
  takeNotes() {
    return this.lock(() => {
      const a = readJson(this.p("notes.json"), []);
      const fresh = a.filter((n) => !n.read).map((n) => ({ ...n }));
      if (fresh.length) { a.forEach((n) => (n.read = true)); writeJson(this.p("notes.json"), a); }
      return fresh;
    });
  }
}

export function newProjectData(id, name, canvas) {
  return {
    version: 1, id, name, created: new Date().toISOString(), rev: 0, canvas,
    sources: {}, clips: [], broll: [], effects: [], graphics: [],
    captions: { enabled: false, style: readJson(path.join(HOME, "config/caption-styles.json"))["bold-pop"], fixes: {}, emphasis: [], hide: [] },
    audio: { voice: { preset: "natural" }, music: [], sfx: [], target: { lufs: -14, tp: -1 } },
    color: { brightness: 0, contrast: 1, saturation: 1, temperature: 6500 },
  };
}

const LAST = path.join(USER_DIR, "last-project.json");
export const setLast = (dir) => writeJson(LAST, { dir });
export function openProject(ref, ws = workspace()) {
  if (!ref) ref = process.env.VIDEO_EDITOR_PROJECT || readJson(LAST, {}).dir;
  if (!ref) throw new Error("No project yet. Start one with: video-editor new <video>");
  for (const d of [ref, path.join(ws.PROJECTS, ref)]) if (fs.existsSync(path.join(d, "project.json"))) return new Project(d);
  throw new Error(`No project called "${ref}" in ${ws.PROJECTS}`);
}
export function listProjects(ws = workspace()) {
  if (!fs.existsSync(ws.PROJECTS)) return [];
  return fs.readdirSync(ws.PROJECTS).filter((d) => fs.existsSync(path.join(ws.PROJECTS, d, "analysis")) && fs.existsSync(path.join(ws.PROJECTS, d, "project.json")))
    .map((d) => { const f = path.join(ws.PROJECTS, d, "project.json"); const j = readJson(f); return { id: d, name: j.name, rev: j.rev, clips: j.clips.length, client: j.client || null, modified: fs.statSync(f).mtimeMs }; })
    .sort((a, b) => b.modified - a.modified);
}
