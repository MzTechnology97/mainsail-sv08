# Anycubic ACE Pro panel (SV08)

This fork adds an **ACE Pro** dashboard panel for the
[acepro-any-klipper](https://github.com/ducati1198/acepro-any-klipper) driver. It appears
when Klipper exposes the `ace` object, and stays hidden on printers without an ACE.

## What the panel does

- **Slots**: color, material, nozzle temperature, status and RFID tag for each slot; the
  loaded tool is highlighted. Load a slot (`T<n>`), unload to the ACE
  (`ACE_CHANGE_TOOL TOOL=-1`).
- **Manual assignment**: the pencil opens the slot editor. Pick a library profile or type
  material, temperature, color and an optional slicer preset; it sends
  `ACE_SET_SLOT T=<n> MATERIAL= COLOR="R,G,B" TEMP= [FILAMENT_SETTINGS_ID=]`.
  *Mark empty* sends `ACE_SET_SLOT T=<n> EMPTY=1`.
- **Filament library**: profiles (brand, name, material, temperature, color, slicer
  preset, RFID SKUs) stored in the Moonraker database, namespace `mainsail`, key
  `ace.filaments`. They survive browser changes and Mainsail updates.
- **RFID**: when a slot was identified by its tag, the panel looks the SKU up in the
  library. A known SKU shows a ✓ button that applies the profile (useful because the ACE
  decodes the temperature of Bambu Lab tags wrongly). An unknown SKU shows a + button that
  opens a new profile prefilled from the tag.
- **Dryer**: presets (PLA 45 °C 4 h, PETG 55 °C 6 h, ABS/ASA 65 °C 6 h, TPU 50 °C 6 h,
  PA 65 °C 8 h) or a custom temperature and time, remaining time, stop. Heater errors
  reported by the ACE (e.g. `PTC_err`) are shown in red.
- **Settings menu**: ACE Pro on/off (`SET_PIN PIN=ACE_Pro`), endless spool on/off and
  match mode, RFID inventory sync (runtime only).

## Drying macros (printer config)

The same presets are available from the console, the slicer or other macros with these
macros (in the SV08 config they live in `ace/sv08_ace.cfg`):

```ini
[gcode_macro ACE_DRY]
description: Dry the ACE spools. MATERIAL=PLA|PETG|ABS|ASA|TPU|PA, or TEMP= (°C) DURATION= (min). [INSTANCE=0]
gcode:
  {% set presets = {"PLA": [45, 240], "PETG": [55, 360], "ABS": [65, 360], "ASA": [65, 360], "TPU": [50, 360], "PA": [65, 480]} %}
  {% set mat = params.MATERIAL|default("PLA")|upper %}
  {% if mat not in presets and params.TEMP is not defined %}
    {action_raise_error("ACE_DRY: unknown MATERIAL=%s, use PLA, PETG, ABS, ASA, TPU, PA or TEMP= DURATION=" % mat)}
  {% endif %}
  {% set p = presets[mat] if mat in presets else [45, 240] %}
  {% set temp = params.TEMP|default(p[0])|int %}
  {% set dur = params.DURATION|default(p[1])|int %}
  {% set inst = params.INSTANCE|default(0)|int %}
  RESPOND MSG="ACE dryer: {temp} C for {dur} min"
  ACE_START_DRYING INSTANCE={inst} TEMP={temp} DURATION={dur}

[gcode_macro ACE_DRY_STOP]
description: Stop the ACE dryer. [INSTANCE=0]
gcode:
  ACE_STOP_DRYING INSTANCE={params.INSTANCE|default(0)|int}
```

The driver refuses temperatures above `max_dryer_temperature` (65 °C on the SV08).

## Installing on the printer

Each push to `develop` publishes a `mainsail.zip` pre-release. Point Moonraker's update
manager at this repository:

```ini
[update_manager mainsail]
type: web
channel: beta
repo: MzTechnology97/mainsail-sv08
path: ~/mainsail
```
