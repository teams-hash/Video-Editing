// Which encoder really works here? Being listed by FFmpeg is not enough, so each one is tried once.
import path from "node:path";
import { USER_DIR, config, readJson, writeJson, tool, MAC } from "./paths.mjs";
import { ffmpeg } from "./proc.mjs";
import fs from "node:fs";

const HW = { h264_nvenc: "NVIDIA NVENC", h264_videotoolbox: "Apple VideoToolbox", h264_qsv: "Intel Quick Sync", h264_amf: "AMD AMF" };
let memo;
export async function detectEncoder(force) {
  const f = path.join(USER_DIR, "encoder.json"), bin = tool("ffmpeg"), stamp = `${bin}:${bin && fs.statSync(bin).mtimeMs}`;
  if (!force) { if (memo) return memo; const c = readJson(f, null); if (c?.stamp === stamp) return (memo = c); }
  let found = null;
  for (const e of MAC ? ["h264_videotoolbox"] : ["h264_nvenc", "h264_qsv", "h264_amf"]) {
    try { await ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=0.5", "-pix_fmt", "yuv420p", "-c:v", e, "-f", "null", "-"], { timeout: 20000 }); found = e; break; } catch {}
  }
  memo = { stamp, hw: found, name: found ? HW[found] : "CPU (libx264)" }; writeJson(f, memo); return memo;
}
export async function encoderArgs(use, preset = {}) {
  const mode = config().encoder, hw = mode === "cpu" ? null : (await detectEncoder()).hw;
  const cpu = ["-c:v", "libx264", "-preset", preset.speed || "veryfast", "-crf", String(preset.crf ?? 25), ...(preset.maxrate ? ["-maxrate", preset.maxrate, "-bufsize", preset.maxrate.replace(/\d+/, (n) => n * 2)] : [])];
  // Final exports use x264 (better picture per megabyte) unless the user asks for "gpu".
  if (!hw || (use === "final" && mode !== "gpu")) return cpu;
  const q = String(preset.crf ?? 25), rate = preset.maxrate || "6M";
  return { h264_nvenc: ["-c:v", hw, "-preset", "p5", "-rc", "vbr", "-cq", q, "-b:v", "0", "-maxrate", rate], h264_qsv: ["-c:v", hw, "-global_quality", q], h264_videotoolbox: ["-c:v", hw, "-b:v", rate],
    h264_amf: ["-c:v", hw, "-quality", use === "proxy" ? "speed" : "quality", "-rc", "cqp", "-qp_i", q, "-qp_p", q] }[hw];
}
