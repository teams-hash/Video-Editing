// Real FFmpeg renders on generated footage: every second has a white flash and a beep at the same instant.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ve-test-")); process.env.VIDEO_EDITOR_USER_DIR = path.join(dir, "user");
const { ffmpeg } = await import("../engine/lib/proc.mjs"), { workspace, ensureWorkspace, writeJson } = await import("../engine/lib/paths.mjs"), { Project, newProjectData } = await import("../engine/lib/store.mjs"), { importMedia, describe } = await import("../engine/lib/analyze.mjs"), { render, timelineOf } = await import("../engine/lib/render.mjs");
const ws = ensureWorkspace(workspace(path.join(dir, "it's a workspace"))); let p, src;
const op = (o) => p.op(o);
before(async () => {
  src = path.join(dir, "flash é.mp4");
  await ffmpeg(["-f", "lavfi", "-i", "color=c=0x406080:s=640x360:r=30:d=8", "-f", "lavfi", "-i", "aevalsrc='0.6*sin(2*PI*1000*t)*lt(mod(t,1),0.1)':s=48000:d=8", "-vf", "drawbox=c=white:t=fill:enable='lt(mod(n,30),3)',scale=out_range=pc,format=yuvj420p", "-c:v", "libx264", "-preset", "ultrafast", "-color_range", "pc", "-c:a", "aac", "-b:a", "192k", src]);
  const d = path.join(ws.PROJECTS, "t"); fs.mkdirSync(path.join(d, "analysis"), { recursive: true }); writeJson(path.join(d, "project.json"), newProjectData("t", "t", { w: 360, h: 640, fps: 30 })); p = new Project(d);
  writeJson(p.p("analysis/main.words.json"), [{ i: 0, w: "Hello", s: 1, e: 1.5, p: 1 }, { i: 1, w: "world", s: 3, e: 3.5, p: 1 }]); // stands in for Whisper
  const s = await importMedia(p, src, ws, {}); op({ op: "source.add", source: s });
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// first bright frame and first loud sample after each second
async function sync(file) {
  const v = (await ffmpeg(["-i", file, "-vf", "crop=iw/2:ih/4:iw/4:0,scale=1:1,format=gray", "-f", "rawvideo", "-"], { binary: true })).stdout, a = (await ffmpeg(["-i", file, "-ac", "1", "-ar", "48000", "-f", "s16le", "-"], { binary: true })).stdout, x = new Int16Array(Uint8Array.from(a).buffer), fl = [], bp = [];
  for (let i = 0; i < v.length; i++) if (v[i] > 200 && !(v[i - 1] > 200)) fl.push(i / 30); let last = -1; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > 5000) { if (i / 48000 - last > 0.2) bp.push(i / 48000); last = i / 48000; }
  return { fl, bp, first: v[10] };
}
test("the original is copied to RAW and left untouched", async () => { assert.ok(fs.existsSync(path.join(ws.RAW, "flash é.mp4"))); assert.equal((await describe(src)).hasAudio, true); });
test("render: exact frames, sound in sync after cuts, moves and voice clean-up; second render reuses parts", async () => {
  op({ op: "clip.split", at: 2.5 }); op({ op: "clip.split", at: 5.5 }); op({ op: "clip.move", id: "c3", before: "c1" }); op({ op: "voice.set", preset: "natural" });
  const r = await render(p, ws, { presetName: "reels" }); assert.equal(r.frames, 240); assert.ok(r.ok || r.problems.every((x) => /loudness|peak/.test(x)), r.problems.join()); assert.ok(r.truePeak <= -0.4);
  const { fl, bp } = await sync(r.file); assert.equal(fl.length, 8, `flashes ${fl}`); assert.equal(bp.length, fl.length, `beeps ${bp}`); fl.forEach((f, i) => assert.ok(Math.abs(f - bp[i]) < 0.04, `flash ${f} beep ${bp[i]}`));
  const again = await render(p, ws, { presetName: "reels" }); assert.equal(again.rendered, 0); assert.match(again.file, /v002/);
  op({ op: "clip.zoom", id: "c1", from: 1.2 }); const third = await render(p, ws, { presetName: "reels" }); assert.equal(third.rendered, 1); assert.equal(third.reused, 2);
});
test("full-range phone video keeps its brightness", async () => {
  const px = async (f, t) => { const b = (await ffmpeg(["-ss", String(t), "-i", f, "-frames:v", "1", "-vf", "crop=100:100,scale=1:1,format=rgb24", "-f", "rawvideo", "-"], { binary: true })).stdout; return [...b]; };
  const f = path.join(ws.EXPORTS, "t-v001.mp4"), a = await px(f, 0.8); [0x40, 0x60, 0x80].forEach((c, i) => assert.ok(Math.abs(a[i] - c) < 8, `colour ${a}`));
});
test("pause blocks Claude, undo and redo restore the exact state, notes are delivered once", () => {
  p.setControl({ paused: true }); assert.throws(() => op({ op: "caption.off" }), /Pause/); p.op({ op: "caption.off" }, { by: "you" }); p.setControl({ paused: false });
  const a = JSON.stringify(p.load().clips); op({ op: "clip.delete", id: "c2" }); p.step("undo"); assert.equal(JSON.stringify(p.load().clips), a); p.step("redo"); assert.equal(p.load().clips.length, 2); p.step("undo"); p.addNote("bigger", 1); assert.equal(p.takeNotes().length, 1); assert.equal(p.takeNotes().length, 0);
});
