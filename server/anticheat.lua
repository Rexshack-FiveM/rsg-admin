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
