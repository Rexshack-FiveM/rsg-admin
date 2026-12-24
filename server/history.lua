-- What staff did with a player, kept per license so it also covers their other characters, and private staff notes.
-- Also remembers who is staff, so somebody who is offline is protected as well (Config.ProtectAdmins).
local core, fail = exports['rsg-core'], Admin.fail

-- kind: warn, kick, ban, unban or note. license: the player's license identifier.
function Admin.record(license, name, kind, text, by)
    if type(license) ~= 'string' or not license:find('^license2?:') then return end
    MySQL.insert('INSERT INTO rsg_admin_history (license, name, kind, text, admin, created) VALUES (?, ?, ?, ?, ?, ?)',
        { license, Admin.cut(name or '?', 100), kind, Admin.cut(text, 500), Admin.cut(by or '?', 100), os.time() })
end

-- target: a server ID, or the citizen ID of any character. Returns the license and a name, or nil.
function Admin.licenseOf(target)
    if type(target) == 'number' then
        local id = Admin.int(target, 1, 65535)
        if not id or not GetPlayerName(id) then return nil end
        local license = Admin.license(id)
        return license ~= '' and license or nil, GetPlayerName(id)
    end
    if type(target) ~= 'string' or not target:match('^%w+$') or #target > 12 then return nil end
    local row = MySQL.single.await([[SELECT license, JSON_UNQUOTE(JSON_EXTRACT(data, '$.charinfo.firstname')) AS firstname,
        JSON_UNQUOTE(JSON_EXTRACT(data, '$.charinfo.lastname')) AS lastname FROM rsg_characters WHERE citizenid = ?]], { target })
    if row then return row.license, ('%s %s'):format(row.firstname or '', row.lastname or '') end
end

Admin.reg('history', 'history', function(_, target)
    local license = Admin.licenseOf(target)
    if not license then return fail('err_player') end
    local counts = {}
    for _, r in ipairs(MySQL.query.await('SELECT kind, COUNT(*) AS n FROM rsg_admin_history WHERE license = ? GROUP BY kind', { license }) or {}) do counts[r.kind] = tonumber(r.n) end
    local rows = MySQL.query.await('SELECT id, name, kind, text, admin, created FROM rsg_admin_history WHERE license = ? ORDER BY id DESC LIMIT 50', { license }) or {}
    return { ok = true, counts = counts, rows = rows }
end)

Admin.reg('noteAdd', 'note', function(src, target, text)
    text = Admin.text(text, 2000)
    if not text then return fail('err_text') end
    local license, name = Admin.licenseOf(target)
    if not license then return fail('err_player') end
    Admin.record(license, name, 'note', text, GetPlayerName(src))
    Admin.log(src, 'note', name, text)
    return { ok = true }
end)

Admin.reg('historyDelete', 'historydelete', function(src, id)
    id = Admin.int(id, 1, 4294967295)
    local row = id and MySQL.single.await('SELECT name, kind, text FROM rsg_admin_history WHERE id = ?', { id })
    if not row or MySQL.update.await('DELETE FROM rsg_admin_history WHERE id = ?', { id }) ~= 1 then return fail('err_generic') end
    Admin.log(src, 'historydelete', row.name, ('%s: %s'):format(row.kind, row.text))
    return { ok = true }
end)

---------------------------------------------------------------- staff
local function remember(src)
    local license, level = Admin.license(src), Admin.level(src)
    if license == '' then return end
    if level > 0 then MySQL.query('REPLACE INTO rsg_admin_staff (license, name, level, seen) VALUES (?, ?, ?, ?)', { license, Admin.cut(GetPlayerName(src) or '?', 100), level, os.time() })
    else MySQL.update('DELETE FROM rsg_admin_staff WHERE license = ?', { license }) end
end

-- The staff level somebody had when they last played.
function Admin.staffLevel(license)
    return tonumber(MySQL.scalar.await('SELECT level FROM rsg_admin_staff WHERE license = ?', { license })) or 0
end

AddEventHandler('rsg-core:server:playerLoaded', function(src) if Admin.dbReady then remember(src) end end)
CreateThread(function()
    while not Admin.dbReady do Wait(100) end
    for _, id in ipairs(GetPlayers()) do if core:GetCitizenId(tonumber(id)) then remember(tonumber(id)) end end
end)
