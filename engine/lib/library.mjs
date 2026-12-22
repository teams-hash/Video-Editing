// Fonts, presets, templates, sounds, music and b-roll that the engine can use.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { HOME, USER_DIR, config, readJson } from "./paths.mjs";
import { STYLES } from "./styles.mjs";
import { myLooks } from "./looks.mjs";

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
  if (b.readUInt16BE(t.head + 44) & 1 && !/bold|black|heavy/i.test(family)) family += " Bold"; // the full name, so the export finds this exact weight
  if (b.readUInt16BE(t.head + 44) & 2 && !/italic/i.test(family)) family += " Italic";
  // libass sizes text by (winAscent + winDescent); CSS sizes by the em. This converts CSS px to libass size.
  return { family, file: path.basename(file), upm, winAscent: winA, winDescent: winD, assScale: (winA + winD) / upm, cap: b.readUInt16BE(t["OS/2"]) >= 2 && b.readInt16BE(t["OS/2"] + 88) > 0 ? b.readInt16BE(t["OS/2"] + 88) / upm : 0.7, variable: !!t.fvar, adv };
}
let fontCache;
export function fonts() {
  if (fontCache) return fontCache;
  fontCache = {};
  for (const f of walk(path.join(HOME, "assets/fonts"), /\.ttf$/i)) { const x = readFont(f); fontCache[x.family] = { ...x, path: f }; }
  for (const f of walk(MY_FONTS, FONT_EXT)) try { const x = readFont(f); if (!fontCache[x.family]) fontCache[x.family] = { ...x, path: f, mine: true }; } catch {}
  for (const [k, l] of Object.entries(readJson(path.join(HOME, "config/caption-fonts.json"), {}))) for (const n of l) if (fontCache[n]) fontCache[n].kind = k;
  return fontCache;
}
// The person's own fonts stay in their user folder: a brand font is often licensed to them only.
export const FONT_EXT = /\.(ttf|otf)$/i, MY_FONTS = path.join(USER_DIR, "fonts");
export function addFont(tmp, name) {
  let x; try { x = readFont(tmp); } catch { throw new Error("That file is not a font this editor can read. Use a .ttf or .otf file"); }
  if (!x.family || !x.adv.a) throw new Error("That font has no normal letters, so it cannot be used for captions"); if (x.variable) throw new Error(`${x.family} is a variable font. Download the "static" version and add one weight, such as Bold`);
  if (/[{}\\,"<>\r\n]/.test(x.family)) throw new Error("That font's name has characters the editor cannot use"); if (fonts()[x.family]) throw new Error(`You already have ${x.family}`);
  fs.mkdirSync(MY_FONTS, { recursive: true }); let file = name.replace(/[^\w.-]+/g, "-"); const used = new Set(Object.values(fonts()).map((f) => f.file.toLowerCase())); for (let n = 2; used.has(file.toLowerCase()); n++) file = `${n}-${name.replace(/[^\w.-]+/g, "-")}`;
  fs.copyFileSync(tmp, path.join(MY_FONTS, file)); fontCache = null; return x.family;
}
export const fontList = () => Object.fromEntries(Object.entries(fonts()).map(([k, { path: _, ...f }]) => [k, f]));
export const builtIn = () => ({ captions: readJson(path.join(HOME, "config/caption-styles.json")), voices: readJson(path.join(HOME, "assets/voice-presets/presets.json")) });
export const captionStyles = () => ({ ...builtIn().captions, ...myLooks().captions });
export const voicePresets = () => ({ ...builtIn().voices, ...myLooks().voices });
export function templates() {
  const out = {}, dir = path.join(HOME, "hyperframes/templates");
  for (const d of fs.readdirSync(dir)) { const f = path.join(dir, d, "template.json"); if (fs.existsSync(f)) out[d] = readJson(f); }
  return out;
}
const dirs = (kind) => {
  const c = config();
  return { sfx: [...c.sfxDirs, path.join(HOME, "assets/sound-effects")], music: [path.join(HOME, "assets/music"), ...c.musicDirs], broll: [path.join(HOME, "assets/broll"), ...c.brollDirs] }[kind];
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
export const opContext = () => ({ fonts: fonts(), captionStyles: captionStyles(), voicePresets: voicePresets(), templates: templates(), asset, sound, music: () => list("music")[0] });

// Sounds sorted by what they are for, from their file and folder names.
const KINDS = [["Whoosh", /whoosh|woosh|swish|swoosh|swipe|whip|air-out/], ["Riser", /riser|uplifter|build ?up|reverse/], ["Hit", /impact|\bhit|boom|punch|kick|slam|explosion|\blfe|drum/], ["Pop and click", /pop|click|button|switch|tick|snap|relay|lock|waterdrop/], ["Ding and notify", /ding|bell|notif|message|correct|confirm|chime|idea|beep/], ["Camera", /camera|shutter|slr|nikon|pentax|film/], ["Typing", /typ(e|ing)|keyboard|key|teclado/], ["Money", /cash|coin|money|register|cha.?ching|banknote/], ["Glitch", /glitch|static|laser|sci fi|electric|taser|stun/], ["Paper", /paper|page|pamphlet|magazine|pencil|writing|pen |penclick|scissors/]];
export const soundKind = (f) => { const n = f.replace(/\\/g, "/").split("/").slice(-2).join(" ").toLowerCase(); return (KINDS.find(([, r]) => r.test(n.replace("sfx producer", ""))) || ["Other"])[0]; };
export const nice = (f) => path.parse(f).name.replace(/^ES_|\s*-\s*SFX Producer|\s*\(?\s*\d+ ?kbps( cbr)?\s*\)?|-?\d{4,}$/gi, "").replace(/[_-]+/g, " ").trim();
// First choice for each job: names in the person's own pack, then the sounds setup makes.
const PICK = { whoosh: ["fast-whoosh-118248", "Fast Whoosh Sound Effect (320 kbps)", "whoosh-fast"], pop: ["pop", "Bjorn Lynne - Shenanigans - Bubble Pop"], hit: ["Cinematic Hit Bass (title)", "Hit Impact", "impact-deep"], shutter: ["Camera Shutter", "click"], notify: ["Notification 1", "ding"], type: ["digital_typing", "tick"], count: ["Unrealsfx - Motion Video - Digital Beeping Calculating", "riser-short"], tick: ["Soothing Waterdrop Click", "tick"], click: ["Button_Click", "click"], glitch: ["glitch 1", "swipe"] };
export function sound(kind) { const all = list("sfx"), name = (f) => path.parse(f).name.toLowerCase(); for (const n of PICK[kind] || []) { const f = all.find((x) => name(x) === n.toLowerCase()); if (f) return f; } return null; }

// The person's own Brand Nat guide, when its skill is installed, gives names and descriptions. It is not part of this repository.
export const guideDir = () => [config().styleGuide, path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "skills/brand-nat-styles")].filter(Boolean).find((d) => fs.existsSync(path.join(d, "styles.md")));
export function styles() {
  const out = [], seen = new Set(), dir = guideDir(); let group = "";
  if (dir) for (const l of fs.readFileSync(path.join(dir, "styles.md"), "utf8").split(/\r?\n/)) {
    const h = /^## (\w) . (.+)$/.exec(l), m = /^- \*\*([A-Z]\d+) ([^*]+)\*\*:?\s*(.*)$/.exec(l); if (h) group = h[2];
    if (m) { seen.add(m[1]); out.push({ code: m[1], name: m[2], note: m[3], group }); }
  }
  const G = { H: "Hook", C: "Captions", L: "Layout", P: "Proof", V: "Visual beats", X: "Signature effects", M: "Motion + pace", S: "Sound", G: "Colour + finish" };
  for (const [code, s] of Object.entries(STYLES)) if (!seen.has(code)) out.push({ code, name: s.name, note: "", group: G[code[0]] });
  return out.map((x) => { const s = STYLES[x.code]; return { ...x, ready: !!s, ...(s && { fields: s.fields || [], media: !!s.media, near: s.near }) }; });
}
