# rsg-admin DOCS

## Overview
NUI admin panel. The server decides everything: every NUI call goes through a whitelisted server callback that checks the ACE level and the action's level in `Config.Levels`, validates input, applies the action and writes the audit log.

## Dependencies
rsg-core (uses `GetPlayerData`, `AddMoney`, `RemoveMoney`, `OfflineMoney`, `OfflineJob`, `Save`, `SetJob`, `GetJobs`, `Revive`, `SetDensity`, `GetPvp`, `SetPvp`), oxmysql, and rsg-inventory for item and inventory features (`Items`, `AddItem`, `RemoveItem`, `ClearInventory`, `ForceOpenInventory`, `AddItemDefinition`, `RemoveItemDefinition`, `ReloadItems`).

## Permissions (ACE)
- `rsg.admin`: level 2, everything.
- `rsg.mod`: level 1 (view players, goto, bring, spectate, freeze, heal, revive, message, warn, kick, noclip, invisible, coords, teleport, announce, server info).
- Level 1 also: reports, deaths, history, add a note.
- Level 2 only: characters (offline), properties, delete from the history, kill, ban, set job, money, items, inventory, god mode, stamina, vehicles, resources, density, PVP, item editor, bans, logs.
- With `Config.ProtectAdmins`, punitive actions against staff of equal or higher level are refused.

## Config (`shared/config.lua`)
Command, key, `TeleportCommand` (`/tp x y z`, level 1 like the panel teleport, logged as `tool:teleport` with the coordinates), `DeleteVehicleCommand` (`/dv`, level 2, logged as `tool:vehicle`), noclip key and speeds, `Levels`, `MaxMoney`, `MaxItemCount`, `ProtectedResources` (cannot be stopped or restarted), `BanTokens`, `BanIdentifiers` (the IP is never stored or used), `LogKeepDays`, `PlayerRefresh`, `QuickVehicles`, `Locations` (fixed presets), `MaxLocations` and the `locations` level (2). Presets added with the Add location button in Tools > Teleport are saved in the table `rsg_admin_locations` (created on start, also in `sql/rsg-admin.sql`) and shared by all staff; the server takes your own position when the coordinates are left empty. Add and remove are logged as `location:add` and `location:delete`; callbacks `locationAdd(label, x, y, z)` and `locationDelete(id)`.

## Database
- `rsg_admin_bans (id, name, identifiers JSON, reason, admin, created, expires)`
- `rsg_admin_logs (id, admin, license, action, target, details, created)`
- `rsg_admin_history (id, license, name, kind, text, admin, created)`: warn, kick, ban, unban, note. Kept forever; the first start copies existing bans into it
- `rsg_admin_staff (license, name, level, seen)`: who was staff when they last played, so they are protected while offline too
- `rsg_admin_reports` and `rsg_admin_report_messages`: closed reports are deleted after `LogKeepDays`
Created automatically; `sql/rsg-admin.sql` is the manual option. Old logs are pruned after `LogKeepDays`.

## Server callbacks
`act`, `open`, `players`, `player`, `tool`, `spectatePos`, `bans`, `banId`, `unban`, `logs`, `items`, `itemSave`, `itemDelete`, `itemsExport`, `itemsImport`, `serverinfo`, `announce`, `resources`, `resourceAct`, `density`, `setDensity`, `pvp`, `setPvp(on)`, `reports(closed)`, `report(id)`, `reportClaim(id)`, `reportReply(id, text)`, `reportClose(id, text)`, `history(target)`, `noteAdd(target, text)`, `historyDelete(id)`, `characters(search)`, `character(citizenid)`, `characterAct(citizenid, action, data)`, `properties`, `propertyTake(type, key, owner)`, `deaths(search, page, playersOnly)`, `spectateStop`. `target` is a server ID or a citizen ID.

## Reports
rsg-chat fires the server-only event `rsg-chat:server:report (src, text)` for each `/report`. A player has one open report at a time; the next `/report` is added to it. Answers go to the player as a notification and need them online; the first answer claims the report. Without rsg-chat there is no `/report`.

## Characters (offline changes)
Money and jobs go through rsg-core's `OfflineMoney` and `OfflineJob`, which refuse a character that is being played (use the Players tab) and one that logged out less than 5 seconds ago. A ban covers the license only, because other identifiers are not stored. The change of money is in the audit log and, with rsg-economy 1.2.24, in the ledger.

## Properties
rsg-housing, rsg-business and rsg-nightclubs each have the server exports `GetTaken()` and `TakeBack(key, owner)`. Nothing is paid to the owner. Belongings in a home are kept at the agency; the money in the safe, the staff and the upgrades of a business or club are lost.

## Interiors (`server/visit.lua`)
Homes, clubs, labs and heists use routing buckets. Go to and spectate put staff in the bucket of the player; Return, a teleport, or being more than 200 m away puts them back in the normal world. You cannot bring somebody into an interior they did not enter themselves. Return of a player who was taken out of an interior ends at its door, not inside. Staff do not see the decoration that a club or lab builds for its visitors.

## Set job modes
The Set job action has three modes: set as working job (also holds it), add as extra job (rsg-core multi job; refused at the limit) and remove job.

## Economy tab
Needs rsg-economy (started) and level 2 (`Config.Levels.economy`). Callbacks: `economy(hours)` (overview and recent ledger), `economyStats(hours)` (graph data from rsg-economy's `GetStats`: the Statistics card with a 24 hours / 7 days / 30 days switch, drawn as plain SVG with a hover read-out), `economySet(key, value)` (price multipliers, taxes, fees, payroll switch) and `economyTreasury(amount, reason)` (add or remove treasury money). Every change is written to the audit log (`economy`, `treasury`) and to the Discord admin channel.

## Anti-cheat tab
Needs rsg-anticheat started and level 2 (`Config.Levels.anticheat`). Callbacks `anticheat` (stats, strikes, recent log), `anticheatClear(id)`, `anticheatPlayer(id)` and `anticheatShot(id)` (id of a detection; both need rsg-anticheat 1.6.0). rsg-admin also exports `BanPlayer(target, reason, hours, by)` for server resources (used by rsg-anticheat) and calls rsg-anticheat's `Grace` before bring and return so staff teleports are not flagged.

## Items editor
Every item can have a `category` (letters, digits, `_` or `-`). The editor offers `Config.ItemCategories` and any name already in use, and you can type a new one. Items without one are sorted automatically: weapons, attachments, containers, ammo (named by a weapon's `weapon.ammo`), food, drink, medical, otherwise misc. Categories show as filter buttons above the list.

The form (1.10.0) starts with the kind of item. Each kind fills in a usual weight, stack and behaviour, and shows only its own fields:

| Kind | Asks for | Starts with |
|---|---|---|
| Food, drink, medical | hunger, thirst, health, seconds to use | 25 hunger, 300 g / 30 thirst, 500 g / 25 health, 50 g; with the matching animation |
| Weapon | the weapon, its ammo item, rounds per reload | weight and rounds by weapon group (pistol 1000 g, SMG 3000 g, shotgun 3500 g, rifle 3600 g, machine gun 9000 g, sniper 6500 g, melee 700 g), 0.05 wear per shot |
| Ammo | nothing extra | 12 g, 250 in a slot, category `ammo` |
| Attachment | the attachment and the weapons it fits | 200 g; lists only what fits weapons that exist as items |
| Container | slots and kg inside | 10 slots, 15 kg, 900 g |
| Something else | category | 100 g, 10 in a slot |

The weights are starting points: set the real weight of the item. The name for scripts follows the name players see (`weapon_`, `ammo_` or `at_` in front where it belongs) until you type your own, and gets a number when it is taken. Copy starts from any existing item. "Give me one to try" uses the normal Give item action, with its permission and log entry. Weapons and attachments come from `html/weapons.js`; launchers and thrown weapons are left out because rsg-anticheat blocks them or needs them in `Config.ThrownWeapons`. Pictures are loaded from `rsg-inventory/html/images`; if you use a web address in rsg-inventory's `Config.ImagePath`, the panel shows icons instead.

More options holds the category, description, picture, minutes until it goes off, and the JSON for `use`, `weapon`, `container` and other item data. The form and the JSON follow each other, and keys the form does not know are kept. Stack is forced to 1 for weapons and bags, and the cash item cannot be deleted. Deleting an item that saved inventories or characters still hold asks for a second confirmation, shows how many hold it, and leaves those items in place (shown as unknown).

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

## 1.9.0
Reports, history and notes, Characters, Properties, interiors. Fixed: `economyStats`, `locationAdd` and `locationDelete` were not passed on by the client, and stopping the resource while spectating left staff frozen.

## 1.10.0
New item form by kind, copy, pictures in the list (see Items editor). No changes to the server callbacks, database or config.

## 1.10.1: economy balance
The Economy tab shows how much money was created for every dollar removed, with the limits of rsg-economy's balance check, and the money kept in savings, company accounts, bank vaults and stashes (also as a line in the circulation graph). Needs rsg-economy 1.3.0; with an older version these parts stay hidden or empty.

## 1.11.0: automatic balance
New card in the Economy tab for the automatic balance of rsg-economy 1.4.0 (hidden with an older version). Callbacks: `economyAuto()` and `economyAutoAct(action, value)` with `mode`, `check`, `resume`, `approve`, `dismiss`, `undo`, `lock` and `reset`, all level 2 (`Config.Levels.economy`) and in the admin log as `economy`.

## 1.11.1
The Economy tab has a name for the chop shop (rsg-chopshop).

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

Callbacks `itemsExport(name)` and `itemsImport({ file } or { text }, mode)`, both with the `items` permission (level 2). Logged as `itemexport` and `itemimport`. Pasted text is limited to 120 kB, because FiveM drops a player who sends much more at once; put a larger file in the folder and enter its name.

## 1.17.0: items from ox_inventory and QBCore
Import in the Items tab also takes the item file of ox_inventory or QBCore (needs rsg-inventory 2.23.0): enter its name, such as `items.lua`, or paste it. It starts on "Only add new items", and also lists the items that have no weight or need code of the other framework.

## 1.18.0: deaths
The Deaths tab shows the death log that rsg-core 2.27.0 keeps (table `rsg_deaths`, export `GetDeaths`), 50 per page, newest first. Search by player, character, citizen ID, killer or weapon, or show only deaths by another player. Level 1 (`Config.Levels.deaths`). Names open the Characters tab for staff with the `offline` permission. "Go" teleports to the place with the `teleport` permission; it is not offered for deaths inside an interior, because those places are in another world.

- "Not confirmed" at a killer means that only the game of the player who died named them; do not punish on that alone.
- The Kill button goes through rsg-core's new export `Kill`, so the log shows which staff member did it.
- The Discord posts come from rsg-core, channel `deaths`.

## PVP switch
In the Server tab, for level 2 (`Config.Levels.pvp`). It uses rsg-core's `GetPvp` and `SetPvp` (2.28.0), which also save it and tell the players. Every change is in the audit log and the Discord channel `admin` as `pvp`. What stops while PVP is off is listed in the PVP section of rsg-core's DOCS.

## 1.19.1: arcades
The Properties tab shows the arcades of rsg-arcade and can take them back.

## 1.20.0: player tokens in bans
Tokens are saved in `rsg_admin_bans.identifiers` as `token:<value>` and are never sent to the panel. A connecting player is refused on one equal identifier or on `BanTokens.Matches` equal tokens. People who share a computer are refused together; set `Enabled = false` to go without. Bans by identifier and of offline characters have no tokens.
