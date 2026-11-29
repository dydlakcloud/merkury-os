#!/bin/bash
# Merkury OS installer / updater for Venus OS (Raspberry Pi or GX device), run as root:
#   curl -fsSL https://github.com/dydlakcloud/merkury-os/releases/latest/download/install.sh | bash
# Pin a version:   ... | VERSION=v0.1.0 bash
# Re-running updates the code; history and the 3D layout (data/) are kept.
set -e
REPO="dydlakcloud/merkury-os"
APP=/data/apps/merkury-os
VERSION="${VERSION:-latest}"

[ "$(id -u)" = 0 ] || { echo "Please run as root." >&2; exit 1; }
[ -f /opt/victronenergy/version ] || { echo "This does not look like Venus OS (no /opt/victronenergy/version)." >&2; exit 1; }
command -v python3 >/dev/null || { echo "python3 not found." >&2; exit 1; }

if [ "$VERSION" = latest ]; then
    URL="https://github.com/$REPO/releases/latest/download/merkury-os.tar.gz"
else
    URL="https://github.com/$REPO/releases/download/$VERSION/merkury-os.tar.gz"
fi
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
echo "Downloading $URL"
curl -fsSL -o "$TMP/merkury-os.tar.gz" "$URL" || wget -qO "$TMP/merkury-os.tar.gz" "$URL"
tar -tzf "$TMP/merkury-os.tar.gz" >/dev/null   # fail early on a broken download

# stop the running service before its directory is replaced (supervise lives inside it)
if [ -L /service/merkury ]; then
    svc -dx /service/merkury /service/merkury/log 2>/dev/null || true
    rm -f /service/merkury
    sleep 2
fi
mkdir -p "$APP"
rm -rf "$APP/www" "$APP/service" "$APP/scripts"
tar -xzf "$TMP/merkury-os.tar.gz" -C "$APP"
bash "$APP/scripts/enable.sh"

IP=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')
echo
echo "Merkury OS $(cat "$APP/VERSION" 2>/dev/null) installed."
echo "Open:  http://${IP:-<venus-ip>}/merkury/"
echo "Note:  the UI talks to Venus over MQTT; enable it in Settings > Services > MQTT if the page stays on 'Acquiring signal'."
