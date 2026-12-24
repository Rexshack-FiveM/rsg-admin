-- Reports: what players send with /report (rsg-chat), kept until staff close them. A player has one open report at a time;
-- another /report is added to it.
local core, fail = exports['rsg-core'], Admin.fail
local waiting = 0 -- reports nobody has claimed

local function tell(src, key, ...) core:Notify(src, { description = L(key, ...), type = 'info', icon = 'bell', priority = true, duration = 12000 }) end

local function add(report, author, kind, text)
    MySQL.insert.await('INSERT INTO rsg_admin_report_messages (report, author, kind, text, created) VALUES (?, ?, ?, ?, ?)', { report, Admin.cut(author, 100), kind, Admin.cut(text, 500), os.time() })
    MySQL.update.await('UPDATE rsg_admin_reports SET updated = ? WHERE id = ?', { os.time(), report })
end

-- Tells the panels of all staff that something changed.
local function changed(id)
    waiting = tonumber(MySQL.scalar.await("SELECT COUNT(*) FROM rsg_admin_reports WHERE status = 'open'")) or 0
    for _, p in ipairs(GetPlayers()) do
        p = tonumber(p)
        if Admin.allowed(p, 'reports') then TriggerClientEvent('rsg-admin:client:reports', p, waiting, id) end
    end
end
function Admin.reportsWaiting() return waiting end

local function onlineByLicense()
    local map = {}
    for _, p in ipairs(GetPlayers()) do map[Admin.license(tonumber(p))] = tonumber(p) end
    return map
end

-- Not a net event: only rsg-chat on the server can fire it. The text is already checked there.
AddEventHandler('rsg-chat:server:report', function(src, text)
    src, text = tonumber(src), Admin.text(text, 2000)
    if not Admin.dbReady or not src or not text or not GetPlayerName(src) then return end
    local license, name, d = Admin.license(src), GetPlayerName(src), core:GetPlayerData(src)
    local ci = d and d.charinfo or {}
    local char = d and Admin.cut(('%s %s'):format(ci.firstname or '', ci.lastname or ''), 100) or ''
    local id = MySQL.scalar.await("SELECT id FROM rsg_admin_reports WHERE license = ? AND status <> 'closed' ORDER BY id DESC LIMIT 1", { license })
    if not id then
        id = MySQL.insert.await('INSERT INTO rsg_admin_reports (license, citizenid, name, charname, created, updated) VALUES (?, ?, ?, ?, ?, ?)',
            { license, d and d.citizenid or '', Admin.cut(name, 100), char, os.time(), os.time() })
    end
    if not id then return end
    add(id, name, 'player', text)
    changed(id)
end)

local function get(id)
    id = Admin.int(id, 1, 4294967295)
    return id and MySQL.single.await('SELECT id, license, citizenid, name, charname, status, staff, staff_license, created, updated FROM rsg_admin_reports WHERE id = ?', { id })
end

local function clean(src, r, map)
    r.online, r.mine, r.license, r.staff_license = map[r.license], r.staff_license == Admin.license(src), nil, nil
    return r
end

Admin.reg('reports', 'reports', function(src, closed)
    local rows = MySQL.query.await(([[SELECT r.id, r.license, r.citizenid, r.name, r.charname, r.status, r.staff, r.staff_license, r.created, r.updated,
        (SELECT m.text FROM rsg_admin_report_messages m WHERE m.report = r.id ORDER BY m.id LIMIT 1) AS text
        FROM rsg_admin_reports r WHERE r.status %s 'closed' ORDER BY %s LIMIT 100]]):format(closed == true and '=' or '<>', closed == true and 'r.updated DESC' or 'r.created')) or {}
    local map = onlineByLicense()
    for _, r in ipairs(rows) do clean(src, r, map) end
    return { ok = true, reports = rows, waiting = waiting }
end)

Admin.reg('report', 'reports', function(src, id)
    local r = get(id)
    if not r then return fail('err_generic') end
    local messages = MySQL.query.await('SELECT author, kind, text, created FROM rsg_admin_report_messages WHERE report = ? ORDER BY id DESC LIMIT 100', { r.id }) or {}
    return { ok = true, report = clean(src, r, onlineByLicense()), messages = messages }
end)

-- The report and the player who sent it (nil when offline), or nil and an error.
local function openReport(id)
    local r = get(id)
    if not r then return nil, 'err_generic' end
    if r.status == 'closed' then return nil, 'err_report_closed' end
    return r, onlineByLicense()[r.license]
end

local function take(src, r, player)
    MySQL.update.await("UPDATE rsg_admin_reports SET status = 'claimed', staff = ?, staff_license = ?, updated = ? WHERE id = ? AND status <> 'closed'",
        { Admin.cut(GetPlayerName(src), 100), Admin.license(src), os.time(), r.id })
    if player and r.status == 'open' then tell(player, 'rep_claimed_you', GetPlayerName(src)) end
    Admin.log(src, 'report:claim', r.name, '#' .. r.id)
end

-- Claims a report, takes it over from somebody else, or gives back your own.
Admin.reg('reportClaim', 'reports', function(src, id)
    local r, player = openReport(id)
    if not r then return fail(player) end
    if r.status == 'claimed' and r.staff_license == Admin.license(src) then
        MySQL.update.await("UPDATE rsg_admin_reports SET status = 'open', staff = '', staff_license = '', updated = ? WHERE id = ? AND status <> 'closed'", { os.time(), r.id })
        Admin.log(src, 'report:release', r.name, '#' .. r.id)
    else
        take(src, r, player)
    end
    changed(r.id)
    return { ok = true }
end)

Admin.reg('reportReply', 'reports', function(src, id, text)
    text = Admin.text(text, 1200)
    if not text then return fail('err_text') end
    local r, player = openReport(id)
    if not r then return fail(player) end
    if not player then return fail('err_player') end
    if r.status == 'open' then take(src, r) end
    add(r.id, GetPlayerName(src), 'staff', text)
    tell(player, 'rep_reply_you', GetPlayerName(src), text)
    Admin.log(src, 'report:reply', r.name, ('#%d %s'):format(r.id, text))
    changed(r.id)
    return { ok = true }
end)

Admin.reg('reportClose', 'reports', function(src, id, text)
    if type(text) == 'string' and text:find('%S') then
        text = Admin.text(text, 1200)
        if not text then return fail('err_text') end
    else text = nil end
    local r, player = openReport(id)
    if not r then return fail(player) end
    if MySQL.update.await("UPDATE rsg_admin_reports SET status = 'closed', staff = ?, staff_license = ?, updated = ? WHERE id = ? AND status <> 'closed'",
        { Admin.cut(GetPlayerName(src), 100), Admin.license(src), os.time(), r.id }) ~= 1 then return fail('err_report_closed') end
    if text then add(r.id, GetPlayerName(src), 'staff', text) end
    if player then
        if text then tell(player, 'rep_closed_you_text', text) else tell(player, 'rep_closed_you') end
    end
    Admin.log(src, 'report:close', r.name, ('#%d %s'):format(r.id, text or ''))
    changed(r.id)
    return { ok = true }
end)

CreateThread(function()
    while not Admin.dbReady do Wait(100) end
    local before = os.time() - Config.LogKeepDays * 86400
    MySQL.update.await("DELETE m FROM rsg_admin_report_messages m JOIN rsg_admin_reports r ON r.id = m.report WHERE r.status = 'closed' AND r.updated < ?", { before })
    MySQL.update.await("DELETE FROM rsg_admin_reports WHERE status = 'closed' AND updated < ?", { before })
    changed()
end)
