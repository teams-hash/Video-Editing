// Original sounds, synthesized here from maths, so the starter library has no licence strings.
import fs from "node:fs";
import path from "node:path";
import { HOME } from "./paths.mjs";
const R = 48000, TAU = Math.PI * 2;
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; }; }
function wav(file, dur, fn, peak = 0.8) {
  const n = Math.round(dur * R), l = new Float64Array(n), r = new Float64Array(n); let m = 0;
  for (let i = 0; i < n; i++) { const [a, b] = fn(i / R, i); const e = Math.min(1, i / 48, (n - i) / 480); l[i] = a * e; r[i] = b * e; m = Math.max(m, Math.abs(l[i]), Math.abs(r[i])); }
  const b = Buffer.alloc(44 + n * 4), g = (peak / (m || 1)) * 32767;
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(l[i] * g), 44 + i * 4); b.writeInt16LE(Math.round(r[i] * g), 46 + i * 4); }
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b);
}
// state-variable filter: band-pass noise with a moving centre
function sweep(seed, freq, q = 1.2) { const w = rng(seed); let lo = 0, bp = 0; return (t) => { const f = 2 * Math.sin((Math.PI * Math.min(freq(t), 9000)) / R); lo += f * bp; bp += f * (w() - lo - bp / q); return bp; }; }
const bell = (t, c, a, b) => (t < c ? Math.exp(-(((t - c) / a) ** 2)) : Math.exp(-(((t - c) / b) ** 2)));
const whoosh = (d, c, f0, f1, s) => { const L = sweep(s, (t) => f0 + (f1 - f0) * Math.sin(Math.min(1, t / d) * Math.PI) ** 2), Q = sweep(s + 9, (t) => f0 + (f1 - f0) * Math.sin(Math.min(1, t / d) * Math.PI) ** 2); return (t) => { const e = bell(t, c, c / 2.1, (d - c) / 2.2), p = Math.min(1, t / d); return [L(t) * e * (1.2 - p * 0.7), Q(t) * e * (0.5 + p * 0.7)]; }; };
const mono = (f) => (t, i) => { const v = f(t, i); return [v, v]; };

export function makeSounds(force) {
  const S = (p) => path.join(HOME, "assets/sound-effects", p), M = (p) => path.join(HOME, "assets/music", p), made = [];
  const add = (file, dur, fn, pk) => { if (force || !fs.existsSync(file)) { wav(file, dur, fn, pk); made.push(file); } };
  add(S("whoosh/whoosh-soft.wav"), 0.6, whoosh(0.6, 0.3, 300, 1800, 1)); add(S("whoosh/whoosh-fast.wav"), 0.34, whoosh(0.34, 0.16, 500, 4200, 2)); add(S("whoosh/whoosh-deep.wav"), 0.9, whoosh(0.9, 0.45, 120, 900, 3));
  add(S("transition/swipe.wav"), 0.42, whoosh(0.42, 0.24, 900, 6000, 4)); add(S("transition/air-out.wav"), 0.8, whoosh(0.8, 0.12, 2600, 500, 5));
  const n6 = sweep(6, () => 900), n7 = rng(7), n8 = sweep(8, () => 400);
  add(S("impact/impact-deep.wav"), 1.4, mono((t) => Math.sin(TAU * (42 * t + 14 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * 4) + n6(t) * 0.5 * Math.exp(-t * 32)));
  add(S("impact/impact-soft.wav"), 0.6, mono((t) => Math.sin(TAU * (62 * t + 7 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 9) + n8(t) * 0.25 * Math.exp(-t * 40)));
  const rs = (d, s) => { const f = sweep(s, (t) => 200 + 5200 * (t / d) ** 2, 2.5); let ph = 0; return mono((t) => { ph += (110 + 660 * (t / d) ** 2) / R; return (f(t) + Math.sin(TAU * ph) * 0.16) * (t / d) ** 2.4; }); };
  add(S("riser/riser-short.wav"), 1, rs(1, 10)); add(S("riser/riser-long.wav"), 2.4, rs(2.4, 11));
  add(S("ui/click.wav"), 0.06, mono((t) => (n7() * 0.5 + Math.sin(TAU * 2300 * t)) * Math.exp(-t * 160))); add(S("ui/tick.wav"), 0.04, mono((t) => Math.sin(TAU * 3800 * t) * Math.exp(-t * 220)));
  add(S("ui/pop.wav"), 0.12, mono((t) => Math.sin(TAU * (320 * t + 9 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 42))); add(S("ui/ding.wav"), 1.2, mono((t) => [[1318.5, 1, 4], [2637, 0.35, 7], [3951, 0.16, 11]].reduce((s, [f, a, d]) => s + Math.sin(TAU * f * t) * a * Math.exp(-t * d), 0)), 0.6);
  const a1 = sweep(20, () => 180, 0.7), a2 = sweep(21, () => 210, 0.7); add(S("ambient/room-tone.wav"), 12, (t) => [a1(t), a2(t)], 0.2);
  const hz = (m) => 440 * 2 ** ((m - 69) / 12), chords = [[45, 57, 60, 64, 67], [41, 53, 57, 60, 64], [48, 55, 60, 64, 67], [43, 55, 59, 62, 69]];
  // Both beds loop cleanly: 8 bars, every voice crossfades into the next chord.
  const pad = (t, bar) => { const k = Math.floor(t / bar), x = (t % bar) / bar; let l = 0, r = 0; for (const [c, e] of [[chords[k % 4], Math.min(1, x * 5)], [chords[(k + 3) % 4], Math.max(0, 1 - x * 5)]]) c.forEach((m, i) => { const f = hz(m), a = (i ? 0.5 : 0.9) * e; l += a * (Math.sin(TAU * f * 0.9985 * t) + 0.3 * Math.sin(TAU * f * 2.001 * t)); r += a * (Math.sin(TAU * f * 1.0015 * t) + 0.3 * Math.sin(TAU * f * 1.999 * t)); }); return [l, r]; };
  add(M("warm-pad.wav"), 32, (t) => pad(t, 4), 0.5);
  const beat = 60 / 96, bar = beat * 4, hat = rng(30); let hp = 0;
  add(M("soft-pulse-96bpm.wav"), bar * 8, (t) => { const [a, b] = pad(t, bar), bt = t % beat, k = Math.floor(t / bar), step = Math.floor(t / (beat / 2)), c = chords[k % 4], pl = hz(c[1 + (step * 2) % 4] + 12), st = t % (beat / 2), n = hat(), h = (n - hp) * 0.25 * Math.exp(-((t + beat / 2) % beat) * 60); hp = n;
    const kick = Math.sin(TAU * (48 * bt + 5 * (1 - Math.exp(-bt * 30)))) * Math.exp(-bt * 8) * 2.2, p = Math.sin(TAU * pl * st) * Math.exp(-st * 9) * 0.9, d = 0.55 + 0.45 * Math.min(1, bt * 5); return [a * 0.6 * d + kick + p * 0.9 + h, b * 0.6 * d + kick + p * 1.1 + h]; }, 0.7);
  return made;
}
