#!/usr/bin/env python3
"""Merkury OS data service for Venus OS.

Publishes com.victronenergy.merkury on D-Bus (and therefore on MQTT) with:
  /History/Url      where the 1-minute history CSVs are served (nginx)
  /Pi/*             memory, CPU load/temperature, uptime, storage, service status
  /Ui/Layout        3D vehicle layout written by the UI (writable, persisted)
  /SocReset/*, /Calibration/*, /Watchdog/*   optional extras, only filled when the
                    matching tools are installed (dbus-serialbattery, a BMS watchdog)

History: 10 s samples -> 1-minute rows -> one CSV per UTC day in DATA/history,
buffered and appended every 10 minutes to spare the SD card.
"""
import json
import os
import re
import signal
import subprocess
import sys
import time
from datetime import datetime

for p in ("/opt/victronenergy/dbus-systemcalc-py/ext/velib_python", "/opt/victronenergy/velib_python"):
    if os.path.isdir(p):
        sys.path.insert(1, p)
import dbus  # noqa: E402
from dbus.mainloop.glib import DBusGMainLoop  # noqa: E402
from gi.repository import GLib  # noqa: E402
from vedbus import VeDbusService  # noqa: E402

VERSION = "0.1.0"
APP = os.environ.get("MERKURY_HOME", "/data/apps/merkury-os")
DATA = os.path.join(APP, "data")
HISTORY_DIR = os.path.join(DATA, "history")
LAYOUT_FILE = os.path.join(DATA, "layout.json")
HISTORY_KEEP_DAYS = int(os.environ.get("MERKURY_HISTORY_DAYS", "120"))
# optional integrations
SERIALBATTERY_CONFIG = "/data/apps/dbus-serialbattery/config.ini"
WATCHDOG_STATE = os.environ.get("MERKURY_WATCHDOG_STATE", "/data/apps/bms-watchdog/state")

HISTORY_COLS = ["ts", "soc", "v", "i", "batW", "solarW", "acW", "dcdcW", "loadsW", "tempC"]
SYS_PATHS = {"soc": "/Dc/Battery/Soc", "v": "/Dc/Battery/Voltage", "i": "/Dc/Battery/Current", "batW": "/Dc/Battery/Power",
             "solarW": "/Dc/Pv/Power", "acW": "/Dc/Charger/Power", "loadsW": "/Dc/System/Power", "tempC": "/Dc/Battery/Temperature"}
LAST_VALUE = {"soc", "v", "tempC"}   # instantaneous; everything else is averaged over the minute
# services shown in the UI when they exist on this system
KNOWN_SERVICES = {"merkury": "Merkury", "flashmq": "MQTT", "nginx": "Web", "dbus-systemcalc-py": "System calc",
                  "dbus-blebattery.0": "BLE BMS", "victron-ble-dbus": "BLE gateway", "bms-watchdog": "BMS watchdog",
                  "cloudflared": "Tunnel", "node-red-venus": "Node-RED", "dbus-serialbattery.ttyUSB0": "Serial BMS"}


def dbus_num(bus, service, path):
    try:
        v = bus.get_object(service, path).GetValue()
    except Exception:
        return None
    return None if isinstance(v, dbus.Array) else float(v)


def list_names(bus):
    try:
        return [str(n) for n in bus.get_object("org.freedesktop.DBus", "/org/freedesktop/DBus").ListNames()]
    except Exception:
        return []


def read_file(path):
    try:
        with open(path) as f:
            return f.read()
    except OSError:
        return ""


def fmt_ts(ts):
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M") if ts else ""


# ---------------------------------------------------------------- history
class History:
    def __init__(self, bus):
        self.bus, self.minute, self.acc, self.buf = bus, None, {}, []
        self.dcdc, self.dcdc_checked, self.flushed_once = [], 0, False
        os.makedirs(HISTORY_DIR, exist_ok=True)

    def sample(self):
        now = time.time()
        if now - self.dcdc_checked > 60:   # DC-DC chargers can appear/disappear (BLE)
            self.dcdc_checked = now
            self.dcdc = [n for n in list_names(self.bus) if n.startswith("com.victronenergy.dcdc.")]
        vals = {k: dbus_num(self.bus, "com.victronenergy.system", p) for k, p in SYS_PATHS.items()}
        dc = [dbus_num(self.bus, n, "/Dc/0/Power") for n in self.dcdc]
        vals["dcdcW"] = sum(x for x in dc if x is not None) if self.dcdc else None
        minute = int(now // 60)
        if self.minute is not None and minute != self.minute:
            self.close_minute()
        self.minute = minute
        for k, v in vals.items():
            if v is not None:
                self.acc.setdefault(k, []).append(v)

    def close_minute(self):
        if not self.acc:
            return
        row = [str(self.minute * 60)]
        for k in HISTORY_COLS[1:]:
            xs = self.acc.get(k)
            row.append("" if not xs else f"{(xs[-1] if k in LAST_VALUE else sum(xs) / len(xs)):.3f}".rstrip("0").rstrip("."))
        self.buf.append(row)
        self.acc = {}
        if (len(self.buf) == 1 and not self.flushed_once) or len(self.buf) >= 10:
            self.flush()

    def flush(self):
        self.flushed_once = True
        by_day = {}
        for row in self.buf:
            by_day.setdefault(time.strftime("%Y-%m-%d", time.gmtime(int(row[0]))), []).append(row)
        for day, rows in by_day.items():
            path = os.path.join(HISTORY_DIR, day + ".csv")
            new = not os.path.exists(path)
            try:
                with open(path, "a") as f:
                    if new:
                        f.write(",".join(HISTORY_COLS) + "\n")
                    f.writelines(",".join(r) + "\n" for r in rows)
            except OSError:
                return   # keep the buffer, retry on the next flush
        self.buf = []
        cutoff = time.strftime("%Y-%m-%d", time.gmtime(time.time() - HISTORY_KEEP_DAYS * 86400))
        for name in os.listdir(HISTORY_DIR):
            if name.endswith(".csv") and name[:-4] < cutoff:
                try:
                    os.remove(os.path.join(HISTORY_DIR, name))
                except OSError:
                    pass


# ---------------------------------------------------------------- Pi health
def pi_stats():
    mem = {}
    for line in read_file("/proc/meminfo").splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            mem[k] = int(v.split()[0])
    try:
        temp = int(read_file("/sys/class/thermal/thermal_zone0/temp")) / 1000
    except ValueError:
        temp = None
    st = os.statvfs("/data")
    present = [s for s in KNOWN_SERVICES if os.path.exists(f"/service/{s}")]
    services = {}
    if present:
        try:
            out = subprocess.run(["svstat"] + [f"/service/{s}" for s in present], capture_output=True, text=True, timeout=5).stdout
            for line in out.splitlines():
                m = re.match(r"/service/([^:]+): (up|down)\b.*?(\d+) seconds", line)
                if m:
                    services[m.group(1)] = {"up": m.group(2) == "up", "s": int(m.group(3)), "name": KNOWN_SERVICES.get(m.group(1), m.group(1))}
        except (OSError, subprocess.SubprocessError):
            pass
    return {
        "/Pi/MemAvailMB": round(mem.get("MemAvailable", 0) / 1024, 1), "/Pi/MemTotalMB": round(mem.get("MemTotal", 0) / 1024, 1),
        "/Pi/Load1": float(read_file("/proc/loadavg").split()[0] or 0), "/Pi/CpuTempC": temp,
        "/Pi/UptimeS": int(float(read_file("/proc/uptime").split()[0] or 0)),
        "/Pi/DataFreeMB": round(st.f_bavail * st.f_frsize / 1048576), "/Pi/Services": json.dumps(services),
        "/Pi/Model": read_file("/proc/device-tree/model").strip("\x00\n") or None,
    }


# ---------------------------------------------------------------- layout store
def save_layout(path, value):
    try:
        if len(value) > 65536 or not isinstance(json.loads(value), dict):
            return False
        os.makedirs(DATA, exist_ok=True)
        tmp = LAYOUT_FILE + ".tmp"
        with open(tmp, "w") as f:
            f.write(value)
        os.replace(tmp, LAYOUT_FILE)
        return True
    except (ValueError, TypeError, OSError):
        return False


# ---------------------------------------------------------------- optional extras
def serialbattery_extras(bus, names):
    """SoC reset schedule of dbus-serialbattery (if installed)."""
    if not os.path.exists(SERIALBATTERY_CONFIG):
        return {}
    days = 0
    for name in (SERIALBATTERY_CONFIG,):
        m = re.search(r"^SOC_RESET_AFTER_DAYS\s*=\s*(\d+)", read_file(name), re.M)
        days = int(m.group(1)) if m else 0
    last = 0
    try:   # the driver stores the time in settings: /Settings/Devices/serialbattery_<id>/SocResetLastReached
        items = bus.get_object("com.victronenergy.settings", "/").GetValue()   # root returns {path: value}
        for path, value in items.items():
            p = str(path).lstrip("/")
            if p.startswith("Settings/Devices/serialbattery_") and p.endswith("/SocResetLastReached"):
                last = max(last, int(value or 0))
    except Exception:
        pass
    out = {"/SocReset/EveryDays": days, "/SocReset/Last": fmt_ts(last) or "never"}
    if not days:
        out["/SocReset/Next"] = "off"
    elif not last or time.time() >= last + days * 86400:
        out["/SocReset/Next"] = "active now"
    else:
        out["/SocReset/Next"] = fmt_ts(last + days * 86400)
    return out


def watchdog_extras():
    """Events / calibration log written by a BMS watchdog (optional, see README)."""
    if not os.path.isdir(WATCHDOG_STATE):
        return {}
    newest = lambda text, n: "\n".join(reversed(text.strip().splitlines()[-n:]))
    down = read_file(os.path.join(WATCHDOG_STATE, "down_since")).strip()
    cap = read_file(os.path.join(WATCHDOG_STATE, "capacity.log"))
    syncs = [line for line in cap.splitlines() if "synced" in line]
    measured = re.findall(r"measured ([\d.]+) Ah", cap)
    return {
        "/Watchdog/DownSince": fmt_ts(int(down)) if down.isdigit() else "",
        "/Watchdog/Events": newest(read_file(os.path.join(WATCHDOG_STATE, "events.log")), 15),
        "/Calibration/Armed": int(os.path.exists(os.path.join(WATCHDOG_STATE, "cap_synced"))),
        "/Calibration/LastSync": syncs[-1] if syncs else "",
        "/Calibration/MeasuredCapacity": float(measured[-1]) if measured else None,
        "/Calibration/Log": newest(cap, 10),
    }


# ---------------------------------------------------------------- main
def main():
    DBusGMainLoop(set_as_default=True)
    bus = dbus.SystemBus()
    svc = VeDbusService("com.victronenergy.merkury", bus=dbus.SystemBus(private=True), register=False)
    base = {
        "/Mgmt/ProcessName": "merkury-os", "/Mgmt/ProcessVersion": VERSION, "/Mgmt/Connection": "local",
        "/DeviceInstance": 0, "/ProductId": 0, "/ProductName": "Merkury OS", "/Connected": 1,
        "/History/Url": "/merkury-data/history/",
        "/SocReset/EveryDays": None, "/SocReset/Last": "", "/SocReset/Next": "",
        "/Watchdog/DownSince": "", "/Watchdog/Events": "",
        "/Calibration/Armed": None, "/Calibration/LastSync": "", "/Calibration/MeasuredCapacity": None, "/Calibration/Log": "",
    }
    for path, value in {**base, **pi_stats()}.items():
        svc.add_path(path, value)
    svc.add_path("/Ui/Layout", read_file(LAYOUT_FILE), writeable=True, onchangecallback=save_layout)
    svc.register()

    history = History(bus)

    def tick():   # every 10 s
        try:
            history.sample()
        except Exception as e:   # logging must never stop the service
            print("history sample failed:", e, flush=True)
        return True

    def slow():   # every 30 s
        try:
            for path, value in {**pi_stats(), **serialbattery_extras(bus, None), **watchdog_extras()}.items():
                svc[path] = value
        except Exception as e:
            print("stats failed:", e, flush=True)
        return True

    loop = GLib.MainLoop()

    def stop(*_):   # svc -t / -d: write buffered history rows first
        history.close_minute()
        history.flush()
        loop.quit()
        return False

    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, stop)
    tick()
    slow()
    GLib.timeout_add_seconds(10, tick)
    GLib.timeout_add_seconds(30, slow)
    print(f"merkury-os {VERSION} running, history in {HISTORY_DIR}", flush=True)
    loop.run()


if __name__ == "__main__":
    main()
