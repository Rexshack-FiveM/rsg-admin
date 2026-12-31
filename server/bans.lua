-- Bans match on every identifier in Config.BanIdentifiers, so a new account on the same machine or license is still refused.
Bans = { list = {} }
local fail = Admin.fail

local function wanted(identifier)
    for _, prefix in ipairs(Config.BanIdentifiers) do
        if identifier:find('^' .. prefix .. ':') then return true end
    end
    return false
end

local function identifiersOf(src)
    local out = {}
    for _, identifier in ipairs(GetPlayerIdentifiers(src)) do
        if wanted(identifier) then out[#out + 1] = identifier end
    end
    return out
end

-- The tokens of the player's computer, saved with the identifiers as 'token:...'. Never shown in the panel.
local function tokensOf(src)
    local out = {}
    if not Config.BanTokens.Enabled then return out end
    for i = 0, (GetNumPlayerTokens(src) or 0) - 1 do
        local token = GetPlayerToken(src, i)
        if token and token ~= '' then out[#out + 1] = 'token:' .. token end
    end
    return out
end

-- For a new ban of a connected player: identifiers and tokens. Nil when there is no identifier.
local function banIds(src)
    local ids = identifiersOf(src)
    if #ids == 0 then return nil end
    for _, token in ipairs(tokensOf(src)) do ids[#ids + 1] = token end
    return ids
end

local function shown(ids)
    local out = {}
    for _, id in ipairs(ids) do if id:sub(1, 6) ~= 'token:' then out[#out + 1] = id end end
    return out
end

-- The license history is kept under: license2 first, like the characters.
local function licenseIn(ids)
    local found
    for _, id in ipairs(ids) do
        if id:find('^license2:') then return id end
        if id:find('^license:') then found = id end
    end
    return found
end

function Bans.load()
    Bans.list = {}
    Bans.ready = false
    local rows = MySQL.query.await('SELECT id, name, identifiers, reason, admin, created, expires FROM rsg_admin_bans') or {}
    for _, row in ipairs(rows) do
        row.ids = json.decode(row.identifiers) or {}
        Bans.list[#Bans.list + 1] = row
    end
    Bans.ready = true
    -- The first time: bans from before the history existed.
    if #rows > 0 and (tonumber(MySQL.scalar.await('SELECT COUNT(*) FROM rsg_admin_history')) or 0) == 0 then
        for _, ban in ipairs(rows) do
            local license = licenseIn(ban.ids)
            if license then
                MySQL.insert.await('INSERT INTO rsg_admin_history (license, name, kind, text, admin, created) VALUES (?, ?, ?, ?, ?, ?)',
                    { license, ban.name, 'ban', ban.reason, ban.admin, ban.created })
            end
        end
    end
end

-- Loaded once the tables exist (see server/main.lua).
CreateThread(function()
    while not Admin.dbReady do Wait(100) end
    Bans.load()
end)

local function active(ban) return ban.expires == 0 or ban.expires > os.time() end

local function find(ids, tokens)
    local mine = {}
    for _, id in ipairs(ids) do mine[id] = true end
    for _, token in ipairs(tokens) do mine[token] = true end
    for _, ban in ipairs(Bans.list) do
        if active(ban) then
            local same = 0
            for _, id in ipairs(ban.ids) do
                if mine[id] then
                    if id:sub(1, 6) ~= 'token:' then return ban end
                    same = same + 1
                end
            end
            if same > 0 and same >= Config.BanTokens.Matches then return ban end
        end
    end
end

local function untilText(ban)
    if ban.expires == 0 then return L('ban_permanent') end
    return os.date('!%Y-%m-%d %H:%M UTC', ban.expires)
end

local function insert(name, ids, reason, adminName, hours)
    local now = os.time()
    local expires = hours > 0 and now + hours * 3600 or 0
    local id = MySQL.insert.await('INSERT INTO rsg_admin_bans (name, identifiers, reason, admin, created, expires) VALUES (?, ?, ?, ?, ?, ?)',
        { name, json.encode(ids), reason, adminName, now, expires })
    local ban = { id = id, name = name, ids = ids, reason = reason, admin = adminName, created = now, expires = expires }
    Bans.list[#Bans.list + 1] = ban
    Admin.record(licenseIn(ids), name, 'ban', ('%s (%s)'):format(reason, hours == 0 and 'permanent' or hours .. 'h'), adminName)
    return ban
end

-- Writing the ban takes a moment. When the player left meanwhile, their server ID may already belong to someone else.
local function drop(target, who, text)
    if GetPlayerName(target) and Admin.license(target) == who then DropPlayer(target, text) end
end

-- Bans a connected player and drops them.
function Bans.add(src, target, reason, hours)
    local ids, who = banIds(target), Admin.license(target)
    if not ids then return fail('err_generic') end
    local ban = insert(GetPlayerName(target) or '?', ids, reason, src == 0 and 'console' or (GetPlayerName(src) or '?'), hours)
    drop(target, who, L('banned', reason, untilText(ban)))
    return { ok = true, detail = ('%s, %s'):format(reason, hours == 0 and 'permanent' or hours .. 'h') }
end

-- For other server resources (rsg-anticheat): ban a connected player. Returns true when the ban was written.
exports('BanPlayer', function(target, reason, hours, by)
    target = tonumber(target)
    if not target or not GetPlayerName(target) then return false end
    local ids, name, who = banIds(target), GetPlayerName(target), Admin.license(target)
    if not ids then return false end
    reason, hours = tostring(reason or 'banned'):sub(1, 250), math.max(0, math.tointeger(hours) or 0)
    local ban = insert(name, ids, reason, tostring(by or 'resource'):sub(1, 100), hours)
    Admin.log(0, 'ban', name, reason)
    drop(target, who, L('banned', reason, untilText(ban)))
    return true
end)

AddEventHandler('playerConnecting', function(_, _, deferrals)
    local src = source
    deferrals.defer()
    Wait(0)
    -- Never let someone in before the bans are loaded (at most about 30 seconds).
    for _ = 1, 120 do
        if Bans.ready then break end
        Wait(250)
    end
    local ban = find(identifiersOf(src), tokensOf(src))
    if ban then deferrals.done(L('banned', ban.reason, untilText(ban))) else deferrals.done() end
end)

Admin.reg('bans', 'bans', function(_, search)
    local needle = type(search) == 'string' and search:lower():sub(1, 60) or ''
    local out = {}
    for i = #Bans.list, 1, -1 do
        local ban = Bans.list[i]
        local hay = (ban.name .. ' ' .. ban.reason .. ' ' .. table.concat(shown(ban.ids), ' ')):lower()
        if needle == '' or hay:find(needle, 1, true) then
            out[#out + 1] = { id = ban.id, name = ban.name, reason = ban.reason, admin = ban.admin, created = ban.created, expires = ban.expires,
                active = active(ban), identifiers = shown(ban.ids) }
            if #out >= 200 then break end
        end
    end
    return { ok = true, bans = out }
end)

-- Bans one identifier, and drops whoever has it now.
function Bans.addId(src, identifier, name, reason, hours)
    local ban = insert(name, { identifier }, reason, GetPlayerName(src) or 'console', hours)
    for _, id in ipairs(GetPlayers()) do
        for _, have in ipairs(identifiersOf(tonumber(id))) do
            if have == identifier then DropPlayer(tonumber(id), L('banned', reason, untilText(ban))) break end
        end
    end
end

-- Bans by identifier (for someone who is not online): 'license:abc...' or any other identifier type in Config.BanIdentifiers.
Admin.reg('banId', 'bans', function(src, identifier, reason, hours, name)
    identifier = Admin.text(identifier, 120)
    reason = Admin.text(reason, 200)
    hours = Admin.int(hours, 0, 24 * 365 * 20)
    if not identifier or not reason or not hours or not wanted(identifier) or identifier:find('%s') then return fail('err_identifier') end
    Bans.addId(src, identifier, Admin.text(name, 100) or identifier, reason, hours)
    Admin.log(src, 'banid', identifier, reason)
    return { ok = true }
end)

Admin.reg('unban', 'bans', function(src, id)
    id = Admin.int(id, 1, 2000000000)
    for i, ban in ipairs(Bans.list) do
        if ban.id == id then
            MySQL.update.await('DELETE FROM rsg_admin_bans WHERE id = ?', { id })
            table.remove(Bans.list, i)
            Admin.log(src, 'unban', ban.name, ban.reason)
            Admin.record(licenseIn(ban.ids), ban.name, 'unban', ban.reason, GetPlayerName(src))
            return { ok = true }
        end
    end
    return fail('err_generic')
end)

Admin.reg('logs', 'logs', function(_, search, page)
    local needle = type(search) == 'string' and search:sub(1, 60) or ''
    page = Admin.int(page, 0, 100000) or 0
    local like = '%' .. needle:gsub('[%%_\\]', '\\%0') .. '%'
    local rows = MySQL.query.await(
        'SELECT admin, action, target, details, created FROM rsg_admin_logs WHERE ? = \'\' OR admin LIKE ? OR action LIKE ? OR target LIKE ? OR details LIKE ? ORDER BY id DESC LIMIT 101 OFFSET ?',
        { needle, like, like, like, like, page * 100 }) or {}
    local more = #rows > 100
    if more then rows[101] = nil end
    return { ok = true, logs = rows, more = more }
end)
