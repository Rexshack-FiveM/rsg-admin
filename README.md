# rsg-admin

Full NUI admin panel for the RSG Framework on FiveM for GTA V Enhanced. Press **F10** or type `/admin`.

## Features
- **Dashboard**: online count, uptime, quick tools, recent staff activity.
- **Players**: live list with search; goto, bring, return, spectate, freeze, heal, revive, kill, message, warn, kick, ban, set job, give or remove money, give or remove items, open or clear inventory.
- `/tp x y z` teleports you to the coordinates (needs the teleport permission; `Config.TeleportCommand`, '' disables it). Commas and `vector3(x, y, z)` work too.
- `/dv` deletes the vehicle you are sitting in (needs the vehicle permission; rename or disable it with `Config.DeleteVehicleCommand`).
- **Tools**: noclip (also `F2`), god mode, invisible, infinite stamina, live coordinates, copy coordinates, teleport (waypoint, coordinates, presets; admins can add and remove presets from the panel), vehicle spawn, repair, clean, flip, tune, delete.
- **Items**: create, edit and delete items in the rsg-inventory database (needs rsg-inventory 2.3.0 or newer), sorted into categories with filter buttons.
- **Bans**: search, unban, ban by identifier. Bans are enforced when a player connects.
- **Logs**: searchable, paged audit log of every staff action.
- **Economy**: money supply, treasury, price multipliers, taxes, fees, payroll switch, graphs (money created and removed, money in circulation, treasury) for 24 hours, 7 days or 30 days, money created and removed by source, recent transactions (needs rsg-economy; level 2).
- **Anti-cheat**: players with strikes (clear them), detections of the last 24 hours, recent detections (needs rsg-anticheat; level 2).
- **Server**: announcements, resource start/stop/restart, world density sliders.
- 10 languages: en, de, el, es, fr, ja, nl, pl, pt-br, ro (`rsg_locale` convar).

## Install
1. Put `rsg-admin` in `resources` and add `ensure rsg-admin` after rsg-core, rsg-inventory and oxmysql.
2. Tables are created automatically. To import manually, run `sql/rsg-admin.sql`.
3. Needs a current rsg-core (it provides `GetJobs`) and optionally rsg-inventory.

## Permissions
```
add_ace group.admin rsg.admin allow   # full access (level 2)
add_ace group.mod rsg.mod allow       # limited access (level 1)
add_principal identifier.license:XXXX group.admin
```
Per-action levels are in `shared/config.lua` (`Config.Levels`). Staff cannot take punitive actions against staff of equal or higher level.

## Optional
Set `set rsg_webhook_admin "https://discord.com/api/webhooks/..."` (or the default `set rsg_webhook`) to also send the audit log to Discord.

## 1.8.1: fixes

- Removed an unused text key.

## 1.8.3: fixes

- Noclip no longer leaves a vehicle invincible after you get out of it.
- The check that blocks controls only runs while the panel is open.

## Support
- https://buymeacoffee.com/rexshack
- https://rexshack.tebex.store

## Notifications (1.8.0)
Messages to the player now use rsg-core's notification system (needs rsg-core 2.11.0 or newer): each one has a type (info, success, warning or error) and, where it helps, an icon, and players can review them with `/notifications` or silence the quiet ones with `/dnd`. No settings or behaviour changed.
