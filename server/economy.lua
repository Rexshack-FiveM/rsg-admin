-- Economy tab: money in circulation, treasury, prices, taxes, fees, payroll and the ledger of rsg-economy.
local fail = Admin.fail

local function eco()
    if GetResourceState('rsg-economy') ~= 'started' then return nil end
    return exports['rsg-economy']
end

Admin.reg('economy', 'economy', function(src, hours)
    local e = eco()
    if not e then return fail('err_no_economy') end
    return { ok = true, overview = e:GetOverview(Admin.int(hours, 1, 720) or 24), recent = e:GetLedger(25, 0) }
end)

Admin.reg('economyStats', 'economy', function(src, hours)
    local e = eco()
    if not e then return fail('err_no_economy') end
    return { ok = true, stats = e:GetStats(Admin.int(hours, 1, 720) or 24) }
end)

Admin.reg('economySet', 'economy', function(src, key, value)
    local e = eco()
    if not e then return fail('err_no_economy') end
    if type(key) ~= 'string' or type(value) ~= 'number' then return fail('err_value') end
    local ok, err = e:SetSetting(key, value, GetPlayerName(src))
    if not ok then return fail(err or 'err_value') end
    Admin.log(src, 'economy', key, tostring(value))
    return { ok = true }
end)

Admin.reg('economyTreasury', 'economy', function(src, amount, reason)
    local e = eco()
    if not e then return fail('err_no_economy') end
    amount = Admin.int(amount, -Config.MaxMoney, Config.MaxMoney)
    if not amount or amount == 0 then return fail('err_value') end
    reason = Admin.text(reason, 60) or 'admin'
    local ok, err = e:AdjustTreasury(amount, reason, GetPlayerName(src))
    if not ok then return fail(err or 'err_value') end
    Admin.log(src, 'treasury', ('%+d'):format(amount), reason)
    return { ok = true }
end)

-- Automatic balance of rsg-economy (1.4.0 or newer).
Admin.reg('economyAuto', 'economy', function()
    local e = eco()
    if not e then return fail('err_no_economy') end
    local ok, auto = pcall(function() return e:GetAuto() end)
    return { ok = true, auto = ok and auto or nil }
end)

local ACTS = { mode = 'string', lock = 'string', check = 'none', resume = 'none', reset = 'none', approve = 'number', dismiss = 'number', undo = 'number' }
Admin.reg('economyAutoAct', 'economy', function(src, action, value)
    local e = eco()
    if not e then return fail('err_no_economy') end
    local kind = type(action) == 'string' and ACTS[action]
    if not kind or kind ~= 'none' and type(value) ~= kind then return fail('err_value') end
    if kind == 'none' then value = nil elseif kind == 'string' then value = value:sub(1, 40) end
    local ok, err = e:AutoAction(action, value, GetPlayerName(src))
    if not ok then return fail(err or 'err_value') end
    Admin.log(src, 'economy', 'auto ' .. action, tostring(value or ''))
    return { ok = true }
end)
