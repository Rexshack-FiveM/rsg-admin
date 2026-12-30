-- Properties tab: homes, businesses and nightclubs that belong to a player. Each resource lists and releases its own.
local core, fail = exports['rsg-core'], Admin.fail
local SOURCES = { home = 'rsg-housing', business = 'rsg-business', club = 'rsg-nightclubs', plant = 'rsg-weaponplant', company = 'rsg-importexport', carwash = 'rsg-carwash', weedshop = 'rsg-weedshop', helitours = 'rsg-helitours', arcade = 'rsg-arcade' }
local ORDER = { 'home', 'business', 'club', 'plant', 'company', 'carwash', 'weedshop', 'helitours', 'arcade' }

local function ask(kind, name, ...)
    local res, args = SOURCES[kind], table.pack(...)
    if GetResourceState(res) ~= 'started' then return false end
    return pcall(function() return exports[res][name](nil, table.unpack(args, 1, args.n)) end)
end

-- cid: only of this character. The second value names resources that run but are too old for this.
function Admin.properties(cid)
    local list, old = {}, {}
    for _, kind in ipairs(ORDER) do
        local ok, rows = ask(kind, 'GetTaken')
        if ok and type(rows) == 'table' then
            for _, r in ipairs(rows) do
                if not cid or r.owner == cid then
                    list[#list + 1] = { type = kind, key = r.key, label = r.label, owner = r.owner, name = r.name, kind = r.kind, price = r.price, debt = r.debt, safe = r.safe }
                end
            end
        elseif GetResourceState(SOURCES[kind]) == 'started' then old[#old + 1] = SOURCES[kind] end
    end
    table.sort(list, function(a, b)
        if a.type ~= b.type then return a.type < b.type end
        return a.label < b.label
    end)
    return list, old
end

Admin.reg('properties', 'properties', function()
    local list, old = Admin.properties()
    return { ok = true, properties = list, old = old }
end)

-- owner: who had it when the panel showed it, so a new owner never loses it by mistake.
Admin.reg('propertyTake', 'properties', function(src, kind, key, owner)
    if type(kind) ~= 'string' or not SOURCES[kind] or type(owner) ~= 'string' then return fail('err_generic') end
    local found
    for _, p in ipairs((Admin.properties(owner))) do if p.type == kind and p.key == key then found = p end end
    if not found then return fail('err_property') end
    local ok, done = ask(kind, 'TakeBack', key, owner)
    if not ok or not done then return fail('err_property') end
    Admin.log(src, 'property', ('%s (%s)'):format(found.name, owner), found.label)
    for _, p in ipairs(GetPlayers()) do
        if core:GetCitizenId(tonumber(p)) == owner then
            core:Notify(tonumber(p), { description = L('prop_taken_you', found.label), type = 'warn', icon = 'home', priority = true, duration = 12000 })
        end
    end
    return { ok = true }
end)
