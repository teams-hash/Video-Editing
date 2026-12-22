// Fonts, presets, templates, sounds, music and b-roll that the engine can use.
import fs from "node:fs";
import path from "node:path";
import { HOME, config, readJson } from "./paths.mjs";

export const AUDIO_EXT = /\.(wav|mp3|m4a|flac|ogg|aac)$/i;
export const VIDEO_EXT = /\.(mp4|mov|mkv|webm|m4v|avi|mts|m2ts)$/i;
export const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

export function walk(dir, re, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, re, out); else if (re.test(e.name)) out.push(p);
  }
  return out;
}

// Just enough of a TrueType reader: names, vertical metrics, advance widths.
export function readFont(file) {
  const b = fs.readFileSync(file), t = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) { const o = 12 + i * 16; t[b.toString("latin1", o, o + 4)] = b.readUInt32BE(o + 8); }
  const upm = b.readUInt16BE(t.head + 18), nH = b.readUInt16BE(t.hhea + 34);
  const winA = b.readUInt16BE(t["OS/2"] + 74), winD = b.readUInt16BE(t["OS/2"] + 76);
  const cnt = b.readUInt16BE(t.name + 2), so = t.name + b.readUInt16BE(t.name + 4); let family;
  for (let i = 0; i < cnt; i++) {
    const o = t.name + 6 + i * 12;
    if (b.readUInt16BE(o) === 3 && b.readUInt16BE(o + 6) === 1) {
      const s = b.subarray(so + b.readUInt16BE(o + 10), so + b.readUInt16BE(o + 10) + b.readUInt16BE(o + 8));
      family = Buffer.from(s).swap16().toString("utf16le"); break;
    }
  }
  const adv = {}; let sub;
  for (let i = 0; i < b.readUInt16BE(t.cmap + 2); i++) { const o = t.cmap + b.readUInt32BE(t.cmap + 8 + i * 8); if (b.readUInt16BE(o) === 4) sub = o; }
  if (sub) {
    const seg = b.readUInt16BE(sub + 6) / 2, E = sub + 14, S = E + seg * 2 + 2, D = S + seg * 2, R = D + seg * 2;
    for (let c = 32; c < 0x250; c++) for (let i = 0; i < seg; i++) {
      if (c > b.readUInt16BE(E + i * 2)) continue;
      const s = b.readUInt16BE(S + i * 2); if (c < s) break;
      const ro = b.readUInt16BE(R + i * 2), dl = b.readUInt16BE(D + i * 2);
      let g = ro ? b.readUInt16BE(R + i * 2 + ro + (c - s) * 2) : (c + dl) & 0xffff;
      if (ro && g) g = (g + dl) & 0xffff;
      if (g) adv[String.fromCharCode(c)] = b.readUInt16BE(t.hmtx + Math.min(g, nH - 1) * 4);
      break;
    }
  }
  // libass sizes text by (winAscent + winDescent); CSS sizes by the em. This converts CSS px to libass size.
  return { family, file: path.basename(file), upm, winAscent: winA, winDescent: winD, assScale: (winA + winD) / upm, adv };
}
let fontCache;
export function fonts() {
  if (fontCache) return fontCache;
  fontCache = {};
  for (const f of walk(path.join(HOME, "assets/fonts"), /\.ttf$/i)) { const x = readFont(f); fontCache[x.family] = x; }
  return fontCache;
}
export const captionStyles = () => readJson(path.join(HOME, "config/caption-styles.json"));
export const voicePresets = () => readJson(path.join(HOME, "assets/voice-presets/presets.json"));
export function templates() {
  const out = {}, dir = path.join(HOME, "hyperframes/templates");
  for (const d of fs.readdirSync(dir)) { const f = path.join(dir, d, "template.json"); if (fs.existsSync(f)) out[d] = readJson(f); }
  return out;
}
const dirs = (kind) => {
  const c = config();
  return { sfx: [path.join(HOME, "assets/sound-effects"), ...c.sfxDirs], music: [path.join(HOME, "assets/music"), ...c.musicDirs], broll: [path.join(HOME, "assets/broll"), ...c.brollDirs] }[kind];
};
export const list = (kind) => dirs(kind).flatMap((d) => walk(d, kind === "broll" ? new RegExp(`${VIDEO_EXT.source}|${IMAGE_EXT.source}`, "i") : AUDIO_EXT));
export function asset(ref, kind) {
  if (path.isAbsolute(ref)) { if (!fs.existsSync(ref)) throw new Error(`No file ${ref}`); return ref; }
  const all = list(kind), q = ref.toLowerCase().replace(/\\/g, "/");
  const hit = all.find((f) => f.replace(/\\/g, "/").toLowerCase().endsWith("/" + q)) || all.find((f) => path.parse(f).name.toLowerCase() === q);
  if (!hit) throw new Error(`No ${kind} called "${ref}". Have: ${all.map((f) => path.parse(f).name).slice(0, 40).join(", ") || "nothing yet"}`);
  // Library files are stored relative to the engine, so projects move between computers.
  const rel = path.relative(HOME, hit).replace(/\\/g, "/");
  return rel.startsWith("..") || path.isAbsolute(rel) ? hit : rel;
}
export const assetPath = (f) => (path.isAbsolute(f) ? f : path.join(HOME, f));
// Rank library footage against words in the script, by file and folder name.
export function search(kind, query) {
  const q = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2).map((w) => w.replace(/(ing|ed|es|s)$/, ""));
  return list(kind).map((f) => ({ f, s: q.filter((w) => path.relative(HOME, f).toLowerCase().split(/[\\/]/).slice(-2).join(" ").includes(w)).length }))
    .filter((x) => x.s).sort((a, b) => b.s - a.s).map((x) => x.f);
}
export const opContext = () => ({ fonts: fonts(), captionStyles: captionStyles(), voicePresets: voicePresets(), templates: templates(), asset });
