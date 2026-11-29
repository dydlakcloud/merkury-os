#!/bin/bash
# (Re)register Merkury OS: nginx links + daemontools service + boot hook.
# /var/www and /service are rebuilt by Venus OS (firmware updates, reboots), so this runs from /data/rc.local.
APP=/data/apps/merkury-os
mkdir -p "$APP/data/history"
chmod +x "$APP/service/run" "$APP/service/log/run" "$APP/service/merkury.py" "$APP/scripts/"*.sh
if [ ! -L /var/www/venus/merkury ] || [ ! -L /var/www/venus/merkury-data ]; then
    /opt/victronenergy/swupdate-scripts/remount-rw.sh >/dev/null 2>&1 || mount -o remount,rw /
    [ -L /var/www/venus/merkury ] || ln -s "$APP/www" /var/www/venus/merkury
    [ -L /var/www/venus/merkury-data ] || ln -s "$APP/data" /var/www/venus/merkury-data
fi
[ -e /service/merkury ] || ln -s "$APP/service" /service/merkury
if [ ! -f /data/rc.local ]; then printf '#!/bin/bash\n' > /data/rc.local; chmod 755 /data/rc.local; fi
grep -qxF "bash $APP/scripts/enable.sh &" /data/rc.local || echo "bash $APP/scripts/enable.sh &" >> /data/rc.local
