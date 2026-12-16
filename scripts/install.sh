#!/usr/bin/env bash
# Install Streams for the current user: the canvas extension and its skill.
# Copies by default; pass --link to symlink for local development instead.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
home="${COPILOT_HOME:-$HOME/.copilot}"
mode="copy"
[[ "${1:-}" == "--link" ]] && mode="link"

install_dir() {
  local source="$1" target="$2" saved=""
  mkdir -p "$(dirname "$target")"
  # Keep saved settings (artifacts/) across reinstalls.
  if [[ -d "$target/artifacts" && ! -L "$target" ]]; then
    saved="$(mktemp -d)"
    mv "$target/artifacts" "$saved/"
  fi
  rm -rf "$target"
  if [[ "$mode" == "link" ]]; then
    ln -s "$source" "$target"
  else
    cp -R "$source" "$target"
  fi
  if [[ -n "$saved" ]]; then
    [[ "$mode" == "link" ]] || mv "$saved/artifacts" "$target/"
    rm -rf "$saved"
  fi
  echo "Installed $target ($mode)"
}

install_dir "$root/extension" "$home/extensions/streams"
install_dir "$root/skills/streams" "$home/skills/streams"
install_dir "$root/skills/streams-seed" "$home/skills/streams-seed"

echo "Done. Reload extensions in the Copilot app (or start a new session) to use Streams."
