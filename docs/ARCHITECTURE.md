# How it works

```
 You ── chat ──► Claude + skill ── commands ──► engine ──► projects/<id>/project.json
  │                                               │                    │
  └── notes, pause, approve ──► panel ◄── live events ─────────────────┘
                                  │                                    │
                             instant preview                    FFmpeg + HyperFrames ──► EXPORTS
```

**One file is the truth.** `project.json` holds the edit. Every change is a named operation in `engine/lib/ops.mjs` that checks its input, changes that file and logs an event. The panel watches the file, so it can only show operations that really happened.

**The preview and the export use the same maths.** `engine/lib/resolve.mjs` turns the edit into exact frames. The browser and the FFmpeg renderer both load it. The sound you hear in the panel is made by the same mixer as the export.

**Things are placed on words.** B-roll, graphics and effects are attached to a word of the source, not to a time. If you cut earlier footage, they stay with that word.

**Small changes render quickly.** The export is made in parts of up to 8 seconds, each named after a hash of what is in it. A change renders the parts it touches and reuses the others.

**Recovery.** Files are written under a temporary name and then renamed. Undo and redo are saved on disk. An interrupted import or render carries on from finished parts.

## Folders

| Folder | Holds |
|---|---|
| `bin/`, `engine/` | Commands and the editing engine |
| `visual-editor/` | The panel: plain HTML, CSS and JavaScript, with no build step. `timeline.js` holds zoom, snapping, dropping and caption words. `onpicture.js` moves and resizes things on the preview |
| `hyperframes/templates/` | Animated graphics |
| `config/` | Caption styles, transitions, export presets, defaults |
| `assets/` | Fonts, voice presets, the sound library |
| `claude-skill/` | The skill, also packaged as a plugin |
| `installers/`, `tests/`, `docs/` | |

## Why these tools

| Job | Chosen | Instead of | Reason |
|---|---|---|---|
| Cutting, mixing, export | FFmpeg | MoviePy | Exact control, hardware encoders, no quality lost between steps |
| Animated graphics | HyperFrames + GSAP | Remotion, After Effects | The same HTML plays live in the panel and renders frame by frame. Remotion needs a paid licence for larger companies. |
| Transcript | faster-whisper | openai-whisper, cloud services | Fast without a graphics card, word times, private, no key |
| Faces | OpenCV YuNet | MediaPipe | Small, and runs the same on both systems |
| Python setup | uv, private environment | System Python, conda | Never touches the Python you already have |
| Live updates | Server-sent events | WebSocket | One direction is enough, and it reconnects by itself |
| Voice and music split | Demucs, optional | Built in | A very large download that few edits need |

librosa, pydub and PySceneDetect were left out, because FFmpeg and a little of the engine's own code already cover what they would do here.

## Safety

The panel's server listens on `127.0.0.1` only. It refuses other host names, requests from other websites, and paths outside the project's media. HyperFrames' usage reporting is switched off.

## Client folders

`clients/<id>/client.json` is the brand; `brand/` and `references/` hold its files (`engine/lib/clients.mjs`). A project stores its `client` id and a small copy of the brand colour and handle, so new text cards are on brand. `brand.apply` is one undoable operation. Removing a client or a file only hides it, because finished edits may still use it.

## Captions

`captionDraw()` in `engine/lib/resolve.mjs` returns the position, size, colour and opacity of every word and box at one moment. The panel turns that into HTML and the export into ASS subtitles, one event per drawing change, so both show the same picture. Styles without a box, glow, growth, spacing, movement or key word font use the older line-by-line path. Built-in fonts are fixed-weight files, because FFmpeg's subtitle renderer uses only the default weight of a variable font.
