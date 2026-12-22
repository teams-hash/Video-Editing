import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { HOME, config, tool, writeJson, readJson } from "./paths.mjs";
import { ffmpeg, ffmpegProgress, probe, run } from "./proc.mjs";
import { IMAGE_EXT, VIDEO_EXT, AUDIO_EXT } from "./library.mjs";
import { encoderArgs } from "./encoder.mjs";

export const PCM_RATE = 48000;

export function fingerprint(file) {
  const st = fs.statSync(file), h = crypto.createHash("sha1").update(String(st.size)), fd = fs.openSync(file, "r");
  try { const b = Buffer.alloc(65536); for (const pos of [0, Math.max(0, st.size - 65536)]) h.update(b.subarray(0, fs.readSync(fd, b, 0, 65536, pos))); } finally { fs.closeSync(fd); }
  return h.digest("hex").slice(0, 16);
}

export async function describe(file) {
  const j = await probe(file);
  const v = j.streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic), a = j.streams.find((s) => s.codec_type === "audio");
  const image = IMAGE_EXT.test(file);
  if (!v && !a) throw new Error("No video or audio in this file");
  let w = v?.width, h = v?.height;
  const rot = Math.abs(+(v?.side_data_list?.find((d) => d.rotation != null)?.rotation ?? v?.tags?.rotate ?? 0));
  if (rot % 180 === 90) [w, h] = [h, w];
  const [n, d] = (v?.avg_frame_rate || "0/1").split("/").map(Number);
  return { kind: image ? "image" : v ? "video" : "audio", duration: image ? 3600 : +(+(v?.duration ?? j.format.duration ?? 0)).toFixed(4) || +j.format.duration, w, h, fps: d ? +(n / d).toFixed(3) : 0, codec: v?.codec_name, ...(image && /rgba|bgra|argb|abgr|ya\d|yuva|gbrap|pal8/.test(v?.pix_fmt || "") && { alpha: true }), hasAudio: !!a, hdr: ["smpte2084", "arib-std-b67"].includes(v?.color_transfer) };
}

// Energy per 20 ms from 16 kHz mono PCM. Gate is relative to this recording, so quiet voices are not cut.
export function measureSpeech(pcmFile) {
  const b = fs.readFileSync(pcmFile), x = new Int16Array(b.buffer, b.byteOffset, b.length >> 1), H = 320, n = Math.floor(x.length / H);
  const db = new Float32Array(n), peaks = []; let clipped = 0, run3 = 0;
  for (let i = 0; i < n; i++) {
    let s = 0, pk = 0;
    for (let k = i * H; k < (i + 1) * H; k++) { const v = Math.abs(x[k]); s += v * v; if (v > pk) pk = v; if (v >= 32700) { if (++run3 === 3) clipped++; } else run3 = 0; }
    db[i] = 10 * Math.log10(s / H / 1073741824 + 1e-12); peaks.push(Math.round((pk / 32768) * 100) / 100);
  }
  const sorted = Float32Array.from(db).sort(), pc = (q) => sorted[Math.min(n - 1, Math.floor(q * n))] ?? -90;
  const floor = Math.max(-90, pc(0.08)), speech = pc(0.85), gate = Math.min(floor + Math.max(5, (speech - floor) * 0.33), speech - 8);
  const sil = []; let st = -1, loud = 0;
  for (let i = 0; i <= n; i++) {
    const quiet = i < n && db[i] < gate;
    if (quiet) { if (st < 0) st = i; loud = 0; }
    else if (st >= 0 && (i === n || ++loud > 2)) { const e = i - (i === n ? 0 : 2); if (e - st >= 6) sil.push([+(st * 0.02).toFixed(3), +(e * 0.02).toFixed(3)]); st = -1; loud = 0; }
  }
  return { floor: +floor.toFixed(1), speech: +speech.toFixed(1), gate: +gate.toFixed(1), silences: sil, peaks, clipped };
}

export async function loudness(file) {
  const { stderr } = await ffmpeg(["-i", file, "-map", "0:a:0", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { keepLog: true });
  const g = (re) => { const m = [...stderr.matchAll(re)].pop(); return m && m[1] !== "-inf" ? +m[1] : null; };
  return { lufs: g(/I:\s+(-?[\d.]+|-inf) LUFS/g), lra: g(/LRA:\s+(-?[\d.]+) LU/g), truePeak: g(/Peak:\s+(-?[\d.]+|-inf) dBFS/g) };
}

export function pickModel() {
  const c = config().whisperModel; if (c !== "auto") return c;
  const gb = os.totalmem() / 2 ** 30;
  return gb >= 12 ? "small" : gb >= 7 ? "base" : "tiny";
}

// Bring a file into the project: safe copy in RAW, then everything the editor needs to know about it.
export async function importMedia(proj, file, ws, { copy = true, role, log = () => {} } = {}) {
  file = path.resolve(file);
  if (!fs.existsSync(file)) throw new Error(`No file at ${file}`);
  if (![VIDEO_EXT, IMAGE_EXT, AUDIO_EXT].some((r) => r.test(file))) throw new Error(`Not a video, image or audio file: ${file}`);
  const info = await describe(file).catch((e) => { throw new Error(`Cannot read ${path.basename(file)}; it may be damaged or still copying. ${e.message}`); });
  const main = role ? role === "main" : info.kind === "video" && !Object.keys(proj.load().sources).length;
  if (main && copy && !path.resolve(file).toLowerCase().startsWith(path.resolve(ws.RAW).toLowerCase() + path.sep)) {
    let dst = path.join(ws.RAW, path.basename(file));
    if (fs.existsSync(dst) && fingerprint(dst) !== fingerprint(file)) dst = path.join(ws.RAW, `${path.parse(file).name}-${fingerprint(file).slice(0, 6)}${path.extname(file)}`);
    if (!fs.existsSync(dst)) { log("status", { label: `Copying ${path.basename(file)} into RAW` }); await fs.promises.copyFile(file, dst + ".part"); fs.renameSync(dst + ".part", dst); }
    file = dst;
  }
  const print = fingerprint(file), have = Object.values(proj.load().sources).find((s) => s.fingerprint === print);
  if (have) return have;
  const srcs = proj.load().sources; let id = main && !srcs.main ? "main" : null;
  if (!id) { const base = path.parse(file).name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "clip"; id = base; for (let n = 2; srcs[id]; n++) id = `${base}-${n}`; }
  const rel = path.relative(ws.root, file), src = { id, name: path.basename(file), path: rel.startsWith("..") || path.isAbsolute(rel) ? file : rel.replace(/\\/g, "/"), main, fingerprint: print, ...info };
  await analyze(proj, src, file, { log, transcribe: main });
  return src;
}

export const sourcePath = (src, ws) => (path.isAbsolute(src.path) ? src.path : path.join(ws.root, src.path));

export async function analyze(proj, src, file, { log = () => {}, transcribe = true } = {}) {
  const A = (f) => proj.p("analysis", f), cache = proj.p("cache"), c = config();
  for (const d of ["analysis", "cache", "cache/thumbs"]) fs.mkdirSync(proj.p(d), { recursive: true });
  const an = readJson(A(`${src.id}.json`), {}), save = () => writeJson(A(`${src.id}.json`), an);
  const say = (label, p) => log("status", { label, progress: p, src: src.id });
  if (src.kind === "image") {
    const ext = src.alpha ? "png" : "jpg", px = path.join(cache, `${src.id}.proxy.${ext}`); await ffmpeg(["-i", file, "-vf", "scale='min(1280,iw)':-2", "-frames:v", "1", "-update", "1", px]); an.proxy = `${src.id}.proxy.${ext}`;
    // Phone photos are often stored sideways; the decoded picture tells the truth.
    const v = (await probe(px)).streams[0]; if (v.width > v.height !== src.w > src.h && src.w !== src.h) [src.w, src.h] = [src.h, src.w]; save(); return an;
  }
  const jobs = [];
  if (src.kind === "video" && !an.proxy) jobs.push((async () => {
    say(`Building the preview copy of ${src.name}`, 0);
    const s = c.proxyShortSide, vf = [src.hdr && "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv", `scale=${src.w < src.h ? `${s}:-2` : `-2:${s}`}:out_range=tv:out_color_matrix=bt709`, `fps=${Math.min(60, Math.round(src.fps) || 30)}`, "format=yuv420p", "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"].filter(Boolean).join(",");
    const out = path.join(cache, `${src.id}.proxy.mp4`); let last = 0;
    const go = (enc) => ffmpegProgress(["-i", file, "-map", "0:v:0", "-an", "-vf", vf, ...enc, "-g", "15", "-movflags", "+faststart", out + ".part.mp4"], src.duration, (p) => { if (p - last > 0.04) { last = p; say(`Building the preview copy of ${src.name}`, p); } });
    const hw = await encoderArgs("proxy");
    try { await go(hw); } catch { await go(["-c:v", "libx264", "-preset", "veryfast", "-crf", "25"]); }
    fs.renameSync(out + ".part.mp4", out); an.proxy = `${src.id}.proxy.mp4`;
    const step = Math.max(0.5, src.duration / 400), cols = 20, count = Math.ceil(src.duration / step), rows = Math.ceil(count / cols), tw = Math.round((90 * src.w) / src.h / 2) * 2;
    await ffmpeg(["-i", out, "-vf", `fps=1/${step}:round=up,scale=${tw}:90,tile=${cols}x${rows}`, "-frames:v", "1", "-q:v", "4", path.join(cache, `${src.id}.strip.jpg`)]);
    an.strip = { file: `${src.id}.strip.jpg`, step, cols, rows, w: tw, h: 90 };
    const { stderr } = await ffmpeg(["-i", out, "-vf", "select='gt(scene,0.3)',showinfo", "-an", "-f", "null", "-"], { keepLog: true });
    an.scenes = [...stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => +m[1]); save();
    const model = path.join(HOME, "models/face_detection_yunet_2023mar.onnx"), py = tool("python");
    if (py && fs.existsSync(model)) { try { an.face = JSON.parse((await run(py, [path.join(HOME, "engine/py/faces.py"), out, model], { timeout: 180000 })).stdout.trim().split("\n").pop()); save(); } catch (e) { log("warn", { label: `Face search skipped: ${e.message.slice(0, 160)}` }); } }
  })());
  if (src.hasAudio) jobs.push((async () => {
    const pcm = path.join(cache, `${src.id}.16k.pcm`);
    const toPcm = () => ffmpeg(["-i", file, "-map", "0:a:0", "-af", "aresample=async=1:first_pts=0", "-ac", "1", "-ar", "16000", "-f", "s16le", pcm]);
    if (!an.silences) {
      say(`Measuring the sound of ${src.name}`); await toPcm();
      Object.assign(an, measureSpeech(pcm)); an.loudness = await loudness(file); save();
    }
    if (transcribe && !fs.existsSync(A(`${src.id}.words.json`))) {
      const py = tool("python"); if (!py) throw new Error("Speech-to-text is not installed. Run: video-editor setup");
      const model = pickModel(); if (!fs.existsSync(pcm)) await toPcm();
      say(`Listening to ${src.name} (Whisper ${model})`, 0); let info = {};
      await run(py, [path.join(HOME, "engine/py/transcribe.py"), pcm, A(`${src.id}.words.json`), model, c.language || "auto", path.join(HOME, "models"), String(Math.max(2, Math.floor(os.cpus().length / 2)))],
        { onLine: (l) => { let j; try { j = JSON.parse(l); } catch { return; } if (j.text != null) log("transcript", { label: j.text, t: j.t, progress: j.progress, src: src.id }); if (j.done) info = j; } });
      an.transcript = { model, language: info.language, words: info.words, device: info.device }; save();
    }
    fs.rmSync(pcm, { force: true });
  })());
  const r = await Promise.allSettled(jobs), bad = r.find((x) => x.status === "rejected"); if (bad) throw bad.reason;
  const p2 = readJson(A(`${src.id}.json`), {}); Object.assign(p2, an); writeJson(A(`${src.id}.json`), p2);
  say(`${src.name} is ready`, 1);
  return an;
}
