-- Your own tools. Each one asks the server for permission first (and for the audit log) before it does anything.
local on = { noclip = false, godmode = false, invisible = false, stamina = false, coords = false }
local noclipSpeed = Config.NoclipStartSpeed
local adminFrozen = false
local spec = nil -- { id, back, ped }

local function fail(err) return { ok = false, err = err } end

local function authorize(name, detail)
    local res = Callback.await('tool', name, detail)
    if type(res) == 'table' and res.ok then return true end
    return false, type(res) == 'table' and res.err or 'err_denied'
end

function Tools.state() return { noclip = on.noclip, godmode = on.godmode, invisible = on.invisible, stamina = on.stamina, coords = on.coords } end

local function helpText(text)
    BeginTextCommandDisplayHelp('STRING')
    AddTextComponentSubstringPlayerName(text)
    EndTextCommandDisplayHelp(0, false, false, -1)
end

-- The vehicle the player drives, or the player.
local function mover()
    local ped = PlayerPedId()
    local veh = GetVehiclePedIsIn(ped, false)
    if veh ~= 0 and GetPedInVehicleSeat(veh, -1) == ped then return veh end
    return ped
end

---------------------------------------------------------------- teleport
-- onFoot: into or out of another world, where the vehicle cannot come along.
local function teleport(x, y, z, onFoot)
    if onFoot and IsPedInAnyVehicle(PlayerPedId(), false) then
        ClearPedTasksImmediately(PlayerPedId())
        Wait(100)
    end
    local ent = onFoot and PlayerPedId() or mover()
    FreezeEntityPosition(ent, true)
    RequestCollisionAtCoord(x, y, z)
    SetEntityCoordsNoOffset(ent, x, y, z, false, false, false)
    local timeout = GetGameTimer() + 3000
    while not HasCollisionLoadedAroundEntity(ent) and GetGameTimer() < timeout do
        RequestCollisionAtCoord(x, y, z)
        Wait(0)
    end
    FreezeEntityPosition(ent, adminFrozen or on.noclip)
end

RegisterNetEvent('rsg-admin:client:teleport', function(x, y, z, onFoot)
    if type(x) == 'number' and type(y) == 'number' and type(z) == 'number' then teleport(x, y, z, onFoot == true) end
end)

RegisterNetEvent('rsg-admin:client:freeze', function(state)
    adminFrozen = state == true
    FreezeEntityPosition(mover(), adminFrozen or on.noclip)
end)

RegisterNetEvent('rsg-admin:client:heal', function()
    TriggerEvent('rsg-core:client:heal', GetEntityMaxHealth(PlayerPedId()))
end)

function Tools.teleport(v)
    if type(v) ~= 'table' then return fail('err_generic') end
    local ok, err = authorize('teleport', tostring(v.mode))
    if not ok then return fail(err) end
    if v.mode == 'waypoint' then
        TriggerEvent('rsg-core:client:tpm')
        return { ok = true }
    end
    local x, y, z = tonumber(v.x), tonumber(v.y), tonumber(v.z)
    if not x or not y or not z or math.abs(x) > 10000 or math.abs(y) > 10000 or math.abs(z) > 3000 then return fail('err_coords') end
    teleport(x + 0.0, y + 0.0, z + 0.0)
    return { ok = true }
end

function Tools.getcoords()
    local ok, err = authorize('coords', 'copy')
    if not ok then return fail(err) end
    local ped = PlayerPedId()
    local c = GetEntityCoords(ped)
    return { ok = true, text = ('vector4(%.2f, %.2f, %.2f, %.2f)'):format(c.x, c.y, c.z, GetEntityHeading(ped)) }
end

---------------------------------------------------------------- toggles
local start, stop = {}, {}

function start.noclip()
    CreateThread(function()
        local ent = mover()
        SetEntityCollision(ent, false, false)
        FreezeEntityPosition(ent, true)
        SetEntityInvincible(ent, true)
        while on.noclip do
            Wait(0)
            local now = mover()
            if now ~= ent then -- got in or out of a vehicle
                SetEntityCollision(ent, true, true)
                FreezeEntityPosition(ent, false)
                SetEntityInvincible(ent, on.godmode and ent == PlayerPedId()) -- the vehicle left behind can be damaged again
                ent = now
                SetEntityCollision(ent, false, false)
                FreezeEntityPosition(ent, true)
                SetEntityInvincible(ent, true)
            end
            for _, c in ipairs({ 14, 15, 24, 25, 37, 140, 141, 142, 143, 257 }) do DisableControlAction(0, c, true) end
            if IsDisabledControlJustPressed(0, 15) then noclipSpeed = math.min(#Config.NoclipSpeeds, noclipSpeed + 1) end
            if IsDisabledControlJustPressed(0, 14) then noclipSpeed = math.max(1, noclipSpeed - 1) end
            local rot = GetGameplayCamRot(2)
            local rz, rx = math.rad(rot.z), math.rad(rot.x)
            local flat = math.abs(math.cos(rx))
            local forward = vector3(-math.sin(rz) * flat, math.cos(rz) * flat, math.sin(rx))
            local right = vector3(math.cos(rz), math.sin(rz), 0.0)
            local move = vector3(0.0, 0.0, 0.0)
            if IsControlPressed(0, 32) then move = move + forward end
            if IsControlPressed(0, 33) then move = move - forward end
            if IsControlPressed(0, 34) then move = move - right end
            if IsControlPressed(0, 35) then move = move + right end
            if IsControlPressed(0, 22) then move = move + vector3(0.0, 0.0, 1.0) end
            if IsControlPressed(0, 36) then move = move - vector3(0.0, 0.0, 1.0) end
            local speed = Config.NoclipSpeeds[noclipSpeed]
            if IsControlPressed(0, 21) then speed = speed * 2.5 end
            SetEntityCoordsNoOffset(ent, GetEntityCoords(ent) + move * speed * GetFrameTime(), true, true, true)
            SetEntityHeading(ent, rot.z)
            helpText(L('noclip_help', math.floor(Config.NoclipSpeeds[noclipSpeed])))
        end
    end)
end
function stop.noclip()
    local ent = mover()
    SetEntityCollision(ent, true, true)
    FreezeEntityPosition(ent, adminFrozen)
    SetEntityInvincible(ent, on.godmode and ent == PlayerPedId())
end

function start.godmode()
    CreateThread(function()
        while on.godmode do
            SetEntityInvincible(PlayerPedId(), true)
            SetPlayerInvincible(PlayerId(), true)
            Wait(500)
        end
    end)
end
function stop.godmode()
    SetPlayerInvincible(PlayerId(), false)
    if not on.noclip then SetEntityInvincible(PlayerPedId(), false) end
end

function start.invisible()
    CreateThread(function()
        while on.invisible do
            if not spec then SetEntityVisible(PlayerPedId(), false, false) end
            Wait(500)
        end
    end)
end
function stop.invisible() SetEntityVisible(PlayerPedId(), true, false) end

function start.stamina()
    CreateThread(function()
        while on.stamina do
            ResetPlayerStamina(PlayerId())
            Wait(200)
        end
    end)
end
function stop.stamina() end

function start.coords()
    CreateThread(function()
        while on.coords do
            local ped = PlayerPedId()
            local c = GetEntityCoords(ped)
            SendNUIMessage({ action = 'coords', x = c.x, y = c.y, z = c.z, h = GetEntityHeading(ped) })
            Wait(100)
        end
        SendNUIMessage({ action = 'coords', hide = true })
    end)
end
function stop.coords() end

local function toggle(name)
    if not on[name] then
        local ok, err = authorize(name, 'on')
        if not ok then return fail(err) end
        on[name] = true
        start[name]()
    else
        on[name] = false
        stop[name]()
    end
    return { ok = true, on = on[name] }
end

for name in pairs(on) do Tools[name] = function() return toggle(name) end end

if Config.NoclipKey ~= '' then
    RegisterCommand('adminnoclip', function()
        local res = Tools.noclip()
        if not res.ok then exports['rsg-core']:Notify(L(res.err or 'err_denied'), 'error') end
    end, false)
    RegisterKeyMapping('adminnoclip', L('noclip'), 'keyboard', Config.NoclipKey)
end

-- /dv: deletes the vehicle you are sitting in (any seat). The server still checks the 'vehicle' permission.
if Config.DeleteVehicleCommand ~= '' then
    RegisterCommand(Config.DeleteVehicleCommand, function()
        local ped = PlayerPedId()
        if GetVehiclePedIsIn(ped, false) == 0 then return exports['rsg-core']:Notify(L('err_no_vehicle'), 'error') end
        local res = Tools.vehicle({ op = 'delete' })
        if not res.ok then exports['rsg-core']:Notify(L(res.err or 'err_denied'), 'error') end
    end, false)
end

-- /tp x y z (also accepts commas or vector3(x, y, z)): teleports you to the coordinates. The server checks the 'teleport' permission and logs the target.
if Config.TeleportCommand ~= '' then
    RegisterCommand(Config.TeleportCommand, function(_, _, raw)
        local nums = {}
        for n in tostring(raw or ''):sub(1, 200):gmatch('%-?%d+%.?%d*') do nums[#nums + 1] = tonumber(n) end
        if #nums ~= 3 then return exports['rsg-core']:Notify(L('err_tp_usage'), 'warn') end
        local res = Tools.teleport({ mode = ('/tp %s %s %s'):format(nums[1], nums[2], nums[3]), x = nums[1], y = nums[2], z = nums[3] })
        if not res.ok then exports['rsg-core']:Notify(L(res.err or 'err_denied'), 'error') end
    end, false)
end

---------------------------------------------------------------- spectate
-- leaving: the resource stops; the server puts us back, because nothing here may wait any more.
function Tools.stopSpectate(leaving)
    if not spec then return end
    local back = spec.back
    spec = nil
    NetworkSetInSpectatorMode(false, PlayerPedId())
    if not leaving then -- first back to our own world and place, so nobody sees us appear next to the player
        Callback.await('spectateStop')
        teleport(back.x, back.y, back.z, true)
    end
    local ped = PlayerPedId()
    SetEntityVisible(ped, not on.invisible, false)
    SetEntityCollision(ped, true, true)
    FreezeEntityPosition(ped, adminFrozen or on.noclip)
    if not on.godmode and not on.noclip then SetEntityInvincible(ped, false) end
end

function Tools.spectate(id, at)
    local ped = PlayerPedId()
    if IsPedInAnyVehicle(ped, false) then ClearPedTasksImmediately(ped) Wait(100) end
    spec = { id = id, back = at.back, ped = 0 }
    SetEntityVisible(ped, false, false)
    SetEntityCollision(ped, false, false)
    FreezeEntityPosition(ped, true)
    SetEntityInvincible(ped, true)
    SetEntityCoordsNoOffset(ped, at.x, at.y, at.z, false, false, false)
    CreateThread(function()
        local polled = GetGameTimer()
        while spec and spec.id == id do
            Wait(0)
            helpText(L('spectate_help', id))
            if IsControlJustPressed(0, Config.SpectateStopControl) then break end
            local player = GetPlayerFromServerId(id)
            local target = player ~= -1 and GetPlayerPed(player) or 0
            if target ~= 0 and DoesEntityExist(target) and spec.ped ~= target then
                NetworkSetInSpectatorMode(true, target)
                spec.ped = target
            end
            -- Keep our own ped next to them so they stay streamed in.
            if GetGameTimer() - polled > 1500 then
                polled = GetGameTimer()
                local res = Callback.await('spectatePos', id)
                if type(res) ~= 'table' or not res.ok then break end
                if #(GetEntityCoords(PlayerPedId()) - vector3(res.x, res.y, res.z)) > 60.0 then
                    SetEntityCoordsNoOffset(PlayerPedId(), res.x, res.y, res.z, false, false, false)
                end
            end
        end
        if spec and spec.id == id then Tools.stopSpectate() end
    end)
    return { ok = true }
end

---------------------------------------------------------------- vehicles
local function currentVehicle()
    local veh = GetVehiclePedIsIn(PlayerPedId(), false)
    return veh ~= 0 and veh or nil
end

local function control(entity)
    SetEntityAsMissionEntity(entity, true, true)
    local timeout = GetGameTimer() + 1000
    while not NetworkHasControlOfEntity(entity) and GetGameTimer() < timeout do
        NetworkRequestControlOfEntity(entity)
        Wait(0)
    end
end

local function occupiedByPlayer(veh)
    for seat = -1, GetVehicleModelNumberOfSeats(GetEntityModel(veh)) - 2 do
        local ped = GetPedInVehicleSeat(veh, seat)
        if ped ~= 0 and IsPedAPlayer(ped) then return true end
    end
    return false
end

function Tools.vehicle(v)
    if type(v) ~= 'table' or type(v.op) ~= 'string' then return fail('err_generic') end
    local op = v.op
    local model = type(v.model) == 'string' and v.model:match('^[%w_]+$') and v.model:sub(1, 40) or nil
    local ok, err = authorize('vehicle', op .. (model and (' ' .. model) or ''))
    if not ok then return fail(err) end

    if op == 'spawn' then
        local hash = model and joaat(model)
        if not hash or not IsModelInCdimage(hash) or not IsModelAVehicle(hash) then return fail('err_model') end
        RequestModel(hash)
        local timeout = GetGameTimer() + 5000
        while not HasModelLoaded(hash) and GetGameTimer() < timeout do Wait(0) end
        if not HasModelLoaded(hash) then return fail('err_model') end
        local ped = PlayerPedId()
        local c = GetOffsetFromEntityInWorldCoords(ped, 0.0, 4.0, 0.0)
        local veh = CreateVehicle(hash, c.x, c.y, c.z, GetEntityHeading(ped), true, false)
        SetVehicleOnGroundProperly(veh)
        SetPedIntoVehicle(ped, veh, -1)
        SetModelAsNoLongerNeeded(hash)
        return { ok = true }
    elseif op == 'deleteNearby' then
        local radius = math.min(200.0, math.max(1.0, (tonumber(v.radius) or 30.0) + 0.0))
        local here, count = GetEntityCoords(PlayerPedId()), 0
        for _, veh in ipairs(GetGamePool('CVehicle')) do
            if #(GetEntityCoords(veh) - here) <= radius and not occupiedByPlayer(veh) then
                control(veh)
                DeleteEntity(veh)
                count = count + 1
            end
        end
        return { ok = true, count = count }
    end

    local veh = currentVehicle()
    if not veh then return fail('err_no_vehicle') end
    if op == 'repair' then
        SetVehicleFixed(veh)
        SetVehicleDeformationFixed(veh)
        SetVehicleEngineHealth(veh, 1000.0)
        SetVehiclePetrolTankHealth(veh, 1000.0)
        SetVehicleUndriveable(veh, false)
        SetVehicleEngineOn(veh, true, true, false)
    elseif op == 'clean' then
        SetVehicleDirtLevel(veh, 0.0)
        WashDecalsFromVehicle(veh, 1.0)
    elseif op == 'flip' then
        SetVehicleOnGroundProperly(veh)
    elseif op == 'tune' then
        SetVehicleModKit(veh, 0)
        for t = 0, 16 do
            local n = GetNumVehicleMods(veh, t)
            if n > 0 then SetVehicleMod(veh, t, n - 1, false) end
        end
        ToggleVehicleMod(veh, 18, true)
        ToggleVehicleMod(veh, 22, true)
        local n = GetNumVehicleMods(veh, 11)
        if n > 0 then SetVehicleMod(veh, 11, n - 1, false) end
    elseif op == 'delete' then
        TaskLeaveVehicle(PlayerPedId(), veh, 16)
        Wait(100)
        control(veh)
        DeleteEntity(veh)
    else
        return fail('err_generic')
    end
    return { ok = true }
end

AddEventHandler('onResourceStop', function(name)
    if name ~= GetCurrentResourceName() then return end
    for k in pairs(on) do
        if on[k] then on[k] = false stop[k]() end
    end
    Tools.stopSpectate(true)
end)
