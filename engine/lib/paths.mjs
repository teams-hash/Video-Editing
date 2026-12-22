import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const USER_DIR = process.env.VIDEO_EDITOR_USER_DIR || path.join(os.homedir(), ".video-editor");
export const WIN = process.platform === "win32";
export const MAC = process.platform === "darwin";
const exe = (n) => (WIN ? `${n}.exe` : n);

export const readJson = (p, fallback) => {
  try { return JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "")); }
  catch (e) { if (fallback !== undefined && e.code === "ENOENT") return fallback; e.message = `${p}: ${e.message}`; throw e; }
};
// Write-then-rename, so a crash never leaves a half-written file. Windows can briefly refuse the rename.
export function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, p); return; }
    catch (e) { if (i > 40 || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) { fs.rmSync(tmp, { force: true }); throw e; } sleepSync(15); }
  }
}
export const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// defaults (in git) <- this computer's settings (outside git)
export function config() {
  return { ...readJson(path.join(HOME, "config/defaults.json")), ...readJson(path.join(USER_DIR, "config.json"), {}) };
}
export function setConfig(patch) {
  const p = path.join(USER_DIR, "config.json");
  const next = { ...readJson(p, {}), ...patch };
  for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
  writeJson(p, next);
  return next;
}

export function which(name) {
  for (const d of (process.env.PATH || "").split(path.delimiter)) {
    if (!d) continue;
    const p = path.join(d, exe(name));
    try { if (fs.statSync(p).isFile()) return p; } catch {}
  }
  return null;
}

// Order: explicit config, the copy the installer put in runtime/, then PATH.
export function tool(name) {
  const c = config().tools?.[name];
  if (c && fs.existsSync(c)) return c;
  const spots = {
    ffmpeg: [path.join(HOME, "runtime/ffmpeg", exe("ffmpeg"))],
    ffprobe: [path.join(HOME, "runtime/ffmpeg", exe("ffprobe"))],
    uv: [path.join(HOME, "runtime/uv", exe("uv"))],
    python: [path.join(HOME, "runtime/python", WIN ? "Scripts/python.exe" : "bin/python")],
  }[name] || [];
  for (const s of spots) if (fs.existsSync(s)) return s;
  // Python must be our own environment, never whatever happens to be on PATH.
  return name === "python" ? null : which(name);
}

const FOLDERS = ["RAW", "PROCESSED", "EXPORTS", "projects", "clients"];
export function workspace(override) {
  const w = override || process.env.VIDEO_EDITOR_WORKSPACE || config().workspace || HOME;
  const root = path.resolve(w);
  const pick = (n) => {
    const hit = fs.existsSync(root) && fs.readdirSync(root).find((x) => x.toLowerCase() === n.toLowerCase());
    return path.join(root, hit || n);
  };
  const out = { root };
  for (const f of FOLDERS) out[f.toUpperCase()] = pick(f);
  return out;
}
export function ensureWorkspace(ws) {
  for (const f of FOLDERS) fs.mkdirSync(ws[f.toUpperCase()], { recursive: true });
  return ws;
}
