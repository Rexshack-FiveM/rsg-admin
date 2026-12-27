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

local BASE = { category = true, label = true, weight = true, stack = true, description = true, image = true, degrade = true }

-- Items without a category are sorted by what they do.
local function guess(def)
    if def.weapon then return 'weapon' end
    if def.component then return 'attachment' end
    if def.container then return 'container' end
    local use = def.use
    if use then
        if use.thirst and not use.hunger then return 'drink' end
        if use.hunger then return 'food' end
        if use.health then return 'medical' end
    end
    return 'misc'
end

Admin.reg('items', 'items', function()
    if not Admin.inventoryRunning() then return fail('err_noinv') end
    local ok, items = pcall(function() return exports['rsg-inventory']:Items() end)
    if not ok or type(items) ~= 'table' then return fail('err_noinv') end
    local out, ammo, seen = {}, {}, {}
    for _, def in pairs(items) do
        if def.weapon and def.weapon.ammo then ammo[def.weapon.ammo] = true end
    end
    for name, def in pairs(items) do
        local rest = {}
        for k, v in pairs(def) do
            if not BASE[k] then rest[k] = plain(v) end
        end
        out[#out + 1] = {
            name = name, label = def.label, category = def.category or '', auto = ammo[name] and 'ammo' or guess(def), weight = def.weight, stack = def.stack, description = def.description, image = def.image,
            degrade = def.degrade, advanced = next(rest) and json.encode(rest, { indent = true, sort_keys = true }) or '',
        }
    end
    table.sort(out, function(a, b) return a.name < b.name end)
    local categories = {}
    for _, c in ipairs(Config.ItemCategories) do categories[#categories + 1] = c seen[c] = true end
    for _, it in ipairs(out) do
        local c = it.category ~= '' and it.category or it.auto
        if not seen[c] then categories[#categories + 1] = c seen[c] = true end
    end
    return { ok = true, items = out, categories = categories }
end)

-- data: { label, weight, stack, description?, image?, degrade?, advanced? (JSON text for use, weapon, container, ...) }
Admin.reg('itemSave', 'items', function(src, name, data, isNew)
    if not Admin.inventoryRunning() then return fail('err_noinv') end
    if type(name) ~= 'string' or type(data) ~= 'table' then return fail('err_generic') end
    local def = { label = data.label, weight = data.weight, stack = data.stack }
    if type(data.category) == 'string' and data.category:match('^[%w_%-]+$') and #data.category <= 40 then def.category = data.category:lower() end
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

-- Item files (rsg-inventory 2.23.0 or newer): the panel passes a file name or pasted text on, rsg-inventory checks all of it.
local PASTE_MAX = 120000 -- bytes. FiveM drops a player who sends much more at once; larger files are read from the server's folder.

local function itemFiles(name, ...)
    if not Admin.inventoryRunning() then return fail('err_noinv') end
    local args = table.pack(...)
    local ok, r = pcall(function() return exports['rsg-inventory'][name](nil, table.unpack(args, 1, args.n)) end)
    if not ok or type(r) ~= 'table' then return fail('err_inv_old') end
    return r
end

Admin.reg('itemsExport', 'items', function(src, name)
    local r = itemFiles('ExportItems', type(name) == 'string' and name or nil)
    if not r.ok then return { ok = false, err = r.err or 'err_export', reason = r.reason } end
    Admin.log(src, 'itemexport', r.file, ('%d items'):format(r.count))
    return { ok = true, file = r.file, count = r.count, text = r.text }
end)

-- from: { file = name } or { text = contents }. mode: 'preview', 'new' or 'all'.
Admin.reg('itemsImport', 'items', function(src, from, mode)
    if type(from) ~= 'table' then return fail('err_generic') end
    local file, text = from.file, from.text
    if type(file) ~= 'string' or file == '' then file = nil end
    if file then text = nil elseif type(text) ~= 'string' or not text:find('%S') then return fail('err_import_empty') end
    if text and #text > PASTE_MAX then return fail('err_import_big') end
    local r = itemFiles('ImportItems', { file = file, text = text }, mode)
    if not r.ok then return { ok = false, err = r.err or 'err_import', reason = r.reason } end
    local updated = mode == 'all' and #r.changed or 0
    if r.backup then Admin.log(src, 'itemimport', file or 'pasted text', ('%d added, %d updated, backup %s'):format(#r.added, updated, r.backup)) end
    return { ok = true, added = r.added, changed = r.changed, same = r.same, bad = r.bad, format = r.format, noweight = r.noweight, nouse = r.nouse, updated = updated, backup = r.backup }
end)
