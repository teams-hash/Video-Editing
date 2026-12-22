// Optional: split a recording into voice and everything else (Demucs, MIT licence). Installed with: setup --with-stems
import fs from "node:fs";
import path from "node:path";
import { tool, config } from "./paths.mjs";
import { run, ffmpeg } from "./proc.mjs";
import { sourcePath } from "./analyze.mjs";
export async function separate(proj, id, ws, log) {
  const s = proj.load().sources[id]; if (!s) throw new Error(`No source "${id}"`);
  const py = config().stemsPython || tool("python"), out = path.join(ws.PROCESSED, proj.load().id); fs.mkdirSync(out, { recursive: true });
  await run(py, ["-c", "import demucs"]).catch(() => { throw new Error("Voice separation is not installed (about 1 GB). Run: video-editor setup --with-stems"); });
  const wav = proj.p("cache", `${id}.stems.wav`); await ffmpeg(["-i", sourcePath(s, ws), "-vn", "-ar", "44100", "-ac", "2", wav]); log("status", { label: `Separating voice from background in ${s.name}` });
  await run(py, ["-m", "demucs", "--two-stems", "vocals", "-n", "htdemucs", "-o", out, wav], { timeout: 3600e3 }); fs.rmSync(wav, { force: true });
  const d = path.join(out, "htdemucs", `${id}.stems`); return `${path.join(d, "vocals.wav")}\n${path.join(d, "no_vocals.wav")}`;
}
