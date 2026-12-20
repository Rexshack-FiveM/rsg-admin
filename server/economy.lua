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
