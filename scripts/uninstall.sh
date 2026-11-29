#!/bin/bash
# Remove Merkury OS. History and the 3D layout in /data/apps/merkury-os/data are kept unless --purge is given.
APP=/data/apps/merkury-os
if [ -L /service/merkury ]; then svc -dx /service/merkury /service/merkury/log 2>/dev/null; rm -f /service/merkury; fi
/opt/victronenergy/swupdate-scripts/remount-rw.sh >/dev/null 2>&1 || mount -o remount,rw /
rm -f /var/www/venus/merkury /var/www/venus/merkury-data
[ -f /data/rc.local ] && sed -i "\|$APP/scripts/enable.sh|d" /data/rc.local
if [ "$1" = "--purge" ]; then
    rm -rf "$APP"; echo "Merkury OS removed (including history and layout)."
else
    rm -rf "$APP/www" "$APP/service" "$APP/scripts" "$APP/VERSION"
    echo "Merkury OS removed. History and layout kept in $APP/data (run with --purge to delete them)."
fi
