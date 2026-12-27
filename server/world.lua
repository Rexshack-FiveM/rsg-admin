-- Server tab: information, announcements, resources and world density.
local core = exports['rsg-core']
local fail = Admin.fail
local DENSITY = { 'traffic', 'parked', 'pedestrians', 'scenario', 'animals' }

Admin.reg('serverinfo', 'serverinfo', function()
    local started = 0
    for i = 0, GetNumResources() - 1 do
        if GetResourceState(GetResourceByFindIndex(i)) == 'started' then started = started + 1 end
    end
    return {
        ok = true, hostname = GetConvar('sv_hostname', ''), players = #GetPlayers(), max = GetConvarInt('sv_maxclients', 48),
        uptime = os.time() - Admin.startedAt, resources = GetNumResources(), started = started, build = GetConvar('version', ''),
    }
end)

Admin.reg('announce', 'announce', function(src, text)
    text = Admin.text(text, 250)
    if not text then return fail('err_text') end
    TriggerClientEvent('rsg-admin:client:banner', -1, text, 'announce')
    Admin.log(src, 'announce', '', text)
    return { ok = true }
end)

local function protected(name)
    for _, p in ipairs(Config.ProtectedResources) do
        if p == name then return true end
    end
    return false
end

Admin.reg('resources', 'resources', function()
    local out = {}
    for i = 0, GetNumResources() - 1 do
        local name = GetResourceByFindIndex(i)
        if name then
            out[#out + 1] = { name = name, state = GetResourceState(name), version = GetResourceMetadata(name, 'version', 0), protected = protected(name) }
        end
    end
    table.sort(out, function(a, b) return a.name:lower() < b.name:lower() end)
    return { ok = true, resources = out }
end)

-- The name must be exactly a resource that exists, so nothing from the panel is ever run as a command.
Admin.reg('resourceAct', 'resources', function(src, name, op)
    if type(name) ~= 'string' or (op ~= 'start' and op ~= 'stop' and op ~= 'restart') then return fail('err_generic') end
    local exists = false
    for i = 0, GetNumResources() - 1 do
        if GetResourceByFindIndex(i) == name then exists = true break end
    end
    if not exists then return fail('err_generic') end
    if op ~= 'start' and protected(name) then return fail('err_protected_resource') end
    ExecuteCommand(('%s %s'):format(op, name))
    Admin.log(src, 'resource', name, op)
    return { ok = true }
end)

Admin.reg('density', 'density', function()
    local values = core:GetDensity() or {}
    local out = {}
    for _, k in ipairs(DENSITY) do out[k] = math.floor((values[k] or 100) + 0.5) end
    return { ok = true, values = out }
end)

Admin.reg('setDensity', 'density', function(src, key, percent)
    if key == 'reset' then
        ExecuteCommand('density reset')
    else
        local valid = key == 'all'
        for _, k in ipairs(DENSITY) do if k == key then valid = true end end
        percent = Admin.int(percent, 0, 100)
        if not valid or not percent or not core:SetDensity(key, percent) then return fail('err_generic') end
    end
    Admin.log(src, 'density', tostring(key), tostring(percent or ''))
    return { ok = true }
end)

-- Fighting between players, for the whole server (rsg-core 2.28.0).
Admin.reg('pvp', 'pvp', function() return { ok = true, on = core:GetPvp() == true } end)

Admin.reg('setPvp', 'pvp', function(src, on)
    if type(on) ~= 'boolean' then return fail('err_generic') end
    if core:GetPvp() == on then return { ok = true, on = on } end
    if not core:SetPvp(on) then return fail('err_generic') end
    Admin.log(src, 'pvp', '', on and 'on' or 'off')
    return { ok = true, on = on }
end)
