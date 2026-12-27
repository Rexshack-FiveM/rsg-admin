local core = exports['rsg-core']
local startedAt = os.time()
local returns, frozen = {}, {} -- src -> where to send them back; src -> frozen (cleared on drop: Enhanced reuses server IDs)

Admin = {}

local function fail(err) return { ok = false, err = err } end
Admin.fail = fail

---------------------------------------------------------------- permissions
local function level(src)
    if src == 0 then return 2 end
    if IsPlayerAceAllowed(src, Config.Aces.admin) then return 2 end
    if IsPlayerAceAllowed(src, Config.Aces.mod) then return 1 end
    return 0
end
Admin.level = level

local function allowed(src, action)
    local l = level(src)
    return l > 0 and l >= (Config.Levels[action] or 2)
end
Admin.allowed = allowed

-- Registers a callback that only runs for staff allowed to use 'action' (nil: any staff member).
function Admin.reg(name, action, fn)
    Callback.register(name, function(src, ...)
        if not (action and allowed(src, action) or (not action and level(src) > 0)) then return fail('err_denied') end
        return fn(src, ...)
    end)
end

-- Cleans free text from the panel: no control characters, 1 to max characters.
function Admin.text(v, max)
    if type(v) ~= 'string' then return nil end
    v = (v:gsub('%c', ' ')):match('^%s*(.-)%s*$')
    if v == '' or #v > max then return nil end
    return v
end

-- At most max characters (not bytes), so a letter of several bytes is never cut in half.
function Admin.cut(v, max)
    v = tostring(v or '')
    local n = utf8.len(v)
    if not n then return v:sub(1, max) end
    return n > max and v:sub(1, utf8.offset(v, max + 1) - 1) or v
end

function Admin.int(v, min, max)
    if type(v) ~= 'number' then return nil end
    local n = math.tointeger(v)
    if n and n >= min and n <= max then return n end
end

local function license(src)
    return GetPlayerIdentifierByType(src, 'license2') or GetPlayerIdentifierByType(src, 'license') or ''
end
Admin.license = license

---------------------------------------------------------------- audit log
function Admin.log(src, action, target, details)
    local name = src == 0 and 'console' or (GetPlayerName(src) or '?')
    target, details = Admin.cut(target, 120), Admin.cut(details, 500)
    MySQL.insert('INSERT INTO rsg_admin_logs (admin, license, action, target, details, created) VALUES (?, ?, ?, ?, ?, ?)',
        { name, src == 0 and 'console' or license(src), action, target, details, os.time() })
    local level = Config.WebhookLevels[action] or Config.WebhookLevels[action:match('^(%w+):')] or 'admin'
    exports['rsg-core']:Log('admin', action, {
        src = src > 0 and src or nil, title = 'Admin action: ' .. action, level = level,
        text = src == 0 and 'Run from the server console.' or nil,
        fields = { { name = 'Action', value = action }, { name = 'Target', value = target ~= '' and target or '-' }, { name = 'Details', value = details ~= '' and details or '-', inline = false } },
    })
end

-- Tells rsg-anticheat that a player is about to be moved by staff.
function Admin.grace(id)
    if GetResourceState('rsg-anticheat') == 'started' then exports['rsg-anticheat']:Grace(id, 10) end
end

function Admin.who(id) return ('%s (%d)'):format(GetPlayerName(id) or '?', id) end

---------------------------------------------------------------- helpers
-- Checks the player id from the panel. punitive: staff of the same or a higher level are protected.
local function resolve(src, id, punitive, needChar)
    id = Admin.int(id, 1, 65535)
    if not id or not GetPlayerName(id) then return nil, 'err_player' end
    if punitive and Config.ProtectAdmins and id ~= src and level(id) >= level(src) then return nil, 'err_protected' end
    if punitive == 'self' and id == src then return nil, 'err_self' end
    local d = core:GetPlayerData(id)
    if needChar and not d then return nil, 'err_nochar' end
    return id, d
end

local function coordsOf(id)
    local ped = GetPlayerPed(id)
    if not ped or ped == 0 then return nil end
    return GetEntityCoords(ped)
end

local function inventoryRunning() return GetResourceState('rsg-inventory') == 'started' end
Admin.inventoryRunning = inventoryRunning

local function jobList()
    local out = {}
    for name, job in pairs(core:GetJobs() or {}) do
        local grades = {}
        for grade, label in pairs(job.grades or {}) do grades[#grades + 1] = { grade = tonumber(grade), label = label } end
        table.sort(grades, function(a, b) return a.grade < b.grade end)
        out[#out + 1] = { name = name, label = job.label, grades = grades }
    end
    table.sort(out, function(a, b) return a.name < b.name end)
    return out
end

local function summary(id)
    local d = core:GetPlayerData(id)
    local ci = d and d.charinfo or {}
    return {
        id = id, name = GetPlayerName(id) or '?', ping = GetPlayerPing(id), citizenid = d and d.citizenid or nil,
        char = d and ((ci.firstname or '') .. ' ' .. (ci.lastname or '')) or nil, job = d and d.job and d.job.label or nil,
        staff = level(id),
    }
end

---------------------------------------------------------------- actions on players
-- Each action gets (src, id, data, d) with the checked target and returns a result table.
local ACT = {}

ACT['goto'] = function(src, id)
    if id == src then return fail('err_self') end
    local bucket, c, mine = GetPlayerRoutingBucket(id), coordsOf(id), Visit.outside(src)
    if bucket ~= 0 and not core:GetCitizenId(id) then return fail('err_nochar') end -- making a character
    if not c or not mine then return fail('err_player') end
    local visit = bucket ~= 0 and bucket ~= GetPlayerRoutingBucket(src)
    if not Visit.place(src, vector3(c.x, c.y, c.z + 0.5), bucket) then return fail('err_player') end
    returns[src] = mine
    if visit then exports['rsg-core']:Notify(src, { description = L('visit_info'), type = 'info', icon = 'home', duration = 10000 }) end
    return { ok = true }
end

ACT.bring = function(src, id)
    if id == src then return fail('err_self') end
    local bucket = GetPlayerRoutingBucket(src)
    if bucket ~= 0 and bucket ~= GetPlayerRoutingBucket(id) then return fail('err_bring_inside') end -- they could not get out again
    if GetPlayerRoutingBucket(id) ~= 0 and not core:GetCitizenId(id) then return fail('err_nochar') end
    local c, theirs = coordsOf(src), Visit.outside(id)
    if not c or not theirs then return fail('err_player') end
    if not Visit.place(id, vector3(c.x, c.y, c.z + 0.5), bucket) then return fail('err_player') end
    returns[id] = theirs
    return { ok = true }
end

ACT['return'] = function(src, id)
    local back = returns[id]
    if not back then return fail('err_no_return') end
    if not Visit.place(id, back, 0) then return fail('err_player') end
    returns[id] = nil
    return { ok = true }
end

ACT.spectate = function(src, id)
    if id == src then return fail('err_self') end
    local c = coordsOf(id)
    if not c then return fail('err_player') end
    if GetPlayerRoutingBucket(id) ~= 0 and not core:GetCitizenId(id) then return fail('err_nochar') end
    local back = Visit.spectate(src, id)
    if not back then return fail('err_nochar') end
    return { ok = true, x = c.x, y = c.y, z = c.z, back = { x = back.x, y = back.y, z = back.z } }
end

ACT.freeze = function(src, id)
    frozen[id] = not frozen[id] or nil
    TriggerClientEvent('rsg-admin:client:freeze', id, frozen[id] == true)
    return { ok = true, frozen = frozen[id] == true }
end

ACT.heal = function(src, id, _, d)
    TriggerClientEvent('rsg-admin:client:heal', id)
    if d then
        core:AddNeed(id, 'hunger', 100)
        core:AddNeed(id, 'thirst', 100)
    end
    return { ok = true }
end

ACT.revive = function(src, id) return { ok = core:Revive(id, true) == true, err = 'err_nochar' } end

ACT.kill = function(src, id) return { ok = core:Kill(id, src) == true, err = 'err_kill' } end -- through rsg-core, for the death log

ACT.message = function(src, id, data)
    local text = Admin.text(data and data.text, 200)
    if not text then return fail('err_text') end
    exports['rsg-core']:Notify(id, { description = text, type = 'info', icon = 'bell', priority = true, duration = 10000 })
    return { ok = true, detail = text }
end

ACT.warn = function(src, id, data)
    local text = Admin.text(data and data.text, 200)
    if not text then return fail('err_text') end
    TriggerClientEvent('rsg-admin:client:banner', id, text, 'warn')
    exports['rsg-core']:Notify(id, { description = L('warned', text), type = 'warn', priority = true, duration = 12000 })
    Admin.record(license(id), GetPlayerName(id), 'warn', text, GetPlayerName(src))
    return { ok = true, detail = text }
end

ACT.kick = function(src, id, data)
    local reason = Admin.text(data and data.reason, 200) or L('no_reason')
    Admin.record(license(id), GetPlayerName(id), 'kick', reason, GetPlayerName(src))
    DropPlayer(id, L('kicked', reason))
    return { ok = true, detail = reason }
end

ACT.ban = function(src, id, data)
    local reason = Admin.text(data and data.reason, 200)
    local hours = Admin.int(data and data.hours, 0, 24 * 365 * 20)
    if not reason or not hours then return fail('err_text') end
    return Bans.add(src, id, reason, hours)
end

ACT.setjob = function(src, id, data, d)
    if not d then return fail('err_nochar') end
    local name, grade = data and data.job, Admin.int(data and data.grade, 0, 1000)
    local job = type(name) == 'string' and (core:GetJobs() or {})[name]
    local mode = data and data.mode or 'set'
    if mode == 'remove' then
        if type(name) ~= 'string' or not core:RemoveJob(id, name) then return fail('err_job_not_held') end
        return { ok = true, detail = 'remove ' .. name }
    end
    if not job or not grade or not job.grades[grade] then return fail('err_job') end
    local ok
    if mode == 'add' then ok = core:AddJob(id, name, grade) else ok = core:SetJob(id, name, grade) end
    if not ok then return fail(core:JobLimitReached(id, name) and 'err_maxjobs' or 'err_job') end
    return { ok = true, detail = ('%s %s %d'):format(mode, name, grade) }
end

ACT.money = function(src, id, data, d)
    if not d then return fail('err_nochar') end
    local account = data and data.account
    local amount = Admin.int(data and data.amount, 1, Config.MaxMoney)
    local mode = data and data.mode
    if (account ~= 'cash' and account ~= 'bank' and account ~= 'dirty') or not amount or (mode ~= 'add' and mode ~= 'remove') then return fail('err_amount') end
    local ok
    if mode == 'add' then ok = core:AddMoney(id, account, amount, 'admin') else ok = core:RemoveMoney(id, account, amount, 'admin') end
    if not ok then return fail('err_funds') end
    return { ok = true, detail = ('%s %s %d'):format(mode, account, amount) }
end

local function itemAction(kind)
    return function(src, id, data, d)
        if not d then return fail('err_nochar') end
        if not inventoryRunning() then return fail('err_noinv') end
        local name, count = data and data.item, Admin.int(data and data.count, 1, Config.MaxItemCount)
        if type(name) ~= 'string' or not count then return fail('err_amount') end
        local ok, reason
        if kind == 'give' then ok, reason = exports['rsg-inventory']:AddItem(id, name, count)
        else ok = exports['rsg-inventory']:RemoveItem(id, name, count) end
        if not ok then return fail(reason == 'invalid_item' and 'err_item' or reason == 'inventory_full' and 'err_full' or 'err_items_missing') end
        return { ok = true, detail = ('%dx %s'):format(count, name) }
    end
end
ACT.giveitem, ACT.removeitem = itemAction('give'), itemAction('remove')

ACT.inventory = function(src, id)
    if id == src then return fail('err_self') end
    if not inventoryRunning() then return fail('err_noinv') end
    if not exports['rsg-inventory']:ForceOpenInventory(src, 'player', id) then return fail('err_nochar') end
    return { ok = true, close = true }
end

ACT.clearinv = function(src, id)
    if not inventoryRunning() then return fail('err_noinv') end
    if not exports['rsg-inventory']:ClearInventory(id) then return fail('err_nochar') end
    return { ok = true }
end

-- Actions that must not be used on other staff.
local PUNITIVE = { kick = 'self', ban = 'self', kill = true, freeze = true, clearinv = true, inventory = true, removeitem = true, warn = true, ['bring'] = true }
-- Actions that need a logged in character.
local NEEDS_CHAR = { heal = false, revive = true, setjob = true, money = true, giveitem = true, removeitem = true, inventory = true, clearinv = true }

Admin.reg('act', nil, function(src, action, id, data)
    local fn = type(action) == 'string' and ACT[action]
    if not fn or not allowed(src, action) then return fail('err_denied') end
    local target, d = resolve(src, id, PUNITIVE[action], NEEDS_CHAR[action])
    if not target then return fail(d) end
    local res = fn(src, target, data, d)
    if res and res.ok then
        if action ~= 'spectate' then Admin.log(src, action, Admin.who(target), res.detail) end
    elseif res and res.err == nil then
        res.err = 'err_generic'
    end
    if res then res.detail = nil end
    return res or fail('err_generic')
end)

---------------------------------------------------------------- panel data
Admin.reg('open', nil, function(src)
    local l, can = level(src), {}
    for action, need in pairs(Config.Levels) do can[action] = l >= need end
    return {
        ok = true, level = l, can = can, self = { id = src, name = GetPlayerName(src) or '?' }, jobs = jobList(),
        vehicles = Config.QuickVehicles, locations = Admin.locationList(), refresh = Config.PlayerRefresh,
        inventory = inventoryRunning(), maxMoney = Config.MaxMoney, reports = Admin.reportsWaiting(),
    }
end)

Admin.reg('players', 'players', function()
    local out = {}
    for _, id in ipairs(GetPlayers()) do out[#out + 1] = summary(tonumber(id)) end
    table.sort(out, function(a, b) return a.id < b.id end)
    return { ok = true, players = out }
end)

Admin.reg('player', 'players', function(src, id)
    id = Admin.int(id, 1, 65535)
    if not id or not GetPlayerName(id) then return fail('err_player') end
    local out = summary(id)
    local d = core:GetPlayerData(id)
    if d then
        out.money, out.job_name, out.grade = d.money, d.job and d.job.name, d.job and d.job.grade
        out.hunger, out.thirst, out.health, out.dead = d.metadata.hunger, d.metadata.thirst, d.metadata.health, d.metadata.dead
    end
    local c = coordsOf(id)
    if c then out.coords = { x = c.x, y = c.y, z = c.z } end
    out.bucket, out.frozen, out.returnable = GetPlayerRoutingBucket(id), frozen[id] == true, returns[id] ~= nil
    local ids = {}
    for _, identifier in ipairs(GetPlayerIdentifiers(id)) do
        if not identifier:find('^ip:') then ids[#ids + 1] = identifier end
    end
    out.identifiers = ids
    return { ok = true, player = out }
end)

-- Your own tools run on your client; the server only says yes and writes the log.
Admin.reg('tool', nil, function(src, name, detail)
    if type(name) ~= 'string' or Config.Levels[name] == nil or not allowed(src, name) then return fail('err_denied') end
    if name == 'teleport' then Visit.home(src) end -- out of an interior
    if name ~= 'coords' then Admin.log(src, 'tool:' .. name, '', type(detail) == 'string' and detail:sub(1, 200) or '') end
    return { ok = true }
end)

Admin.reg('spectatePos', 'spectate', function(src, id)
    id = Admin.int(id, 1, 65535)
    local c = id and GetPlayerName(id) and coordsOf(id)
    if not c or not Visit.follow(src, id) then return fail('err_player') end
    return { ok = true, x = c.x, y = c.y, z = c.z }
end)

AddEventHandler('playerDropped', function()
    local src = source
    returns[src], frozen[src] = nil, nil
end)

Admin.startedAt = startedAt

-- Old log rows are deleted when the resource starts.
MySQL.ready(function()
    for statement in (LoadResourceFile(GetCurrentResourceName(), 'sql/rsg-admin.sql') or ''):gmatch('[^;]+') do
        if statement:find('%S') then MySQL.query.await(statement) end
    end
    MySQL.update('DELETE FROM rsg_admin_logs WHERE created < ?', { os.time() - Config.LogKeepDays * 86400 })
    Admin.dbReady = true
end)

