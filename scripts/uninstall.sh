#!/usr/bin/env bash
# Remove Streams for the current user: the extension, its two skills and your
# saved display settings. Your conversations and their streams are untouched.
set -euo pipefail

home="${COPILOT_HOME:-$HOME/.copilot}"
for target in "$home/extensions/streams" "$home/skills/streams" "$home/skills/streams-seed"; do
  if [[ -e "$target" || -L "$target" ]]; then
    rm -rf "$target"
    echo "Removed $target"
  fi
done

echo "Done. Reload extensions in the Copilot app (or start a new session)."
