# Video-Editing

Edit videos by talking to Claude, and watch the edit happen.

You give Claude a raw video and say what you want. Claude reads the transcript, writes a plan, and applies it one operation at a time. A panel in Claude's browser pane shows each cut, caption, clip and sound as it lands. You can ask for changes at any point, in chat or in the panel, and then export a finished MP4.

![The live panel](docs/images/panel.png)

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
| Text and graphics | Word-timed captions in several styles; animated HyperFrames titles, stats, lists and keywords |
| Sound | Voice clean-up, music that ducks under speech, effects placed on words, loudness matched for social platforms |
| Export | Only the parts that changed are rendered again; every file is checked for length, sync, loudness and black frames |

Your original is copied to `RAW` and never changed. Finished videos go to `EXPORTS` as `name-v001.mp4`, `name-v002.mp4` and so on.

Not built in: telling speakers apart, replacing backgrounds, stabilising shaky footage.

## Guides

- [Install, update, move, uninstall](docs/INSTALL.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [How it works, and why these tools](docs/ARCHITECTURE.md)
- [Adding looks, graphics, sounds and operations](docs/EXTENDING.md)
- [Test status](docs/TESTING.md)

## Privacy

Footage, transcripts and projects stay on your computer, and no API keys are needed. Claude reads the transcript and the still frames it looks at, as it does with any file you give it. The panel only accepts connections from your own computer.
