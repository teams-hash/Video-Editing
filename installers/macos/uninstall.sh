#!/bin/bash
# Removes the skill, the command, this computer's settings and downloaded tools. Footage, projects and exports stay.
set -u; ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
"$ROOT/video-editor" stop; "$ROOT/video-editor" skill uninstall
[ -L "$HOME/.local/bin/video-editor" ] && rm "$HOME/.local/bin/video-editor"
rm -rf "$ROOT/runtime" "$ROOT/node_modules" "$ROOT/models" "$HOME/.video-editor"
echo "Removed. Your videos are still in $ROOT (RAW, projects, EXPORTS). Delete that folder when you no longer need them."
