-- Teleport presets added from the panel (Tools > Teleport). They are stored in SQL and shared by all staff; the fixed ones are in Config.Locations.
local saved = {} -- { { id, label, x, y, z } }

local function finite(n) return type(n) == 'number' and n == n and n > -1e9 and n < 1e9 end

-- Fixed presets first, then the saved ones (only these carry an id and can be removed).
function Admin.locationList()
    local out = {}
    for i, loc in ipairs(Config.Locations) do out[i] = { label = loc.label, x = loc.coords.x, y = loc.coords.y, z = loc.coords.z } end
    for _, l in ipairs(saved) do out[#out + 1] = { id = l.id, label = l.label, x = l.x, y = l.y, z = l.z } end
    return out
end

MySQL.ready(function()
    MySQL.query.await('CREATE TABLE IF NOT EXISTS rsg_admin_locations (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, label VARCHAR(60) NOT NULL, x DOUBLE NOT NULL, y DOUBLE NOT NULL, z DOUBLE NOT NULL, admin VARCHAR(100) NOT NULL, created INT UNSIGNED NOT NULL)')
    for _, r in ipairs(MySQL.query.await('SELECT id, label, x, y, z FROM rsg_admin_locations ORDER BY id') or {}) do
        saved[#saved + 1] = { id = r.id, label = r.label, x = r.x + 0.0, y = r.y + 0.0, z = r.z + 0.0 }
    end
end)

-- label, x, y, z: with no coordinates the server uses the admin's own position (it never trusts the client for it).
Admin.reg('locationAdd', 'locations', function(src, label, x, y, z)
    if type(label) ~= 'string' then return Admin.fail('err_loc_label') end
    label = label:gsub('%c', ' '):match('^%s*(.-)%s*$'):sub(1, 60)
    if label == '' then return Admin.fail('err_loc_label') end
    if #saved >= Config.MaxLocations then return Admin.fail('err_loc_limit') end
    if x == nil and y == nil and z == nil then
        local ped = GetPlayerPed(src)
        if not ped or ped == 0 then return Admin.fail('err_generic') end
        local c = GetEntityCoords(ped)
        x, y, z = c.x, c.y, c.z
    end
    if not (finite(x) and finite(y) and finite(z)) or math.abs(x) > 10000 or math.abs(y) > 10000 or math.abs(z) > 3000 then return Admin.fail('err_coords') end
    x, y, z = math.floor(x * 100 + 0.5) / 100, math.floor(y * 100 + 0.5) / 100, math.floor(z * 100 + 0.5) / 100
    local id = MySQL.insert.await('INSERT INTO rsg_admin_locations (label, x, y, z, admin, created) VALUES (?, ?, ?, ?, ?, ?)',
        { label, x, y, z, GetPlayerName(src) or '?', os.time() })
    if not id then return Admin.fail('err_generic') end
    saved[#saved + 1] = { id = id, label = label, x = x, y = y, z = z }
    Admin.log(src, 'location:add', label, ('%.2f, %.2f, %.2f'):format(x, y, z))
    return { ok = true, locations = Admin.locationList() }
end)

Admin.reg('locationDelete', 'locations', function(src, id)
    id = Admin.int(id, 1, 2147483647)
    for i, l in ipairs(saved) do
        if l.id == id then
            MySQL.query.await('DELETE FROM rsg_admin_locations WHERE id = ?', { id })
            table.remove(saved, i)
            Admin.log(src, 'location:delete', l.label, ('%.2f, %.2f, %.2f'):format(l.x, l.y, l.z))
            return { ok = true, locations = Admin.locationList() }
        end
    end
    return Admin.fail('err_generic')
end)
