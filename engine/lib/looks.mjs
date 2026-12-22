// The person's own caption and voice looks. They are kept in their user folder, not in this repository.
import path from "node:path";
import { USER_DIR, readJson, writeJson } from "./paths.mjs";
const file = path.join(USER_DIR, "looks.json");
export const myLooks = () => ({ captions: {}, voices: {}, ...readJson(file, {}) });

const N = (v, lo, hi, what) => { const n = +v; if (v === null || v === "" || !Number.isFinite(n) || n < lo || n > hi) throw new Error(`${what} must be ${lo} to ${hi}`); return n; };
const HEX = (v, what) => { if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`${what} must be a colour such as #FFE100`); return v.toUpperCase(); };
const captionLook = (s, fonts) => {
  if (!fonts[s.font]) throw new Error("That font is not installed in the editor"); const maxWords = Math.round(N(s.maxWords, 1, 10, "Words at a time"));
  return { font: s.font, size: Math.round(N(s.size, 24, 220, "Size")), y: N(s.y, 0.1, 0.9, "Height"), color: HEX(s.color, "Text colour"), active: HEX(s.active, "Spoken word colour"), emphasis: HEX(s.emphasis, "Key word colour"), outline: N(s.outline, 0, 14, "Outline"), outlineColor: HEX(s.outlineColor, "Outline colour"), shadow: N(s.shadow, 0, 14, "Shadow"), uppercase: !!s.uppercase, stripPunct: !!s.stripPunct, maxWords, maxChars: maxWords * 6 + 6, maxWidth: 0.82, dim: s.dim ? 0.01 : 0, pop: !!s.pop, mine: true };
};
// Six plain controls become the FFmpeg chain, so no filter text ever comes from the browser.
export const voiceChain = (v) => ["highpass=f=80", v.noise > 0 && `afftdn=nr=${v.noise}:nf=-42:tn=1`, v.boxy > 0 && `equalizer=f=300:t=q:w=1.0:g=${-v.boxy}`, v.warmth !== 0 && `equalizer=f=130:t=q:w=0.9:g=${v.warmth}`, v.clarity !== 0 && `equalizer=f=4200:t=q:w=1.0:g=${v.clarity}`, v.hiss > 0 && `deesser=i=${v.hiss}`, v.even > 1 && `acompressor=threshold=-23dB:ratio=${v.even}:attack=6:release=120:makeup=${(1 + (v.even - 1) * 0.8).toFixed(1)}dB`].filter(Boolean).join(",");
const voiceLook = (s) => { const v = { noise: N(s.noise, 0, 30, "Noise removal"), warmth: N(s.warmth, -6, 6, "Warmth"), boxy: N(s.boxy, 0, 6, "Less boxy"), clarity: N(s.clarity, -4, 6, "Clarity"), hiss: N(s.hiss, 0, 1, "Softer S sounds"), even: N(s.even, 1, 6, "Even volume") }; return { note: "Your own voice look", settings: v, chain: voiceChain(v), mine: true }; };

export function saveLook({ kind, name, look, was }, { fonts, builtIn }) {
  if (!["captions", "voices"].includes(kind)) throw new Error("Unknown kind of look"); const n = String(name || "").trim().replace(/\s+/g, " ");
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,31}$/u.test(n) || n in {}) throw new Error("Give it a name: letters, numbers, spaces or dashes, up to 32"); if (Object.hasOwn(builtIn[kind], n)) throw new Error(`"${n}" is a built-in look. Choose another name`);
  const all = myLooks(); if (n !== was && Object.hasOwn(all[kind], n)) throw new Error(`You already have a look called "${n}"`);
  const made = kind === "captions" ? captionLook(look || {}, fonts) : voiceLook(look || {}); if (was) delete all[kind][was]; all[kind][n] = made; writeJson(file, all); return n;
}
export function deleteLook({ kind, name }) { const all = myLooks(); if (!all[kind] || !Object.hasOwn(all[kind], name)) throw new Error("That is not one of your own looks"); delete all[kind][name]; writeJson(file, all); }
