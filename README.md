# Merkury OS

A dark dashboard for Victron Venus OS, made for a campervan and usable on any 12 V off-grid system. It runs on the GX device or Raspberry Pi itself, next to Victron's own remote console.

![Overview](docs/screenshots/overview.png)

The Overview tab shows where power is going right now. Each charging source feeds the battery ring on an animated path, and DC loads draw from it. Below that are cell voltages, tanks, calibration status and today's energy.

Tiles appear only for devices Venus reports: solar chargers, AC chargers, DC-DC chargers, an alternator regulator, a MultiPlus/Quattro or Phoenix inverter, and AC loads. The Cells panel shows every cell a BMS publishes (4S to 16S), or the lowest and highest cell for BMSes that only report those. Tanks and temperature sensors are listed whatever their number.

![History, energy balance, autonomy and system](docs/screenshots/history.png)

Further down are the panels for longer-term questions:

- History charts state of charge and power for the last 24 hours or 7 days. The device records a sample every minute.
- Energy balance compares today with yesterday in Wh for solar, AC, DC-DC, loads and the battery.
- Autonomy estimates time to full or empty, both at the current power and at your average load, with a solar forecast for today and tomorrow from [Open-Meteo](https://open-meteo.com).
- System shows memory, CPU load and temperature, uptime, free storage and whether the services you rely on are running.

![Vehicle view](docs/screenshots/vehicle.png)

The Vehicle tab is a 3D model of the van with each device where it is mounted. Only devices Venus reports are drawn, and every tank gets its own box. Hover a device for its live values; power flows along the cables. The layout editor lets you move, resize and rotate devices, and saves the result on the device.

<img src="docs/screenshots/mobile.png" alt="Overview on a phone" width="280">

It also works on a phone.

Everything is a few static files served by Venus' own nginx plus one small Python service. There is no cloud account, no extra hardware and no build step.

## Requirements

- Venus OS v3.x on a Raspberry Pi or GX device. Tested on v3.85 with a Raspberry Pi Zero 2 W.
- MQTT enabled in Settings → Services → MQTT. The UI reads live values over MQTT, the same way Victron's remote console does.
- Root SSH access for the install.

## Install

On the device, as `root`:

```bash
curl -fsSL https://github.com/dydlakcloud/merkury-os/releases/latest/download/install.sh | bash
```

Then open `http://<venus-ip>/merkury/`.

To pin a release:

```bash
curl -fsSL https://github.com/dydlakcloud/merkury-os/releases/latest/download/install.sh | VERSION=v0.1.0 bash
```

Everything lives in `/data/apps/merkury-os` and is registered again at boot from `/data/rc.local`, so firmware updates don't remove it.

### Update

Run the install command again. It replaces the code and keeps your history and 3D layout in `/data/apps/merkury-os/data`.

### Uninstall

```bash
bash /data/apps/merkury-os/scripts/uninstall.sh            # keeps history + layout
bash /data/apps/merkury-os/scripts/uninstall.sh --purge    # removes everything
```

## How it works

`www/` is the UI: plain HTML and JS modules, plus a vendored copy of [three.js](https://threejs.org) for the 3D view. Venus' nginx serves it at `/merkury/`, and it talks to Venus over the MQTT websocket at `/websocket-mqtt`.

`service/merkury.py` runs under daemontools as `/service/merkury` and publishes `com.victronenergy.merkury` on D-Bus with Pi health, the saved 3D layout and the optional extras below. It also writes the 1-minute history to `data/history/<UTC date>.csv`, buffered to spare the SD card and kept for 120 days, which nginx serves at `/merkury-data/`. The process uses about 15 MB of RAM.

`scripts/` holds `enable.sh` (boot-time registration) and `uninstall.sh`.

### Optional integrations

If you run [dbus-serialbattery](https://github.com/mr-manuel/venus-os_dbus-serialbattery), the calibration panel shows its SoC reset schedule (`SOC_RESET_AFTER_DAYS`).

If a BMS watchdog writes `events.log`, `capacity.log`, `down_since` and `cap_synced` into `/data/apps/bms-watchdog/state` (or the directory in `MERKURY_WATCHDOG_STATE`), the UI shows the event log and capacity test results.

Without them, those fields show `—`.

## Remote access

The UI works anywhere the Venus web interface is reachable. If you put it on the internet, for example through a Cloudflare Tunnel, add authentication in front of it (Cloudflare Access works). Venus has no login by default, and the MQTT websocket can change Venus settings.

## The 3D vehicle

The current model is a Fiat Ducato L4H3, which also matches a Peugeot Boxer or Citroën Jumper of the same size. Device positions are stored per installation. A newly detected device or tank starts at a default spot until you move it. Open the Vehicle tab, click EDIT LAYOUT, select a device and drag the arrows to move it, the cubes to resize it or the rings to rotate it, then click SAVE.

Cables can be rerouted the same way. In edit mode every bend in a cable shows as a small yellow cube: drag it, or type its coordinates. + POINT adds a bend after the selected one, − POINT removes it, and AUTO puts the cable back on its automatic route. The cable ends always follow the devices they connect.

More vehicles and devices are planned. Pull requests are welcome.

## Development

The UI is static, so you can work on it from your computer against a real system:

```bash
python3 -m http.server 8765 --directory www
# open http://localhost:8765/?host=<venus-ip>     (live data from your Venus over its MQTT websocket)
```

History and layout are fetched from the same origin, so for those copy your build to the device, open an SSH tunnel (`ssh -L 8766:127.0.0.1:80 root@<venus-ip>`) and use `http://localhost:8766/merkury/`.

GitHub Actions builds a release when a `v*` tag is pushed (`.github/workflows/release.yml`).

## License

[MIT](LICENSE) © Dawid Dydliński. three.js is MIT-licensed (© three.js authors).

Not affiliated with Victron Energy. Victron, Venus OS and VRM are trademarks of Victron Energy B.V.
