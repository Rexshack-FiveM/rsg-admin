fx_version 'cerulean'
game 'gta5'
name 'rsg-admin'
author 'RexShack'
version '1.18.0'
repository 'https://github.com/Rexshack-FiveM/rsg-admin'
description 'RSG admin for FiveM for GTA V Enhanced: full NUI panel to manage players, items, bans, vehicles, resources and the server'
shared_scripts { '@rsg-core/shared/locale.lua', '@rsg-core/shared/callback.lua', 'shared/config.lua' }
client_scripts { 'client/main.lua', 'client/tools.lua' }
server_scripts { '@oxmysql/lib/MySQL.lua', 'server/main.lua', 'server/visit.lua', 'server/history.lua', 'server/bans.lua', 'server/reports.lua', 'server/deaths.lua', 'server/properties.lua', 'server/offline.lua', 'server/items.lua', 'server/world.lua', 'server/locations.lua', 'server/economy.lua', 'server/anticheat.lua' }
ui_page 'html/index.html'
files { 'html/*', 'locales/*.json' }
dependencies { 'rsg-core', 'oxmysql' }
