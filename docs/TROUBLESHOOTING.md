# Troubleshooting

Start with `video-editor doctor`. It checks every part and says what to do. `video-editor doctor --fix` installs what is missing. If the command is not found, open a new window, or run `video-editor.cmd doctor` (Windows) or `./video-editor doctor` (Mac) in the editor's folder.

| What you see | What to do |
|---|---|
| Setup says `FAILED` on a download | Check the connection and run the installer again. Finished steps are kept. On a company network, a proxy may be blocking nodejs.org, github.com, huggingface.co, gyan.dev or martin-riedl.de. |
| `/video-editor` is unknown in Claude | Start a new session. If it is still missing, run `video-editor skill install`. |
| Claude says the engine is not installed | Run `video-editor skill install` in the editor's folder. This is also needed after moving that folder. |
| The panel is empty or will not open | Run `video-editor stop`, then `video-editor panel`, and open the address it prints. |
| The panel's port is in use | `video-editor config port 4800`, then `video-editor stop` and `video-editor panel`. |
| Rendering is slow or the computer struggles | Close other programs, browsers above all. Use `--draft` while you are still changing things. |
| Export looks wrong only on this computer | `video-editor config encoder libx264` avoids the graphics card's encoder. |
| Wrong words in the captions | Tell Claude the right word. For many mistakes, set `whisperModel` to `medium` and import the video again. |
| `PROBLEMS:` after a render | The file failed a check. Claude should fix the cause and render again. |
| Windows: a path is too long | Move the editor somewhere short, such as `C:\Video-Editing`, and run the installer again. |
| Windows: antivirus is slow or blocks a file | Allow the editor's `runtime` folder. |
| Mac: "cannot be opened because the developer cannot be verified" | Use the installer from Terminal. Files downloaded by a browser are blocked, files downloaded by the installer are not. |
| Disk is full | `video-editor clean --all` removes render parts. Then look at old files in RAW and EXPORTS. |

Logs are in `logs/`, and each project keeps its full history in `projects/<name>/events.jsonl`. If a render or import stops half way, run the same command again: it continues from the parts that are done.
