// The whole product, start to finish, on this computer: speech in, finished video out.
//   node tests/acceptance.mjs [--keep <folder>]
// Uses the computer's own voice to make a talking clip, so no footage has to be in the repository.
import { spawn, spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const { HOME, WIN, MAC, readJson } = await import("../engine/lib/paths.mjs"), { ffmpeg } = await import("../engine/lib/proc.mjs");
const k = process.argv.indexOf("--keep"), ws = k > 0 ? path.resolve(process.argv[k + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), "ve-accept-")), CLI = path.join(HOME, "bin/video-editor.mjs"); fs.mkdirSync(ws, { recursive: true });
// Not spawnSync: that would stop this script from reading live events until the command is over.
const ve = (args, input) => new Promise((ok, no) => { const c = spawn(process.execPath, [CLI, ...args, "--workspace", ws], { windowsHide: true }); let o = "", e = ""; c.stdout.on("data", (d) => (o += d)); c.stderr.on("data", (d) => (e += d)); c.on("error", no); c.on("exit", (code) => setTimeout(() => (code ? no(new Error(`${args[0]}: ${o}\n${e}`)) : ok(o)), 50)); c.stdin.on("error", () => {}); c.stdin.end(input || ""); });
let n = 0; const step = async (name, f) => { const t = Date.now(); process.stdout.write(`${++n}. ${name} … `); const r = await f(); console.log(`ok${r ? ` (${r})` : ""} ${((Date.now() - t) / 1000).toFixed(1)}s`); };
let es, seen = [];
try {
  await step("Make a talking test clip", async () => {
    const A = "Most people think editing takes all day. It does not.", B = "First, you remove the pauses. Then you add captions, music and three sound effects.", wav = (i) => path.join(ws, `s${i}.${MAC ? "aiff" : "wav"}`);
    [A, B].forEach((t, i) => { const r = WIN ? spawnSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav(i).replace(/'/g, "''")}'); $s.Speak('${t}'); $s.Dispose()`]) : spawnSync(MAC ? "say" : "espeak", MAC ? ["-o", wav(i), t] : ["-w", wav(i), t]); if (r.status !== 0) throw new Error(`No system voice: ${r.stderr}`); });
    await ffmpeg(["-i", wav(0), "-i", wav(1), "-f", "lavfi", "-i", "gradients=s=1920x1080:c0=0x6d5bd0:c1=0xf0a5c4:c2=0xf7c08d:n=3:speed=0.02:r=30", "-f", "lavfi", "-i", "anoisesrc=a=0.002:r=48000", "-filter_complex", "[0:a]aresample=48000,aformat=channel_layouts=mono,apad=pad_dur=1.6[a];[1:a]aresample=48000,aformat=channel_layouts=mono,apad=pad_dur=1[b];[a][b]concat=n=2:v=0:a=1,volume=0.5[s];[s][3:a]amix=inputs=2:duration=first:normalize=0[o]", "-map", "2:v", "-map", "[o]", "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", path.join(ws, "talk.mp4")]);
    await ffmpeg(["-f", "lavfi", "-i", "mandelbrot=s=1280x720:r=30", "-t", "4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", path.join(ws, "broll.mp4")]);
  });
  let url;
  await step("Import: RAW copy, preview, Whisper transcript", async () => { const o = await ve(["new", path.join(ws, "talk.mp4"), "--name", "Acceptance", "--aspect", "9:16"]); url = /PANEL (\S+)/.exec(o)[1]; assert.ok(fs.existsSync(path.join(ws, "RAW/talk.mp4"))); const w = readJson(path.join(ws, "projects/acceptance/analysis/main.words.json")), t = w.map((x) => x.w).join(" ").toLowerCase(); for (const x of ["editing", "pauses", "captions", "sound"]) assert.ok(t.includes(x), `"${x}" is missing from: ${t}`); return `${w.length} words`; });
  const words = readJson(path.join(ws, "projects/acceptance/analysis/main.words.json")), at = (x) => words.findIndex((w) => w.w.toLowerCase().includes(x));
  await step("Live panel is up and streaming", async () => {
    const base = url.split("/?")[0]; assert.match(await (await fetch(url)).text(), /id="stage"/); const r = await fetch(`${base}/api/events?p=acceptance`); es = r.body.getReader(); const d = new TextDecoder(); let b = "";
    (async () => { try { for (;;) { const { value, done } = await es.read(); if (done) return; b += d.decode(value, { stream: true }); let i; while ((i = b.indexOf("\n\n")) >= 0) { const m = b.slice(0, i); b = b.slice(i + 2); const e = /^event: (\w+)\ndata: (.*)$/s.exec(m); if (e) seen.push({ type: e[1], data: JSON.parse(e[2]), at: Date.now() }); } } } catch {} })();
    await new Promise((s) => setTimeout(s, 500)); assert.ok(seen.some((e) => e.type === "state"));
  });
  await step("Plan", async () => { await ve(["plan", "-"], JSON.stringify({ goal: "test", steps: [{ title: "Tighten", stage: "Cut" }, { title: "Dress", stage: "Text" }, { title: "Export", stage: "Final" }] })); });
  await step("Edits are applied one by one and reach the panel", async () => {
    await ve(["import", path.join(ws, "broll.mp4")]);
    const ops = [{ step: 1 }, { op: "cut.silence", minGap: 0.4 }, { op: "pace.punch" }, { step: 2 }, { op: "caption.on", preset: "bold-pop" }, { op: "broll.add", src: "broll", word: at("captions"), dur: 1.5 }, { op: "graphic.add", template: "hook-title", params: { line1: "Editing", line2: "made easy" }, word: 0, dur: 2 }, { op: "voice.set", preset: "broadcast" }, { op: "music.add", file: "warm-pad" }, { op: "sfx.add", file: "impact-soft", word: at("pauses") }, { op: "sfx.add", file: "whoosh-fast", word: at("captions") }];
    await ve(["apply", "-", "--delay", "250"], JSON.stringify(ops)); await new Promise((s) => setTimeout(s, 600)); const live = seen.filter((e) => e.type === "state" && e.data.event?.op); assert.ok(live.length >= 9, `the panel saw ${live.length} of 9 edits`); assert.ok(live.at(-1).at - live[0].at > 1500, "edits arrived in one lump"); return `${live.length} live updates`;
  });
  await step("Preview sound is mixed for the panel", async () => { for (let i = 0; i < 100 && !seen.some((e) => e.type === "mix" && e.data.key); i++) await new Promise((s) => setTimeout(s, 100)); assert.ok(seen.some((e) => e.type === "mix" && e.data.key)); });
  let first; const out = (o) => o.split(/\r?\n/).find((l) => l.endsWith(".mp4") && fs.existsSync(l));
  await step("Render, with animated graphic, sound design and checks", async () => { const o = await ve(["render", "--preset", "small"]); assert.match(o, /Checks passed/, o); first = out(o); return /\d+x\d+, [\d:.]+, .*dBTP/.exec(o)[0]; });
  await step("Render progress reached the panel", () => assert.ok(seen.some((e) => e.type === "event" && e.data.type === "render" && e.data.chunkProgress > 0)));
  await step("A revision renders only what changed", async () => { await ve(["op", JSON.stringify({ op: "clip.zoom", id: "c1", from: 1.3 })]); const o = await ve(["render", "--preset", "small"]), m = /(\d+) parts rendered, (\d+) reused/.exec(o); assert.equal(+m[1], 1); assert.ok(+m[2] >= 1); assert.match(out(o), /v002/); return m[0]; });
  await step("Picture and sound match the original words after cutting", async () => {
    // Whisper hears the export; every word must sit where the timeline says it is.
    const { run } = await import("../engine/lib/proc.mjs"), { tool } = await import("../engine/lib/paths.mjs"), { pickModel } = await import("../engine/lib/analyze.mjs"), pcm = path.join(ws, "o.pcm"), js = path.join(ws, "o.json"); await ffmpeg(["-i", first, "-ac", "1", "-ar", "16000", "-f", "s16le", pcm]); await run(tool("python"), [path.join(HOME, "engine/py/transcribe.py"), pcm, js, pickModel(), "en", path.join(HOME, "models"), "4"]);
    const tl = JSON.parse(await ve(["status", "--json"])).timeline, clean = (s) => s.toLowerCase().replace(/[^a-z]/g, ""), heard = readJson(js), { Project } = await import("../engine/lib/store.mjs"), { timelineOf } = await import("../engine/lib/render.mjs"), want = timelineOf(new Project(path.join(ws, "projects/acceptance"))).words, gaps = ["people", "editing", "pauses", "captions", "effects"].map((x) => { const a = heard.find((w) => clean(w.w) === x), b = want.find((w) => clean(w.text) === x); return a && b ? Math.abs(a.s - b.t0) : null; }).filter((x) => x != null).sort((a, b) => a - b); assert.ok(gaps.length >= 3, "too few words recognised"); assert.ok(gaps[gaps.length >> 1] < 0.15, `words are off by ${gaps}`); return `median ${(gaps[gaps.length >> 1] * 1000).toFixed(0)} ms, ${tl.clips.length} clips`;
  });
  console.log(`\nAll ${n} steps passed on ${os.type()} ${os.release()} ${process.arch}.${k > 0 ? ` Kept in ${ws}` : ""}`);
} catch (e) { console.log(`FAILED\n${e.message}`); if (process.env.GITHUB_ACTIONS || process.env.CI) console.log(`::error title=Step ${n}::${e.message.replace(/%/g, "%25").replace(/\r/g, "").replace(/\n/g, "%0A").slice(-3500)}`); process.exitCode = 1; }
finally { await es?.cancel().catch(() => {}); try { await ve(["stop"]); } catch {} if (k < 0) { await new Promise((s) => setTimeout(s, 500)); fs.rmSync(ws, { recursive: true, force: true, maxRetries: 5 }); } setTimeout(() => process.exit(), 100); }
