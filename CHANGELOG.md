# Changelog

## Unreleased
- Vehicle view: cable flow animation works again (broken in v0.1.4 by the cable editor)

## v0.1.4
- Layout editor: cable routes can be edited (drag bends, add or remove them, reset to automatic); saved with the layout

## v0.1.3
- History 24H: older 15-minute VRM rows are drawn as a line instead of disappearing between 1-minute buckets
- Overview adapts to the installation: tiles only for devices that exist, new tiles for MultiPlus/Quattro, Phoenix inverters, alternators and AC loads
- Cells panel shows all cells (8S/16S) or min/max cell voltage for Lynx/Pylontech-type BMSes; remaining capacity from any BMS or a shunt's consumed Ah
- Temperature sensors listed with the tanks; DC loads show "Not measured" instead of 0 W when Venus has no DC system configured
- Status of several MPPTs or DC-DC chargers comes from the first active one
- Vehicle view follows the installation: devices appear only when Venus reports them, with new items for an inverter/charger, alternator and AC loads; every tank is drawn, named after its sensor
- Saving the layout keeps the positions of devices that are offline at that moment (e.g. a BLE device out of range)

## v0.1.2
- Navbar: removed the system subtitle and the Link, BMS and Calibration indicators; tabs are centered
- Mobile: the header no longer wraps "MERKURY OS" onto two lines
- README rewritten, with screenshots

## v0.1.1
- Project moved to the dydlakcloud organization: github.com/dydlakcloud/merkury-os (installer and docs updated)

## v0.1.0 — first public release
- Overview dashboard: live energy flow, SoC ring, cells, tanks, calibration, event log
- History charts (24 h / 7 days) recorded on the device every minute
- Energy balance (today vs yesterday), autonomy and solar forecast (Open-Meteo)
- System health: memory, CPU, temperature, uptime, storage, services
- 3D vehicle view (Fiat Ducato L4H3) with live flows, decluttered labels and a layout editor (move / resize / rotate, saved on the device)
- One-line installer / updater, uninstaller, survives firmware updates
