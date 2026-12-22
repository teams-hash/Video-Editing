# Test status

Only things that were actually run are marked as passed.

## Run the tests yourself

```
npm test             # 18 tests of the edit logic, FFmpeg renders, sync, colour, undo
npm run acceptance   # the whole product, from raw video to checked export
```

`acceptance` makes a talking clip with the computer's own voice. It then imports and transcribes it, writes a plan, applies edits while watching the live panel, mixes sound, renders, makes a revision, and lets Whisper listen to the export to measure sync. It needs no footage and takes about a minute.

`.github/workflows/clean-computers.yml` does the same on new GitHub computers (Windows, Apple Silicon Mac, Intel Mac) with only the operating system's own tools available. The results are on the repository's **Actions** page. Last full run: commit `7805db5` on 2026-12-23 passed on all three. That run was before client folders, caption fonts and the new timeline were added. The two runs after it had no Apple Silicon Mac: GitHub did not supply one for the first, and the second was still waiting when this was written.

## Results

| Check | Windows 10, 6 cores, 16 GB, 2026-12-23 | macOS |
|---|---|---|
| Install from a fresh clone, with an empty user profile and no developer tools | Passed, 127 s | See Actions |
| Second install reuses everything | Passed, 5 s | Not tested |
| `doctor` finds every part | Passed | See Actions |
| Import, transcript, plan | Passed | See Actions |
| Edits appear one by one in the live panel | Passed | See Actions |
| Voice clean-up, music ducking, effects, loudness | Passed, -14.2 LUFS, -1.3 dBTP | See Actions |
| Animated graphics in the export | Passed | See Actions |
| A revision renders only the changed part | Passed, 1 rendered and 6 reused | See Actions |
| Words in the export are where the timeline says | Passed, 17 ms median | See Actions |
| Real phone footage, 45 s vertical reel | Passed | Not tested |
| Panel pages, upload, pause, undo, send back | Passed | Not tested |
| Customize: add, drag, trim, resize, own sound, style codes, export | Passed, driven with a real mouse in Chrome | Not tested |
| Timeline: zoom, drop every kind of item on its spot, snap, reorder clips, delete, remove and put back caption words | Passed, driven with a real mouse in Chrome | Not tested |
| 11 effects and 4 overlay types look the same in the preview and the export | Passed, 16 moments compared | Not tested |
| Client folders: brand on a new edit, copy a look, references, logo in the export | Passed | Not tested |
| 27 caption styles look the same in the preview and the export | Passed, caption edges within about 2 px at half size, up to 4 px on thick shadows | Not tested |
| Own font: static accepted and exported, variable refused | Passed | Not tested |
| Brand colour in the exported file | Passed, asked for 229/38/42, got 228/37/44 | Not tested |
| Uninstall keeps videos | Passed | Not tested |

## Not tested yet

- Windows 11, Windows on ARM, and NVIDIA or Intel encoders
- Installing with a second Claude account, and the plugin route
- `--with-stems`
- HDR footage, and videos longer than a few minutes
- Checksums: the Windows FFmpeg, Node.js, uv and face-model downloads are verified. The macOS FFmpeg host publishes no checksum, so that download is only protected by HTTPS and a test that it runs.
