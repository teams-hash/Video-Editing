// Installs whatever this computer is missing, inside this folder where possible. Safe to run again at any time.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { HOME, USER_DIR, WIN, MAC, tool, which, ensureWorkspace, readJson } from "./paths.mjs";
import { run } from "./proc.mjs";

const RT = path.join(HOME, "runtime"), DL = path.join(RT, "downloads");
const sha = (f) => { const h = crypto.createHash("sha256"), fd = fs.openSync(f, "r"), b = Buffer.alloc(1 << 20); let n; while ((n = fs.readSync(fd, b, 0, b.length)) > 0) h.update(b.subarray(0, n)); fs.closeSync(fd); return h.digest("hex"); };
async function get(url, name, want) {
  fs.mkdirSync(DL, { recursive: true }); const out = path.join(DL, name); let err;
  for (let i = 0; i < 3; i++) try {
    const r = await fetch(url, { signal: AbortSignal.timeout(900000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const w = fs.createWriteStream(out); for await (const c of r.body) if (!w.write(c)) await new Promise((k) => w.once("drain", k)); await new Promise((k, x) => w.end((e) => (e ? x(e) : k())));
    if (want && sha(out) !== want.toLowerCase()) throw new Error(`the download of ${name} is damaged (checksum differs)`); return out;
  } catch (e) { err = e; await new Promise((k) => setTimeout(k, 1500 * (i + 1))); }
  throw new Error(`Could not download ${url}: ${err.message}`);
}
const text = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return (await r.text()).trim(); };
const TAR = WIN ? path.join(process.env.SystemRoot || "C:\\Windows", "System32\\tar.exe") : "tar";
async function unpack(file, dir) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); if (!WIN && file.endsWith(".zip")) await run("unzip", ["-q", "-o", file, "-d", dir]); else await run(TAR, ["-xf", file, "-C", dir]); }
const find = (d, n) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { const r = find(p, n); if (r) return r; } else if (e.name === n) return p; } };

export const FILTERS = ["ass", "xfade", "overlay", "perspective", "afftdn", "deesser", "acompressor", "alimiter", "ebur128", "zscale", "colortemperature", "atempo", "blackdetect"];
export async function ffmpegGaps(bin) {
  try { const f = (await run(bin, ["-hide_banner", "-filters"])).stdout, e = (await run(bin, ["-hide_banner", "-encoders"])).stdout, d = (await run(bin, ["-hide_banner", "-decoders"])).stdout;
    return [...FILTERS.filter((x) => !new RegExp(` ${x} `).test(f)), ...(/libx264 /.test(e) ? [] : ["libx264"]), ...(/libvpx-vp9 /.test(d) ? [] : ["libvpx-vp9"])]; } catch { return ["(does not run)"]; }
}
async function ffmpegStep() {
  const have = tool("ffmpeg"); if (have && tool("ffprobe")) { const g = await ffmpegGaps(have); if (!g.length) return `reusing ${have}`; console.log(`   the installed FFmpeg lacks ${g.join(", ")}; adding a full one for the editor only`); }
  const dir = path.join(RT, "ffmpeg"), put = (tmp) => { fs.mkdirSync(dir, { recursive: true }); for (const n of ["ffmpeg", "ffprobe"]) { const e = WIN ? `${n}.exe` : n, s = find(tmp, e); if (s) { fs.copyFileSync(s, path.join(dir, e)); fs.chmodSync(path.join(dir, e), 0o755); } } };
  const tmp = path.join(RT, "tmp-ffmpeg");
  if (WIN) { const u = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"; await unpack(await get(u, "ffmpeg.zip", (await text(u + ".sha256")).split(/\s/)[0]), tmp); put(tmp); }
  else if (MAC) for (const n of ["ffmpeg", "ffprobe"]) { await unpack(await get(`https://ffmpeg.martin-riedl.de/redirect/latest/macos/${process.arch === "arm64" ? "arm64" : "amd64"}/release/${n}.zip`, `${n}.zip`), tmp); put(tmp); }
  else throw new Error("Install FFmpeg with your package manager (it needs libass, libx264, libvpx and zimg), then run setup again");
  fs.rmSync(tmp, { recursive: true, force: true }); const bin = path.join(dir, WIN ? "ffmpeg.exe" : "ffmpeg"), g = await ffmpegGaps(bin); if (g.length) throw new Error(`The downloaded FFmpeg lacks ${g.join(", ")}`); return `installed in ${dir}`;
}
async function uvStep() {
  const have = tool("uv"); if (have) return have;
  const t = WIN ? `uv-${process.arch === "arm64" ? "aarch64" : "x86_64"}-pc-windows-msvc.zip` : MAC ? `uv-${process.arch === "arm64" ? "aarch64" : "x86_64"}-apple-darwin.tar.gz` : `uv-${process.arch === "arm64" ? "aarch64" : "x86_64"}-unknown-linux-gnu.tar.gz`, u = `https://github.com/astral-sh/uv/releases/latest/download/${t}`;
  const tmp = path.join(RT, "tmp-uv"), dir = path.join(RT, "uv"), e = WIN ? "uv.exe" : "uv"; await unpack(await get(u, t, (await text(u + ".sha256")).split(/\s/)[0]), tmp); fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(find(tmp, e), path.join(dir, e)); fs.chmodSync(path.join(dir, e), 0o755); fs.rmSync(tmp, { recursive: true, force: true }); return path.join(dir, e);
}
async function pythonStep(flags) {
  const uv = await uvStep(), env = path.join(RT, "python"), opt = { env: { UV_PYTHON_INSTALL_DIR: path.join(RT, "python-base"), UV_LINK_MODE: "copy", VIRTUAL_ENV: env }, timeout: 1800000 };
  if (!tool("python")) await run(uv, ["venv", "--python", "3.12", "--allow-existing", env], opt);
  const py = path.join(env, WIN ? "Scripts/python.exe" : "bin/python"), stamp = path.join(env, ".requirements"), req = path.join(HOME, "engine/py/requirements.txt"), want = fs.readFileSync(req, "utf8");
  if (!fs.existsSync(stamp) || fs.readFileSync(stamp, "utf8") !== want) { await run(uv, ["pip", "install", "--python", py, "-r", req], opt); fs.writeFileSync(stamp, want); }
  if (flags["with-stems"]) await run(uv, ["pip", "install", "--python", py, "demucs", "soundfile"], opt); return `${(await run(py, ["--version"])).stdout.trim()} in its own environment`;
}
async function npmStep() {
  const ok = ["hyperframes", "gsap"].every((n) => { const p = path.join(HOME, "node_modules", n, "package.json"); return fs.existsSync(p) && readJson(p).version === readJson(path.join(HOME, "package.json")).dependencies[n]; });
  if (ok) return "already installed"; const cli = [path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js"), path.join(path.dirname(process.execPath), "../lib/node_modules/npm/bin/npm-cli.js")].find(fs.existsSync), args = [fs.existsSync(path.join(HOME, "package-lock.json")) ? "ci" : "install", "--no-audit", "--no-fund"];
  if (cli) await run(process.execPath, [cli, ...args], { cwd: HOME, timeout: 900000 }); else if (!WIN && which("npm")) await run(which("npm"), args, { cwd: HOME, timeout: 900000 }); else throw new Error("npm was not found next to Node.js"); return "installed";
}
const FACE = ["https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx", "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"];
async function modelStep() {
  const { pickModel } = await import("./analyze.mjs"), f = path.join(HOME, "models/face_detection_yunet_2023mar.onnx"); if (!fs.existsSync(f)) { const d = await get(FACE[0], "yunet.onnx", FACE[1]); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(d, f); }
  const m = pickModel(); await run(tool("python"), [path.join(HOME, "engine/py/transcribe.py"), "--check", "-", m, "auto", path.join(HOME, "models"), "4"], { timeout: 1800000 }); return `Whisper ${m} and face finder ready`;
}
export async function setup(flags = {}) {
  console.log(`Setting up on ${os.type()} ${os.release()} (${process.arch}), Node ${process.versions.node}\n`);
  const steps = [["Program libraries (HyperFrames, GSAP)", npmStep], ["FFmpeg", ffmpegStep], ["Python for speech and faces", () => pythonStep(flags)], ["AI models", modelStep],
    ["Browser for animated graphics", async () => { const { HF_ENV } = await import("./graphics.mjs"); await run(process.execPath, [path.join(HOME, "node_modules/hyperframes/bin/hyperframes.mjs"), "browser", "ensure"], { env: HF_ENV, timeout: 900000 }); return "ready"; }],
    ["Sound library", async () => `${(await import("./sounds.mjs")).makeSounds().length} new sounds`], ["Folders", async () => { ensureWorkspace(flags.ws); return flags.ws.root; }],
    ["Graphics card check", async () => (await (await import("./encoder.mjs")).detectEncoder(true)).name], ["Claude skill", async () => { const s = await import("./skill.mjs"); s.link(); return flags["skip-skill"] ? "skipped" : await s.install(); }]];
  let bad = 0; const failed = new Set();
  for (const [n, f] of steps) { process.stdout.write(`• ${n} … `); try { console.log(await f()); } catch (e) { bad++; failed.add(n); console.log(`FAILED\n   ${e.message}`); } }
  fs.rmSync(DL, { recursive: true, force: true }); console.log(""); const { doctor } = await import("./doctor.mjs"), r = await doctor({ ws: flags.ws });
  console.log(bad || !r.ok ? "\nSetup did not finish. Fix the lines above and run it again; finished steps are kept." : "\nReady. Open Claude Code and type /video-editor"); return !bad && r.ok;
}
