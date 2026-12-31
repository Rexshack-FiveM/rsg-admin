Config = {}

Config.Command = 'admin' -- opens the panel (anyone without the permission is refused by the server)
Config.Key = 'F10' -- default key, rebindable in the game's key settings ('' = no key)
Config.DeleteVehicleCommand = 'dv' -- deletes the vehicle you are sitting in; needs the 'vehicle' permission ('' = no command)
Config.TeleportCommand = 'tp' -- /tp x y z teleports you to the coordinates; needs the 'teleport' permission ('' = no command)
Config.NoclipKey = 'F2' -- toggles noclip for staff allowed to use it ('' = no key)
Config.SpectateStopControl = 177 -- BACKSPACE: stops spectating
Config.PushToTalkControls = { 249 } -- controls left enabled while the panel is open, so voice chat keeps working

-- Permissions use ACE. Add these to server.cfg:
--   add_ace group.admin rsg.admin allow   (full access)
--   add_ace group.mod rsg.mod allow       (moderator: only the level 1 features below)
Config.Aces = { admin = 'rsg.admin', mod = 'rsg.mod' }
Config.ProtectAdmins = true -- staff cannot kick, ban, kill, freeze or take items from staff of the same or a higher level

-- Level needed for each feature: 1 = moderators and admins, 2 = admins only.
Config.Levels = {
    -- players
    players = 1, ['goto'] = 1, bring = 1, ['return'] = 1, spectate = 1, freeze = 1, heal = 1, revive = 1,
    message = 1, warn = 1, kick = 1, kill = 2, ban = 2, setjob = 2, money = 2, giveitem = 2, removeitem = 2, inventory = 2, clearinv = 2,
    reports = 1, deaths = 1, history = 1, note = 1, historydelete = 2, offline = 2, properties = 2,
    -- your own tools
    noclip = 1, invisible = 1, coords = 1, teleport = 1, godmode = 2, stamina = 2, vehicle = 2,
    -- server
    locations = 2, announce = 1, serverinfo = 1, resources = 2, density = 2, pvp = 2, items = 2, bans = 2, logs = 2, economy = 2, anticheat = 2,
}

Config.MaxMoney = 100000000 -- most money one action may add or remove
Config.MaxItemCount = 10000
Config.MaxLocations = 100 -- most teleport presets that can be added from the panel
-- Categories offered in the item editor (each also works as a filter). Admins can type any other name; items without one are sorted automatically.
Config.ItemCategories = { 'food', 'drink', 'medical', 'weapon', 'ammo', 'attachment', 'container', 'tool', 'material', 'clothing', 'valuable', 'misc' }
Config.ProtectedResources = { 'rsg-admin', 'rsg-core', 'oxmysql' } -- cannot be stopped or restarted from the panel
Config.BanIdentifiers = { 'license', 'license2', 'discord', 'fivem', 'steam', 'xbl', 'live' } -- what a ban matches on (never the IP)
-- A ban also keeps the player tokens that FiveM gives a computer, so a new account on the same computer is refused. Single tokens can be
-- the same on different computers, so at least Matches of them have to fit.
Config.BanTokens = { Enabled = true, Matches = 2 }
Config.LogKeepDays = 90
Config.PlayerRefresh = 5000 -- ms between player list refreshes while the panel is open
Config.NoclipSpeeds = { 4.0, 12.0, 30.0, 70.0, 160.0 } -- metres per second; the scroll wheel changes the speed while in noclip (Shift is 2.5x faster)
Config.NoclipStartSpeed = 2

-- Quick spawn buttons in Tools > Vehicles.
Config.QuickVehicles = { 'adder', 'sultan', 'zentorno', 'faggio', 'bmx', 'police', 'ambulance', 'buzzard' }

-- Teleport presets in Tools > Teleport.
Config.Locations = {
    { label = 'Legion Square', coords = vector3(195.17, -933.77, 30.69) },
    { label = 'Los Santos Airport', coords = vector3(-1037.0, -2737.0, 20.17) },
    { label = 'Vinewood Sign', coords = vector3(715.0, 1198.0, 348.0) },
    { label = 'Mount Chiliad', coords = vector3(501.0, 5604.0, 797.9) },
    { label = 'Sandy Shores', coords = vector3(1853.0, 3687.0, 34.27) },
    { label = 'Paleto Bay', coords = vector3(-275.0, 6635.0, 7.5) },
}

-- Discord log (rsg-core webhook channel "admin"): the colour of each action. 'alert' also pings rsg_webhook_role.
-- Anything not listed is 'admin' (purple). Use Config.Webhooks.Disabled in rsg-core to silence an action, for example ['admin:coords'].
Config.WebhookLevels = {
    ban = 'alert', banid = 'alert', unban = 'warn', kick = 'warn', kill = 'warn', clearinv = 'warn', removeitem = 'warn',
    itemdelete = 'warn', itemimport = 'warn', resource = 'warn', announce = 'info', density = 'info', pvp = 'warn', warn = 'warn', economy = 'warn', anticheat = 'warn', treasury = 'warn',
    property = 'warn', historydelete = 'warn', note = 'info', report = 'info',
}
