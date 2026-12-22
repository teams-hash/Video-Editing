// Animated overlays: a HyperFrames composition per graphic. The panel shows the live HTML; exports use the rendered, transparent video.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { HOME } from "./paths.mjs";
import { run } from "./proc.mjs";
import { fonts, templates } from "./library.mjs";
import { placeCss } from "./resolve.mjs";

const T = path.join(HOME, "hyperframes/templates");
const HF = path.join(HOME, "node_modules/hyperframes/bin/hyperframes.mjs");
const GSAP = path.join(HOME, "node_modules/gsap/dist/gsap.min.js");
export const HF_ENV = { HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", HYPERFRAMES_TELEMETRY_DISABLED: "1" };

export function composition(proj, g, canvas) {
  const meta = templates()[g.template]; if (!meta) throw new Error(`No template "${g.template}"`);
  const src = fs.readFileSync(path.join(T, g.template, "scene.html"), "utf8"), params = {};
  for (const [k, d] of Object.entries(meta.params)) params[k] = g.params?.[k] ?? d.default;
  const dur = Math.round((g.end - g.start || g.dur) * canvas.fps) / canvas.fps;
  const placed = placeCss(g, canvas.w, canvas.h);
  const key = crypto.createHash("sha1").update(JSON.stringify([4, src, params, dur, canvas, placed])).digest("hex").slice(0, 16), dir = proj.p("cache/graphics", key);
  if (!fs.existsSync(path.join(dir, "index.html"))) {
    fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
    fs.copyFileSync(GSAP, path.join(dir, "assets/gsap.min.js"));
    const face = Object.values(fonts()).filter((f) => src.includes(f.family)).map((f) => { fs.copyFileSync(f.path, path.join(dir, "assets", f.file)); return `@font-face{font-family:"${f.family}";src:url("assets/${f.file}")}`; }).join("\n");
    const json = JSON.stringify(params).replace(/</g, "\\u003c");
    fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=${canvas.w}, height=${canvas.h}">
<script src="assets/gsap.min.js"></script><style>${face}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:${canvas.w}px;height:${canvas.h}px;overflow:hidden;background:transparent}
#root{position:absolute;inset:0;--u:${(Math.min(canvas.w, canvas.h) / 1080).toFixed(4)}px}#scene,#put{position:absolute;inset:0}#put{transform-origin:50% ${+((Number.isFinite(+params.y) ? +params.y : 0.5) * 100).toFixed(3)}%;transform:${placed}}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${dur}" data-width="${canvas.w}" data-height="${canvas.h}"><div id="scene" class="clip" data-start="0" data-duration="${dur}" data-track-index="0">
${src.split("<!--script-->")[0]}</div></div>
<script>window.__timelines=window.__timelines||{};(()=>{const P=${json},D=${dur},W=${canvas.w},H=${canvas.h},$=(s)=>document.querySelector(s),$$=(s)=>[...document.querySelectorAll(s)];
const html=$("#scene").innerHTML,build=()=>{$("#scene").innerHTML=html;
{const put=document.createElement("div");put.id="put";put.append(...[...$("#scene").children].filter((e)=>e.tagName!=="STYLE"&&!e.hasAttribute("data-bg")));$("#scene").append(put)}
const text=(s,v)=>{const e=$(s);if(e){e.textContent=v;if(!v)e.remove()}};const tl=gsap.timeline({paused:true});
${src.split("<!--script-->")[1]}
tl.set({}, {}, D);window.__timelines["main"]=tl;};build();window.__rebuild=build;})();</script></body></html>`);
  }
  return { key, dir, dur, out: path.join(dir, "overlay.webm") };
}
export async function renderGraphic(proj, g, canvas, onP = () => {}) {
  const c = composition(proj, g, canvas);
  if (fs.existsSync(c.out)) return c;
  if (!fs.existsSync(HF)) throw new Error("HyperFrames is not installed. Run: video-editor setup");
  const tmp = `part-${process.pid}.webm`; onP(0);
  await run(process.execPath, [HF, "render", "--format", "webm", "--fps", String(canvas.fps), "--quality", "looks", "-o", tmp], { cwd: c.dir, env: HF_ENV, timeout: 600000, onLine: (l) => { const m = /(\d{1,3})%/.exec(l); if (m) onP(+m[1] / 100); } });
  fs.renameSync(path.join(c.dir, tmp), c.out); return c;
}
