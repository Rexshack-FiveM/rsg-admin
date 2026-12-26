-- Characters tab: every character on the server, also of players who are offline.
local core, fail = exports['rsg-core'], Admin.fail
local ERR = { online = 'err_online', busy = 'err_busy', not_found = 'err_charmissing', funds = 'err_funds', max_jobs = 'err_maxjobs', not_held = 'err_job_not_held' }

local function playing()
    local map = {}
    for _, p in ipairs(GetPlayers()) do
        local cid = core:GetCitizenId(tonumber(p))
        if cid then map[cid] = tonumber(p) end
    end
    return map
end

Admin.reg('characters', 'offline', function(_, search)
    local needle = type(search) == 'string' and (search:match('^%s*(.-)%s*$')):sub(1, 80) or ''
    local like = '%' .. needle:gsub('[%%_\\]', '\\%0') .. '%'
    local rows = MySQL.query.await([[SELECT * FROM (SELECT citizenid, license, updated, UNIX_TIMESTAMP(updated) AS seen,
            JSON_UNQUOTE(JSON_EXTRACT(data, '$.charinfo.firstname')) AS firstname, JSON_UNQUOTE(JSON_EXTRACT(data, '$.charinfo.lastname')) AS lastname,
            JSON_UNQUOTE(JSON_EXTRACT(data, '$.job.label')) AS job FROM rsg_characters) c
        WHERE ? = '' OR c.citizenid = ? OR c.license LIKE ? OR LOWER(CONVERT(CONCAT_WS(' ', c.firstname, c.lastname) USING utf8mb4)) LIKE LOWER(?)
        ORDER BY c.updated DESC LIMIT 51]], { needle, needle:upper(), like, like }) or {}
    local more, map = #rows > 50, playing()
    rows[51] = nil
    for _, r in ipairs(rows) do r.online, r.license, r.updated, r.seen = map[r.citizenid], nil, nil, tonumber(r.seen) end
    return { ok = true, characters = rows, more = more }
end)

local function load(cid)
    if type(cid) ~= 'string' or not cid:match('^%w+$') or #cid > 12 then return nil end
    local row = MySQL.single.await('SELECT license, data, UNIX_TIMESTAMP(updated) AS seen FROM rsg_characters WHERE citizenid = ?', { cid })
    if not row then return nil end
    local ok, d = pcall(json.decode, row.data)
    if not ok or type(d) ~= 'table' then return nil end
    local ci = d.charinfo or {}
    row.data, row.d, row.name = nil, d, ('%s %s'):format(ci.firstname or '', ci.lastname or '')
    return row
end

Admin.reg('character', 'offline', function(src, cid)
    local row = load(cid)
    if not row then return fail('err_charmissing') end
    local online = playing()[cid]
    local d = online and core:GetPlayerData(online) or row.d
    local defs, jobs = core:GetJobs() or {}, {}
    for name, grade in pairs(d.jobs or {}) do
        local def = defs[name]
        jobs[#jobs + 1] = ('%s (%s)'):format(def and def.label or name, def and def.grades[tonumber(grade)] or grade)
    end
    table.sort(jobs)
    local others = MySQL.query.await([[SELECT citizenid, JSON_UNQUOTE(JSON_EXTRACT(data, '$.charinfo.firstname')) AS firstname,
        JSON_UNQUOTE(JSON_EXTRACT(data, '$.charinfo.lastname')) AS lastname FROM rsg_characters WHERE license = ? AND citizenid <> ? ORDER BY slot]], { row.license, cid }) or {}
    local pos, meta = d.position, d.metadata or {}
    return { ok = true, character = {
        citizenid = cid, name = row.name, license = row.license, seen = tonumber(row.seen), online = online, others = others, money = d.money,
        job = d.job and d.job.label, job_name = d.job and d.job.name, grade = d.job and d.job.grade, jobs = jobs, dead = meta.dead == true,
        coords = pos and { x = pos.x, y = pos.y, z = pos.z } or nil, properties = Admin.allowed(src, 'properties') and (Admin.properties(cid)) or nil,
    } }
end)

local ACT = {}

ACT.money = function(src, cid, data)
    local amount, mode = Admin.int(data.amount, 1, Config.MaxMoney), data.mode
    if (data.account ~= 'cash' and data.account ~= 'bank' and data.account ~= 'dirty') or not amount or (mode ~= 'add' and mode ~= 'remove') then return fail('err_amount') end
    local ok, err = core:OfflineMoney(cid, data.account, mode == 'add' and amount or -amount, 'admin')
    if not ok then return fail(ERR[err] or 'err_generic') end
    return { ok = true, detail = ('%s %s %d'):format(mode, data.account, amount) }
end

ACT.setjob = function(src, cid, data)
    local mode = data.mode or 'set'
    if type(data.job) ~= 'string' or (mode ~= 'set' and mode ~= 'add' and mode ~= 'remove') then return fail('err_job') end
    local grade = Admin.int(data.grade, 0, 1000)
    local ok, err = core:OfflineJob(cid, mode, data.job, grade)
    if not ok then return fail(ERR[err] or 'err_job') end
    return { ok = true, detail = mode == 'remove' and 'remove ' .. data.job or ('%s %s %d'):format(mode, data.job, grade) }
end

ACT.ban = function(src, _, data, row)
    local reason, hours = Admin.text(data.reason, 200), Admin.int(data.hours, 0, 24 * 365 * 20)
    if not reason or not hours then return fail('err_text') end
    if row.license == Admin.license(src) then return fail('err_self') end
    if Config.ProtectAdmins and Admin.staffLevel(row.license) >= Admin.level(src) then return fail('err_protected') end
    Bans.addId(src, row.license, row.name, reason, hours)
    return { ok = true, detail = ('%s, %s'):format(reason, hours == 0 and 'permanent' or hours .. 'h') }
end

Admin.reg('characterAct', 'offline', function(src, cid, action, data)
    local fn = type(action) == 'string' and ACT[action]
    if not fn or not Admin.allowed(src, action) then return fail('err_denied') end
    local row = load(cid)
    if not row then return fail('err_charmissing') end
    if playing()[cid] then return fail('err_online') end -- use the Players tab
    local res = fn(src, cid, type(data) == 'table' and data or {}, row)
    if res.ok then Admin.log(src, action, ('%s (%s, offline)'):format(row.name, cid), res.detail) end
    res.detail = nil
    return res
end)
