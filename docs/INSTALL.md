# Install

## What you need

| | Minimum | Recommended |
|---|---|---|
| System | Windows 10 (64-bit) or macOS 14 | Windows 11, or a recent macOS |
| Processor | 4 cores | 6 or more cores, or any Apple Silicon |
| Memory | 8 GB | 16 GB, with 4 GB free while rendering |
| Graphics | None needed | NVIDIA, Intel, AMD or Apple hardware encoder (found automatically) |
| Free disk | 5 GB | 20 GB or more |
| Claude | An account that includes Claude Code | The Claude desktop app, for the panel beside the chat |

These figures are estimates based on one Windows computer with 6 cores and 16 GB. With less memory the editor picks a smaller speech model and renders fewer parts at once.

## Windows

1. Open **PowerShell** from the Start menu.
2. Paste this line and press Enter:

   ```powershell
   irm https://raw.githubusercontent.com/teams-hash/Video-Editing/main/installers/windows/install.ps1 | iex
   ```
3. Wait for `Ready. Open Claude Code and type /video-editor`.

It installs into `Video-Editing` in your user folder. To choose another place, download or clone the repository there and run:

```powershell
powershell -ExecutionPolicy Bypass -File installers\windows\install.ps1
```

Options: `-NoPath` (do not add the `video-editor` command), `-SkipSkill`, `-WithStems` (adds a large tool that splits voice from music).

## macOS

1. Open **Terminal**.
2. Paste this line and press Return:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/teams-hash/Video-Editing/main/installers/macos/install.sh | bash
   ```
3. Wait for `Ready. Open Claude Code and type /video-editor`.

The installer picks the Apple Silicon or Intel version by itself. From a clone: `bash installers/macos/install.sh`, with `--no-path`, `--skip-skill` or `--with-stems`.

## What gets installed

Everything goes inside the editor's folder unless your computer already has a suitable copy, which is then reused.

| Tool | Where | For |
|---|---|---|
| Node.js 24 | `runtime/node` | Running the engine |
| FFmpeg | `runtime/ffmpeg` | Cutting, mixing and exporting |
| Python 3.12 with faster-whisper and OpenCV | `runtime/python` | Transcripts, faces |
| Whisper and face models | `models`, or your existing Hugging Face cache | Speech and faces |
| HyperFrames and GSAP | `node_modules` | Animated graphics |
| Chrome for rendering graphics | HyperFrames' own cache in your user folder | Animated graphics |
| Sound effects and music beds | `assets` | Made on your computer, free to use |

Outside the folder it also creates:

- `.claude/skills/video-editor` in your user folder: the skill
- `.video-editor` in your user folder: this computer's settings
- the `video-editor` command on your PATH

Check everything at any time with `video-editor doctor`, and repair it with `video-editor doctor --fix`.

## A new Claude account

1. Install the [Claude desktop app](https://claude.com/download) and sign in. Your plan must include Claude Code.
2. Run the installer above. The skill is stored on the computer, not in the account, so it works for whichever account is signed in.
3. Open the **Code** tab, start a new session in any folder and type `/video-editor`.

### Claude Code in a terminal

The same skill is used. The terminal has no browser pane, so Claude gives you the panel's address (`http://127.0.0.1:4747`) to open in your own browser.

### Installing the skill by hand

- `video-editor skill install` copies it again, for example after an update.
- As a plugin, in Claude Code: `/plugin marketplace add teams-hash/Video-Editing`, then `/plugin install video-editor@video-editing`. Use this or the normal skill, not both. The engine must still be installed.
- `video-editor skill package` makes `dist/video-editor-skill.zip` for places that take a skill as an upload. Editing only works where Claude can run commands on your computer, so not in a claude.ai chat or on a phone.

## Settings and API keys

**No API key is needed.** Settings live in `.video-editor/config.json` in your user folder, never in the repository. See them with `video-editor config`, and change one like this:

```powershell
video-editor config workspace "D:/My videos"
```

| Setting | Meaning |
|---|---|
| `workspace` | Folder that holds RAW, projects and EXPORTS |
| `whisperModel` | `auto`, `tiny`, `base`, `small`, `medium`, `large-v3` |
| `language` | For example `"en"`; empty means detect |
| `encoder` | `auto`, or `libx264` to avoid the graphics card |
| `brollDirs`, `musicDirs`, `sfxDirs` | Lists of your own media folders |
| `port` | The panel's port |

`video-editor config <name> null` goes back to the default. If you add an extension that needs a key, keep it in an environment variable. `.env` files are ignored by git.

## Folders

```
RAW/          originals, copied in and never changed
projects/     one folder per edit: decisions, history, analysis, reusable render parts
PROCESSED/    separated voice and music, if you use that
EXPORTS/      finished videos
```

`video-editor clean` removes render parts that can be made again.

## Update

- Installed with the one-line command: run the same line again. Your videos, projects and settings stay.
- Cloned with git: `git pull`, then `video-editor setup`.

## Move to another computer

1. Install on the new computer.
2. Copy `RAW`, `projects` and `EXPORTS` into its editor folder, and any music, sounds or b-roll that you added to `assets`.
3. If you changed settings, copy `.video-editor/config.json` too, and correct any folder paths in it.

Do not copy `runtime`, `node_modules` or `models`: they belong to one system. Videos imported with `--no-copy`, and b-roll kept elsewhere, must be at the same path on the new computer. Copy them into `RAW` first if they are not.

## Uninstall

From the editor's folder:

```powershell
powershell -ExecutionPolicy Bypass -File installers\windows\uninstall.ps1
```

```bash
bash installers/macos/uninstall.sh
```

This removes the skill, the command, the settings and the downloaded tools. Your videos stay in the folder. HyperFrames' browser and any Hugging Face models are in shared caches (`.cache` in your user folder) and are left alone, because other programs may use them.
