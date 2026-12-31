# rsg-admin

Full NUI admin panel for the RSG Framework on FiveM for GTA V Enhanced. Press **F10** or type `/admin`.

## Features
- **Dashboard**: online count, uptime, quick tools, recent staff activity.
- **Players**: live list with search; goto, bring, return, spectate, freeze, heal, revive, kill, message, warn, kick, ban, set job, give or remove money, give or remove items, open or clear inventory.
- **Reports**: what players send with `/report` (rsg-chat 1.1.2 or newer) stays here until staff close it: claim, answer, go to or bring the player, close. A number in the menu shows how many are waiting.
- **History and notes** on every player: warnings, kicks, bans, unbans and private staff notes, for all their characters.
- **Characters**: search every character, also offline; change money and jobs, ban, see properties and other characters (needs rsg-core 2.18.0; level 2).
- **Properties**: who owns which home, bar or nightclub, and take one back (needs rsg-housing 1.1.3, rsg-business 1.4.3, rsg-nightclubs 1.5.3; level 2).
- Go to, bring and spectate also work when the player is inside a home, club, lab or heist. **Tools > Return** brings you out again.
- `/tp x y z` teleports you to the coordinates (needs the teleport permission; `Config.TeleportCommand`, '' disables it). Commas and `vector3(x, y, z)` work too.
- `/dv` deletes the vehicle you are sitting in (needs the vehicle permission; rename or disable it with `Config.DeleteVehicleCommand`).
- **Tools**: noclip (also `F2`), god mode, invisible, infinite stamina, live coordinates, copy coordinates, teleport (waypoint, coordinates, presets; admins can add and remove presets from the panel), vehicle spawn, repair, clean, flip, tune, delete.
- **Items**: create, edit and delete items in the rsg-inventory database (needs rsg-inventory 2.3.0 or newer), sorted into categories with filter buttons and pictures. A new item starts with what it is (food, drink, medical, weapon, ammo, attachment, container or something else) and only asks what matters for that; copying an existing item works too.
- **Bans**: search, unban, ban by identifier. A ban also recognises the computer (player tokens). Bans are enforced when a player connects.
- **Deaths**: every player death with cause, weapon, killer, distance and place, searchable, with a button to go there (needs rsg-core 2.27.0; moderators too).
- **Logs**: searchable, paged audit log of every staff action.
- **Economy**: money supply, treasury, price multipliers, taxes, fees, payroll switch, graphs (money created and removed, money in circulation, treasury) for 24 hours, 7 days or 30 days, money created and removed by source, recent transactions, and the automatic balance: approve, undo or lock its changes, or switch it to automatic or off (needs rsg-economy; level 2).
- **Anti-cheat**: players with strikes (clear them), detections of the last 24 hours, recent detections, past detections of a player and screenshots (needs rsg-anticheat; level 2).
- **Server**: announcements, resource start/stop/restart, world density sliders, and the switch for fighting between players (PVP; needs rsg-core 2.28.0; level 2).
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

## 1.9.0
- New: Reports, Characters and Properties tabs, history and notes, and go to, bring and spectate in interiors.
- Fixed: adding and removing teleport locations, and the graphs in the Economy tab, did not work from the panel.
- Fixed: stopping the resource while spectating left you frozen.

## 1.11.1
The Economy tab has a name for the chop shop (rsg-chopshop).

## Support
- https://buymeacoffee.com/rexshack
- https://rexshack.tebex.store

## Notifications (1.8.0)
Messages to the player now use rsg-core's notification system (needs rsg-core 2.11.0 or newer): each one has a type (info, success, warning or error) and, where it helps, an icon, and players can review them with `/notifications` or silence the quiet ones with `/dnd`. No settings or behaviour changed.

## 1.10.0
New items are made with a simple form instead of JSON: choose the kind, type the name, change the suggested values. Weapons and attachments are picked from a list, every item can be copied, and the list shows pictures. The JSON field is still there under More options. Only rsg-admin has to be updated.

## 1.12.0
The Properties tab also shows the weapons plant (rsg-weaponplant) and can take it back.

## 1.13.0
The Properties tab also shows the import and export company (rsg-importexport) and can take it back.

## 1.13.1
The automatic balance in the Economy tab has a name for fishing (rsg-fishing).

## 1.13.2
The automatic balance in the Economy tab has a name for the Kortz Center heist (rsg-kortzheist).

## 1.14.0
The Economy tab has a name for the pay of rsg-firefighter in all ten languages.

## 1.14.1
The Economy tab has a name for the pay of rsg-getaway in all ten languages.

## 1.14.2
The Economy tab has names for the pay of rsg-newspaper and rsg-forklift in all ten languages.

## 1.15.0: dirty money and the car wash
Player details show dirty money, and staff can give and take it (account "Dirty money"), also from offline characters. The Properties tab shows the car wash (rsg-carwash) and can take it back.

## 1.15.1: weed shop
The Properties tab shows the weed shop (rsg-weedshop) and can take it back. The Economy tab has a name for the pay of its delivery rounds in all ten languages.

## 1.15.2: helicopter tours
The Properties tab shows Higgins Helitours (rsg-helitours) and can take it back. The Economy tab has a name for the pay of its flown tours in all ten languages.

## 1.15.3: armoured van and medicine courier jobs
The Economy tab has names for the pay of rsg-armouredvan and rsg-medcourier in all ten languages.

## 1.15.4: weapon smuggling
The Economy tab has a name for the pay of rsg-smuggling in all ten languages.

## 1.15.5: clean-up
Unused code is gone. Nothing works differently.

## 1.15.6: fix
The player page no longer shows the word "null" when the player has no character loaded, or the staff member may not see every part.

## 1.16.0: export and import of items
The Items tab has Export and Import buttons (needs rsg-inventory 2.22.0). Export saves every item in a file in `rsg-inventory/itemfiles` on the server, and its contents can be copied. Import reads a file from that folder or pasted text, first shows what is new, changed or not valid, and then adds only the new items or also updates the changed ones. No item is deleted, and the items you have are saved in a file before anything changes.

## 1.17.0: items from ox_inventory and QBCore
Import in the Items tab also takes the item file of ox_inventory or QBCore (needs rsg-inventory 2.23.0): enter its name, such as `items.lua`, or paste it. It starts on "Only add new items", and also lists the items that have no weight or need code of the other framework.

## 1.18.0: deaths
New Deaths tab with the death log of rsg-core 2.27.0. Update rsg-core at the same time: the Kill button also needs it. Discord posts are set up in rsg-core (`set rsg_webhook_deaths`).

## 1.18.1
In the item form of an attachment, clearing and setting a weapon again keeps the component and magazine size of that weapon (rsg-inventory 2.24.0).

## 1.19.0: PVP switch
The Server tab has a button that turns fighting between players on or off for the whole server. Update rsg-core to 2.28.0 at the same time.

## 1.19.1: arcades
The Properties tab shows the arcades of rsg-arcade and can take them back.

## 1.20.0: anti-cheat
Update rsg-anticheat to 1.6.0 at the same time.
- The Anti-cheat tab shows when log-only mode is on, a player's past detections, and the screenshot of a detection.
- New bans of connected players also match on FiveM's player tokens, so a new account on the same computer is refused (`Config.BanTokens`). At least two tokens have to fit. Bans from before this version have no tokens.
- A player who leaves while their ban is being written no longer gets the next player with that server ID dropped.

## License
Copyright (C) 2026 RexShack. Released under the [GNU General Public License v3.0](LICENSE) (GPLv3).
