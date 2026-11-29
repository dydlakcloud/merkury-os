# Merkury OS

A dark, minimal dashboard for **Victron Venus OS** — built for campervans and off-grid systems, running directly on your GX device or Raspberry Pi.

- **Overview** — live energy flow (solar, AC charger, DC-DC, DC loads → battery) with animated paths, state-of-charge ring, cell voltages, tanks, calibration status and event log
- **History** — state of charge and power charts for the last 24 h / 7 days, recorded on the device every minute
- **Energy balance** — today vs yesterday: solar, AC, DC-DC, loads and battery net (Wh)
- **Autonomy** — time to empty / full now and at your average load, plus a solar forecast for today and tomorrow ([Open-Meteo](https://open-meteo.com))
- **System** — memory, CPU load and temperature, uptime, storage and the status of the services that matter
- **Vehicle (3D)** — an interactive model of your van with every device placed where it really is, live values on hover and power flowing along the cables. Includes a layout editor (move / resize / rotate, saved on the device)

No cloud, no extra hardware, no build step: a few static files served by Venus' own web server plus one small Python service.

## Requirements

- Venus OS **v3.x** on a Raspberry Pi or GX device (tested on v3.85, Raspberry Pi Zero 2 W)
- MQTT enabled: *Settings → Services → MQTT* (the UI reads live values over MQTT, like Victron's own remote console)
- Root SSH access to install

## Install

On the device, as `root`:

```bash
curl -fsSL https://github.com/dydlakcloud/merkury-os/releases/latest/download/install.sh | bash
```

Then open **`http://<venus-ip>/merkury/`**.

Pin a specific release:

```bash
curl -fsSL https://github.com/dydlakcloud/merkury-os/releases/latest/download/install.sh | VERSION=v0.1.0 bash
```

The installer survives firmware updates: everything lives in `/data/apps/merkury-os` and is re-registered at boot from `/data/rc.local`.

### Update

Run the install command again. Code is replaced; your history and 3D layout (`/data/apps/merkury-os/data`) are kept.

### Uninstall

```bash
bash /data/apps/merkury-os/scripts/uninstall.sh            # keeps history + layout
bash /data/apps/merkury-os/scripts/uninstall.sh --purge    # removes everything
```

## How it works

| Part | What it does |
|---|---|
| `www/` | The UI: plain HTML/JS modules + vendored [three.js](https://threejs.org) for the 3D view. Served by Venus' nginx at `/merkury/`. Talks to Venus over the MQTT websocket (`/websocket-mqtt`). |
| `service/merkury.py` | Runs under daemontools as `/service/merkury` and publishes `com.victronenergy.merkury` on D-Bus: Pi health, the saved 3D layout, and optional extras. Records 1-minute history to `data/history/<UTC date>.csv` (buffered, 120-day retention), served at `/merkury-data/`. |
| `scripts/` | `enable.sh` (boot-time registration), `uninstall.sh`. |

Memory footprint is small (one Python process, ~15 MB) — it runs comfortably on a Pi Zero 2 W.

### Optional integrations

- **[dbus-serialbattery](https://github.com/mr-manuel/venus-os_dbus-serialbattery)** — the calibration panel shows its SoC-reset schedule (`SOC_RESET_AFTER_DAYS`).
- **BMS watchdog** — if a watchdog writes `events.log`, `capacity.log`, `down_since` and `cap_synced` into `/data/apps/bms-watchdog/state` (or `MERKURY_WATCHDOG_STATE`), the event log, BMS link status and capacity-test results appear in the UI.

Without them those fields simply show `—`.

## Remote access

The UI works anywhere the Venus web interface is reachable. If you expose it to the internet (e.g. a Cloudflare Tunnel), **put an authentication layer in front of it** (e.g. Cloudflare Access): the MQTT websocket allows writing Venus settings, and Venus has no login by default.

## The 3D vehicle

The current model is a **Fiat Ducato L4H3** (also fits Peugeot Boxer / Citroën Jumper of the same size). Device positions are stored per installation: open the *Vehicle* tab → **EDIT LAYOUT**, click a device and drag the arrows (move), cubes (size) or rings (rotate), then **SAVE**. More vehicles and devices are on the roadmap — contributions welcome.

## Development

Everything is static, so you can work on the UI from your computer against a real system:

```bash
python3 -m http.server 8765 --directory www
# open http://localhost:8765/?host=<venus-ip>     (live data from your Venus over its MQTT websocket)
```

History and layout endpoints are same-origin on the device, so for those use an SSH tunnel (`ssh -L 8766:127.0.0.1:80 root@<venus-ip>`) and open `http://localhost:8766/merkury/` after copying your build to the device.

Releases are built by GitHub Actions when a `v*` tag is pushed (see `.github/workflows/release.yml`).

## License

[MIT](LICENSE) © Dawid Dydliński. three.js is MIT-licensed (© three.js authors).

Not affiliated with Victron Energy. Victron, Venus OS and VRM are trademarks of Victron Energy B.V.
