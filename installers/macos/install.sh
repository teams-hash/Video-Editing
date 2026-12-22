#!/bin/bash
# Video editor installer for macOS (Apple Silicon and Intel). No administrator rights needed.
#   bash installers/macos/install.sh [--no-path] [--skip-skill] [--with-stems]
# On a computer with nothing installed:
#   curl -fsSL https://raw.githubusercontent.com/teams-hash/Video-Editing/main/installers/macos/install.sh | bash
set -euo pipefail
NOPATH=0; ARGS=(setup)
for a in "$@"; do case "$a" in --no-path) NOPATH=1;; --skip-skill|--with-stems) ARGS+=("$a");; *) echo "Unknown option $a"; exit 2;; esac; done
get() { curl -fL --retry 3 --silent --show-error -o "$2" "$1"; }
sum() { if command -v shasum >/dev/null; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -d' ' -f1; }
SELF="${BASH_SOURCE[0]:-}"; ROOT=""
if [ -n "$SELF" ] && [ -f "$SELF" ]; then R="$(cd "$(dirname "$SELF")/../.." && pwd)"; [ -f "$R/bin/video-editor.mjs" ] && ROOT="$R"; fi
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
if [ -z "$ROOT" ]; then
  ROOT="${VIDEO_EDITOR_DIR:-$HOME/Video-Editing}"
  # Run again to update: program files are replaced; RAW, projects and EXPORTS are never in the download. A git copy updates with git pull.
  if [ ! -d "$ROOT/.git" ]; then echo "Downloading the video editor to $ROOT"; get https://github.com/teams-hash/Video-Editing/archive/refs/heads/main.tar.gz "$TMP/ve.tgz"; mkdir -p "$ROOT"; tar -xzf "$TMP/ve.tgz" -C "$ROOT" --strip-components 1; fi
fi
ok() { [ -x "$1" ] && "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)' 2>/dev/null; }
NODE=""; for c in "$ROOT/runtime/node/bin/node" "$(command -v node || true)"; do if [ -z "$NODE" ] && [ -n "$c" ] && ok "$c"; then NODE="$c"; fi; done
if [ -n "$NODE" ]; then echo "Node.js: using $NODE"; else
  case "$(uname -s)" in Darwin) OS=darwin;; Linux) OS=linux;; *) echo "Use the Windows installer"; exit 1;; esac
  case "$(uname -m)" in arm64|aarch64) ARCH=arm64;; *) ARCH=x64;; esac
  # A terminal running under Rosetta reports Intel on an Apple Silicon Mac.
  if [ "$OS" = darwin ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then ARCH=arm64; fi
  BASE=https://nodejs.org/dist/latest-v24.x; get "$BASE/SHASUMS256.txt" "$TMP/sums"
  LINE="$(grep -E "node-v[0-9.]+-$OS-$ARCH\.tar\.gz$" "$TMP/sums" | head -1)"; WANT="${LINE%% *}"; FILE="${LINE##* }"
  echo "Node.js: installing $FILE for the editor only"; get "$BASE/$FILE" "$TMP/node.tgz"
  [ "$(sum "$TMP/node.tgz")" = "$WANT" ] || { echo "The Node.js download is damaged. Run the installer again."; exit 1; }
  rm -rf "$ROOT/runtime/node"; mkdir -p "$ROOT/runtime/node"; tar -xzf "$TMP/node.tgz" -C "$ROOT/runtime/node" --strip-components 1; NODE="$ROOT/runtime/node/bin/node"
fi
chmod +x "$ROOT/video-editor"
CODE=0; "$NODE" "$ROOT/bin/video-editor.mjs" "${ARGS[@]}" || CODE=$?
if [ "$NOPATH" = 0 ]; then
  mkdir -p "$HOME/.local/bin"; ln -sf "$ROOT/video-editor" "$HOME/.local/bin/video-editor"
  case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) RC="$HOME/.zprofile"; [ "$(basename "${SHELL:-zsh}")" = bash ] && RC="$HOME/.bash_profile"; grep -qs '.local/bin' "$RC" || echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$RC"; echo 'Added "video-editor" to your PATH. It works in new windows.';; esac
fi
exit $CODE
