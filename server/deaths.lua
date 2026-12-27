-- Deaths tab: the death log that rsg-core keeps.
Admin.reg('deaths', 'deaths', function(_, search, page, playersOnly)
    local rows, more = exports['rsg-core']:GetDeaths(type(search) == 'string' and Admin.cut(search, 60) or '', Admin.int(page, 0, 100000) or 0, playersOnly == true)
    return { ok = true, deaths = rows, more = more }
end)
