import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HOME, USER_DIR, WIN, writeJson, tool } from "./paths.mjs";
import { run } from "./proc.mjs";
const SRC = path.join(HOME, "claude-skill/skills/video-editor"), DST = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "skills/video-editor");
// The skill holds no paths of its own; it finds the engine through this small file.
export const link = () => writeJson(path.join(USER_DIR, "home.json"), { home: HOME, node: process.execPath, cli: path.join(HOME, "bin/video-editor.mjs") });
export const installed = () => fs.existsSync(path.join(DST, "SKILL.md")) && fs.readFileSync(path.join(DST, "SKILL.md"), "utf8") === fs.readFileSync(path.join(SRC, "SKILL.md"), "utf8");
export async function install() { link(); fs.mkdirSync(DST, { recursive: true }); fs.cpSync(SRC, DST, { recursive: true }); return `Skill installed in ${DST}. Start a new Claude Code session and type /video-editor`; }
export async function uninstall() { fs.rmSync(DST, { recursive: true, force: true }); return `Skill removed from ${DST}`; }
export async function package_() {
  const out = path.join(HOME, "dist/video-editor-skill.zip"); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.rmSync(out, { force: true });
  const dir = path.dirname(SRC); if (WIN) await run(path.join(process.env.SystemRoot || "C:\\Windows", "System32\\tar.exe"), ["-a", "-c", "-f", out, "-C", dir, "video-editor"]); else await run("zip", ["-qr", out, "video-editor"], { cwd: dir }); return out;
}
export { package_ as package };
