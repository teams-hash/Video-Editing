import { spawn } from "node:child_process";
import path from "node:path";
import { tool } from "./paths.mjs";

export class ToolError extends Error {}
const live = new Set();
// npm scripts call "node" and HyperFrames calls "ffmpeg" by name, so children must find our copies on any computer.
let childPath;
function childEnv(extra) {
  const env = { ...process.env, ...extra }, key = Object.keys(env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  const ff = tool("ffmpeg"); childPath = [path.dirname(process.execPath), ff && path.dirname(ff)].filter(Boolean);
  env[key] = [...childPath, env[key] || ""].join(path.delimiter);
  // HyperFrames never runs a program from inside its own folder by name, and ours live there, so it gets the exact paths.
  if (ff) env.HYPERFRAMES_FFMPEG_PATH = ff; const fp = tool("ffprobe"); if (fp) env.HYPERFRAMES_FFPROBE_PATH = fp; return env;
}
export const killAll = () => { for (const c of live) c.kill(); };

export function run(cmd, args, { cwd, env, onLine, onErrLine, input, binary, timeout, signal } = {}) {
  if (!cmd) return Promise.reject(new ToolError(`A required program is missing. Run: video-editor doctor`));
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { cwd, env: childEnv(env), windowsHide: true, signal });
    live.add(c);
    const out = []; let err = "", ob = "", eb = "", timer;
    if (timeout) timer = setTimeout(() => { err += `\ntimed out after ${timeout / 1000}s`; c.kill(); }, timeout);
    const lines = (buf, fn) => { const parts = buf.split(/\r?\n|\r/); const rest = parts.pop(); parts.forEach((l) => l && fn(l)); return rest; };
    c.stdout.on("data", (d) => { if (onLine) ob = lines(ob + d, onLine); else out.push(d); });
    c.stderr.on("data", (d) => { err = (err + d).slice(-200000); if (onErrLine) eb = lines(eb + d, onErrLine); });
    c.on("error", (e) => { live.delete(c); clearTimeout(timer); reject(e.name === "AbortError" ? e : new ToolError(`${cmd}: ${e.message}`)); });
    c.on("close", (code) => {
      live.delete(c); clearTimeout(timer);
      if (onLine && ob) onLine(ob);
      const b = Buffer.concat(out);
      if (code === 0) resolve({ stdout: binary ? b : b.toString(), stderr: err });
      else reject(Object.assign(new ToolError(`${cmd.split(/[\\/]/).pop()} exited ${code}: ${err.trim().split(/\r?\n/).filter((l) => !/^npm notice|A complete log/.test(l)).slice(-6).join("\n")}`), { code, stderr: err }));
    });
    if (input != null) c.stdin.write(input);
    c.stdin.on("error", () => {});
    c.stdin.end();
  });
}

export const ffmpeg = (args, opt = {}) => run(tool("ffmpeg"), ["-hide_banner", "-nostdin", "-y", ...(opt.keepLog ? [] : ["-v", "error"]), ...args], opt);
export async function ffmpegProgress(args, seconds, onP, opt = {}) {
  return ffmpeg(["-progress", "pipe:1", "-stats_period", "0.25", ...args], {
    ...opt,
    onLine: (l) => { const m = /^out_time_us=(\d+)/.exec(l); if (m) onP(Math.min(1, +m[1] / 1e6 / Math.max(0.01, seconds))); },
  });
}
export async function probe(file) {
  const { stdout } = await run(tool("ffprobe"), ["-v", "error", "-show_format", "-show_streams", "-of", "json", file]);
  return JSON.parse(stdout);
}

export async function pool(items, n, fn) {
  let i = 0, failed;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !failed) { const k = i++; try { await fn(items[k], k); } catch (e) { failed ??= e; } }
  }));
  if (failed) throw failed;
}
