# Video-Editing

Edit videos by talking to Claude, and watch the edit happen.

You give Claude a raw video and say what you want. Claude reads the transcript, writes a plan, and applies it one operation at a time. A panel in Claude's browser pane shows each cut, caption, clip and sound as it lands. You can ask for changes at any point, in chat or in the panel, and then export a finished MP4.

![The live panel](docs/images/panel.png)

![The Today page, with clients](docs/images/today.png)

*The footage in this picture is generated test material.*

## Install

Nothing needs to be installed first, and no administrator rights are needed. Allow about 3 GB of disk space and 5 to 10 minutes on a normal connection.

**Windows 10 or 11** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/teams-hash/Video-Editing/main/installers/windows/install.ps1 | iex
```

**macOS**, Apple Silicon or Intel (Terminal):

```bash
curl -fsSL https://raw.githubusercontent.com/teams-hash/Video-Editing/main/installers/macos/install.sh | bash
```

**Or let Claude do it.** Paste this into Claude Code (the **Code** tab of the desktop app, or the terminal):

> Install the video editor from https://github.com/teams-hash/Video-Editing on this computer. Read docs/INSTALL.md in that repository first, then run the one-line installer for my system and wait until it says "Ready". Then run `video-editor doctor`, fix anything it reports with `video-editor doctor --fix`, and tell me in plain words whether everything works. Do not change anything else on my computer.

Then start a **new** Claude Code session (desktop app or terminal) and type `/video-editor`.

The full guide, with what to do on a fresh Claude account, is in [docs/INSTALL.md](docs/INSTALL.md). What has been tested, and where, is in [docs/TESTING.md](docs/TESTING.md).

## Use it

> /video-editor Edit C:\Videos\interview.mp4 into a 40 second vertical reel. Fast, big captions, light music.

Claude opens the panel, imports the video, shows a plan and starts. While it works, or afterwards, say things like:

- "Remove the pauses" · "Make the first 3 seconds stronger" · "Bigger captions"
- "Put b-roll where I talk about food" · "Move the second clip to the start"
- "Undo that" · "Export it for YouTube"

In the panel you can play the edit, click a moment and send a note about it, pause Claude, and approve the result.

## What it does

| | |
|---|---|
| Understand | Word-level transcript, silences, loudness and face position, all on your own computer |
| Cut | Keep, reorder, trim, split, speed; remove pauses, fillers or chosen words |
| Picture | Reframing for 9:16, 16:9, 1:1, 4:5; punch-ins; b-roll full, split or picture-in-picture; transitions |
| Text and graphics | Word-timed captions in 27 styles and 37 free fonts, or your own font; animated HyperFrames titles, stats, lists and keywords |
| Sound | Voice clean-up, music that ducks under speech, effects placed on words, loudness matched for social platforms |
| Export | Only the parts that changed are rendered again; every file is checked for length, sync, loudness and black frames |

Your original is copied to `RAW` and never changed. Finished videos go to `EXPORTS` as `name-v001.mp4`, `name-v002.mp4` and so on.

Not built in: telling speakers apart, replacing backgrounds, stabilising shaky footage.

## Change it yourself

When Claude is done, open **Customize** in the panel. Everything you do there is saved, can be undone, and shows in the preview exactly as it will export.

- **Add** b-roll, photo overlays, text cards, effects, transitions, sounds and music. Click to add at the playhead, or drag onto the exact spot on the timeline. You can also drop files in from your computer.
- **Adjust** by dragging: move and trim on the timeline, place and resize photos on the picture. Click anything to see its settings.
- **Brand Nat styles:** pick from picture cards, or paste codes such as `H10 C1 X5 S2`. 39 styles apply with one click, some in a simpler form that says what is left out. *Ask Claude* sends the others to Claude as a note. The guide's own pictures, all its styles and descriptions appear if you have the `brand-nat-styles` skill.
- **Your own sounds:** `video-editor config sfxDirs "[\"D:/My sounds\"]"` adds a folder to the Sounds tab without copying it.

### The timeline

![The timeline, zoomed in with a caption open](docs/images/timeline.png)

- **Zoom** with − and ＋, the slider, or Ctrl and the mouse wheel. *Fit* shows the whole video. The mouse wheel alone scrolls along.
- **Add in place:** press ＋ beside a row, then drag a clip, photo, effect, text card, sound or song onto it. A yellow label shows the time. Transitions jump to the nearest cut.
- **Move and trim** by dragging. Items snap to cuts, other items and the playhead. Hold Alt to place freely. Drag a clip along the VID row to change the order.
- **Captions:** click one to open its words. × removes a word, typing corrects it, and a crossed-out word goes back with a click. The voice does not change.
- **Keys:** Delete removes, S splits, + and − zoom, Space plays, Ctrl+Z undoes.

### On the picture

![A text card selected on the picture](docs/images/on-picture.png)

Pause, then click a text card, a caption or a photo in the preview.

- **Move:** drag it anywhere. It settles on the middle lines; hold Alt to place it freely.
- **Resize:** pull any yellow corner.
- **Double-click** a caption for its words, or anything else for its settings. Delete removes it, Ctrl+Z undoes.

Moving or resizing a caption changes all captions in the video, so they stay consistent. *Back to its own place* in a card's settings resets it.

### Captions

Open **Customize > Captions** to pick a style, swap the font and adjust size, colours, box and movement while you watch the video. Every card shows the real style; point at one to see it move. **Add your own font** takes a `.ttf` or `.otf` file, which stays on your computer. Variable fonts are refused with a message, because the export would use the wrong weight.

![Every caption style](docs/images/looks.png)

![Create your own caption style](docs/images/create-captions.png)

### My looks

**My looks** holds the caption and voice styles. *Create my own* lets you set font, colours, size, place, coloured box, glow, key words and movement with a live picture, or tune the voice clean-up. Your looks are saved on your computer and work in every project.

## Client folders

Open **Clients** in the panel and add a folder for each client. It keeps their edits, references (videos, pictures, links), brand files and editing style: brand colour, captions, voice, music, colour look, logo, style codes and written rules.

- A new video for that client starts with their look, and every text card uses their colour.
- **Save look to client** copies the look of an edit you like, so the next ones match it. **Use brand** puts the client's look on an edit you already have.
- Finished videos go to `EXPORTS/<client>`. The folders are in `clients/` in your workspace, stay on your computer, and are ignored by git.

For a client's own font, add it under **Captions**, then use **Save look to client**.

![A client folder](docs/images/clients.png)

## Guides

- [Install, update, move, uninstall](docs/INSTALL.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [How it works, and why these tools](docs/ARCHITECTURE.md)
- [Adding looks, graphics, sounds and operations](docs/EXTENDING.md)
- [Test status](docs/TESTING.md)

## Privacy

Footage, transcripts and projects stay on your computer, and no API keys are needed. Claude reads the transcript and the still frames it looks at, as it does with any file you give it. The panel only accepts connections from your own computer.
