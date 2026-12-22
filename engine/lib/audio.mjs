// The sound mix. The panel plays this exact mix, so what is heard while editing is what gets exported.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ffmpeg } from "./proc.mjs";
import { sourcePath, loudness, fingerprint } from "./analyze.mjs";
import { voicePresets, assetPath } from "./library.mjs";

const R = 48000, db = (x) => 10 ** (x / 20);
const key = (o) => crypto.createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 16);
const part = (f) => `${f}.${process.pid}.part`;

async function pcm(dir, name, args, id) {
  const f = path.join(dir, `${name}-${key(id)}.f32`);
  if (!fs.existsSync(f)) { const t = part(f); await ffmpeg([...args, "-ac", "2", "-ar", String(R), "-f", "f32le", t]); fs.renameSync(t, f); }
  return f;
}

// Cleaned dialogue for a whole source, made once per source and preset. Levelled to -18 LUFS first so presets behave the same on quiet and loud recordings.
export async function voicePcm(proj, src, ws) {
  const file = sourcePath(src, ws), preset = proj.voice, an = proj.project.analysis(src.id) || {};
  const chain = proj.chain ?? voicePresets()[preset]?.chain ?? "", lvl = an.loudness?.lufs != null ? Math.max(-20, Math.min(40, -18 - an.loudness.lufs)) : 0;
  const af = ["aresample=async=1:first_pts=0", `volume=${lvl.toFixed(2)}dB`, chain, "alimiter=limit=0.95:level=false:latency=true"].filter(Boolean).join(",");
  return pcm(proj.dir, `voice-${src.id}`, ["-i", file, "-map", "0:a:0", "-af", af], { af, fp: src.fingerprint, r: R });
}

const read = (fd, startFrame, frames) => {
  const out = new Float32Array(frames * 2); if (startFrame + frames <= 0) return out;
  const skip = Math.max(0, -startFrame), b = Buffer.from(out.buffer, skip * 8);
  fs.readSync(fd, b, 0, b.length, Math.max(0, startFrame) * 8); return out;
};

export function audioKey(project, tl) {
  return key({ v: 3, clips: tl.clips.map((c) => [project.sources[c.src].fingerprint, c.in, c.out, c.speed, c.gain, c.mute, c.f0]), fps: tl.canvas.fps, sfx: tl.sfx.map((s) => [s.file, s.start, s.gain]), music: tl.music, voice: project.audio.voice, target: project.audio.target });
}

// project: project.json data; tl: resolved timeline. Returns a WAV with the finished, loudness-matched mix.
export async function mix(proj, project, tl, ws, { log = () => {} } = {}) {
  const dir = proj.p("cache/audio"); fs.mkdirSync(dir, { recursive: true });
  const k = audioKey(project, tl), out = path.join(dir, `mix-${k}.wav`), meta = path.join(dir, `mix-${k}.json`);
  if (fs.existsSync(out) && fs.existsSync(meta)) return { file: out, key: k, ...JSON.parse(fs.readFileSync(meta)) };
  const env = { dir, voice: project.audio.voice.preset, chain: project.audio.voice.chain, project: proj };
  const total = Math.round(tl.duration * R), fds = [], open = (f) => { const d = fs.openSync(f, "r"); fds.push(d); return d; };
  const at = (t) => Math.round(t * R), voices = [], srcFd = {};
  try {
    for (const c of tl.clips) {
      const s = project.sources[c.src]; if (c.mute || !s.hasAudio) continue;
      const base = await voicePcm(env, s, ws); let file = base, from = at(c.in);
      if (c.speed !== 1) {
        const a = { base, in: c.in, out: c.out, sp: c.speed }, tempo = c.speed < 0.5 ? `atempo=0.5,atempo=${c.speed / 0.5}` : `atempo=${c.speed}`;
        file = await pcm(dir, "speed", ["-f", "f32le", "-ar", String(R), "-ac", "2", "-ss", String(c.in), "-t", String(c.out - c.in), "-i", base, "-af", tempo], a); from = 0;
      }
      voices.push({ fd: (srcFd[file] ??= open(file)), from, a: at(c.start), b: at(c.end), g: db(c.gain || 0) });
    }
    const sfx = [];
    for (const s of tl.sfx) {
      const f = assetPath(s.file), p = await pcm(dir, "sfx", ["-i", f], { f: fingerprint(f) }), n = fs.statSync(p).size / 8, all = new Float32Array(Uint8Array.from(fs.readFileSync(p)).buffer);
      // Line the loudest point of the sound up with the chosen moment (a riser ends on it, a hit starts on it).
      let pk = 0, pi = 0; for (let i = 0; i < n; i++) { const v = Math.abs(all[i * 2]) + Math.abs(all[i * 2 + 1]); if (v > pk) { pk = v; pi = i; } }
      sfx.push({ fd: (srcFd[p] ??= open(p)), n, a: at(s.start) - pi, g: db(s.gain) * (pk ? 1.6 / pk : 1) });
    }
    const music = [];
    for (const m of tl.music) {
      const f = assetPath(m.file), l = await loudness(f), p = await pcm(dir, "music", ["-i", f], { f: fingerprint(f) });
      music.push({ ...m, fd: (srcFd[p] ??= open(p)), n: fs.statSync(p).size / 8, a: at(m.start), b: at(m.end), g: db(-18 + m.gain - (l.lufs ?? -18)), duckTo: db(-m.duck), env: 1 });
    }
    const raw = path.join(dir, `raw-${k}.${process.pid}.f32`), w = fs.openSync(raw, "w"), B = R * 5, FADE = Math.round(0.006 * R);
    // Duck decision looks 0.12 s ahead, so music is already down when a word starts.
    const look = Math.round(0.12 * R); let carry = null;
    const voiceBlock = (p0, n) => {
      const o = new Float32Array(n * 2);
      for (const v of voices) {
        const a = Math.max(v.a, p0), b = Math.min(v.b, p0 + n); if (b <= a) continue;
        const d = read(v.fd, v.from + (a - v.a), b - a);
        for (let i = 0; i < b - a; i++) { const q = a + i, f = Math.min(1, (q - v.a + 1) / FADE, (v.b - q) / FADE) * v.g, j = (q - p0) * 2; o[j] += d[i * 2] * f; o[j + 1] += d[i * 2 + 1] * f; }
      }
      return o;
    };
    try {
      for (let p0 = 0; p0 < total; p0 += B) {
        const n = Math.min(B, total - p0), o = carry && carry.length === n * 2 ? carry : voiceBlock(p0, n);
        let gains = null;
        if (music.length) {
          const next = voiceBlock(p0 + n, Math.min(B, Math.max(look, total - p0 - n))), H = 480; gains = new Float32Array(Math.ceil(n / H));
          for (let h = 0; h < gains.length; h++) {
            let s = 0; const c = h * H + look;
            for (let i = 0; i < H; i++) { const q = (c + i) * 2, v = q < n * 2 ? o[q] : next[q - n * 2] || 0; s += v * v; }
            gains[h] = Math.sqrt(s / H) > 0.012 ? 1 : 0;
          }
          carry = next;
        }
        const voiceOnly = o.slice(); // music and effects are added on top of the untouched voice block
        for (const m of music) {
          for (let i = 0; i < n; i += 480) {
            const h = i / 480, target = gains[h] ? m.duckTo : 1, k2 = target < m.env ? 0.13 : 0.018, g0 = m.env; m.env += (target - m.env) * k2;
            const len = Math.min(480, n - i), q0 = p0 + i; if (q0 + len <= m.a || q0 >= m.b) continue;
            const d = read(m.fd, (Math.max(0, q0 - m.a) + at(m.in)) % Math.max(1, m.n), len);
            for (let j = 0; j < len; j++) {
              const q = q0 + j; if (q < m.a || q >= m.b) continue;
              const f = Math.min(1, m.fadeIn ? (q - m.a) / (m.fadeIn * R) : 1, m.fadeOut ? (m.b - q) / (m.fadeOut * R) : 1) * (g0 + ((m.env - g0) * j) / len) * m.g, x = (i + j) * 2;
              voiceOnly[x] += d[j * 2] * f; voiceOnly[x + 1] += d[j * 2 + 1] * f;
            }
          }
        }
        for (const s of sfx) {
          const a = Math.max(s.a, p0), b = Math.min(s.a + s.n, p0 + n); if (b <= a) continue;
          const d = read(s.fd, a - s.a, b - a); for (let i = 0; i < (b - a) * 2; i++) voiceOnly[(a - p0) * 2 + i] += d[i] * s.g;
        }
        fs.writeSync(w, Buffer.from(voiceOnly.buffer));
        await new Promise(setImmediate);
      }
    } finally { fs.closeSync(w); }
    // Match loudness: measure, apply one gain, catch peaks with an oversampled limiter, check, correct once.
    const { lufs, tp } = project.audio.target, inp = ["-f", "f32le", "-ar", String(R), "-ac", "2", "-i", raw], tmp = part(out) + ".wav"; let m;
    const { stderr } = await ffmpeg([...inp, "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { keepLog: true });
    const I = +([...stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop()?.[1] ?? NaN); let gain = Number.isFinite(I) && I > -69 ? lufs - I : 0;
    for (let pass = 0; pass < 3; pass++) {
      await ffmpeg([...inp, "-af", `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${db(tp - 0.3).toFixed(4)}:attack=4:release=60:level=false:latency=true,aresample=${R}`, "-c:a", "pcm_s16le", tmp]);
      m = await loudness(tmp); if (m.lufs == null || Math.abs(m.lufs - lufs) < 0.35) break; gain += lufs - m.lufs;
    }
    fs.rmSync(raw, { force: true }); fs.renameSync(tmp, out);
    const info = { lufs: m.lufs, truePeak: m.truePeak, lra: m.lra, duration: tl.duration }; fs.writeFileSync(meta, JSON.stringify(info));
    return { file: out, key: k, ...info };
  } finally { fds.forEach((d) => fs.closeSync(d)); }
}
