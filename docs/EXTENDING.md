# Adding to it

Each kind of thing is found by looking in its folder or file, so most additions need no code.

- **Caption style, transition or export preset:** add an entry to the matching file in `config/`.
- **Voice preset:** add an entry to `assets/voice-presets/presets.json`.
- **Sound, music, b-roll:** put licensed files in `assets/`, or point to your own folders with `video-editor config musicDirs "[\"D:/Music\"]"` (also `sfxDirs`, `brollDirs`). Add a line to `assets/LICENSES.md` for anything that you commit.
- **Animated graphic:** copy a folder in `hyperframes/templates/`. `template.json` describes the fields and `scene.html` is the picture. It must be driven only by its paused GSAP timeline, with no timers, random numbers or downloads, or the preview and the export will differ. Put `data-bg` on a full-screen background, so it stays still when someone moves or resizes the card.
- **One-click style:** add an entry to `engine/lib/styles.mjs`: a code, a name and the list of operations it makes. Add its small picture to `visual-editor/styleart.js`.
- **Effect:** add it to `EFFECTS` in `engine/lib/resolve.mjs`, to `effect()` in `render.mjs` and to `effects()` in `visual-editor/app.js`. The preview and the export must use the same numbers.
- **Editing operation:** add it to `engine/lib/ops.mjs`. The command line, undo, the log and the panel pick it up. Add a test in `tests/`.
- **How Claude edits:** change `claude-skill/skills/video-editor/SKILL.md`, then run `video-editor skill install`.

Run the tests with `npm test`, and the whole workflow with `npm run acceptance`. Neither needs any footage.

![My looks, with Create my own open](images/create-captions.png)
