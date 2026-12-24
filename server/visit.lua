-- Moving players between worlds. Homes, clubs, labs and heists put players in a routing bucket of their own; staff who go there join that
-- bucket, and whoever is moved out goes back to the normal world. The resource that owns the place notices by itself that a player has left.
local core = exports['rsg-core']
local visiting = {}   -- [src] = { bucket, at, back }: in a world where only staff put them; back is outside
local spectating = {} -- [src] = { back, seen }
Visit = {}

local function coordsOf(id)
    local ped = GetPlayerPed(id)
    if ped and ped ~= 0 then return GetEntityCoords(ped) end
end

-- Where a player is in the normal world: for somebody in an interior the door they went in by (rsg-core keeps it), or nil.
function Visit.outside(id)
    if spectating[id] then return spectating[id].back end
    if GetPlayerRoutingBucket(id) == 0 then return coordsOf(id) end
    if visiting[id] then return visiting[id].back end
    local d = core:GetPlayerData(id)
    local p = d and d.position
    return p and p.x and vector3(p.x + 0.0, p.y + 0.0, p.z + 0.0) or nil
end

-- Moves a player to c in the given world. Returns false when it cannot be done.
function Visit.place(id, c, bucket)
    local from, back = GetPlayerRoutingBucket(id), Visit.outside(id)
    if from ~= bucket then
        if not back then return false end
        if from == 0 then core:Save(id) end -- after a disconnect they come back here, not inside
        visiting[id] = bucket ~= 0 and { bucket = bucket, at = c, back = back } or nil
        SetPlayerRoutingBucket(id, bucket)
    end
    Admin.grace(id)
    TriggerClientEvent('rsg-admin:client:teleport', id, c.x, c.y, c.z, from ~= bucket)
    return true
end

-- Back to the normal world without moving anybody: the client teleports by itself.
function Visit.home(src)
    if GetPlayerRoutingBucket(src) == 0 or not core:GetCitizenId(src) then return end
    visiting[src] = nil
    SetPlayerRoutingBucket(src, 0)
end

function Visit.spectate(src, id)
    local back, bucket = Visit.outside(src), GetPlayerRoutingBucket(id)
    if not back then return nil end
    if GetPlayerRoutingBucket(src) == 0 and not spectating[src] then core:Save(src) end
    visiting[src] = nil
    spectating[src] = { back = back, seen = os.time() }
    if GetPlayerRoutingBucket(src) ~= bucket then SetPlayerRoutingBucket(src, bucket) end
    return back
end

-- Called while spectating: follows the player in and out of interiors.
function Visit.follow(src, id)
    local s = spectating[src]
    if not s then return false end
    s.seen = os.time()
    local bucket = GetPlayerRoutingBucket(id)
    if GetPlayerRoutingBucket(src) ~= bucket then SetPlayerRoutingBucket(src, bucket) end
    return true
end

function Visit.stop(src)
    if not spectating[src] then return end
    spectating[src] = nil
    if GetPlayerRoutingBucket(src) ~= 0 then SetPlayerRoutingBucket(src, 0) end
end
Admin.reg('spectateStop', 'spectate', function(src) Visit.stop(src) return { ok = true } end)

local function reset(src)
    if visiting[src] and GetPlayerRoutingBucket(src) == visiting[src].bucket then SetPlayerRoutingBucket(src, 0) end
    visiting[src] = nil
    Visit.stop(src)
end
AddEventHandler('rsg-core:server:respawned', reset) -- rsg-core moves them to the hospital
AddEventHandler('rsg-core:server:playerUnloaded', reset)
AddEventHandler('playerDropped', function() visiting[source], spectating[source] = nil, nil end)

CreateThread(function()
    while true do
        Wait(3000)
        for src, v in pairs(visiting) do
            local pos = coordsOf(src)
            if GetPlayerRoutingBucket(src) ~= v.bucket then visiting[src] = nil
            elseif pos and #(pos - v.at) > 200.0 then reset(src) end -- flew or teleported out
        end
        for src, s in pairs(spectating) do if os.time() - s.seen > 20 then Visit.stop(src) end end -- their game stopped asking
    end
end)

AddEventHandler('onResourceStop', function(name)
    if name ~= GetCurrentResourceName() then return end
    for src, v in pairs(visiting) do
        SetPlayerRoutingBucket(src, 0)
        SetEntityCoords(GetPlayerPed(src), v.back.x, v.back.y, v.back.z, false, false, false, false)
    end
    for src, s in pairs(spectating) do
        SetPlayerRoutingBucket(src, 0)
        SetEntityCoords(GetPlayerPed(src), s.back.x, s.back.y, s.back.z, false, false, false, false)
    end
end)
