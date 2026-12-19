-- Item definitions are managed through rsg-inventory (rsg_items table): the panel only calls its exports.
local fail = Admin.fail

local function plain(v)
    local t = type(v)
    if t == 'vector3' then return { x = v.x, y = v.y, z = v.z } end
    if t ~= 'table' then return v end
    local out = {}
    for k, x in pairs(v) do out[k] = plain(x) end
    return out
end

local BASE = { label = true, weight = true, stack = true, description = true, image = true, degrade = true }

Admin.reg('items', 'items', function()
    if not Admin.inventoryRunning() then return fail('err_noinv') end
    local ok, items = pcall(function() return exports['rsg-inventory']:Items() end)
    if not ok or type(items) ~= 'table' then return fail('err_noinv') end
    local out = {}
    for name, def in pairs(items) do
        local rest = {}
        for k, v in pairs(def) do
            if not BASE[k] then rest[k] = plain(v) end
        end
        out[#out + 1] = {
            name = name, label = def.label, weight = def.weight, stack = def.stack, description = def.description, image = def.image,
            degrade = def.degrade, advanced = next(rest) and json.encode(rest, { indent = true, sort_keys = true }) or '',
        }
    end
    table.sort(out, function(a, b) return a.name < b.name end)
    return { ok = true, items = out }
end)

-- data: { label, weight, stack, description?, image?, degrade?, advanced? (JSON text for use, weapon, container, ...) }
Admin.reg('itemSave', 'items', function(src, name, data, isNew)
    if not Admin.inventoryRunning() then return fail('err_noinv') end
    if type(name) ~= 'string' or type(data) ~= 'table' then return fail('err_generic') end
    local def = { label = data.label, weight = data.weight, stack = data.stack }
    if type(data.description) == 'string' and data.description ~= '' then def.description = data.description end
    if type(data.image) == 'string' and data.image ~= '' then def.image = data.image end
    if type(data.degrade) == 'number' and data.degrade > 0 then def.degrade = data.degrade end
    if type(data.advanced) == 'string' and data.advanced:find('%S') then
        local ok, extra = pcall(json.decode, data.advanced)
        if not ok or type(extra) ~= 'table' then return fail('err_json') end
        for k, v in pairs(extra) do
            if not BASE[k] then def[k] = v end
        end
    end
    if isNew and exports['rsg-inventory']:Items(name) then return fail('err_exists') end
    local saved, reason = exports['rsg-inventory']:AddItemDefinition(name, def)
    if not saved then return { ok = false, err = 'err_item_invalid', reason = reason } end
    Admin.log(src, isNew and 'itemnew' or 'itemedit', name, def.label)
    return { ok = true }
end)

-- Saved inventories and characters that still hold the item (the items would show as unknown after a delete).
local function holders(name)
    local like = '%"name":"' .. name:gsub('[%%_\\]', '\\%0') .. '"%'
    local a = MySQL.scalar.await('SELECT COUNT(*) FROM rsg_stashes WHERE items LIKE ?', { like }) or 0
    local b = MySQL.scalar.await('SELECT COUNT(*) FROM rsg_characters WHERE data LIKE ?', { like }) or 0
    return a + b
end

Admin.reg('itemDelete', 'items', function(src, name, force)
    if not Admin.inventoryRunning() then return fail('err_noinv') end
    if type(name) ~= 'string' then return fail('err_generic') end
    if force ~= true then
        local n = holders(name)
        if n > 0 then return { ok = false, err = 'err_item_in_use', count = n } end
    end
    local ok, reason = exports['rsg-inventory']:RemoveItemDefinition(name)
    if not ok then return { ok = false, err = 'err_item_invalid', reason = reason } end
    Admin.log(src, 'itemdelete', name, '')
    return { ok = true }
end)
