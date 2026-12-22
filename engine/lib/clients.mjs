// Client folders: clients/<id>/ holds client.json (the brand), brand/ (logo, photos) and references/.
// They sit in the person's workspace and are never part of this repository.
import fs from "node:fs";
import path from "node:path";
import { readJson, writeJson } from "./paths.mjs";
import { EFFECTS } from "./resolve.mjs";
import { STYLES } from "./styles.mjs";

const EMPTY = { name: "", accent: "#FFE100", handle: "", captions: "", captionStyle: null, voice: "", voiceChain: null, music: "", musicGain: -16, grade: "", gradeAmount: 1, color: null, aspect: "", styles: "", logo: "", logoAt: "", notes: "", learned: "", links: [], hidden: [] };
export const KINDS = { brand: "brand", reference: "references" };
export const GRADES = Object.keys(EFFECTS).filter((k) => EFFECTS[k].m);
const slug = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const okId = (id) => /^[a-z0-9][a-z0-9-]{0,45}$/.test(id || "");
export const clientDir = (root, id) => { if (!okId(id)) throw new Error("Unknown client"); return path.join(root, id); };
const has = (root, id) => okId(id) && fs.existsSync(path.join(root, id, "client.json"));

export function readClient(root, id) { return has(root, id) ? { ...EMPTY, ...readJson(path.join(root, id, "client.json")), id } : null; }
export function needClient(root, ref) {
  const c = readClient(root, slug(ref)) || listClients(root).find((x) => x.name.toLowerCase() === String(ref).trim().toLowerCase()); if (c) return c;
  throw new Error(`No client called "${ref}". ${listClients(root).length ? `Have: ${listClients(root).map((x) => x.id).join(", ")}` : 'Add one with: video-editor client new "<name>"'}`);
}
export const listClients = (root) => (fs.existsSync(root) ? fs.readdirSync(root).filter((d) => has(root, d)).map((d) => readClient(root, d)).filter((c) => !c.removed).sort((a, b) => a.name.localeCompare(b.name)) : []);
export const clientFiles = (root, id, kind) => { const d = path.join(clientDir(root, id), KINDS[kind]), hidden = readClient(root, id)?.hidden || []; return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => !f.startsWith(".") && !f.endsWith(".part") && !hidden.includes(`${kind}/${f}`)).map((f) => path.join(d, f)) : []; };

export function newClient(root, name) {
  const n = String(name || "").trim().slice(0, 60), base = slug(n); if (!base) throw new Error("Give the client a name with letters or numbers"); if (listClients(root).some((c) => c.name.toLowerCase() === n.toLowerCase())) throw new Error(`You already have a client called "${n}"`);
  let id = base; for (let i = 2; fs.existsSync(path.join(root, id)); i++) id = `${base}-${i}`; for (const k of Object.values(KINDS)) fs.mkdirSync(path.join(root, id, k), { recursive: true });
  writeJson(path.join(root, id, "client.json"), { ...EMPTY, name: n }); return readClient(root, id);
}
// lib = { captions, voices, music(ref) } to check the choices against what is really there.
export function saveClient(root, id, patch, lib) {
  const c = readClient(root, id); if (!c) throw new Error("Unknown client"); const n = { ...c }, text = (v, max) => String(v ?? "").trim().slice(0, max);
  const pick = (v, from, what) => { if (v && !Object.hasOwn(from, v)) throw new Error(`${what} "${v}" does not exist`); return v || ""; };
  for (const [k, v] of Object.entries(patch)) {
    if (k === "name") { n.name = text(v, 60); if (!n.name) throw new Error("The client needs a name"); if (listClients(root).some((x) => x.id !== id && x.name.toLowerCase() === n.name.toLowerCase())) throw new Error(`You already have a client called "${n.name}"`); }
    else if (k === "accent") { if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error("The brand colour must look like #FFE100"); n.accent = v.toUpperCase(); }
    else if (k === "handle") n.handle = text(v, 60); else if (["notes", "learned"].includes(k)) n[k] = text(v, 6000);
    else if (k === "captions") { if (v === "(saved)") { if (!c.captionStyle) throw new Error("No saved caption style yet"); } else { n.captions = pick(v, lib.captions, "Caption style"); n.captionStyle = null; } }
    else if (k === "voice") { if (v !== "(saved)") { n.voice = pick(v, lib.voices, "Voice look"); n.voiceChain = null; } }
    else if (k === "music") { if (v && v !== c.music && !lib.music(v)) throw new Error("That music is not in the library"); n.music = v || ""; }
    else if (k === "musicGain" || k === "gradeAmount") { const [lo, hi] = k === "musicGain" ? [-40, 0] : [0.1, 2]; if (!Number.isFinite(+v) || +v < lo || +v > hi) throw new Error(`${k} must be ${lo} to ${hi}`); n[k] = +v; }
    else if (k === "grade") { if (v && !GRADES.includes(v)) throw new Error(`Colour look must be one of ${GRADES.join(", ")}`); n.grade = v || ""; if (!v) n.color = null; }
    else if (k === "aspect") { if (v && !["9:16", "16:9", "1:1", "4:5"].includes(v)) throw new Error("Shape must be 9:16, 16:9, 1:1 or 4:5"); n.aspect = v || ""; }
    else if (k === "styles") n.styles = [...new Set(text(v, 400).toUpperCase().match(/\b[HCLPVBXMSG]\d{1,2}\b/g) || [])].join(" ");
    else if (k === "logo") { if (v && !clientFiles(root, id, "brand").some((f) => path.basename(f) === v)) throw new Error("Add the logo to the brand files first"); n.logo = v || ""; }
    else if (k === "logoAt") { if (v && !["left", "middle", "right"].includes(v)) throw new Error("Logo place must be left, middle or right"); n.logoAt = v || ""; }
    else if (k === "links") n.links = (Array.isArray(v) ? v : String(v).split(/\s+/)).map((x) => text(x, 500)).filter((x) => { try { return ["http:", "https:"].includes(new URL(x).protocol); } catch { return false; } }).slice(0, 60);
    else throw new Error(`Unknown brand setting "${k}". Have: ${Object.keys(EMPTY).join(", ")}`);
  }
  const { id: _, ...data } = n; writeJson(path.join(root, id, "client.json"), data); return readClient(root, id);
}
// "Make every edit look like this one": copy the look of a finished edit into the brand.
export function learnFrom(root, id, p) {
  const c = readClient(root, id); if (!c) throw new Error("Unknown client"); const g = (p.effects || []).find((e) => e.dur >= 3600 && GRADES.includes(e.type)), m = p.audio.music[0], n = {}; for (const x of p.graphics) { const v = x.params?.accent || x.params?.color; if (v && v.toUpperCase() !== "#FFFFFF") n[v.toUpperCase()] = (n[v.toUpperCase()] || 0) + 1; }
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0], { id: _, ...data } = { ...c, ...(p.captions.enabled && { captions: "", captionStyle: { ...p.captions.style } }), voice: p.audio.voice.preset, voiceChain: p.audio.voice.chain ?? null, ...(m && { music: m.file, musicGain: m.gain }), grade: g?.type || "", gradeAmount: g?.amount ?? 1, color: { ...p.color }, aspect: { "1080x1920": "9:16", "1920x1080": "16:9", "1080x1080": "1:1", "1080x1350": "4:5" }[`${p.canvas.w}x${p.canvas.h}`] || c.aspect, ...(top && { accent: top }) };
  writeJson(path.join(root, id, "client.json"), data); return readClient(root, id);
}
// Removing only hides: finished edits may still use a client's pictures, so the files stay where they are.
export function hideClient(root, id, removed = true) { const f = path.join(clientDir(root, id), "client.json"), c = readJson(f); if (removed) c.removed = true; else delete c.removed; writeJson(f, c); }
export function hideFile(root, id, kind, name) { if (!clientFiles(root, id, kind).some((x) => path.basename(x) === name)) throw new Error("No such file"); const f = path.join(clientDir(root, id), "client.json"), c = readJson(f); (c.hidden ??= []).push(`${kind}/${name}`); if (kind === "brand" && c.logo === name) c.logo = ""; writeJson(f, c); }
export const inkOn = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? "#111111" : "#FFFFFF"; };
// The brand's colour and handle for a template: accent first, else its colour.
export const brandParams = (brand, tpl) => { if (!brand || !tpl) return {}; const q = tpl.params || {}, o = {}; if (q.accent) o.accent = brand.accent; else if (q.color) o.color = brand.accent; if (q.ink) o.ink = inkOn(brand.accent); if (q.handle && brand.handle) o.handle = brand.handle; return o; };
export const styleCodes = (s) => String(s || "").split(" ").filter(Boolean).map((code) => ({ code, ready: !!STYLES[code] }));
