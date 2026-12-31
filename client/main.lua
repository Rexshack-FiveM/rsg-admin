local labels = LocaleTable()
local isOpen = false
Tools = {} -- filled in client/tools.lua

local function notify(msg, kind, icon) exports['rsg-core']:Notify({ description = msg, type = kind, icon = icon }) end

-- Voice chat keeps working while the panel has focus; every other game control is blocked.
local function setFocus(on)
    if on then
        SetNuiFocus(true, true)
        SetNuiFocusKeepInput(true)
    else
        SetNuiFocusKeepInput(false)
        SetNuiFocus(false, false)
    end
end

local function holdControls()
    CreateThread(function()
        while isOpen do
            DisableAllControlActions(0)
            DisableAllControlActions(1)
            DisableAllControlActions(2)
            for _, c in ipairs(Config.PushToTalkControls) do
                EnableControlAction(0, c, true)
                EnableControlAction(1, c, true)
                EnableControlAction(2, c, true)
            end
            Wait(0)
        end
    end)
end

local function close()
    if not isOpen then return end
    isOpen = false
    setFocus(false)
    SendNUIMessage({ action = 'hide' })
end

local function open()
    if isOpen then return end
    local res = Callback.await('open')
    if not res or not res.ok then
        notify(L(res and res.err or 'err_denied'), 'error')
        return
    end
    if isOpen then return end -- the key was pressed twice before the server answered
    isOpen = true
    setFocus(true)
    holdControls()
    res.tools = Tools.state()
    SendNUIMessage({ action = 'show', labels = labels, data = res })
end

RegisterCommand(Config.Command, function() open() end, false)
if Config.Key ~= '' then RegisterKeyMapping(Config.Command, L('open_panel'), 'keyboard', Config.Key) end

RegisterNUICallback('close', function(_, cb) close() cb({}) end)

-- The panel may only call these server callbacks; the server checks the permission again for every one.
local FORWARD = {
    players = true, player = true, act = true, logs = true, bans = true, banId = true, unban = true, items = true, itemSave = true,
    itemDelete = true, itemsExport = true, itemsImport = true, serverinfo = true, announce = true, resources = true, resourceAct = true, density = true, setDensity = true, pvp = true, setPvp = true,
    economy = true, economySet = true, economyTreasury = true, anticheat = true, anticheatClear = true, anticheatPlayer = true, anticheatShot = true, economyStats = true, economyAuto = true, economyAutoAct = true, locationAdd = true, locationDelete = true,
    reports = true, report = true, reportClaim = true, reportReply = true, reportClose = true, history = true, noteAdd = true, historyDelete = true,
    characters = true, character = true, characterAct = true, properties = true, propertyTake = true, deaths = true,
}
RegisterNUICallback('call', function(data, cb)
    if type(data) ~= 'table' or not FORWARD[data.name] then return cb({ ok = false, err = 'err_generic' }) end
    local res = Callback.await(data.name, table.unpack(data.args or {}, 1, tonumber(data.n) or 0))
    if type(res) ~= 'table' then res = { ok = false, err = 'err_generic' } end
    if res.close then close() end
    cb(res)
end)

local TOOLS = { noclip = true, godmode = true, invisible = true, stamina = true, coords = true, teleport = true, getcoords = true, vehicle = true }
RegisterNUICallback('tool', function(data, cb)
    local fn = type(data) == 'table' and TOOLS[data.name] and Tools[data.name]
    if type(fn) ~= 'function' then return cb({ ok = false, err = 'err_generic' }) end
    cb(fn(data.value) or { ok = false, err = 'err_generic' })
end)

-- Spectating needs the panel out of the way.
RegisterNUICallback('spectate', function(data, cb)
    local id = math.tointeger(tonumber(data and data.id))
    Tools.stopSpectate() -- of the player before
    local res = id and Callback.await('act', 'spectate', id)
    if type(res) == 'table' and res.ok then
        close()
        Tools.spectate(id, res)
    end
    cb(type(res) == 'table' and res or { ok = false, err = 'err_generic' })
end)

-- Announcements and warnings show on screen even while the panel is closed.
RegisterNetEvent('rsg-admin:client:banner', function(text, kind)
    SendNUIMessage({ action = 'banner', text = text, kind = kind })
end)

-- A report came in or changed (staff only).
RegisterNetEvent('rsg-admin:client:reports', function(waiting, id)
    if isOpen then SendNUIMessage({ action = 'reports', waiting = waiting, id = id }) end
end)

AddEventHandler('onResourceStop', function(name)
    if name == GetCurrentResourceName() and isOpen then setFocus(false) end
end)
