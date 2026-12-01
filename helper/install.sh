#!/bin/bash
# One-time setup so the Polysure extension can use your local Claude login (macOS/Linux).
set -euo pipefail

EXT_ID="abahjccojkahalikhkidogkacgkdopfh" # fixed by the "key" in extension/manifest.json
DIR="$(cd "$(dirname "$0")" && pwd)"
PY="$(command -v python3)" || { echo "python3 not found"; exit 1; }
CLAUDE="$(command -v claude)" || { echo "claude not found. Install Claude Code first: https://claude.com/claude-code"; exit 1; }

# Chrome starts helpers with a bare PATH, so pin absolute paths in a small launcher.
{
  echo '#!/bin/bash'
  echo '# Claude finds your login in the macOS keychain by user name; Chrome may not pass it.'
  echo 'export USER="${USER:-$(id -un)}" LOGNAME="${LOGNAME:-$(id -un)}"'
  printf 'export POLYSURE_CLAUDE=%q\n' "$CLAUDE"
  printf 'export PATH=%q:"$PATH"\n' "$(dirname "$CLAUDE")"
  printf 'exec %q %q\n' "$PY" "$DIR/polysure_helper.py"
} > "$DIR/run_helper.sh"
chmod +x "$DIR/run_helper.sh"

if [ "$(uname)" = "Darwin" ]; then
  TARGETS=("$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
           "$HOME/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts"
           "$HOME/Library/Application Support/Microsoft Edge/NativeMessagingHosts")
else
  TARGETS=("$HOME/.config/google-chrome/NativeMessagingHosts" "$HOME/.config/chromium/NativeMessagingHosts"
           "$HOME/.config/BraveSoftware/Brave-Browser/NativeMessagingHosts" "$HOME/.config/microsoft-edge/NativeMessagingHosts")
fi

for T in "${TARGETS[@]}"; do
  [ -d "$(dirname "$T")" ] || continue # browser not installed
  mkdir -p "$T"
  "$PY" -c 'import json, sys; json.dump({"name": "com.polysure.helper", "description": "Polysure Claude helper",
    "path": sys.argv[1], "type": "stdio", "allowed_origins": ["chrome-extension://" + sys.argv[2] + "/"]},
    open(sys.argv[3], "w"), indent=2)' "$DIR/run_helper.sh" "$EXT_ID" "$T/com.polysure.helper.json"
  echo "Installed for: $T"
done
echo "Done. Make sure you're logged in: run 'claude' and type /login if asked."
