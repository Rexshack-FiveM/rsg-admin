# rsg-admin DOCS

## Overview
NUI admin panel. The server decides everything: every NUI call goes through a whitelisted server callback that checks the ACE level and the action's level in `Config.Levels`, validates input, applies the action and writes the audit log.

## Dependencies
rsg-core (uses `GetPlayerData`, `AddMoney`, `RemoveMoney`, `SetJob`, `GetJobs`, `Revive`, `SetDensity`), oxmysql, and rsg-inventory for item and inventory features (`Items`, `AddItem`, `RemoveItem`, `ClearInventory`, `ForceOpenInventory`, `AddItemDefinition`, `RemoveItemDefinition`, `ReloadItems`).

## Permissions (ACE)
- `rsg.admin`: level 2, everything.
- `rsg.mod`: level 1 (view players, goto, bring, spectate, freeze, heal, revive, message, warn, kick, noclip, invisible, coords, teleport, announce, server info).
- Level 2 only: kill, ban, set job, money, items, inventory, god mode, stamina, vehicles, resources, density, item editor, bans, logs.
- With `Config.ProtectAdmins`, punitive actions against staff of equal or higher level are refused.

## Config (`shared/config.lua`)
Command, key, `TeleportCommand` (`/tp x y z`, level 1 like the panel teleport, logged as `tool:teleport` with the coordinates), `DeleteVehicleCommand` (`/dv`, level 2, logged as `tool:vehicle`), noclip key and speeds, `Levels`, `MaxMoney`, `MaxItemCount`, `ProtectedResources` (cannot be stopped or restarted), `BanIdentifiers` (the IP is never stored or used), `LogKeepDays`, `PlayerRefresh`, `QuickVehicles`, `Locations` (fixed presets), `MaxLocations` and the `locations` level (2). Presets added with the Add location button in Tools > Teleport are saved in the table `rsg_admin_locations` (created on start, also in `sql/rsg-admin.sql`) and shared by all staff; the server takes your own position when the coordinates are left empty. Add and remove are logged as `location:add` and `location:delete`; callbacks `locationAdd(label, x, y, z)` and `locationDelete(id)`.

## Database
- `rsg_admin_bans (id, name, identifiers JSON, reason, admin, created, expires)`
- `rsg_admin_logs (id, admin, license, action, target, details, created)`
Created automatically; `sql/rsg-admin.sql` is the manual option. Old logs are pruned after `LogKeepDays`.

## Server callbacks
`act`, `open`, `players`, `player`, `tool`, `spectatePos`, `bans`, `banId`, `unban`, `logs`, `items`, `itemSave`, `itemDelete`, `serverinfo`, `announce`, `resources`, `resourceAct`, `density`, `setDensity`.

## Set job modes
The Set job action has three modes: set as working job (also holds it), add as extra job (rsg-core multi job; refused at the limit) and remove job.

## Economy tab
Needs rsg-economy (started) and level 2 (`Config.Levels.economy`). Callbacks: `economy(hours)` (overview and recent ledger), `economyStats(hours)` (graph data from rsg-economy's `GetStats`: the Statistics card with a 24 hours / 7 days / 30 days switch, drawn as plain SVG with a hover read-out), `economySet(key, value)` (price multipliers, taxes, fees, payroll switch) and `economyTreasury(amount, reason)` (add or remove treasury money). Every change is written to the audit log (`economy`, `treasury`) and to the Discord admin channel.

## Anti-cheat tab
Needs rsg-anticheat started and level 2 (`Config.Levels.anticheat`). Callbacks `anticheat` (stats, strikes, recent log) and `anticheatClear(id)`. rsg-admin also exports `BanPlayer(target, reason, hours, by)` for server resources (used by rsg-anticheat) and calls rsg-anticheat's `Grace` before bring and return so staff teleports are not flagged.

## Items editor
Every item can have a `category` (letters, digits, `_` or `-`). The editor offers `Config.ItemCategories` and any name already in use, and you can type a new one. Items without one are sorted automatically: weapons, attachments, containers, ammo (named by a weapon's `weapon.ammo`), food, drink, medical, otherwise misc. Categories show as filter buttons above the list.

Basic fields plus an advanced JSON field for `use`, `weapon`, `container` and other item data. Stack is forced to 1 for weapons and bags, and the cash item cannot be deleted. Deleting an item that saved inventories or characters still hold asks for a second confirmation, shows how many hold it, and leaves those items in place (shown as unknown).

## Push-to-talk
While the panel is open, the control in `Config.PushToTalkControls` stays active so voice keeps working.

## Webhook
Every audit log entry is also sent to Discord through the shared webhook system of rsg-core, channel `admin`: `set rsg_webhook_admin "https://discord.com/api/webhooks/..."` (or the default `set rsg_webhook`; the old `rsg_admin_webhook` still works). Each entry shows the admin (with character, Discord mention, license and position), the action, the target and the details. `Config.WebhookLevels` sets the colour of each action: bans are alerts (they ping `rsg_webhook_role` if set), kicks, kills and deletions are warnings. Use `/webhooktest admin` to check it.

## Locales
`locales/*.json` for en, de, el, es, fr, ja, nl, pl, pt-br, ro; selected by the `rsg_locale` convar.

## Colour blindness
Good and bad states use a teal and an orange (and a vermillion for solid buttons with white text) instead of green and red, so they stay apart for red-green colour blindness. State is also shown by a sign, symbol, label or position, not by colour alone.

## Notifications (1.8.0)
Messages to the player now use rsg-core's notification system (needs rsg-core 2.11.0 or newer): each one has a type (info, success, warning or error) and, where it helps, an icon, and players can review them with `/notifications` or silence the quiet ones with `/dnd`. No settings or behaviour changed.

## 1.8.1: fixes

- Removed an unused text key.

## 1.8.2: fixes

- Unused code removed.

## 1.8.3: fixes

- Noclip no longer leaves a vehicle invincible after you get out of it.
- The check that blocks controls only runs while the panel is open.
