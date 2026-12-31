-- Anticheat tab: strikes and detections of rsg-anticheat.
local fail = Admin.fail

local function ac()
    if GetResourceState('rsg-anticheat') ~= 'started' then return nil end
    return exports['rsg-anticheat']
end

Admin.reg('anticheat', 'anticheat', function()
    local e = ac()
    if not e then return fail('err_no_anticheat') end
    return { ok = true, stats = e:GetStats(), strikes = e:GetStrikes(), recent = e:GetLog(40, 0) }
end)

Admin.reg('anticheatClear', 'anticheat', function(src, id)
    local e = ac()
    if not e then return fail('err_no_anticheat') end
    id = Admin.int(id, 1, 65535)
    if not id or not GetPlayerName(id) then return fail('err_player') end
    e:ClearStrikes(id)
    Admin.log(src, 'anticheat', Admin.who(id), 'strikes cleared')
    return { ok = true }
end)

-- Past detections of the player of one detection.
Admin.reg('anticheatPlayer', 'anticheat', function(_, id)
    local e = ac()
    if not e then return fail('err_no_anticheat') end
    id = Admin.int(id, 1, 4294967295)
    local ok, res = pcall(function() return id and e:GetPlayerLog(id) end) -- not in rsg-anticheat before 1.6.0
    if not ok or not res then return fail('err_generic') end
    return { ok = true, name = res.name, rows = res.rows }
end)

Admin.reg('anticheatShot', 'anticheat', function(_, id)
    local e = ac()
    if not e then return fail('err_no_anticheat') end
    id = Admin.int(id, 1, 4294967295)
    local ok, picture = pcall(function() return id and e:GetShot(id) end)
    if not ok or type(picture) ~= 'string' then return fail('err_generic') end
    return { ok = true, picture = picture }
end)
