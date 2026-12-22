import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HOME, USER_DIR, tool, readJson, which } from "./paths.mjs";
import { run } from "./proc.mjs";
import { ffmpegGaps } from "./setup.mjs";
import { detectEncoder } from "./encoder.mjs";
import { list, fonts, templates } from "./library.mjs";
import { pickModel } from "./analyze.mjs";
import { freeDisk } from "./render.mjs";
import * as skill from "./skill.mjs";

export async function doctor({ ws, json } = {}) {
  const gb = (n) => `${(n / 2 ** 30).toFixed(1)} GB`, rows = [], add = async (name, need, f) => { try { const r = await f(); rows.push({ name, state: r.warn ? "warn" : "ok", detail: r.warn || r }); } catch (e) { rows.push({ name, state: need ? "fail" : "warn", detail: e.message.split("\n")[0] }); } };
  const mustRun = async (c, a) => { if (!c) throw new Error("missing. Run: video-editor setup"); return run(c, a, { timeout: 60000 }); };
  await Promise.all([
    add("Node.js", 1, async () => process.versions.node),
    add("npm", 0, async () => { const p = path.join(path.dirname(process.execPath), "node_modules/npm/package.json"), q = path.join(path.dirname(process.execPath), "../lib/node_modules/npm/package.json"); const f = [p, q].find(fs.existsSync); if (!f) throw new Error("not found next to Node.js (only needed to update)"); return readJson(f).version; }),
    add("FFmpeg", 1, async () => { const f = tool("ffmpeg"), v = (await mustRun(f, ["-version"])).stdout.split(" ")[2], g = await ffmpegGaps(f); if (g.length) throw new Error(`${v} lacks ${g.join(", ")}. Run: video-editor setup`); return v; }),
    add("FFprobe", 1, async () => (await mustRun(tool("ffprobe"), ["-version"])).stdout.split(" ")[2]),
    add("Python + Whisper + OpenCV", 1, async () => (await mustRun(tool("python"), ["-c", "import sys,faster_whisper,cv2,numpy;print(sys.version.split()[0],'whisper',faster_whisper.__version__,'opencv',cv2.__version__)"])).stdout.trim()),
    add("Whisper model", 1, async () => { const m = pickModel(), n = `models--Systran--faster-whisper-${m}`, d = [path.join(HOME, "models"), process.env.HF_HUB_CACHE, path.join(process.env.HF_HOME || path.join(os.homedir(), ".cache/huggingface"), "hub")].filter(Boolean).find((x) => fs.existsSync(path.join(x, n))); if (!d) throw new Error(`"${m}" is not downloaded. Run: video-editor setup`); return m; }),
    add("Face finder", 0, async () => { if (!fs.existsSync(path.join(HOME, "models/face_detection_yunet_2023mar.onnx"))) throw new Error("missing; framing will use the centre"); return "ready"; }),
    add("HyperFrames", 1, async () => { const p = path.join(HOME, "node_modules/hyperframes/package.json"); if (!fs.existsSync(p)) throw new Error("missing. Run: video-editor setup"); return `${readJson(p).version}, ${Object.keys(templates()).length} templates`; }),
    add("Graphics browser", 1, async () => { const { HF_ENV } = await import("./graphics.mjs"); return (await run(process.execPath, [path.join(HOME, "node_modules/hyperframes/bin/hyperframes.mjs"), "browser", "path"], { env: HF_ENV, timeout: 60000 })).stdout.trim().split(/\r?\n/).pop(); }),
    add("Sounds and fonts", 1, async () => { const n = list("sfx").length; if (!n) throw new Error("no sound library. Run: video-editor setup"); return `${n} effects, ${list("music").length} music, ${Object.keys(fonts()).length} fonts`; }),
    add("Encoder", 0, async () => (await detectEncoder()).name),
    add("Memory", 0, async () => { const s = `${gb(os.freemem())} free of ${gb(os.totalmem())}`; return os.freemem() < 1.5 * 2 ** 30 ? { warn: `${s}; close other apps for faster renders` } : s; }),
    add("Disk", 1, async () => { const f = freeDisk(fs.existsSync(ws.root) ? ws.root : HOME); if (f < 2 * 2 ** 30) throw new Error(`only ${gb(f)} free`); return f < 10 * 2 ** 30 ? { warn: `${gb(f)} free; long videos need more` } : `${gb(f)} free`; }),
    add("Work folders", 1, async () => { for (const k of ["RAW", "PROJECTS", "EXPORTS"]) fs.accessSync(ws[k], fs.constants.W_OK); return ws.root; }),
    add("Claude skill", 0, async () => { const h = readJson(path.join(USER_DIR, "home.json"), {}); if (path.resolve(h.home || ".") !== HOME) throw new Error("points to another folder. Run: video-editor skill install"); if (!skill.installed()) throw new Error("not installed or older than this version. Run: video-editor skill install"); return "installed and connected"; }),
    add("Git", 0, async () => { if (!which("git")) throw new Error("not installed (only needed to update with git pull)"); return "found"; }),
  ]);
  const ok = !rows.some((r) => r.state === "fail"); if (json) console.log(JSON.stringify({ ok, rows }, null, 1)); else { console.log("System check"); for (const r of rows) console.log(` ${{ ok: "✓", warn: "!", fail: "✗" }[r.state]} ${r.name.padEnd(27)} ${r.detail}`); console.log(ok ? "Everything needed is working." : "Something needed is missing. Repair it with: video-editor doctor --fix"); } return { ok, rows };
}
