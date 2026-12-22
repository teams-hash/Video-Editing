// Final picture. The timeline is cut into chunks; each chunk is named after everything that decides how it looks,
// so after a revision only the chunks that really changed are rendered again. Chunks are joined without re-encoding.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { HOME, readJson, config, writeJson } from "./paths.mjs";
import { ffmpeg, ffmpegProgress, pool, probe } from "./proc.mjs";
import { resolveTimeline, viewRect, clipZoomAt, brollRect, splitSpeakerY, framePad, frameRadius, effectMatrix, isMotion, ANIM_IN, ANIM_OUT } from "./resolve.mjs";
import { sourcePath, loudness } from "./analyze.mjs";
import { fonts } from "./library.mjs";
import { toAss } from "./captions.mjs";
import { composition, renderGraphic } from "./graphics.mjs";
import { encoderArgs } from "./encoder.mjs";
import { mix } from "./audio.mjs";

const VERSION = 9;
const XFADE = readJson(path.join(HOME, "config/transitions.json"));
export const timelineOf = (proj, project = proj.load()) => resolveTimeline(project, proj.transcripts(project), fonts());

export function planChunks(tl) {
  const { fps } = tl.canvas, size = 8 * fps, out = [];
  for (const c of tl.clips) { let f = c.f0; while (f < c.f1) { let e = Math.min(c.f1, f + size); if (c.f1 - e < 2 * fps) e = c.f1; out.push({ f0: f, f1: e, clip: c }); f = e; } }
  return out;
}

function graph(ctx, f0, f1, clip) {
  const { project, tl, ws, proj, preset } = ctx, { fps, w: CW, h: CH } = tl.canvas, sc = preset.scale || 1;
  const W = 2 * Math.round((CW * sc) / 2), H = 2 * Math.round((CH * sc) / 2), N = f1 - f0, t0 = f0 / fps, t1 = f1 / fps;
  const inputs = [], ids = [], fl = [], n4 = (x) => +x.toFixed(4);
  const file = (s) => { const px = s.kind !== "image" ? proj.p("cache", `${s.id}.proxy.mp4`) : [proj.p("cache", `${s.id}.proxy.png`), proj.p("cache", `${s.id}.proxy.jpg`)].find(fs.existsSync) || ""; return preset.proxy && fs.existsSync(px) ? px : sourcePath(s, ws); };
  const add = (args, id) => { inputs.push(...args); ids.push(id); return ids.length - 1; };
  const useSrc = (s, at, dur) => { const f = file(s), px = f.includes(".proxy."); if (!fs.existsSync(f)) throw new Error(`Missing footage: ${f}`);
    return add(s.kind === "image" ? ["-loop", "1", "-framerate", String(fps), "-t", String(n4(dur)), "-i", f] : ["-ss", String(n4(at)), "-t", String(n4(dur + 0.25)), "-i", f], [s.fingerprint, px, n4(at), n4(dur)]); };
  // One picture layer: source stretch -> exact frame count -> cover-fit crop with zoom.
  const layer = (s, label, { at, frames, speed = 1, rw, rh, z0, za, zb, fx, fy, color }) => {
    if (s.kind !== "image") at = Math.min(at, Math.max(0, s.duration - 0.1)); // past the end: hold the last frame
    // FFmpeg seeks to the next frame; step back so the frame that is on screen at this moment is used, as in the preview.
    if (s.kind !== "image" && s.fps) at = Math.max(0, (Math.floor(at * s.fps + 0.02) - 0.25) / s.fps);
    const k = useSrc(s, at, (frames / fps) * speed), hdr = s.hdr && !file(s).includes(".proxy.");
    const V = viewRect(s.w, s.h, rw, rh, z0, fx, fy), q = [];
    if (hdr) q.push("zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv");
    if (s.kind !== "image") q.push(`setpts=(PTS${speed === 1 ? "" : `/${speed}`})`, `fps=${fps}:start_time=0`);
    const e = (v) => Math.round(v);
    q.push(`scale=${s.w}:${s.h}`, `crop=${Math.min(s.w, e(V.w))}:${Math.min(s.h, e(V.h))}:${e(V.x)}:${e(V.y)}`, `scale=${rw}:${rh}:flags=lanczos:out_range=tv:out_color_matrix=bt709`, "setsar=1");
    if (!file(s).includes(".proxy.") && !hdr) q.splice(q.indexOf(`scale=${s.w}:${s.h}`), 1);
    if (Math.abs(za - zb) > 1e-4 || Math.abs(za - z0) > 1e-4) {
      const Z = `(${n4(za)}+${n4(zb - za)}*on/${Math.max(1, frames)})`, w = `(${n4(V.w * z0)}/${Z})`, h = `(${n4(V.h * z0)}/${Z})`;
      const x0 = `((clip(${n4(fx * s.w)}-${w}/2,0,${s.w}-${w})-${n4(V.x)})/${n4(V.w)}*W)`, y0 = `((clip(${n4(fy * s.h)}-${h}/2,0,${s.h}-${h})-${n4(V.y)})/${n4(V.h)}*H)`;
      const x1 = `(${x0}+${w}/${n4(V.w)}*W)`, y1 = `(${y0}+${h}/${n4(V.h)}*H)`;
      q.push(`perspective=x0='${x0}':y0='${y0}':x1='${x1}':y1='${y0}':x2='${x0}':y2='${y1}':x3='${x1}':y3='${y1}':interpolation=cubic:sense=source:eval=frame`);
    }
    if (color) q.push(...color);
    q.push("format=yuv420p", `tpad=stop_mode=clone:stop_duration=${n4(frames / fps + 1)}`, `trim=end_frame=${frames}`, `setpts=N/${fps}/TB`, `settb=1/${fps}`);
    fl.push(`[${k}:v]${q.join(",")}[${label}]`);
  };
  const c = project.color, color = [];
  if (c.brightness || c.contrast !== 1 || c.saturation !== 1) color.push(`eq=brightness=${c.brightness}:contrast=${c.contrast}:saturation=${c.saturation}`);
  if (c.temperature !== 6500) color.push(`colortemperature=temperature=${c.temperature}:pl=1`);
  const main = (cl, label, fa, fb) => {
    const s = project.sources[cl.src], z = cl.zoom || {}, a = z.from ?? 1, b = z.to ?? a;
    layer(s, label, { at: cl.in + (fa / fps - cl.start) * cl.speed, frames: fb - fa, speed: cl.speed, rw: W, rh: H, z0: Math.min(a, b), za: clipZoomAt(cl, fa / fps), zb: clipZoomAt(cl, fb / fps), fx: z.x ?? s.focus?.x ?? 0.5, fy: z.y ?? s.focus?.y ?? 0.42, color });
  };
  main(clip, "v0", f0, f1);
  let cur = "v0", n = 0; const next = () => `v${++n}`;
  const tr = clip.transition;
  if (tr && f0 === clip.f0) {
    const d = Math.min(N, Math.max(2, Math.round(tr.dur * fps))), prev = tl.clips[clip.index - 1], o = next();
    if (!prev || ["fadeblack", "flash"].includes(tr.type)) {
      if (prev) { // out over the first half, in over the second half
        main({ ...prev, out: Infinity, end: prev.end }, "pt", prev.f1, prev.f1 + d); fl.push(`[pt][${cur}]xfade=transition=${XFADE[tr.type]}:duration=${n4(d / fps)}:offset=0[${o}]`);
      } else fl.push(`[${cur}]fade=t=in:st=0:d=${n4(d / fps)}:color=${tr.type === "flash" ? "white" : "black"}[${o}]`);
    } else { main(prev, "pt", prev.f1, prev.f1 + d); fl.push(`[pt][${cur}]xfade=transition=${XFADE[tr.type]}:duration=${n4(d / fps)}:offset=0[${o}]`); }
    cur = o;
  }
  // A photo or clip that floats over the picture: shape and border, tilt, then movement in and out.
  const floating = (b, s, i, { a, z, bf0, bf1, cur, en }) => {
    const R = brollRect(b, s, W, H), fr = z - a, off = a - bf0, D = bf1 - bf0, P = framePad(b, R), rad = frameRadius(b, R), q = [], an = b.anim || "pop";
    if (s.kind === "image") {
      const V = viewRect(s.w, s.h, R.w, R.h, 1, 0.5, 0.5), k = useSrc(s, 0, fr / fps);
      fl.push(`[${k}:v]${file(s).includes(".proxy.") ? `scale=${s.w}:${s.h},` : ""}crop=${Math.round(V.w)}:${Math.round(V.h)}:${Math.round(V.x)}:${Math.round(V.y)},scale=${R.w}:${R.h}:flags=lanczos,setsar=1,format=rgba,trim=end_frame=${fr},setpts=N/${fps}/TB,settb=1/${fps}[fa${i}]`);
    } else { layer(s, `fv${i}`, { at: b.in + off / fps, frames: fr, rw: R.w, rh: R.h, z0: 1, za: 1, zb: 1, fx: 0.5, fy: 0.5 }); fl.push(`[fv${i}]scale=in_color_matrix=bt709:in_range=tv,format=rgba[fa${i}]`); }
    let c = `fa${i}`;
    if (rad) {
      const d = `hypot(max(abs(X-${(R.w - 1) / 2})-${n4(R.w / 2 - rad)},0),max(abs(Y-${(R.h - 1) / 2})-${n4(R.h / 2 - rad)},0))`;
      fl.push(`color=c=black:s=${R.w}x${R.h}:r=${fps}:d=1,format=gray,trim=end_frame=1,geq=lum='255*clip(${n4(rad)}+0.5-${d},0,1)',loop=-1:1:0,trim=end_frame=${fr},setpts=N/${fps}/TB,settb=1/${fps}[fm${i}]`, `[${c}]split[fb${i}][fc${i}]`, `[fc${i}]alphaextract[fd${i}]`, `[fd${i}][fm${i}]blend=all_mode=multiply[fe${i}]`, `[fb${i}][fe${i}]alphamerge[ff${i}]`); c = `ff${i}`;
    }
    if (P.a) q.push(`pad=${R.w + 2 * P.a}:${R.h + P.a + P.b}:${P.a}:${P.a}:color=0xFFFFFF`);
    if (b.rotate) q.push(`pad=iw+4:ih+4:2:2:color=0xFFFFFF00`, `rotate=${n4((b.rotate * Math.PI) / 180)}:c=0xFFFFFF00:ow='rotw(${n4((b.rotate * Math.PI) / 180)})':oh='roth(${n4((b.rotate * Math.PI) / 180)})'`);
    if ((b.opacity ?? 1) < 1) q.push(`colorchannelmixer=aa=${b.opacity}`);
    const go = { slideup: [0, 1], slidedown: [0, -1], slideleft: [1, 0], slideright: [-1, 0] }[an], I = Math.max(1, ANIM_IN * fps), O = Math.max(1, ANIM_OUT * fps);
    q.push(`setpts=(N+${off})/${fps}/TB`);
    if (an !== "none") { if (!go) q.push(`fade=t=in:st=0:d=${ANIM_IN}:alpha=1`); q.push(`fade=t=out:st=${n4(D / fps - ANIM_OUT)}:d=${ANIM_OUT}:alpha=1`); }
    q.push("scale=out_color_matrix=bt709:out_range=tv", "format=yuva420p"); // before the pop: a later scale would freeze its size
    if (an === "pop") { const k = `(min(1,(n+${off})/${n4(I)})-1)`, S = `(0.6+0.4*(1+2.7*pow(${k},3)+1.7*pow(${k},2)))`; q.push(`scale=w='2*round(iw*${S}/2)':h='2*round(ih*${S}/2)':eval=frame`); }
    // Main frame n maps to item frame n - (a - f0) + off.
    const k = `(min(1,max(0,n-${a - f0}+${off})/${n4(I)})-1)`, sl = (d, size) => (d ? `+${d * size}*(0-pow(${k},3))` : "");
    const cx = R.x + R.w / 2, cy = R.y + R.h / 2 + (P.b - P.a) / 2, o = next();
    q.push(`setpts=N/${fps}/TB+${a - f0}/${fps}/TB`);
    fl.push(`[${c}]${q.join(",")}[fz${i}]`, `[${cur}][fz${i}]overlay=x='${n4(cx)}-overlay_w/2${sl(go?.[0], W)}':y='${n4(cy)}-overlay_h/2${sl(go?.[1], H)}':eval=frame:${en}[${o}]`);
    return o;
  };
  // Effects cover the footage and b-roll, and stay behind graphics and captions.
  const effect = (e, i) => {
    const ef0 = Math.round(e.start * fps), ef1 = Math.round(e.end * fps), a = Math.max(ef0, f0), z = Math.min(ef1, f1); if (z <= a) return;
    const A = e.amount ?? 1, D = ef1 - ef0, off = f0 - ef0, on = `between(n,${a - f0},${z - f0 - 1})`, en = `enable='${on}'`, o = next(), u = W / 1080, m = effectMatrix(e);
    const rgb = (f) => `[${cur}]scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=gbrp,${f},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[${o}]`;
    const cover = (gen, fade = "") => fl.push(`${gen},loop=-1:1:0,trim=end_frame=${z - a},setpts=(N+${a - ef0})/${fps}/TB${fade},setpts=N/${fps}/TB+${a - f0}/${fps}/TB[ec${i}]`, `[${cur}][ec${i}]overlay=0:0:${en}[${o}]`);
    if (m) fl.push(rgb(`colorchannelmixer=${["rr", "rg", "rb", "gr", "gg", "gb", "br", "bg", "bb"].map((k, j) => `${k}=${m[j]}`).join(":")}:${en}`));
    else if (isMotion(e)) {
      const n = `(on+${off})`, p = `(${n}/${D})`, f = project.sources[clip.src].focus, fx = f?.x ?? 0.5, fy = f?.y ?? 0.42, s = `(${n}/${fps})`;
      const zf = e.type === "zoom" ? `(1+${n4(0.45 * A)}*(1+pow(min(1,${s}/0.22)-1,3)))` : e.type === "push" ? `(1+${n4(0.18 * A)}*${p})` : `${n4(1 + 0.05 * A)}`, amp = `${n4(W * 0.016 * A)}*(1-${p})`;
      const dx = e.type === "shake" ? `${amp}*sin(82*${s})` : "0", dy = e.type === "shake" ? `${amp}*sin(67*${s}+1)` : "0", live = `between(on,${a - f0},${z - f0 - 1})`;
      const l = `if(${live},${n4(fx * W)}*(1-1/${zf})-(${dx})/${zf},0)`, t = `if(${live},${n4(fy * H)}*(1-1/${zf})-(${dy})/${zf},0)`, r = `(${l}+if(${live},${W}/${zf},${W}))`, b = `(${t}+if(${live},${H}/${zf},${H}))`;
      fl.push(`[${cur}]perspective=x0='${l}':y0='${t}':x1='${r}':y1='${t}':x2='${l}':y2='${b}':x3='${r}':y3='${b}':interpolation=cubic:sense=source:eval=frame[${o}]`);
    } else if (e.type === "blur") fl.push(`[${cur}]gblur=sigma=${n4(18 * A * u)}:${en}[${o}]`);
    else if (e.type === "grain") fl.push(`[${cur}]noise=c0s=${Math.round(26 * A)}:c0f=t:${en}[${o}]`);
    else if (e.type === "glitch") fl.push(rgb(`rgbashift=rh=${-Math.round(14 * A * u)}:bh=${Math.round(14 * A * u)}:edge=smear:${en}`));
    else if (e.type === "letterbox") { const h = Math.round(H * 0.11 * A); fl.push(`[${cur}]drawbox=0:0:iw:${h}:black:fill:${en},drawbox=0:ih-${h}:iw:${h}:black:fill:${en}[${o}]`); }
    else if (e.type === "vignette") cover(`color=c=black:s=${W}x${H}:r=${fps}:d=1,format=rgba,trim=end_frame=1,geq=r=0:g=0:b=0:a='${n4(255 * 0.8 * A)}*clip((hypot((X-${W / 2})/${W / 2},(Y-${H / 2})/${H / 2})-0.55)/0.86,0,1)',format=yuva420p`);
    else if (e.type === "flash") cover(`color=c=white:s=${W}x${H}:r=${fps}:d=1,format=yuva420p,trim=end_frame=1,colorchannelmixer=aa=${A}`, `,fade=t=out:st=0:d=${n4(D / fps)}:alpha=1`);
    else return;
    cur = o;
  };
  tl.broll.forEach((b, i) => {
    const bf0 = Math.round(b.start * fps), bf1 = Math.round(b.end * fps), a = Math.max(bf0, f0), z = Math.min(bf1, f1); if (z <= a) return;
    const s = project.sources[b.src], R = brollRect(b, s, W, H), fr = z - a, za = b.zoom?.from ?? 1, zb = b.zoom?.to ?? za, at = (f) => za + (zb - za) * ((f - bf0) / (bf1 - bf0)), en = `enable='between(n,${a - f0},${z - f0 - 1})'`;
    if (b.mode === "overlay") { cur = floating(b, s, i, { a, z, bf0, bf1, cur, en }); return; }
    if (b.mode === "split") {
      const cy = splitSpeakerY(project.sources[clip.src].focus?.y ?? 0.42, H), o = next(), hh = R.h;
      fl.push(`[${cur}]split[sa${i}][sb${i}]`, `[sb${i}]crop=${W}:${hh}:0:${Math.round(Math.min(H - hh, Math.max(0, cy - hh / 2)))}[sc${i}]`, `[sa${i}][sc${i}]overlay=0:${H - hh}:${en}[${o}]`); cur = o;
    }
    layer(s, `br${i}`, { at: b.in + (a - bf0) / fps, frames: fr, rw: R.w, rh: R.h, z0: Math.min(za, zb), za: at(a), zb: at(z), fx: s.focus?.x ?? 0.5, fy: s.focus?.y ?? 0.5 });
    const fade = b.fade ? `,format=yuva420p${a === bf0 ? `,fade=t=in:st=0:d=${b.fade}:alpha=1` : ""}${z === bf1 ? `,fade=t=out:st=${n4(fr / fps - b.fade)}:d=${b.fade}:alpha=1` : ""}` : "";
    const o = next(); fl.push(`[br${i}]null${fade},setpts=PTS+${a - f0}/${fps}/TB[bo${i}]`, `[${cur}][bo${i}]overlay=${R.x}:${R.y}:${en}[${o}]`); cur = o;
  });
  tl.effects.forEach(effect);
  tl.graphics.forEach((g, i) => {
    const gf0 = Math.round(g.start * fps), gf1 = Math.round(g.end * fps), a = Math.max(gf0, f0), z = Math.min(gf1, f1); if (z <= a) return;
    const comp = composition(proj, g, tl.canvas), k = add(["-c:v", "libvpx-vp9", "-ss", String(n4((a - gf0) / fps)), "-i", comp.out], [comp.key, a - gf0]), o = next();
    fl.push(`[${k}:v]fps=${fps}:start_time=0,${sc !== 1 ? `scale=${W}:${H},` : ""}scale=out_range=tv:out_color_matrix=bt709,format=yuva420p,setpts=PTS+${a - f0}/${fps}/TB[gr${i}]`, `[${cur}][gr${i}]overlay=0:0:format=auto:enable='between(n,${a - f0},${z - f0 - 1})'[${o}]`); cur = o;
  });
  const ass = toAss(tl, project.captions.style, fonts()[project.captions.style.font], t0, t1, fonts());
  return { inputs, ids, fl, cur, N, ass, W, H, fps };
}

function finish(g, dir, assName) {
  const fl = [...g.fl];
  if (g.ass) { fs.writeFileSync(path.join(dir, assName), g.ass); fl.push(`[${g.cur}]ass=${assName}:fontsdir=fonts[cap]`); }
  return { filter: `${fl.join(";")};[${g.ass ? "cap" : g.cur}]format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[out]` };
}
function workDir(proj, st = proj.load().captions.style) {
  const dir = proj.p("cache/render"); fs.mkdirSync(path.join(dir, "fonts"), { recursive: true });
  for (const f of [st.font, st.keyFont].map((n) => fonts()[n]).filter(Boolean)) { const d = path.join(dir, "fonts", f.file); if (!fs.existsSync(d)) fs.copyFileSync(f.path, d); }
  return dir;
}

export function freeDisk(p) { const s = fs.statfsSync(p); return s.bavail * s.bsize; }
export function workers() {
  const c = config().renderWorkers; if (c) return c;
  return Math.max(1, Math.min(3, Math.floor(os.cpus().length / 4), Math.floor(os.freemem() / 2 ** 30 / 0.9)));
}

export async function ensureGraphics(proj, tl, log = () => {}) {
  const todo = tl.graphics.filter((g) => !fs.existsSync(composition(proj, g, tl.canvas).out));
  await pool(todo, os.freemem() > 3 * 2 ** 30 ? 2 : 1, async (g) => {
    log("graphic", { label: `Drawing ${g.template} ${g.id}`, id: g.id, state: "start" });
    await renderGraphic(proj, g, tl.canvas, (p) => log("graphic", { label: `Drawing ${g.template} ${g.id}`, id: g.id, state: "run", progress: p, quiet: true }));
    log("graphic", { label: `${g.template} ${g.id} is ready`, id: g.id, state: "done" });
  });
  return todo.length;
}

// The true picture at one moment, made by the same path as the export.
export async function frameAt(proj, ws, t, out, { preset = { scale: 0.5 } } = {}) {
  const project = proj.load(), tl = timelineOf(proj, project), f = Math.min(tl.frames - 1, Math.max(0, Math.round(t * tl.canvas.fps)));
  const c = tl.clips.find((x) => f >= x.f0 && f < x.f1); if (!c) throw new Error("The timeline is empty");
  const near = { ...tl, graphics: tl.graphics.filter((g) => t >= g.start && t < g.end) }; await ensureGraphics(proj, near);
  const inTr = c.transition && f - c.f0 < c.transition.dur * tl.canvas.fps, f0 = inTr ? c.f0 : f, dir = workDir(proj);
  // A caption pop needs its own start inside the window, so look a few frames back when not in a transition.
  const a = inTr ? f0 : Math.max(c.f0 + (c.transition ? Math.ceil(c.transition.dur * tl.canvas.fps) : 0), f - 4), g = graph({ project, tl, ws, proj, preset }, Math.min(a, f), f + 1, c), nm = `frame-${process.pid}-${f}.ass`;
  const { filter } = finish(g, dir, nm);
  await ffmpeg([...g.inputs, "-filter_complex", `${filter};[out]select='eq(n,${g.N - 1})',scale=in_color_matrix=bt709:in_range=tv:out_color_matrix=bt601:out_range=pc,format=yuvj420p,setparams=colorspace=smpte170m:range=pc[one]`, "-map", "[one]", "-frames:v", "1", "-update", "1", "-q:v", "3", out], { cwd: dir });
  fs.rmSync(path.join(dir, nm), { force: true }); return out;
}

export async function render(proj, ws, { presetName = "reels", log = () => {}, name, shouldStop = () => false } = {}) {
  const presets = readJson(path.join(HOME, "config/export-presets.json")), preset = presets[presetName];
  if (!preset) throw new Error(`No export preset "${presetName}". Have: ${Object.keys(presets).join(", ")}`);
  const project = proj.load(), tl = timelineOf(proj, project), draft = !!preset.proxy, started = Date.now();
  if (!tl.frames) throw new Error("The timeline is empty");
  const rate = parseInt(preset.maxrate) * 1e6 / 8, needB = tl.duration * rate * 0.8 + 5e8;
  if (freeDisk(proj.dir) < needB) throw new Error(`Not enough disk space: about ${(needB / 1e9).toFixed(1)} GB is needed. Free some space or run: video-editor clean`);
  project.audio.target = { lufs: project.audio.target.lufs, tp: project.audio.target.tp };
  const id = `${Date.now()}`; log("render", { id, state: "start", label: `Rendering ${presetName}`, preset: presetName, progress: 0 });
  try {
    await ensureGraphics(proj, tl, log);
    const enc = await encoderArgs(draft ? "draft" : "final", preset), cpu = ["-c:v", "libx264", "-preset", preset.speed, "-crf", String(preset.crf)], dir = workDir(proj), cdir = proj.p("cache/chunks"); fs.mkdirSync(cdir, { recursive: true });
    const list = planChunks(tl).map((c, i) => {
      const g = graph({ project, tl, ws, proj, preset }, c.f0, c.f1, c.clip);
      const key = crypto.createHash("sha1").update(JSON.stringify([VERSION, g.fl, g.ids, g.ass, g.N, g.W, g.H, g.fps, enc])).digest("hex").slice(0, 20);
      return { i, ...c, g, key, out: path.join(cdir, `${key}.mp4`) };
    });
    const todo = list.filter((c) => !fs.existsSync(c.out)), doneF = new Map(), sum = todo.reduce((n, c) => n + c.g.N, 0) || 1;
    const cells = list.map((c) => ({ i: c.i, a: c.f0 / tl.canvas.fps, b: c.f1 / tl.canvas.fps, cached: fs.existsSync(c.out) }));
    log("render", { id, state: "chunks", label: `${todo.length} of ${list.length} parts need rendering`, chunks: cells, progress: 0.02 });
    let lastP = 0; const tick = (c, p) => { doneF.set(c.i, p * c.g.N); const all = [...doneF.values()].reduce((a, b) => a + b, 0) / sum; if (all - lastP > 0.01 || p === 1) { lastP = all; log("render", { id, state: p === 1 ? "chunk" : "run", chunk: c.i, chunkProgress: p, progress: 0.02 + all * 0.88, quiet: true, label: `Rendering part ${c.i + 1} of ${list.length}` }); } };
    const audio = mix(proj, project, tl, ws, { log }); audio.catch(() => {});
    await pool(todo, workers(), async (c) => {
      if (shouldStop()) throw new Error("Render stopped by the user");
      const nm = `c-${c.key}.ass`, { filter } = finish(c.g, dir, nm), tmp = c.out + `.${process.pid}.part.mp4`;
      const go = (e) => ffmpegProgress([...c.g.inputs, "-filter_complex", filter, "-map", "[out]", "-an", "-frames:v", String(c.g.N), "-r", String(tl.canvas.fps), ...e, "-pix_fmt", "yuv420p", "-video_track_timescale", "90000", "-threads", String(Math.max(2, Math.floor(os.cpus().length / workers()))), tmp], c.g.N / tl.canvas.fps, (p) => tick(c, Math.min(0.99, p)), { cwd: dir });
      try { await go(enc); } catch (e) { if (enc.includes("libx264")) throw e; log("warn", { label: "The graphics card encoder failed; using the processor" }); await go(cpu); }
      const got = +(await probe(tmp)).streams[0].nb_frames; if (got !== c.g.N) throw new Error(`Part ${c.i + 1} has ${got} frames, expected ${c.g.N}`);
      fs.renameSync(tmp, c.out); fs.rmSync(path.join(dir, nm), { force: true }); tick(c, 1);
    });
    const m = await audio; log("render", { id, state: "join", label: "Joining parts and sound", progress: 0.93 });
    const lst = path.join(dir, `list-${process.pid}.txt`); fs.writeFileSync(lst, list.map((c) => `file '${c.out.replace(/\\/g, "/").replace(/'/g, "'\\''")}'\nduration ${(c.g.N / tl.canvas.fps).toFixed(6)}`).join("\n"));
    const base = (name || project.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, "").trim() || "video", outDir = draft ? proj.p("drafts") : project.client ? path.join(ws.EXPORTS, project.client) : ws.EXPORTS; fs.mkdirSync(outDir, { recursive: true });
    let v = 1; while (fs.existsSync(path.join(outDir, `${base}-v${String(v).padStart(3, "0")}.mp4`))) v++;
    const out = path.join(outDir, `${base}-v${String(v).padStart(3, "0")}.mp4`), tmp = path.join(dir, `final-${process.pid}.mp4`);
    await ffmpeg(["-f", "concat", "-safe", "0", "-i", lst, "-i", m.file, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", preset.audio, "-t", String(tl.duration), "-movflags", "+faststart", "-metadata", "comment=", tmp]);
    log("render", { id, state: "check", label: "Checking the finished file", progress: 0.96 });
    const check = await verify(tmp, tl, project.audio.target); fs.copyFileSync(tmp, out); fs.rmSync(tmp); fs.rmSync(lst);
    // keep what this version uses, drop the oldest leftovers above 2 GB
    const used = new Set(list.map((c) => c.out)); let extra = 0;
    for (const f of fs.readdirSync(cdir).map((x) => path.join(cdir, x)).filter((x) => !used.has(x)).map((x) => ({ x, s: fs.statSync(x) })).sort((a, b) => b.s.mtimeMs - a.s.mtimeMs)) if ((extra += f.s.size) > 2e9) fs.rmSync(f.x, { force: true });
    const res = { file: out, preset: presetName, rendered: todo.length, reused: list.length - todo.length, seconds: +((Date.now() - started) / 1000).toFixed(1), rev: project.rev, ...check };
    writeJson(proj.p("last-render.json"), res);
    log("render", { id, state: "done", progress: 1, label: `${path.basename(out)} is ready (${res.rendered} parts rendered, ${res.reused} reused, ${res.seconds}s)`, result: res }); return res;
  } catch (e) { log("render", { id, state: "error", label: `Render failed: ${e.message.slice(0, 400)}` }); throw e; }
}

export async function verify(file, tl, target) {
  const j = await probe(file), v = j.streams.find((s) => s.codec_type === "video"), a = j.streams.find((s) => s.codec_type === "audio"), l = await loudness(file), problems = [];
  const vd = +v.duration, ad = +a.duration, frames = +v.nb_frames;
  if (frames !== tl.frames) problems.push(`has ${frames} frames, the timeline has ${tl.frames}`);
  if (Math.abs(vd - ad) > 0.05) problems.push(`picture (${vd.toFixed(3)}s) and sound (${ad.toFixed(3)}s) differ in length`);
  if (l.lufs != null && Math.abs(l.lufs - target.lufs) > 1) problems.push(`loudness ${l.lufs} LUFS, wanted ${target.lufs}`);
  if (l.truePeak != null && l.truePeak > target.tp + 0.6) problems.push(`peak ${l.truePeak} dBTP is above ${target.tp}`);
  const { stderr } = await ffmpeg(["-i", file, "-vf", "scale=160:-2,blackdetect=d=0.2:pix_th=0.06", "-an", "-f", "null", "-"], { keepLog: true });
  for (const m of stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)) problems.push(`black picture from ${m[1]}s to ${m[2]}s`);
  return { size: +j.format.size, width: v.width, height: v.height, duration: vd, frames, avOffsetMs: Math.round((+v.start_time - +a.start_time) * 1000), ...l, ok: !problems.length, problems };
}
