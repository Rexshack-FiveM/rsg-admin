const root = document.getElementById('app')
const S = { labels: {}, d: null, tab: 'dashboard', tools: {}, players: [], sel: null, detail: null, search: '', items: null, itemSearch: '', itemCategory: '', itemCategories: [],
  bans: [], banSearch: '', logs: [], logSearch: '', logPage: 0, logMore: false, deathSearch: '', deathPage: 0, deathPlayers: false, resources: [], resSearch: '', history: null, reports: [], repClosed: false, repSel: null, repText: '', charSearch: '', charSel: null, propType: '', timer: null, modal: null, itemNames: null }
let content = null
let renderToken = 0

const t = (key, ...args) => {
  let text = S.labels[key] ?? key
  for (const a of args) text = text.replace('%s', a)
  return text
}
const can = key => !!S.d?.can?.[key]
const errText = res => t(res?.err || 'err_generic') + (res?.reason ? ` (${res.reason})` : '')

function h(tag, props, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') el.className = v
    else if (k === 'text') el.textContent = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k.includes('-')) el.setAttribute(k, v)
    else el[k] = v
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid)
  return el
}

async function post(name, data = {}) {
  try {
    const res = await fetch(`https://${GetParentResourceName()}/${name}`, { method: 'POST', body: JSON.stringify(data) })
    return (await res.json()) || {}
  } catch {
    return { ok: false, err: 'err_generic' }
  }
}
const call = (name, ...args) => post('call', { name, args, n: args.length })
const tool = (name, value) => post('tool', { name, value })

function toast(text, ok = true) {
  const el = h('div', { class: ok ? 'toast' : 'toast bad', text })
  document.getElementById('toasts').append(el)
  setTimeout(() => el.remove(), 3200)
}
function copyText(text) {
  const ta = h('textarea', { value: text })
  document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove()
}
const report = res => { toast(res.ok ? t('done') : errText(res), !!res.ok); return res }

const fmtTime = u => new Date(u * 1000).toLocaleString()
function fmtUptime(s) {
  const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return `${d ? d + 'd ' : ''}${hh}h ${m}m`
}
const money = n => `$${Number(n || 0).toLocaleString()}`

/* ------------------------------------------------------------------ modal */
// custom: a ready-made form instead of fields. wide: a large window that a click outside does not close. Without onSubmit there is only a close button.
function modal({ title, text, fields = [], custom, wide, submit, danger, onSubmit }) {
  const inputs = {}
  const err = h('div', { class: 'err' })
  const body = h('div', { class: 'modal-body' }, text && h('div', { text }), custom)
  for (const f of fields) {
    let input
    if (f.type === 'select') {
      input = h('select', {}, f.options.map(o => h('option', { value: o.value, text: o.label })))
      input.value = f.value ?? f.options[0]?.value ?? ''
      if (f.onChange) input.addEventListener('change', () => f.onChange(input.value, inputs))
    } else if (f.type === 'textarea') {
      input = h('textarea', { rows: f.rows || 4, maxLength: f.max || 20000, value: f.value ?? '', placeholder: f.placeholder || '' })
    } else {
      input = h('input', { type: f.type === 'number' ? 'number' : 'text', value: f.value ?? '', placeholder: f.placeholder || '', readOnly: !!f.readonly, maxLength: f.max || 200 })
      if (f.list) {
        const id = Array.isArray(f.list) ? 'dl_' + f.key : f.list
        input.setAttribute('list', id)
        if (Array.isArray(f.list)) body.append(h('datalist', { id }, f.list.map(v => h('option', { value: v, label: f.listLabel ? f.listLabel(v) : v }))))
      }
      if (f.min !== undefined) input.min = f.min
    }
    inputs[f.key] = input
    body.append(h('label', { text: f.label }), input)
    if (f.hint) body.append(h('div', { class: 'hint', text: f.hint }))
  }
  if (fields.some(f => f.list === 'itemlist') && S.itemNames) {
    body.append(h('datalist', { id: 'itemlist' }, S.itemNames.map(n => h('option', { value: n }))))
  }
  body.addEventListener('input', () => { err.textContent = '' })
  const close = () => { overlay.remove(); S.modal = null }
  const ok = onSubmit && h('button', { class: `btn ${danger ? 'red' : 'primary'}`, text: submit || t('confirm'), onclick: async () => {
    const values = {}
    for (const f of fields) values[f.key] = f.type === 'number' ? Number(inputs[f.key].value) : inputs[f.key].value
    ok.disabled = true
    const res = await onSubmit(values)
    ok.disabled = false
    if (res && res.ok === false) err.textContent = errText(res)
    else close()
  } })
  const overlay = h('div', { class: 'overlay', onmousedown: e => { if (e.target === overlay && !wide) close() } },
    h('div', { class: wide ? 'modal wide' : 'modal' }, h('div', { class: 'modal-head', text: title }), body, err,
      h('div', { class: 'modal-foot' }, h('button', { class: 'btn', text: t(onSubmit ? 'cancel' : 'close'), onclick: close }), ok)))
  S.modal = { close, ok }
  document.getElementById('modal-root').append(overlay)
  const first = body.querySelector('input:not([readonly]), textarea, select')
  if (first) first.focus()
  return { inputs }
}
const confirmBox = (title, text, onYes, danger = true) => modal({ title, text, danger, onSubmit: onYes })

/* ------------------------------------------------------------------ shell */
const TABS = [
  ['dashboard', () => true], ['players', () => can('players')], ['reports', () => can('reports')], ['characters', () => can('offline')], ['properties', () => can('properties')], ['tools', () => true],
  ['items', () => can('items') && S.d.inventory], ['bans', () => can('bans')], ['deaths', () => can('deaths')], ['logs', () => can('logs')], ['server', () => can('serverinfo') || can('resources') || can('announce')],
  ['economy', () => can('economy')], ['anticheat', () => can('anticheat')],
]
// Stroke icons (24x24). Built with createElementNS so no HTML is ever parsed.
const PATHS = {
  dashboard: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  players: ['M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2', 'M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M21 21v-2a4 4 0 0 0-3-3.9', 'M16 3.1a4 4 0 0 1 0 7.8'],
  reports: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M12 7v4', 'M12 14h.01'],
  characters: ['M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M6 16a3 3 0 0 1 6 0', 'M15 9h3', 'M15 13h3'],
  properties: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  tools: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z'],
  items: ['M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z', 'M3.3 7 12 12l8.7-5', 'M12 22V12'],
  bans: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M4.9 4.9l14.2 14.2'],
  deaths: ['M5 15v-4a7 7 0 0 1 14 0v4l-3 2v3H8v-3z', 'M9 12h.01', 'M15 12h.01', 'M12 17v3'],
  logs: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h8'],
  server: ['M4 3h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M4 14h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z', 'M7 6.5h.01', 'M7 17.5h.01'],
  economy: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M15 9.5a3 2 0 0 0-3-1.5c-1.7 0-3 .8-3 2s1.3 1.6 3 2 3 .8 3 2-1.3 2-3 2a3 2 0 0 1-3-1.5', 'M12 6v2', 'M12 16v2'],
  anticheat: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M9 12l2 2 4-4'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  box: ['M12 2l9 5v10l-9 5-9-5V7z'],
  item_weapon: ['M3 8h17v4h-7l-1 3H9l-2 5H3l3-8H3z'],
  item_ammo: ['M7 21V10c0-4 1-6 2-7 1 1 2 3 2 7v11z', 'M15 21V10c0-4 1-6 2-7 1 1 2 3 2 7v11z', 'M7 17h4', 'M15 17h4'],
  item_attachment: ['M8 12a4 4 0 0 1 4-4h5a4 4 0 0 1 0 8h-2', 'M16 12a4 4 0 0 1-4 4H7a4 4 0 0 1 0-8h2'],
  item_food: ['M7 3v8a2 2 0 0 0 2 2v8', 'M11 3v8a2 2 0 0 1-2 2', 'M9 3v6', 'M17 3c-2 2-3 5-3 9h3v9'],
  item_drink: ['M7 3h10l-2 18H9z', 'M8 9h8'],
  item_medical: ['M9 4h6v5h5v6h-5v5H9v-5H4V9h5z'],
  item_container: ['M5 9h14v12H5z', 'M9 9V6a3 3 0 0 1 6 0v3', 'M9 13h6'],
  item_tool: ['M14 6a4 4 0 0 1 5-1l-3 3 1 2 2 1 3-3a4 4 0 0 1-6 5l-8 8-3-3 8-8a4 4 0 0 1 1-4z'],
  item_material: ['M12 3l9 5-9 5-9-5z', 'M3 13l9 5 9-5'],
  item_clothing: ['M8 3l-6 4 3 4 2-1v11h10V10l2 1 3-4-6-4c-1 3-7 3-8 0z'],
  item_valuable: ['M6 3h12l3 6-9 12L3 9z', 'M3 9h18'],
  item_misc: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M4 7.5l8 4.5 8-4.5', 'M12 12v9'],
  user: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
}
function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'ico' })) svg.setAttribute(k, v)
  for (const d of PATHS[name] || []) {
    const p = document.createElementNS(ns, 'path')
    p.setAttribute('d', d)
    svg.append(p)
  }
  return svg
}

function render() {
  const token = ++renderToken
  const tabs = TABS.filter(([, show]) => show())
  if (!tabs.some(([k]) => k === S.tab)) S.tab = 'dashboard'
  content = h('div', { class: 'content' })
  root.replaceChildren(
    h('nav', { class: 'side' },
      h('div', { class: 'brand' }, h('div', { class: 'logo' }, icon('shield', 18)), h('div', {}, h('div', { class: 'name', text: 'RSG Admin' }), h('div', { class: 'sub', text: 'Control panel' }))),
      h('div', { class: 'navs' }, tabs.map(([k]) => h('button', { class: k === S.tab ? 'nav on' : 'nav', onclick: () => { S.tab = k; render() } }, icon(k), h('span', { text: t('tab_' + k) }), k === 'reports' && h('span', { id: 'waiting', class: 'count', title: t('rep_waiting'), text: S.d.reports || '', hidden: !S.d.reports })))),
      h('div', { class: 'me' }, h('div', { class: 'avatar', text: (S.d.self.name || '?').slice(0, 1).toUpperCase() }),
        h('div', { class: 'who' }, h('b', { text: S.d.self.name }), h('span', { class: `badge ${S.d.level >= 2 ? 'admin' : 'mod'}`, text: t(S.d.level >= 2 ? 'level_admin' : 'level_mod') })))),
    h('div', { class: 'main' },
      h('div', { class: 'top' }, h('h2', {}, icon(S.tab, 20), h('span', { text: t('tab_' + S.tab) })), h('button', { class: 'btn icon-btn', title: 'Esc', onclick: () => post('close') }, icon('close', 16))),
      content))
  const views = { dashboard: viewDashboard, players: viewPlayers, reports: viewReports, characters: viewCharacters, properties: viewProperties, tools: viewTools, items: viewItems, bans: viewBans, deaths: viewDeaths, logs: viewLogs, server: viewServer, economy: viewEconomy, anticheat: viewAnticheat }
  views[S.tab](content, token)
}

function startTimer() {
  clearInterval(S.timer)
  S.timer = setInterval(() => {
    if (root.hidden || S.modal) return
    if (S.tab === 'players') refreshPlayers()
  }, S.d.refresh || 5000)
}

/* ------------------------------------------------------------------ dashboard */
async function viewDashboard(box, token) {
  box.append(h('div', { class: 'empty', text: t('loading') }))
  const [info, logs] = await Promise.all([can('serverinfo') ? call('serverinfo') : null, can('logs') ? call('logs', '', 0) : null])
  if (token !== renderToken) return
  box.replaceChildren()
  if (info?.ok) {
    box.append(h('div', { class: 'grid c4' },
      stat(t('online'), `${info.players} / ${info.max}`, 'players'), stat(t('srv_uptime'), fmtUptime(info.uptime), 'clock'),
      stat(t('resources_started'), `${info.started} / ${info.resources}`, 'server'), stat(t('staff_level'), t(S.d.level >= 2 ? 'level_admin' : 'level_mod'), 'shield')))
  }
  box.append(h('div', { class: 'card mt' }, h('h3', { text: t('quick_tools') }),
    h('div', { class: 'actions' }, toggleButtons(['noclip', 'invisible', 'godmode', 'coords']))))
  if (logs?.ok) {
    box.append(h('div', { class: 'card' }, h('h3', { text: t('recent_activity') }),
      logs.logs.length ? h('table', {}, logs.logs.slice(0, 8).map(l => h('tr', {},
        h('td', { class: 'nowrap dim', text: fmtTime(l.created) }), h('td', { text: l.admin }), h('td', { text: l.action }), h('td', { text: l.target }), h('td', { class: 'dim', text: l.details }))))
        : h('div', { class: 'empty', text: t('empty') })))
  }
}
const stat = (k, v, ic) => h('div', { class: 'stat' }, h('div', { class: 'si' }, icon(ic || 'box', 20)), h('div', {}, h('div', { class: 'k', text: k }), h('div', { class: 'v', text: v })))

/* ------------------------------------------------------------------ players */
async function refreshPlayers() {
  const res = await call('players')
  if (!res.ok || S.tab !== 'players') return
  S.players = res.players
  renderPlayerList()
  if (S.sel) loadDetail(S.sel, true)
}

let listBox = null, detailBox = null
function viewPlayers(box) {
  const search = h('input', { placeholder: t('search'), value: S.search, oninput: e => { S.search = e.target.value; renderPlayerList() } })
  listBox = h('div', { class: 'list' })
  detailBox = h('div', { class: 'right' })
  box.style.padding = '18px 20px'
  box.append(h('div', { class: 'split' }, h('div', { class: 'left' }, search, listBox), detailBox))
  renderPlayerList()
  renderDetail()
  refreshPlayers()
  startTimer()
}

function renderPlayerList() {
  if (!listBox) return
  const q = S.search.toLowerCase()
  const rows = S.players.filter(p => !q || `${p.id} ${p.name} ${p.char || ''} ${p.citizenid || ''} ${p.job || ''}`.toLowerCase().includes(q))
  listBox.replaceChildren(...rows.map(p => h('div', { class: p.id === S.sel ? 'item on' : 'item', onclick: () => { selectPlayer(p.id); renderPlayerList(); renderDetail(); loadDetail(p.id) } },
    h('div', { class: 't' }, h('span', { class: 'pname' }, h('span', { class: 'avatar sm', text: (p.name || '?').slice(0, 1).toUpperCase() }), h('span', { text: p.name }), h('span', { class: 'pid', text: p.id })), p.staff ? h('span', { class: `badge ${p.staff >= 2 ? 'admin' : 'mod'}`, text: t(p.staff >= 2 ? 'level_admin' : 'level_mod') }) : null),
    h('div', { class: 's', text: p.char ? `${p.char.trim()} · ${p.job || ''}` : t('no_character') }))))
  if (!rows.length) listBox.append(h('div', { class: 'empty', text: t('empty') }))
}

function selectPlayer(id) {
  S.sel = id; S.detail = null; S.history = null
  if (can('history')) loadHistory(id)
}
function openPlayer(id) {
  selectPlayer(id)
  S.search = ''; S.tab = 'players'
  render()
  loadDetail(id)
}
async function loadHistory(id) {
  const r = await call('history', id)
  if (S.sel !== id || S.tab !== 'players') return
  S.history = r.ok ? r : null
  if (S.detail) renderDetail()
}

async function loadDetail(id, quiet) {
  const res = await call('player', id)
  if (S.sel !== id || S.tab !== 'players') return
  if (!res.ok) {
    if (!quiet) toast(errText(res), false)
    S.sel = null; S.detail = null
  } else S.detail = res.player
  renderDetail()
}

const meter = v => h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(0, Math.min(100, v))}%` }))

function renderDetail() {
  if (!detailBox) return
  const p = S.detail
  if (!p) return detailBox.replaceChildren(h('div', { class: 'empty', text: t('select_player') }))
  const c = p.coords
  const info = [
    [t('id'), p.id], [t('name'), p.name], [t('ping'), `${p.ping} ms`], [t('character'), p.char?.trim() || t('no_character')], [t('citizen_id'), p.citizenid || '-'],
    [t('job'), p.job ? `${p.job} (${p.grade})` : '-'],
    [t('cash'), p.money ? money(p.money.cash) : '-'], [t('bank'), p.money ? money(p.money.bank) : '-'], [t('dirty'), p.money ? money(p.money.dirty || 0) : '-'],
    [t('health'), p.dead ? t('dead') : (p.health ?? '-')], [t('coords'), c ? `${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${c.z.toFixed(1)}` : '-'], [t('bucket'), p.bucket],
  ]
  const needs = p.hunger !== undefined ? h('div', { class: 'grid c2 mt' },
    h('div', {}, h('span', { class: 'dim', text: t('hunger') }), meter(p.hunger)), h('div', {}, h('span', { class: 'dim', text: t('thirst') }), meter(p.thirst))) : null
  const self = p.id === S.d.self.id
  const btn = (key, label, fn, cls = '') => can(key) ? h('button', { class: `btn ${cls}`, text: label, onclick: fn }) : null
  const doAct = async (action, data) => { const r = report(await call('act', action, p.id, data || {})); loadDetail(p.id, true); return r }
  const group = (title, ...buttons) => buttons.filter(Boolean).length ? h('div', { class: 'card' }, h('h3', { text: title }), h('div', { class: 'actions' }, buttons)) : null
  detailBox.replaceChildren(...[
    h('div', { class: 'card' }, h('h3', { text: `[${p.id}] ${p.name}` }), h('div', { class: 'kv' }, info.flatMap(([k, v]) => [h('div', { class: 'k', text: k }), h('div', { class: 'v', text: String(v) })])), needs),
    group(t('grp_teleport'),
      !self && btn('goto', t('act_goto'), () => doAct('goto')), !self && btn('bring', t('act_bring'), () => doAct('bring')),
      p.returnable && btn('return', t('act_return'), () => doAct('return')),
      !self && btn('spectate', t('act_spectate'), async () => { const r = await post('spectate', { id: p.id }); if (!r.ok) toast(errText(r), false) })),
    group(t('grp_health'),
      btn('heal', t('act_heal'), () => doAct('heal')), p.citizenid && btn('revive', t('act_revive'), () => doAct('revive')),
      btn('freeze', t(p.frozen ? 'act_unfreeze' : 'act_freeze'), () => doAct('freeze')),
      btn('kill', t('act_kill'), () => confirmBox(t('act_kill'), t('confirm_kill', p.name), () => doAct('kill')), 'red')),
    group(t('grp_punish'),
      btn('message', t('act_message'), () => textModal(p, 'message')), btn('warn', t('act_warn'), () => textModal(p, 'warn')),
      btn('kick', t('act_kick'), () => modal({ title: `${t('act_kick')}: ${p.name}`, danger: true, fields: [{ key: 'reason', label: t('reason') }], onSubmit: v => doAct('kick', { reason: v.reason }) }), 'red'),
      btn('ban', t('act_ban'), () => banModal(p), 'red')),
    p.citizenid ? group(t('grp_economy'),
      btn('setjob', t('act_setjob'), () => jobModal(p)), btn('money', t('act_money'), () => moneyModal(p)),
      btn('giveitem', t('act_giveitem'), () => itemModal(p, 'giveitem')), btn('removeitem', t('act_removeitem'), () => itemModal(p, 'removeitem')),
      !self && S.d.inventory && btn('inventory', t('act_inventory'), () => doAct('inventory')),
      S.d.inventory && btn('clearinv', t('act_clearinv'), () => confirmBox(t('act_clearinv'), t('confirm_clear', p.name), () => doAct('clearinv')), 'red')) : null,
    can('history') && S.history ? historyCard(p.id, S.history, () => loadHistory(p.id)) : null,
    can('players') ? h('div', { class: 'card' }, h('h3', { text: t('identifiers') }), h('div', { class: 'kv', style: 'grid-template-columns:1fr' }, (p.identifiers || []).map(i => h('div', { class: 'v dim', text: i })))) : null].filter(Boolean))
}

const DURATIONS = [[1, 'dur_1h'], [24, 'dur_1d'], [168, 'dur_7d'], [720, 'dur_30d'], [0, 'dur_perm']]
const durationOptions = () => DURATIONS.map(([v, k]) => ({ value: String(v), label: t(k) }))

function textModal(p, action) {
  modal({ title: `${t('act_' + action)}: ${p.name}`, fields: [{ key: 'text', label: t('text'), max: 200 }],
    onSubmit: async v => { const r = await call('act', action, p.id, { text: v.text }); if (r.ok) { report(r); if (action === 'warn' && can('history')) loadHistory(p.id) } return r } })
}
// send(action, data): how the change reaches the server; a character who is offline goes another way than a player.
function banModal(p, send = (a, v) => call('act', a, p.id, v), after = refreshPlayers, hint) {
  modal({ title: `${t('act_ban')}: ${p.name}`, danger: true, text: hint,
    fields: [{ key: 'reason', label: t('reason') }, { key: 'hours', label: t('duration'), type: 'select', options: durationOptions(), value: '0' }],
    onSubmit: async v => { const r = await send('ban', { reason: v.reason, hours: Number(v.hours) }); if (r.ok) { report(r); after() } return r } })
}
function jobModal(p, send = (a, v) => call('act', a, p.id, v), after = () => loadDetail(p.id, true)) {
  const jobs = S.d.jobs
  const gradeOptions = name => (jobs.find(j => j.name === name)?.grades || []).map(g => ({ value: String(g.grade), label: `${g.grade} - ${g.label}` }))
  const refill = (value, inputs) => inputs.grade.replaceChildren(...gradeOptions(value).map(o => h('option', { value: o.value, text: o.label })))
  const first = p.job_name && jobs.some(j => j.name === p.job_name) ? p.job_name : jobs[0]?.name
  const m = modal({ title: `${t('act_setjob')}: ${p.name}`,
    fields: [{ key: 'mode', label: t('mode'), type: 'select', options: [{ value: 'set', label: t('job_mode_set') }, { value: 'add', label: t('job_mode_add') }, { value: 'remove', label: t('job_mode_remove') }] },
      { key: 'job', label: t('job'), type: 'select', options: jobs.map(j => ({ value: j.name, label: `${j.label} (${j.name})` })), value: first, onChange: refill },
      { key: 'grade', label: t('grade'), type: 'select', options: gradeOptions(first) }],
    onSubmit: async v => { const r = await send('setjob', { mode: v.mode, job: v.job, grade: Number(v.grade) }); if (r.ok) { report(r); after() } return r } })
  m.inputs.grade.value = String(p.grade ?? 0)
}
function moneyModal(p, send = (a, v) => call('act', a, p.id, v), after = () => loadDetail(p.id, true)) {
  modal({ title: `${t('act_money')}: ${p.name}`,
    fields: [{ key: 'account', label: t('account'), type: 'select', options: [{ value: 'cash', label: t('cash') }, { value: 'bank', label: t('bank') }, { value: 'dirty', label: t('dirty') }] },
      { key: 'mode', label: t('mode'), type: 'select', options: [{ value: 'add', label: t('mode_add') }, { value: 'remove', label: t('mode_remove') }] },
      { key: 'amount', label: t('amount'), type: 'number', min: 1, value: 1000 }],
    onSubmit: async v => { const r = await send('money', v); if (r.ok) { report(r); after() } return r } })
}
async function itemModal(p, action) {
  if (S.itemNames === null && can('items')) {
    const r = await call('items')
    S.itemNames = r.ok ? r.items.map(i => i.name) : []
  }
  modal({ title: `${t('act_' + action)}: ${p.name}`,
    fields: [{ key: 'item', label: t('item'), list: 'itemlist' }, { key: 'count', label: t('count'), type: 'number', min: 1, value: 1 }],
    onSubmit: async v => { const r = await call('act', action, p.id, v); if (r.ok) report(r); return r } })
}

/* ------------------------------------------------------------------ history and notes (players and characters) */
const KIND_CLASS = { warn: 'bad', kick: 'bad', ban: 'bad', unban: 'ok', note: 'mod' }
function historyCard(target, data, reload) {
  const count = k => data.counts?.[k] ? h('span', { class: `badge ${KIND_CLASS[k]}`, text: `${t('hist_' + k)}: ${data.counts[k]}` }) : null
  const rows = data.rows || []
  return h('div', { class: 'card' },
    h('div', { class: 'row' }, h('h3', { class: 'grow', text: t('hist_title') }),
      can('note') && h('button', { class: 'btn small', text: t('hist_add'), onclick: () => modal({ title: t('hist_add'), text: t('hist_private'), fields: [{ key: 'text', label: t('text'), type: 'textarea', max: 500 }],
        onSubmit: async v => { const r = await call('noteAdd', target, v.text); if (r.ok) { report(r); reload() } return r } }) })),
    h('div', { class: 'actions' }, ['warn', 'kick', 'ban', 'note'].map(count)),
    rows.length ? h('table', { class: 'mt' }, rows.map(r => h('tr', {},
      h('td', {}, h('span', { class: `badge ${KIND_CLASS[r.kind] || ''}`, text: t('hist_' + r.kind) })), h('td', { class: 'wrap', text: r.text }),
      h('td', { class: 'dim', text: r.admin }), h('td', { class: 'nowrap dim', text: fmtTime(r.created) }),
      h('td', {}, can('historydelete') && h('button', { class: 'btn small red', text: '\u00d7', title: t('delete'), 'aria-label': t('delete'), onclick: () => confirmBox(t('delete'), t('hist_delete_q'), async () => {
        const x = await call('historyDelete', r.id)
        if (x.ok) { report(x); reload() }
        return x
      }) })))))
      : h('div', { class: 'dim', text: t('hist_none') }))
}

/* ------------------------------------------------------------------ reports */
const repBadge = r => r.status === 'open' ? h('span', { class: 'badge bad', text: t('rep_new') }) : h('span', { class: `badge ${r.status === 'closed' ? '' : 'ok'}`, text: r.staff })
function viewReports(box, token) {
  const list = h('div', { class: 'list' }), detail = h('div', { class: 'right' })
  const tab = (closed, key) => h('button', { class: S.repClosed === closed ? 'btn small on' : 'btn small', text: t(key), onclick: () => { S.repClosed = closed; S.repSel = null; S.repText = ''; render() } })
  box.style.padding = '18px 20px'
  box.append(h('div', { class: 'split' }, h('div', { class: 'left' }, h('div', { class: 'row' }, tab(false, 'rep_open'), tab(true, 'rep_closed')), list), detail))
  let head = null, thread = null

  function drawList() {
    list.replaceChildren(...S.reports.map(r => h('div', { class: r.id === S.repSel ? 'item on' : 'item', onclick: () => { S.repSel = r.id; S.repText = ''; drawList(); build(); loadReport() } },
      h('div', { class: 't' }, h('span', { class: 'pname' }, h('span', { class: 'pid', text: '#' + r.id }), h('span', { text: r.name })), repBadge(r)),
      h('div', { class: 's flat', text: r.text || '' }), h('div', { class: 's flat', text: `${fmtTime(r.created)} \u00b7 ${t(r.online ? 'rep_online' : 'rep_offline')}` }))))
    if (!S.reports.length) list.append(h('div', { class: 'empty', text: t('rep_none') }))
  }
  // The answer box is only made once per report, so a refresh never takes away what somebody is typing.
  function build() {
    head = h('div', { class: 'card' }); thread = h('div', { class: 'thread' })
    detail.replaceChildren(...(S.repSel ? [head, thread] : [h('div', { class: 'empty', text: t('rep_select') })]))
    detail._reply = null
  }
  const after = async p => { const r = report(await p); await reload(); return r }
  function replyRow(id) {
    const input = h('input', { placeholder: t('rep_reply_ph'), maxLength: 300, value: S.repText, oninput: e => { S.repText = e.target.value } })
    const send = h('button', { class: 'btn primary', text: t('srv_send'), onclick: async () => {
      if (!input.value.trim() || send.disabled) return
      send.disabled = true
      const r = await after(call('reportReply', id, input.value))
      send.disabled = false
      if (r.ok) { input.value = ''; S.repText = '' }
    } })
    input.addEventListener('keydown', e => { if (e.key === 'Enter') send.click() })
    return h('div', { class: 'row mt' }, h('div', { class: 'grow' }, input), send)
  }
  async function loadReport() {
    const id = S.repSel
    if (!id) return
    const res = await call('report', id)
    if (token !== renderToken || S.repSel !== id) return
    if (!res.ok) return toast(errText(res), false)
    const r = res.report, act = (a, id_) => async () => { const x = report(await call('act', a, id_, {})); if (x.ok && a === 'goto') post('close') }
    const live = r.status !== 'closed'
    head.replaceChildren(h('div', { class: 'row' }, h('h3', { class: 'grow', text: `#${r.id} ${r.name}${r.charname ? ` (${r.charname})` : ''}` }), repBadge(r)),
      h('div', { class: 'actions' },
        live && h('button', { class: r.mine ? 'btn' : 'btn primary', text: t(r.mine ? 'rep_release' : r.status === 'claimed' ? 'rep_takeover' : 'rep_claim'), onclick: () => after(call('reportClaim', r.id)) }),
        r.online && r.online !== S.d.self.id && can('goto') && h('button', { class: 'btn', text: t('act_goto'), onclick: act('goto', r.online) }),
        r.online && r.online !== S.d.self.id && can('bring') && h('button', { class: 'btn', text: t('act_bring'), onclick: act('bring', r.online) }),
        r.online && can('players') && h('button', { class: 'btn', text: t('rep_player'), onclick: () => openPlayer(r.online) }),
        !r.online && r.citizenid && can('offline') && h('button', { class: 'btn', text: t('prop_character'), onclick: () => openCharacter(r.citizenid) }),
        live && h('button', { class: 'btn red', text: t('rep_close'), onclick: () => modal({ title: t('rep_close'), fields: [{ key: 'text', label: t('rep_close_text'), max: 300 }], submit: t('rep_close'),
          onSubmit: async v => { const x = await call('reportClose', r.id, v.text); if (x.ok) { report(x); S.repSel = null; S.repText = ''; build(); await reload() } return x } }) })))
    const low = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40
    thread.replaceChildren(...(res.messages || []).slice().reverse().map(m => h('div', { class: m.kind === 'staff' ? 'msg staff' : 'msg' },
      h('div', { class: 'dim', text: `${m.author} \u00b7 ${fmtTime(m.created)}` }), h('div', { class: 'body', text: m.text }))))
    if (low) thread.scrollTop = thread.scrollHeight
    const answer = live && r.online
    if (answer && !detail._reply) { detail._reply = replyRow(r.id); detail.append(detail._reply) }
    else if (!answer && detail._reply) { detail._reply.remove(); detail._reply = null }
  }
  async function reload() {
    const res = await call('reports', S.repClosed)
    if (token !== renderToken || !res.ok) return
    S.reports = res.reports || []
    drawList()
    await loadReport()
  }
  S.reloadReports = () => { clearTimeout(S.repTimer); S.repTimer = setTimeout(() => { if (token === renderToken && !root.hidden) reload() }, 250) } // several changes at once are one refresh
  list.append(h('div', { class: 'empty', text: t('loading') }))
  build()
  reload()
}

/* ------------------------------------------------------------------ characters, also offline */
function openCharacter(cid) { S.charSel = cid; S.charSearch = cid; S.tab = 'characters'; render() }
function viewCharacters(box, token) {
  let rows = [], more = false
  const list = h('div', { class: 'list' }), detail = h('div', { class: 'right' })
  const search = h('input', { placeholder: t('char_search_ph'), value: S.charSearch, maxLength: 80 })
  search.addEventListener('input', e => { S.charSearch = e.target.value; clearTimeout(search._t); search._t = setTimeout(load, 300) })
  box.style.padding = '18px 20px'
  box.append(h('div', { class: 'split' }, h('div', { class: 'left' }, search, list), detail))
  const select = cid => { S.charSel = cid; draw(); loadCharacter() }
  function draw() {
    list.replaceChildren(...rows.map(c => h('div', { class: c.citizenid === S.charSel ? 'item on' : 'item', onclick: () => select(c.citizenid) },
      h('div', { class: 't' }, h('span', { class: 'pname' }, h('span', { class: 'avatar sm', text: (c.firstname || '?').slice(0, 1).toUpperCase() }), h('span', { text: `${c.firstname || ''} ${c.lastname || ''}` })),
        c.online ? h('span', { class: 'badge ok', text: `${t('char_online')} ${c.online}` }) : null),
      h('div', { class: 's', text: `${c.citizenid} \u00b7 ${c.job || ''}` }))))
    if (!rows.length) list.append(h('div', { class: 'empty', text: t('empty') }))
    if (more) list.append(h('div', { class: 'dim', text: t('char_more') }))
  }
  async function load() {
    const asked = S.charSearch, r = await call('characters', asked)
    if (token !== renderToken || asked !== S.charSearch) return
    if (!r.ok) return list.replaceChildren(h('div', { class: 'empty', text: errText(r) }))
    rows = r.characters || []; more = r.more
    draw()
  }
  async function loadCharacter() {
    const cid = S.charSel
    if (!cid) return detail.replaceChildren(h('div', { class: 'empty', text: t('char_select') }))
    const [r, hist] = await Promise.all([call('character', cid), can('history') ? call('history', cid) : null])
    if (token !== renderToken || S.charSel !== cid) return
    if (!r.ok) return detail.replaceChildren(h('div', { class: 'empty', text: errText(r) }))
    const c = r.character, pos = c.coords
    const send = (action, data) => call('characterAct', cid, action, data)
    const btn = (key, label, fn, cls = '') => can(key) ? h('button', { class: `btn ${cls}`, text: label, onclick: fn }) : null
    const info = [[t('character'), c.name], [t('citizen_id'), cid], [t('char_seen'), c.online ? `${t('char_online')} [${c.online}]` : fmtTime(c.seen)], [t('job'), c.job ? `${c.job} (${c.grade})` : '-'],
      [t('char_jobs'), (c.jobs || []).join(', ') || '-'], [t('cash'), money(c.money?.cash)], [t('bank'), money(c.money?.bank)], [t('dirty'), money(c.money?.dirty || 0)], [t('health'), c.dead ? t('dead') : '-'],
      [t('coords'), pos ? `${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}` : '-'], [t('identifier'), c.license]]
    if (!c.dead) info.splice(8, 1)
    const props = c.properties || [], others = c.others || []
    detail.replaceChildren(...[
      h('div', { class: 'card' }, h('h3', { text: c.name }), h('div', { class: 'kv' }, info.flatMap(([k, v]) => [h('div', { class: 'k', text: k }), h('div', { class: 'v', text: String(v) })]))),
      c.online ? h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', { class: 'grow dim', text: t('err_online') }), h('button', { class: 'btn primary', text: t('rep_player'), onclick: () => openPlayer(c.online) })))
        : h('div', { class: 'card' }, h('h3', { text: t('char_change') }), h('div', { class: 'actions' },
          btn('money', t('act_money'), () => moneyModal(c, send, loadCharacter)), btn('setjob', t('act_setjob'), () => jobModal(c, send, loadCharacter)),
          btn('ban', t('act_ban'), () => banModal(c, send, loadCharacter, t('char_ban_hint')), 'red'))),
      props.length ? h('div', { class: 'card' }, h('h3', { text: t('tab_properties') }), h('table', {}, props.map(p => h('tr', {}, h('td', {}, h('span', { class: 'badge', text: t('prop_' + p.type) })), h('td', { text: p.label }), h('td', { class: 'dim', text: propState(p) }))))) : null,
      others.length ? h('div', { class: 'card' }, h('h3', { text: t('char_others') }), h('div', { class: 'actions' }, others.map(o => h('button', { class: 'btn small', text: `${o.firstname || ''} ${o.lastname || ''} (${o.citizenid})`, onclick: () => select(o.citizenid) })))) : null,
      hist?.ok ? historyCard(cid, hist, loadCharacter) : null].filter(Boolean))
  }
  list.append(h('div', { class: 'empty', text: t('loading') }))
  load()
  loadCharacter()
}

/* ------------------------------------------------------------------ properties */
const propState = p => p.type !== 'home' ? t('prop_safe', money(p.safe)) : p.kind === 'rented' ? t('prop_rented') : p.debt ? t('prop_mortgage', money(p.debt)) : t('prop_owned')
async function viewProperties(box, token) {
  box.append(h('div', { class: 'empty', text: t('loading') }))
  const r = await call('properties')
  if (token !== renderToken) return
  if (!r.ok) return box.replaceChildren(h('div', { class: 'empty', text: errText(r) }))
  const all = r.properties || [], old = r.old || []
  const chips = h('div', { class: 'row wrap mt' }), table = h('div', {})
  const search = h('input', { placeholder: t('search'), oninput: () => draw() })
  function draw() {
    const q = search.value.toLowerCase(), of = k => all.filter(p => !k || p.type === k)
    chips.replaceChildren(...['', 'home', 'business', 'club', 'plant', 'company', 'carwash', 'weedshop', 'helitours', 'arcade'].filter(k => !k || of(k).length).map(k => h('button', { class: S.propType === k ? 'btn small on' : 'btn small', text: `${k ? t('prop_' + k) : t('category_all')} (${of(k).length})`, onclick: () => { S.propType = k; draw() } })))
    const rows = of(S.propType).filter(p => !q || `${p.label} ${p.name} ${p.owner}`.toLowerCase().includes(q))
    table.replaceChildren(rows.length ? h('table', { class: 'mt' }, h('tr', {}, ['prop_type', 'name', 'prop_owner', 'prop_price', 'prop_state', ''].map(k => h('th', { text: k ? t(k) : '' }))),
      rows.map(p => h('tr', {}, h('td', {}, h('span', { class: 'badge', text: t('prop_' + p.type) })), h('td', { text: p.label }), h('td', { text: `${p.name} (${p.owner})` }), h('td', { text: p.kind === 'rented' ? '-' : money(p.price) }), h('td', { class: 'dim', text: propState(p) }),
        h('td', {}, h('div', { class: 'row' }, can('offline') && h('button', { class: 'btn small', text: t('prop_character'), onclick: () => openCharacter(p.owner) }),
          h('button', { class: 'btn small red', text: t('prop_take'), onclick: () => confirmBox(`${t('prop_take')}: ${p.label}`, `${t('prop_take_q', p.label, p.name)} ${t(p.type === 'home' ? 'prop_take_home' : 'prop_take_safe')}`, async () => {
            const x = await call('propertyTake', p.type, p.key, p.owner)
            if (x.ok) { report(x); if (S.tab === 'properties') render() }
            return x
          }) }))))))
      : h('div', { class: 'empty', text: t('empty') }))
  }
  if (!all.some(p => p.type === S.propType)) S.propType = ''
  box.replaceChildren(...[old.length ? h('div', { class: 'card', text: t('prop_old', old.join(', ')) }) : null, search, chips, table].filter(Boolean))
  draw()
}

/* ------------------------------------------------------------------ tools */
const TOGGLES = [['noclip', 'tool_noclip'], ['godmode', 'tool_godmode'], ['invisible', 'tool_invisible'], ['stamina', 'tool_stamina'], ['coords', 'tool_coords']]
function toggleButtons(names) {
  return TOGGLES.filter(([k]) => names.includes(k) && can(k)).map(([k, label]) => {
    const b = h('button', { class: S.tools[k] ? 'btn on' : 'btn', text: t(label), onclick: async () => {
      const r = await tool(k)
      if (!r.ok) return toast(errText(r), false)
      S.tools[k] = r.on
      b.className = r.on ? 'btn on' : 'btn'
    } })
    return b
  })
}

function addLocation() {
  modal({ title: t('loc_add'), fields: [
    { key: 'label', label: t('name'), max: 60 },
    { key: 'x', label: 'X', placeholder: t('loc_here') }, { key: 'y', label: 'Y' }, { key: 'z', label: 'Z', hint: t('loc_here') },
  ], onSubmit: async v => {
    const raw = [v.x, v.y, v.z].map(s => String(s).trim())
    let args = [null, null, null]
    if (raw.some(s => s !== '')) {
      args = raw.map(s => (s === '' ? NaN : Number(s)))
      if (args.some(n => !Number.isFinite(n))) return { ok: false, err: 'err_coords' }
    }
    const r = await call('locationAdd', v.label, ...args)
    if (r.ok) { S.d.locations = r.locations; render() }
    return r
  } })
}

function viewTools(box) {
  const toolBtn = (label, name, value, cls = '') => h('button', { class: `btn ${cls}`, text: label, onclick: async () => {
    const r = await tool(name, value)
    if (r.ok && r.count !== undefined) return toast(t('deleted_n', r.count))
    report(r)
  } })
  box.append(h('div', { class: 'card' }, h('h3', { text: t('tab_tools') }), h('div', { class: 'actions' }, toggleButtons(['noclip', 'invisible', 'godmode', 'stamina', 'coords']),
    can('coords') && h('button', { class: 'btn', text: t('tool_copy'), onclick: async () => {
      const r = await tool('getcoords')
      if (!r.ok) return toast(errText(r), false)
      copyText(r.text)
      toast(`${t('copied')}: ${r.text}`)
    } }))))
  const self = S.d.self.id
  const selfAct = (action, label) => can(action) ? h('button', { class: 'btn', text: label, onclick: async () => report(await call('act', action, self, {})) }) : null
  box.append(h('div', { class: 'card' }, h('h3', { text: t('self_title') }), h('div', { class: 'actions' }, selfAct('heal', t('act_heal')), selfAct('revive', t('act_revive')), selfAct('return', t('tp_return')))))
  if (can('teleport')) {
    const x = h('input', { placeholder: 'X', type: 'number' }), y = h('input', { placeholder: 'Y', type: 'number' }), z = h('input', { placeholder: 'Z', type: 'number' })
    box.append(h('div', { class: 'card' }, h('h3', { text: t('tp_title') }),
      h('div', { class: 'row wrap' }, toolBtn(t('tp_waypoint'), 'teleport', { mode: 'waypoint' }, 'primary'),
        h('div', { class: 'grow' }, x), h('div', { class: 'grow' }, y), h('div', { class: 'grow' }, z),
        h('button', { class: 'btn', text: t('tp_go'), onclick: async () => report(await tool('teleport', { mode: 'coords', x: Number(x.value), y: Number(y.value), z: Number(z.value) })) })),
      h('div', { class: 'row mt' }, h('h3', { class: 'grow', text: t('tp_presets') }),
        can('locations') ? h('button', { class: 'btn small', text: t('loc_add'), onclick: addLocation }) : null),
      h('div', { class: 'actions' }, S.d.locations.map(l => l.id && can('locations')
        ? h('span', { class: 'row' }, toolBtn(l.label, 'teleport', { mode: 'preset', x: l.x, y: l.y, z: l.z }),
            h('button', { class: 'btn small red', text: '×', title: t('delete'), 'aria-label': `${t('delete')}: ${l.label}`, onclick: () => confirmBox(t('delete'), t('loc_delete_q', l.label), async () => {
              const r = await call('locationDelete', l.id)
              if (r.ok) { S.d.locations = r.locations; render() }
              return r
            }) }))
        : toolBtn(l.label, 'teleport', { mode: 'preset', x: l.x, y: l.y, z: l.z })))))
  }
  if (can('vehicle')) {
    const model = h('input', { placeholder: t('veh_model'), maxLength: 40 })
    const radius = h('input', { type: 'number', value: 30, min: 1, max: 200 })
    box.append(h('div', { class: 'card' }, h('h3', { text: t('veh_title') }),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, model), h('button', { class: 'btn primary', text: t('veh_spawn'), onclick: async () => report(await tool('vehicle', { op: 'spawn', model: model.value })) })),
      h('div', { class: 'actions mt' }, S.d.vehicles.map(v => h('button', { class: 'btn small', text: v, onclick: async () => report(await tool('vehicle', { op: 'spawn', model: v })) }))),
      h('div', { class: 'actions mt' }, toolBtn(t('veh_repair'), 'vehicle', { op: 'repair' }), toolBtn(t('veh_clean'), 'vehicle', { op: 'clean' }), toolBtn(t('veh_flip'), 'vehicle', { op: 'flip' }),
        toolBtn(t('veh_tune'), 'vehicle', { op: 'tune' }), toolBtn(t('veh_delete'), 'vehicle', { op: 'delete' }, 'red')),
      h('div', { class: 'row mt' }, h('span', { class: 'dim', text: t('veh_radius') }), h('div', { style: 'width:90px' }, radius),
        h('button', { class: 'btn red', text: t('veh_nearby'), onclick: async () => { const r = await tool('vehicle', { op: 'deleteNearby', radius: Number(radius.value) }); r.ok ? toast(t('deleted_n', r.count)) : toast(errText(r), false) } }))))
  }
}

/* ------------------------------------------------------------------ items */
async function viewItems(box, token) {
  const search = h('input', { placeholder: t('search'), value: S.itemSearch, oninput: e => { S.itemSearch = e.target.value; drawItems() } })
  const table = h('div', {})
  const chips = h('div', { class: 'row wrap mt' })
  box.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, search),
    h('button', { class: 'btn', text: t('item_import'), onclick: importItems }), h('button', { class: 'btn', text: t('item_export'), onclick: exportItems }),
    h('button', { class: 'btn primary', text: t('item_new'), onclick: () => itemEditor(null) })), chips, table)
  function drawItems() {
    const q = S.itemSearch.toLowerCase()
    const all = S.items || []
    const counts = {}
    for (const i of all) counts[catOf(i)] = (counts[catOf(i)] || 0) + 1
    if (S.itemCategory && !counts[S.itemCategory]) S.itemCategory = ''
    chips.replaceChildren(h('button', { class: S.itemCategory ? 'btn small' : 'btn small on', text: `${t('category_all')} (${all.length})`, onclick: () => { S.itemCategory = ''; drawItems() } }),
      ...(S.itemCategories || []).filter(c => counts[c]).map(c => h('button', { class: S.itemCategory === c ? 'btn small on' : 'btn small', text: `${catLabel(c)} (${counts[c]})`, onclick: () => { S.itemCategory = c; drawItems() } })))
    const rows = all.filter(i => (!S.itemCategory || catOf(i) === S.itemCategory) && (!q || `${i.name} ${i.label} ${catLabel(catOf(i))}`.toLowerCase().includes(q)))
      .sort((a, b) => catOf(a).localeCompare(catOf(b)) || a.name.localeCompare(b.name))
    table.replaceChildren(h('table', { class: 'mt' },
      h('tr', {}, ['', 'item_label', 'item_name', 'item_category', 'item_weight', 'item_stack', ''].map(k => h('th', { text: k ? t(k) : '' }))),
      rows.map(i => h('tr', {}, h('td', { class: 'piccell' }, itemPicture(i.name, i.image, catOf(i))), h('td', { text: i.label }), h('td', { class: 'dim', text: i.name }), h('td', {}, h('span', { class: i.category ? 'badge' : 'badge dim', text: catLabel(catOf(i)) })), h('td', { text: i.weight }), h('td', { text: i.stack }),
        h('td', { class: 'nowrap' }, h('div', { class: 'row' },
          h('button', { class: 'btn small', text: t('edit'), onclick: () => itemEditor(i) }),
          h('button', { class: 'btn small', text: t('nit_copy_btn'), onclick: () => itemEditor(null, i) }),
          h('button', { class: 'btn small red', text: t('delete'), onclick: () => confirmBox(t('delete'), t('confirm_item_delete', i.name), async () => {
            const r = await call('itemDelete', i.name)
            if (!r.ok && r.err === 'err_item_in_use') {
              setTimeout(() => confirmBox(t('delete'), t('confirm_item_in_use', i.name, r.count), async () => {
                const forced = await call('itemDelete', i.name, true)
                if (forced.ok) { report(forced); await loadItems() }
                return forced
              }), 0)
              return { ok: true }
            }
            if (r.ok) { report(r); await loadItems() }
            return r
          }) })))))))
    if (!rows.length) table.append(h('div', { class: 'empty', text: t('empty') }))
  }
  async function loadItems() {
    const r = await call('items')
    if (token !== renderToken) return
    if (!r.ok) return table.replaceChildren(h('div', { class: 'empty', text: errText(r) }))
    S.items = r.items
    S.itemCategories = r.categories || []
    S.itemNames = r.items.map(i => i.name)
    drawItems()
  }
  table.append(h('div', { class: 'empty', text: t('loading') }))
  await loadItems()
  S.reloadItems = loadItems
}

/* ------------------------------------------------------------------ item files */
function exportItems() {
  modal({ title: t('item_export'), text: t('ixp_text'), submit: t('item_export'), fields: [{ key: 'name', label: t('ixp_name'), max: 60, hint: t('ixp_name_hint') }],
    onSubmit: async v => {
      const r = await call('itemsExport', v.name.trim())
      if (r.ok) setTimeout(() => modal({ title: t('item_export'), text: t('ixp_saved', r.count, 'rsg-inventory/itemfiles/' + r.file), submit: t('ixp_copy'),
        onSubmit: () => { copyText(r.text); toast(t('copied')) } }), 0)
      return r
    } })
}

function importItems() {
  modal({ title: t('item_import'), text: t('imp_text'), wide: true, submit: t('imp_check'),
    fields: [{ key: 'file', label: t('imp_file'), max: 65, placeholder: 'items.json, items.lua' }, { key: 'text', label: t('imp_paste'), type: 'textarea', rows: 8, max: 10000000 }],
    onSubmit: async v => {
      const from = v.file.trim() ? { file: v.file.trim() } : { text: v.text }
      // Checked here too: a text this large must not be sent at all.
      if (from.text && new TextEncoder().encode(from.text).length > 120000) return { ok: false, err: 'err_import_big' }
      const r = await call('itemsImport', from, 'preview')
      if (r.ok) setTimeout(() => importPreview(from, r), 0)
      return r
    } })
}

// Lua sends an empty list as an empty list or an empty object.
const listOf = v => Array.isArray(v) ? v : []
function importPreview(from, r) {
  const added = listOf(r.added), changed = listOf(r.changed), bad = listOf(r.bad)
  const part = (key, names) => names.length ? [h('label', { text: t(key, names.length) }), h('div', { class: 'implist', text: names.join(', ') })] : []
  const foreign = { ox: 'ox_inventory', qb: 'QBCore' }[r.format]
  const mode = h('select', {}, h('option', { value: 'all', text: t('imp_mode_all') }), h('option', { value: 'new', text: t('imp_mode_new') }))
  if (foreign) mode.value = 'new'
  const work = added.length + changed.length > 0
  modal({ title: t('item_import'), wide: true, text: !work ? t('imp_none') : foreign && t('imp_foreign', foreign), submit: work ? t('item_import') : t('confirm'),
    custom: h('div', {}, part('imp_new', added), part('imp_changed', changed), part('imp_noweight', listOf(r.noweight)), part('imp_nouse', listOf(r.nouse)), h('label', { text: t('imp_same', r.same) }),
      bad.length > 0 && [h('label', { text: t('imp_bad', bad.length) }), h('div', { class: 'implist' }, bad.map(b => h('div', { text: `${b.name}: ${b.reason}` })))],
      changed.length > 0 && [h('label', { text: t('imp_mode') }), mode], work && h('div', { class: 'hint', text: t('imp_backup') })),
    onSubmit: async () => {
      if (!work) return
      const done = await call('itemsImport', from, changed.length ? mode.value : 'new')
      if (done.ok) {
        toast(t('imp_done', listOf(done.added).length, done.updated))
        if (S.tab === 'items') await S.reloadItems?.()
      }
      return done
    } })
}

const catOf = i => i.category || i.auto || 'misc'
const catLabel = c => { const k = 'cat_' + c; const v = t(k); return v === k ? c : v }

// The same picture the inventory shows, or an icon for its category when there is no file.
const noImage = new Set()
function itemPicture(name, image, category, size = 28) {
  const file = image || name + '.webp'
  const fallback = () => icon(PATHS['item_' + category] ? 'item_' + category : 'item_misc', Math.round(size * .7))
  const box = h('div', { class: 'pic', style: `width:${size}px;height:${size}px` })
  if (noImage.has(file)) { box.append(fallback()); return box }
  const img = h('img', { alt: '', loading: 'lazy', draggable: false, src: /^https?:/.test(file) ? file : `https://cfx-nui-rsg-inventory/html/images/${encodeURI(file)}` })
  img.onerror = () => { noImage.add(file); img.replaceWith(fallback()); if (box.onmissing) box.onmissing() }
  box.append(img)
  return box
}

/* ------------------------------------------------------------------ item editor */
// What each kind of item starts with. adv is the part that goes into the JSON field.
const EAT = { anim: ['mp_player_inteat@burger', 'mp_player_int_eat_burger', 49], prop: { model: 'prop_cs_burger_01', bone: 18905, pos: { x: 0.13, y: 0.05, z: 0.02 }, rot: { x: -50, y: 16, z: 60 } } }
const DRINK = { anim: ['mp_player_intdrink', 'loop_bottle', 49], prop: { model: 'prop_ld_flow_bottle', bone: 18905, pos: { x: 0.12, y: 0.008, z: 0.03 }, rot: { x: 240, y: -60, z: 0 } } }
const HEAL = { anim: ['missheistdockssetup1clipboard@idle_a', 'idle_a', 49] }
const KINDS = {
  food: { icon: 'food', label: 'cat_food', weight: 300, stack: 10, adv: { use: { hunger: 25, time: 2500, ...EAT } } },
  drink: { icon: 'drink', label: 'cat_drink', weight: 500, stack: 10, adv: { use: { thirst: 30, time: 2500, ...DRINK } } },
  medical: { icon: 'medical', label: 'cat_medical', weight: 50, stack: 10, adv: { use: { health: 25, time: 3000, ...HEAL } } },
  weapon: { icon: 'weapon', label: 'cat_weapon', weight: 1000, single: true, prefix: 'weapon_', adv: { weapon: { hash: '' } } },
  ammo: { icon: 'ammo', label: 'cat_ammo', weight: 12, stack: 250, prefix: 'ammo_', adv: {} },
  attachment: { icon: 'attachment', label: 'cat_attachment', weight: 200, stack: 5, prefix: 'at_', adv: { component: { hash: '', weapons: {} } } },
  container: { icon: 'container', label: 'cat_container', weight: 900, single: true, adv: { container: { slots: 10, weight: 15000 } } },
  simple: { icon: 'misc', label: 'nit_simple', weight: 100, stack: 10, adv: {} },
}
const KIND_KEYS = ['use', 'weapon', 'component', 'container']
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const clone = v => JSON.parse(JSON.stringify(v))
const kindOf = i => KINDS[i.auto] ? i.auto : i.category === 'ammo' ? 'ammo' : 'simple'
const ALL_WEAPONS = Object.entries(WEAPON_GROUPS).flatMap(([group, g]) => g.list.map(([name, hash, parts]) => ({ group, name, hash: 'WEAPON_' + hash, parts: (parts || []).map(p => 'COMPONENT_' + p) })))
const weaponInfo = hash => ALL_WEAPONS.find(w => w.hash === String(hash || '').toUpperCase())

function parseAdvanced(text) {
  if (!text || !text.trim()) return {}
  const v = JSON.parse(text)
  if (Array.isArray(v) && !v.length) return {}
  if (!isObj(v)) throw new Error('not an object')
  return v
}

// item: the item to edit. from: an item to copy. Neither: an empty form that starts with the choice of kind.
function itemEditor(item, from) {
  const isNew = !item, src = item || from
  const taken = new Set((S.items || []).map(i => i.name.toLowerCase()))
  const v = { name: item?.name || '', label: src?.label || '', weight: src?.weight ?? 0, stack: src?.stack ?? 1, category: src?.category || '', description: src?.description || '',
    image: from ? from.image || from.name + '.webp' : item?.image || '', degrade: src?.degrade || 0 }
  let adv = {}, badJson = false
  try { adv = parseAdvanced(src?.advanced) } catch { badJson = true }
  let kind = src ? kindOf(src) : null
  const own = { name: !isNew, label: !!src, weight: !!src, stack: !!src } // what the person typed is never overwritten
  const kept = {}
  const singleSlot = () => KINDS[kind].single && !adv.weapon?.throwable

  /* small builders */
  const field = (label, input, hint) => h('div', { class: 'fld' }, h('label', { text: label }), Object.assign(input, { ariaLabel: label }), hint && (typeof hint === 'string' ? h('div', { class: 'hint', text: hint }) : hint))
  const number = (value, set, props = {}) => h('input', { type: 'number', min: 0, step: 1, value: value ?? 0, ...props, oninput: e => { set(e.target.value === '' ? NaN : Number(e.target.value)); sync() } })
  const textBox = (value, set, props = {}) => h('input', { type: 'text', value: value ?? '', ...props, oninput: e => { set(e.target.value); sync() } })
  const part = (key, name, value) => { // sets one value inside use, weapon, ...; undefined removes it
    if (!isObj(adv[key])) adv[key] = {}
    if (value === undefined) delete adv[key][name]
    else adv[key][name] = value
  }

  const autoName = () => {
    let base = v.label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    if (!base) base = v.label.trim() ? 'item' : ''
    if (!base) return ''
    const prefix = KINDS[kind].prefix || ''
    if (!base.startsWith(prefix)) base = prefix + base
    base = base.slice(0, 45).replace(/_+$/, '')
    let name = base
    for (let n = 2; taken.has(name); n++) name = `${base}_${n}`
    return name
  }

  /* fields that stay the same for every kind */
  const nameHint = h('div', { class: 'hint' })
  const nameBox = h('input', { type: 'text', value: v.name, maxLength: 50, readOnly: !isNew, oninput: e => { v.name = e.target.value.trim(); own.name = v.name !== ''; sync() } })
  const labelBox = textBox(v.label, x => { v.label = x; own.label = x !== '' }, { maxLength: 100 })
  const weightHint = h('div', { class: 'hint' })
  const weightBox = number(v.weight, x => { v.weight = x; own.weight = true })
  const stackBox = number(v.stack, x => { v.stack = x; own.stack = true }, { min: 1 })
  const categoryList = h('datalist', { id: 'dl_category' }, (S.itemCategories || []).map(c => h('option', { value: c, label: catLabel(c) })))
  const categoryBox = textBox(v.category, x => { v.category = x.trim() }, { maxLength: 40 })
  categoryBox.setAttribute('list', 'dl_category')
  const tryBox = h('input', { type: 'checkbox' })
  const jsonErr = h('div', { class: 'err', text: badJson ? t('err_json') : '' })
  const json = h('textarea', { rows: 9, maxLength: 20000, spellcheck: false, value: src?.advanced || '', oninput: () => {
    try { adv = parseAdvanced(json.value); badJson = false } catch { badJson = true }
    jsonErr.textContent = badJson ? t('err_json') : ''
    if (!badJson) { drawKind(); sync() }
  } })

  /* fields per kind */
  const effects = () => {
    const effect = key => number(adv.use?.[key], x => part('use', key, x > 0 ? Math.round(x) : undefined), { max: 100 })
    return [field(t('nit_hunger'), effect('hunger')), field(t('nit_thirst'), effect('thirst')), field(t('nit_health'), effect('health')),
      field(t('nit_time'), number((adv.use?.time || 0) / 1000, x => part('use', 'time', x > 0 ? Math.round(x * 1000) : undefined), { step: 0.5 }))]
  }
  const FIELDS = {
    food: effects, drink: effects, medical: effects, simple: () => [], ammo: () => [],
    container: () => [field(t('nit_slots'), number(adv.container?.slots, x => part('container', 'slots', x), { min: 1 })),
      field(t('nit_holds'), number((adv.container?.weight || 0) / 1000, x => part('container', 'weight', Math.round(x * 1000)), { step: 0.5 }))],
    weapon: () => {
      const hash = String(adv.weapon?.hash || '').toUpperCase(), info = weaponInfo(hash)
      const pick = h('select', { onchange: () => {
        const w = weaponInfo(pick.value), g = WEAPON_GROUPS[w?.group]
        part('weapon', 'hash', pick.value)
        if (w) {
          if (!own.label) { v.label = w.name; labelBox.value = w.name; if (!own.name && !taken.has(pick.value.toLowerCase())) v.preset = pick.value.toLowerCase() }
          if (!own.weight) v.weight = g.weight
          if (g.clip) { part('weapon', 'ammo', adv.weapon.ammo ?? ammo[0]?.name); part('weapon', 'clip', g.clip); part('weapon', 'wear', adv.weapon.wear ?? 0.05) }
          else for (const k of ['ammo', 'clip', 'wear']) part('weapon', k, undefined)
        }
        drawKind(); sync()
      } }, h('option', { value: '', text: t('nit_choose') }),
      hash && !info && h('option', { value: hash, text: hash }),
      Object.entries(WEAPON_GROUPS).map(([key, g]) => h('optgroup', { label: t('nit_group_' + key) }, g.list.map(w => h('option', { value: 'WEAPON_' + w[1], text: w[0] })))))
      pick.value = hash
      const ammo = (S.items || []).filter(i => catOf(i) === 'ammo' || i.auto === 'ammo')
      const out = [field(t('nit_weapon'), pick)]
      if (hash && !adv.weapon.throwable && info?.group !== 'melee') {
        const now = adv.weapon.ammo || ''
        const ammoPick = h('select', { onchange: () => { part('weapon', 'ammo', ammoPick.value || undefined); sync() } }, h('option', { value: '', text: t('nit_ammo_none') }),
          now && !ammo.some(a => a.name === now) && h('option', { value: now, text: now }), ammo.map(a => h('option', { value: a.name, text: `${a.label} (${a.name})` })))
        ammoPick.value = now
        out.push(field(t('nit_ammo'), ammoPick, t('nit_ammo_hint')), field(t('nit_clip'), number(adv.weapon.clip, x => part('weapon', 'clip', x > 0 ? Math.round(x) : undefined))))
      }
      return out
    },
    attachment: () => {
      // Only attachments that fit a weapon that exists as an item. Picking one ticks every weapon it fits.
      const weapons = (S.items || []).map(i => { try { return { item: i, hash: parseAdvanced(i.advanced).weapon?.hash } } catch { return { item: i } } }).filter(w => w.hash)
      const fits = {}
      for (const w of weapons) for (const c of weaponInfo(w.hash)?.parts || []) (fits[c] ||= []).push(w.item)
      const hash = String(adv.component?.hash || '').toUpperCase()
      const on = isObj(adv.component?.weapons) ? adv.component.weapons : {}
      const pick = h('select', { onchange: () => {
        part('component', 'hash', pick.value)
        part('component', 'weapons', Object.fromEntries((fits[pick.value] || []).map(i => [i.name, true])))
        if (!own.label && pick.value) { v.label = labelBox.value = `${COMPONENT_NAMES[pick.value.slice(10)]} (${fits[pick.value][0].label})` }
        drawKind(); sync()
      } }, h('option', { value: '', text: t('nit_choose') }), hash && !fits[hash] && h('option', { value: hash, text: hash }),
      Object.keys(fits).sort((a, b) => COMPONENT_NAMES[a.slice(10)].localeCompare(COMPONENT_NAMES[b.slice(10)])).map(c => h('option', { value: c, text: `${COMPONENT_NAMES[c.slice(10)]}: ${fits[c].map(i => i.label).join(', ')}` })))
      pick.value = hash
      const names = [...new Set([...(fits[hash] || []).map(i => i.name), ...Object.keys(on)])]
      const ticks = h('div', { class: 'ticks' }, names.map(n => h('label', {}, h('input', { type: 'checkbox', checked: !!on[n], onchange: e => {
        const w = { ...(adv.component.weapons || {}) }
        if (e.target.checked) w[n] = on[n] || true // a weapon can have its own component or magazine size
        else delete w[n]
        part('component', 'weapons', w); sync()
      } }), weapons.find(w => w.item.name === n)?.item.label || n)))
      return [h('div', { class: 'span' }, field(t('nit_part'), pick, Object.keys(fits).length ? null : t('nit_part_none'))), names.length ? h('div', { class: 'span fld' }, h('label', { text: t('nit_part_fits') }), ticks) : null]
    },
  }

  /* layout */
  const kinds = h('div', { class: 'kinds', role: 'group', 'aria-label': t('nit_what') })
  const kindBox = h('div', { class: 'two' })
  const categorySpot = h('div', { class: 'span' }), categoryMore = h('div', {})
  const stackField = field(t('nit_stack'), stackBox)
  const preview = h('div', { class: 'preview' }), previewPic = h('div', { class: 'bigpic' }), previewName = h('b', {}), previewSub = h('div', { class: 'dim' }), previewHint = h('div', { class: 'hint' })
  preview.append(previewPic, previewName, previewSub, previewHint)
  const categoryField = field(t('item_category'), categoryBox, t('item_category_hint'))
  const more = h('details', {}, h('summary', { text: t('nit_more') }), categoryMore,
    field(t('item_desc'), textBox(v.description, x => { v.description = x }, { maxLength: 1000 })),
    field(t('item_image'), textBox(v.image, x => { v.image = x.trim() }, { maxLength: 200 }), t('nit_image_hint')),
    field(t('item_degrade'), number(v.degrade, x => { v.degrade = x })),
    field(t('item_advanced'), json, t('item_hint')), jsonErr)
  if (badJson) more.open = true
  const form = h('div', { class: 'itemform' }, h('div', {}, categoryList,
    h('div', { class: 'two' }, field(t('nit_label'), labelBox), field(t('nit_name'), nameBox, nameHint)), kindBox,
    h('div', { class: 'two' }, field(t('nit_weight'), weightBox, weightHint), stackField), more,
    isNew && can('giveitem') && h('label', { class: 'try' }, tryBox, t('nit_try'))), preview)
  const copyBox = h('select', { ariaLabel: t('nit_copy'), onchange: () => {
    const source = (S.items || []).find(i => i.name === copyBox.value)
    if (source) { S.modal.close(); itemEditor(null, source) }
  } }, h('option', { value: '', text: t('nit_copy') }), isNew && (S.items || []).slice().sort((a, b) => a.label.localeCompare(b.label)).map(i => h('option', { value: i.name, text: `${i.label} (${i.name})` })))

  function drawKinds() {
    kinds.replaceChildren(...Object.entries(KINDS).map(([key, k]) => h('button', { class: kind === key ? 'kind on' : 'kind', type: 'button', 'aria-pressed': String(kind === key), onclick: () => setKind(key) },
      icon('item_' + k.icon, 24), h('span', { text: t(k.label) }), kind === key && h('i', { text: '✓', 'aria-hidden': 'true' }))))
    form.hidden = !kind
    if (S.modal?.ok) S.modal.ok.disabled = !kind
  }
  function drawKind() {
    if (!kind) return
    kindBox.replaceChildren(...FIELDS[kind]().filter(Boolean), ...(kind === 'simple' ? [categorySpot] : []))
    ;(kind === 'simple' ? categorySpot : categoryMore).append(categoryField)
  }
  function setKind(key) {
    if (key === kind) return
    if (kind) kept[kind] = adv
    const rest = clone(adv)
    for (const k of KIND_KEYS) delete rest[k]
    adv = kept[key] || { ...rest, ...clone(KINDS[key].adv) }
    kind = key
    if (!own.weight) v.weight = KINDS[key].weight
    if (!own.stack) v.stack = KINDS[key].stack || 1
    if (!own.label) v.label = labelBox.value = ''
    drawKinds(); drawKind(); sync()
    labelBox.focus()
  }

  // Everything that follows from the values: name, hints, picture and JSON.
  let picTimer = null, picKey = null
  function sync() {
    if (!kind) return
    if (!own.name) {
      v.name = v.preset && v.label === weaponInfo(v.preset)?.name && kind === 'weapon' ? v.preset : autoName()
      nameBox.value = v.name
    }
    const clash = isNew && taken.has(v.name.toLowerCase())
    nameHint.className = clash ? 'err flat' : 'hint'
    nameHint.textContent = clash ? t('err_exists') : isNew ? t('nit_name_hint') : ''
    if (document.activeElement !== weightBox) weightBox.value = v.weight
    if (document.activeElement !== stackBox) stackBox.value = v.stack
    stackField.hidden = singleSlot()
    const each = Number.isFinite(v.weight) ? v.weight : 0, count = singleSlot() ? 1 : v.stack || 1
    weightHint.textContent = count > 1 ? t('nit_stack_weight', ((each * count) / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })) : ''
    if (document.activeElement !== json && !badJson) {
      json.value = Object.keys(adv).length ? JSON.stringify(adv, null, 2) : ''
    }
    previewName.textContent = v.label || '…'
    previewSub.textContent = `${each >= 1000 ? (each / 1000).toLocaleString() + ' kg' : each + ' g'}${count > 1 ? ` · ×${count}` : ''}`
    clearTimeout(picTimer)
    picTimer = setTimeout(() => {
      const file = v.image || (v.name || 'x') + '.webp', key = `${file}|${kind}|${v.category}`
      if (key === picKey) return
      picKey = key
      const missing = () => { previewHint.textContent = t('nit_no_picture', file) }
      const pic = itemPicture(v.name || 'x', v.image, v.category || (kind === 'simple' ? 'misc' : kind), 96)
      previewHint.textContent = ''
      if (noImage.has(file)) missing()
      pic.onmissing = () => { if (picKey === key) missing() }
      previewPic.replaceChildren(pic)
    }, 250)
  }

  function problem() {
    const whole = (n, min) => Number.isInteger(n) && n >= min
    if (badJson) return 'err_json'
    if (!v.label.trim()) return 'err_form_label'
    if (!/^[A-Za-z0-9_-]{1,50}$/.test(v.name)) return 'err_form_name'
    if (isNew && taken.has(v.name.toLowerCase())) return 'err_exists'
    if (!whole(v.weight, 0) || (!singleSlot() && !whole(v.stack, 1)) || !whole(v.degrade, 0)) return 'err_form_number'
    if (v.category && !/^[A-Za-z0-9_-]+$/.test(v.category)) return 'err_form_category'
    if (adv.weapon && !adv.weapon.hash) return 'err_form_weapon'
    if (adv.component && (!adv.component.hash || !Object.keys(adv.component.weapons || {}).length)) return 'err_form_part'
    if (adv.container && (!whole(adv.container.slots, 1) || !whole(adv.container.weight, 1))) return 'err_form_bag'
  }

  modal({ title: isNew ? t('item_new') : `${t('item_edit')}: ${item.label}`, wide: true, submit: t(isNew ? 'nit_create' : 'nit_save'),
    custom: h('div', {}, h('div', { class: 'row kindhead' }, h('div', { class: 'grow dim', text: t('nit_what') }), isNew && !from && h('div', { class: 'copy' }, copyBox)), kinds, form),
    onSubmit: async () => {
      const err = problem()
      if (err) { if (err === 'err_json') more.open = true
        else if (err === 'err_form_label') labelBox.focus()
        return { ok: false, err } }
      // Ammo is only recognised by itself once a weapon uses it, so a new one gets its category here.
      const category = v.category || (kind === 'ammo' && isNew ? 'ammo' : '')
      const r = await call('itemSave', v.name, { label: v.label.trim(), weight: v.weight, stack: singleSlot() ? 1 : v.stack, category, description: v.description, image: v.image, degrade: v.degrade, advanced: Object.keys(adv).length ? JSON.stringify(adv) : '' }, isNew)
      if (!r.ok) return r
      noImage.delete(v.image || v.name + '.webp')
      report(r)
      if (tryBox.checked) {
        const g = await call('act', 'giveitem', S.d.self.id, { item: v.name, count: 1 })
        if (!g.ok) toast(`${t('act_giveitem')}: ${errText(g)}`, false)
      }
      if (S.reloadItems) await S.reloadItems()
      return r
    } })
  drawKinds(); drawKind(); sync()
  if (kind) labelBox.focus()
  else kinds.firstChild.focus()
}

/* ------------------------------------------------------------------ bans */
async function viewBans(box, token) {
  const search = h('input', { placeholder: t('search'), value: S.banSearch })
  const table = h('div', {})
  async function load() {
    const r = await call('bans', S.banSearch)
    if (token !== renderToken) return
    if (!r.ok) return table.replaceChildren(h('div', { class: 'empty', text: errText(r) }))
    table.replaceChildren(r.bans.length ? h('table', { class: 'mt' },
      h('tr', {}, ['ban_id', 'ban_name', 'ban_reason', 'ban_by', 'ban_date', 'ban_expires', 'ban_status', ''].map(k => h('th', { text: k ? t(k) : '' }))),
      r.bans.map(b => h('tr', {}, h('td', { text: b.id }), h('td', {}, h('div', { class: 'trunc', title: b.identifiers.join('\n'), text: b.name })), h('td', {}, h('div', { class: 'trunc', text: b.reason })),
        h('td', { text: b.admin }), h('td', { class: 'nowrap', text: fmtTime(b.created) }), h('td', { class: 'nowrap', text: b.expires ? fmtTime(b.expires) : t('ban_permanent') }),
        h('td', {}, h('span', { class: `badge ${b.active ? 'bad' : ''}`, text: t(b.active ? 'ban_active' : 'ban_expired') })),
        h('td', {}, h('button', { class: 'btn small', text: t('unban'), onclick: () => confirmBox(t('unban'), t('confirm_unban'), async () => { const x = await call('unban', b.id); if (x.ok) { report(x); load() } return x }, false) })))))
      : h('div', { class: 'empty', text: t('empty') }))
  }
  search.addEventListener('input', e => { S.banSearch = e.target.value; clearTimeout(search._t); search._t = setTimeout(load, 250) })
  box.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, search),
    h('button', { class: 'btn primary', text: t('ban_identifier'), onclick: () => modal({ title: t('ban_identifier'), danger: true,
      fields: [{ key: 'identifier', label: t('identifier'), hint: t('identifier_hint'), max: 120 }, { key: 'name', label: t('name'), max: 100 }, { key: 'reason', label: t('reason') },
        { key: 'hours', label: t('duration'), type: 'select', options: durationOptions(), value: '0' }],
      onSubmit: async v => { const r = await call('banId', v.identifier, v.reason, Number(v.hours), v.name); if (r.ok) { report(r); load() } return r } }) })), table)
  await load()
}

/* ------------------------------------------------------------------ logs */
async function viewLogs(box, token) {
  const search = h('input', { placeholder: t('search'), value: S.logSearch })
  const table = h('div', {})
  const prev = h('button', { class: 'btn', text: t('prev'), onclick: () => { S.logPage--; load() } })
  const next = h('button', { class: 'btn', text: t('next'), onclick: () => { S.logPage++; load() } })
  async function load() {
    const r = await call('logs', S.logSearch, S.logPage)
    if (token !== renderToken) return
    if (!r.ok) return table.replaceChildren(h('div', { class: 'empty', text: errText(r) }))
    prev.disabled = S.logPage === 0
    next.disabled = !r.more
    table.replaceChildren(r.logs.length ? h('table', { class: 'mt' },
      h('tr', {}, ['log_time', 'log_admin', 'log_action', 'log_target', 'log_details'].map(k => h('th', { text: t(k) }))),
      r.logs.map(l => h('tr', {}, h('td', { class: 'nowrap dim', text: fmtTime(l.created) }), h('td', { text: l.admin }), h('td', { text: l.action }), h('td', { text: l.target }), h('td', { class: 'dim', text: l.details }))))
      : h('div', { class: 'empty', text: t('empty') }))
  }
  search.addEventListener('input', e => { S.logSearch = e.target.value; S.logPage = 0; clearTimeout(search._t); search._t = setTimeout(load, 250) })
  box.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, search), prev, next), table)
  await load()
}

/* ------------------------------------------------------------------ deaths */
async function viewDeaths(box, token) {
  const search = h('input', { placeholder: t('death_search_ph'), value: S.deathSearch, maxLength: 60 })
  const table = h('div', {})
  const only = h('button', { onclick: () => { S.deathPlayers = !S.deathPlayers; S.deathPage = 0; load() } })
  const prev = h('button', { class: 'btn', text: t('prev'), onclick: () => { S.deathPage--; load() } })
  const next = h('button', { class: 'btn', text: t('next'), onclick: () => { S.deathPage++; load() } })
  // The character, which opens in the Characters tab for staff who may see it, with the player name below it.
  const person = (char, name, cid) => [cid && can('offline') ? h('button', { class: 'btn small', text: char || cid, onclick: () => openCharacter(cid) }) : h('div', { text: char || name || '?' }),
    char && name ? h('div', { class: 'dim', text: name }) : null]
  const killer = d => d.killer === 'player' ? [...person(d.killer_char, d.killer_name, d.killer_cid), !Number(d.confirmed) && h('span', { class: 'badge bad', text: t('death_unsure'), title: t('death_unsure_hint') })]
    : d.killer === 'staff' ? [h('span', { class: 'badge admin', text: t('death_by_staff') }), h('div', { class: 'dim', text: d.killer_name })]
      : d.killer === 'npc' ? t('death_by_npc') : d.killer === 'self' ? t('death_by_self') : '-'
  const cause = d => [h('div', { text: t('cause_' + d.cause) }), (d.weapon || d.distance >= 0) && h('div', { class: 'dim', text: [d.weapon, d.distance >= 0 && `${d.distance} m`].filter(Boolean).join(' \u00b7 ') })]
  const place = d => h('div', {}, h('div', { class: 'dim', text: `${d.x.toFixed(1)}, ${d.y.toFixed(1)}, ${d.z.toFixed(1)}` }),
    d.bucket !== 0 ? h('span', { class: 'badge', text: t('death_inside') })
      : can('teleport') && h('button', { class: 'btn small', text: t('tp_go'), onclick: async () => report(await tool('teleport', { mode: 'death', x: d.x, y: d.y, z: d.z + 0.5 })) }))
  async function load() {
    only.className = S.deathPlayers ? 'btn primary' : 'btn'
    only.textContent = (S.deathPlayers ? '\u2713 ' : '') + t('death_players')
    only.setAttribute('aria-pressed', String(S.deathPlayers))
    const asked = [S.deathSearch, S.deathPage, S.deathPlayers], r = await call('deaths', ...asked)
    if (token !== renderToken || asked.join('|') !== [S.deathSearch, S.deathPage, S.deathPlayers].join('|')) return
    if (!r.ok) return table.replaceChildren(h('div', { class: 'empty', text: errText(r) }))
    prev.disabled = S.deathPage === 0
    next.disabled = !r.more
    table.replaceChildren(r.deaths.length ? h('table', { class: 'mt' },
      h('tr', {}, ['log_time', 'death_victim', 'death_cause', 'death_killer', 'death_place'].map(k => h('th', { text: t(k) }))),
      r.deaths.map(d => h('tr', {}, h('td', { class: 'nowrap dim', text: fmtTime(d.created) }), h('td', {}, person(d.charname, d.name, d.citizenid)), h('td', {}, cause(d)), h('td', {}, killer(d)), h('td', { class: 'nowrap' }, place(d)))))
      : h('div', { class: 'empty', text: t('empty') }))
  }
  search.addEventListener('input', e => { S.deathSearch = e.target.value; S.deathPage = 0; clearTimeout(search._t); search._t = setTimeout(load, 250) })
  box.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, search), only, prev, next), table)
  await load()
}

/* ------------------------------------------------------------------ server */
async function viewServer(box, token) {
  const [info, pvp, dens, res] = await Promise.all([can('serverinfo') ? call('serverinfo') : null, can('pvp') ? call('pvp') : null, can('density') ? call('density') : null, can('resources') ? call('resources') : null])
  if (token !== renderToken) return
  if (info?.ok) {
    box.append(h('div', { class: 'card' }, h('h3', { text: t('srv_info') }), h('div', { class: 'kv' },
      [[t('srv_host'), info.hostname || '-'], [t('srv_players'), `${info.players} / ${info.max}`], [t('srv_uptime'), fmtUptime(info.uptime)],
        [t('srv_resources'), `${info.started} / ${info.resources}`], [t('srv_build'), info.build || '-']].flatMap(([k, v]) => [h('div', { class: 'k', text: k }), h('div', { class: 'v', text: v })]))))
  }
  if (can('announce')) {
    const text = h('input', { placeholder: t('srv_announce_ph'), maxLength: 250 })
    const send = async () => { const r = report(await call('announce', text.value)); if (r.ok) text.value = '' }
    text.addEventListener('keydown', e => { if (e.key === 'Enter') send() })
    box.append(h('div', { class: 'card' }, h('h3', { text: t('srv_announce') }), h('div', { class: 'row' }, h('div', { class: 'grow' }, text), h('button', { class: 'btn primary', text: t('srv_send'), onclick: send }))))
  }
  if (pvp?.ok) {
    let on = pvp.on
    const badge = h('span', {}), button = h('button', {})
    const draw = () => {
      badge.className = on ? 'badge ok' : 'badge bad'
      badge.textContent = t(on ? 'pvp_on' : 'pvp_off')
      button.className = on ? 'btn' : 'btn primary'
      button.textContent = t(on ? 'pvp_turn_off' : 'pvp_turn_on')
    }
    button.addEventListener('click', async () => {
      button.disabled = true
      const r = report(await call('setPvp', !on))
      button.disabled = false
      if (r.ok) { on = r.on; draw() }
    })
    draw()
    box.append(h('div', { class: 'card' }, h('h3', { text: t('srv_pvp') }), h('div', { class: 'row' }, badge, h('div', { class: 'grow dim', text: t('pvp_info') }), button)))
  }
  if (dens?.ok) {
    const sliders = {}
    const row = key => {
      const out = h('span', { class: 'dim', text: `${dens.values[key]}%` })
      const range = h('input', { type: 'range', min: 0, max: 100, value: dens.values[key] })
      sliders[key] = { range, out }
      range.addEventListener('input', () => { out.textContent = `${range.value}%` })
      range.addEventListener('change', async () => report(await call('setDensity', key, Number(range.value))))
      return h('div', {}, h('div', { class: 'row' }, h('span', { class: 'grow', text: t('dens_' + key) }), out), range)
    }
    box.append(h('div', { class: 'card' }, h('h3', { text: t('srv_density') }),
      h('div', { class: 'grid c3' }, ['traffic', 'parked', 'pedestrians', 'scenario', 'animals'].map(row)),
      h('div', { class: 'mt' }, h('button', { class: 'btn', text: t('dens_reset'), onclick: async () => {
        const r = report(await call('setDensity', 'reset'))
        if (r.ok) { const d = await call('density'); if (d.ok) for (const [k, v] of Object.entries(d.values)) { sliders[k].range.value = v; sliders[k].out.textContent = `${v}%` } }
      } }))))
  }
  if (res?.ok) {
    S.resources = res.resources
    const search = h('input', { placeholder: t('search'), value: S.resSearch })
    const table = h('div', {})
    const draw = () => {
      const q = S.resSearch.toLowerCase()
      const rows = S.resources.filter(r => !q || r.name.toLowerCase().includes(q))
      table.replaceChildren(h('table', { class: 'mt' },
        h('tr', {}, ['name', 'res_state', 'res_version', ''].map(k => h('th', { text: k ? t(k) : '' }))),
        rows.map(r => h('tr', {}, h('td', { text: r.name }), h('td', {}, h('span', { class: `badge ${r.state === 'started' ? 'ok' : ''}`, text: r.state })), h('td', { class: 'dim', text: r.version || '' }),
          h('td', {}, h('div', { class: 'row' },
            r.state !== 'started' && h('button', { class: 'btn small green', text: t('res_start'), onclick: () => resourceAct(r, 'start') }),
            r.state === 'started' && !r.protected && h('button', { class: 'btn small', text: t('res_restart'), onclick: () => confirmBox(t('res_restart'), t('confirm_restart', r.name), () => resourceAct(r, 'restart'), false) }),
            r.state === 'started' && !r.protected && h('button', { class: 'btn small red', text: t('res_stop'), onclick: () => confirmBox(t('res_stop'), t('confirm_stop', r.name), () => resourceAct(r, 'stop')) })))))))
    }
    async function resourceAct(r, op) {
      const x = await call('resourceAct', r.name, op)
      if (x.ok) {
        report(x)
        setTimeout(async () => { const n = await call('resources'); if (n.ok && S.tab === 'server') { S.resources = n.resources; draw() } }, 1500)
      }
      return x
    }
    search.addEventListener('input', e => { S.resSearch = e.target.value; draw() })
    box.append(h('div', { class: 'card' }, h('h3', { text: t('res_title') }), search, table))
    draw()
  }
}

/* ------------------------------------------------------------------ messages */
let bannerTimer = null
window.addEventListener('message', e => {
  const m = e.data || {}
  if (m.action === 'show') {
    S.labels = m.labels || {}
    S.d = m.data
    S.tools = m.data.tools || {}
    S.tab = 'dashboard'; S.sel = null; S.detail = null; S.items = null; S.itemNames = null; S.history = null; S.repSel = null; S.repText = ''; S.repClosed = false; S.charSel = null
    root.hidden = false
    render()
  } else if (m.action === 'hide') {
    root.hidden = true
    clearInterval(S.timer)
    if (S.modal) S.modal.close()
  } else if (m.action === 'banner') {
    const el = document.getElementById('banner')
    el.className = m.kind === 'warn' ? 'warn' : ''
    el.replaceChildren(h('div', { class: 'k', text: t(m.kind === 'warn' ? 'banner_warn' : 'banner_announce') }), h('div', { class: 'm', text: String(m.text || '') }))
    el.hidden = false
    clearTimeout(bannerTimer)
    bannerTimer = setTimeout(() => { el.hidden = true }, 10000)
  } else if (m.action === 'reports') {
    if (!S.d) return
    S.d.reports = m.waiting
    const badge = document.getElementById('waiting')
    if (badge) { badge.textContent = m.waiting || ''; badge.hidden = !m.waiting }
    if (S.tab === 'reports' && S.reloadReports) S.reloadReports(m.id)
  } else if (m.action === 'coords') {
    const el = document.getElementById('coords')
    if (m.hide) { el.hidden = true; return }
    el.hidden = false
    el.textContent = `X ${m.x.toFixed(2)}  Y ${m.y.toFixed(2)}  Z ${m.z.toFixed(2)}  H ${m.h.toFixed(1)}`
  }
})

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || root.hidden) return
  if (S.modal) S.modal.close()
  else post('close')
})

// ---------------------------------------------------------------- charts (SVG, no libraries)
const SVGNS = 'http://www.w3.org/2000/svg'
function sv(tag, attrs = {}, ...kids) {
  const node = document.createElementNS(SVGNS, tag)
  for (const k in attrs) node.setAttribute(k, attrs[k])
  node.append(...kids.filter(Boolean))
  return node
}
const shortMoney = n => {
  const a = Math.abs(n), s = n < 0 ? '-' : ''
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`
  return `${s}$${Math.round(a)}`
}

// xs: unix times. series: [{ label, color, values }]. Returns a card body with a legend, the plot and a hover read-out.
function lineChart(xs, series, bucket) {
  const W = 640, H = 220, L = 54, R = 12, T = 12, B = 24
  const all = series.flatMap(s => s.values)
  let lo = Math.min(0, ...all), hi = Math.max(1, ...all)
  if (lo === hi) hi = lo + 1
  const pad = (hi - lo) * 0.08
  hi += pad
  if (lo < 0) lo -= pad
  const x = i => L + (xs.length < 2 ? 0 : (i / (xs.length - 1)) * (W - L - R))
  const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', })
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4, yy = y(v)
    svg.append(sv('line', { x1: L, x2: W - R, y1: yy, y2: yy, class: 'gl' }))
    const lab = sv('text', { x: L - 6, y: yy + 3, class: 'ax', 'text-anchor': 'end' }); lab.textContent = shortMoney(v)
    svg.append(lab)
  }
  if (lo < 0) svg.append(sv('line', { x1: L, x2: W - R, y1: y(0), y2: y(0), class: 'zero' }))
  const fmtX = ts => {
    const d = new Date(ts * 1000)
    return bucket >= 86400 ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  }
  ;[0, Math.floor((xs.length - 1) / 2), xs.length - 1].forEach((i, n) => {
    if (xs[i] === undefined) return
    const lab = sv('text', { x: x(i), y: H - 6, class: 'ax', 'text-anchor': n === 0 ? 'start' : n === 2 ? 'end' : 'middle' }); lab.textContent = fmtX(xs[i])
    svg.append(lab)
  })
  for (const s of series) {
    const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
    svg.append(sv('polyline', { points: pts, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }))
  }
  const cursor = sv('line', { y1: T, y2: H - B, class: 'cursor', style: 'display:none' })
  const dots = series.map(s => sv('circle', { r: 3.5, fill: s.color, style: 'display:none' }))
  svg.append(cursor, ...dots)
  const read = h('div', { class: 'readout dim', text: '\u00a0' })
  const hit = sv('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' })
  hit.addEventListener('mousemove', e => {
    const r = svg.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.max(0, Math.min(xs.length - 1, Math.round(((px - L) / (W - L - R)) * (xs.length - 1))))
    cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i)); cursor.style.display = ''
    dots.forEach((d, k) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(series[k].values[i])); d.style.display = '' })
    read.textContent = `${fmtX(xs[i])}   ` + series.map(s => `${s.label}: ${money(s.values[i])}`).join('   ')
  })
  hit.addEventListener('mouseleave', () => { cursor.style.display = 'none'; dots.forEach(d => { d.style.display = 'none' }); read.textContent = '\u00a0' })
  svg.append(hit)
  const legend = h('div', { class: 'legend' }, series.map(s => h('span', {}, h('i', { style: `background:${s.color}` }), s.label)))
  return h('div', {}, legend, svg, read)
}

// Automatic balance of rsg-economy: mode, today's suggestion, pay and prices with their locks, and what was changed.
const ecoPct = f => { const v = Math.round((f - 1) * 1000) / 10; return `${v > 0 ? '+' : ''}${v}%` }
const ecoName = name => t('eco_k_' + name.replace('rsg-', ''))
function autoCard(a) {
  const act = async (action, value) => { const r = report(await call('economyAutoAct', action, value)); if (S.tab === 'economy') render(); return r }
  const button = (key, cls, action, value) => h('button', { class: 'btn small ' + cls, text: t(key), onclick: e => { e.currentTarget.disabled = true; act(action, value) } })
  const ask = (key, text, action, value) => h('button', { class: 'btn small', text: t(key), onclick: () => modal({ title: t(key), text: t(text), submit: t('confirm'), onSubmit: () => act(action, value) }) })
  const card = h('div', { class: 'card' }, h('div', { class: 'row wrap' }, h('h3', { class: 'grow', text: t('eco_auto') }),
    ['off', 'suggest', 'auto'].map(m => {
      const on = a.mode === m
      return h('button', { class: on ? 'btn on' : 'btn', 'aria-pressed': String(on), text: (on ? '\u2713 ' : '') + t('eco_auto_' + m), onclick: () => {
        if (on) return
        if (m === 'auto') modal({ title: t('eco_auto_auto'), text: t('eco_auto_sure', a.step, a.max), submit: t('confirm'), onSubmit: () => act('mode', m) })
        else act('mode', m)
      } })
    })))
  card.append(h('div', { class: 'dim', text: t('eco_auto_hint', a.days, a.step, a.max) }))

  const r = a.result
  if (a.paused) {
    card.append(h('div', { class: 'row wrap mt' }, h('span', { class: 'badge bad', text: '! ' + t('eco_auto_paused') }),
      h('span', { class: 'grow', text: r?.who ? t('eco_auto_r_paused', r.who, money(r.amount)) : '' }), ask('eco_auto_resume', 'eco_auto_resume_sure', 'resume')))
  } else if (a.mode !== 'off') {
    const args = { wait: r && [r.players, a.minPlayers, r.days, a.minDays, money(Math.max(r.created, r.removed)), money(a.minMoney)], one: r && [`${r.share}%`] }
    card.append(h('div', { class: 'row wrap mt' }, h('span', { class: 'grow' }, r ? t('eco_auto_r_' + r.code, ...(args[r.code] || [])) : t('eco_auto_r_none'),
      a.last ? h('span', { class: 'dim', text: ` (${fmtTime(a.last)})` }) : null), button('eco_auto_check', '', 'check')))
  }

  const p = a.pending
  const reason = i => (i.ratio === undefined ? '' : t('eco_auto_why', `$${i.ratio}`)) + (i.hour ? ' ' + t('eco_auto_why_pay', money(i.hour), money(i.target)) : '')
  if (p && a.mode !== 'off' && !a.paused) {
    card.append(h('div', { class: 'card mt' }, h('div', { class: 'row wrap' },
      h('div', { class: 'grow' }, h('div', { class: 'big', text: `${ecoName(p.name)}: ${ecoPct(p.old)} \u2192 ${ecoPct(p.new)}` }), h('div', { class: 'dim', text: reason(p.info) })),
      button('eco_auto_approve', 'primary', 'approve', p.id), button('eco_auto_dismiss', '', 'dismiss', p.id))))
  }

  const th = keys => h('tr', {}, keys.map(k => h('th', { text: k ? t(k) : '' })))
  card.append(h('table', { class: 'mt' }, th(['eco_auto_what', 'eco_auto_hour', 'eco_auto_target', 'eco_auto_now', '']),
    a.list.map(k => h('tr', {}, h('td', { text: ecoName(k.name) }), h('td', { class: k.hour ? '' : 'dim', text: k.hour ? money(k.hour) : k.target ? t('eco_auto_few') : '-' }),
      h('td', { class: 'dim', text: k.target ? money(k.target) : '-' }), h('td', { text: ecoPct(k.factor) }),
      h('td', {}, button(k.locked ? 'eco_auto_unlock' : 'eco_auto_lock', '', 'lock', k.name), k.locked ? h('span', { class: 'badge', text: t('eco_auto_locked') }) : null)))))
  card.append(h('div', { class: 'dim', text: t('eco_auto_est') }))

  if (a.history.length) {
    card.append(h('table', { class: 'mt' }, th(['eco_when', 'eco_auto_what', 'eco_auto_change', 'eco_reason', 'eco_auto_status', '']),
      a.history.map(x => h('tr', {}, h('td', { class: 'dim', text: fmtTime(x.changed) }), h('td', { text: ecoName(x.name) }), h('td', { text: `${ecoPct(x.old)} \u2192 ${ecoPct(x.new)}` }),
        h('td', { class: 'dim', text: reason(x.info) }), h('td', {}, h('span', { class: 'badge', text: t('eco_auto_s_' + x.status) }), x.who && x.who !== 'automatic' ? ` ${x.who}` : ''),
        h('td', {}, x.status === 'applied' ? button('eco_auto_undo', '', 'undo', x.id) : null)))))
  }
  if (a.list.some(k => k.factor !== 1)) card.append(h('div', { class: 'mt' }, ask('eco_auto_reset', 'eco_auto_reset_sure', 'reset')))
  return card
}

async function viewEconomy(box, token) {
  const hours = S.ecoHours || 24
  const [res, statsRes, autoRes] = await Promise.all([call('economy', hours), call('economyStats', hours), call('economyAuto')])
  if (token !== renderToken) return
  if (!res?.ok) return box.append(h('div', { class: 'card', text: errText(res) }))
  const o = res.overview, st = o.settings, sup = o.supply
  const net = (o.created.total || 0) - (o.removed.total || 0)
  box.append(h('div', { class: 'grid c4' },
    stat(t('eco_supply'), money((sup.cash || 0) + (sup.bank || 0)), 'economy'),
    stat(t('eco_treasury'), money(st.treasury), 'shield'),
    stat(t('eco_characters'), String(sup.characters || 0), 'user'),
    stat(t('eco_net'), (net >= 0 ? '+' : '-') + money(Math.abs(net)), 'clock')))
  box.append(h('div', { class: 'dim', text: t('eco_supply_hint', money(sup.cash), money(sup.bank)) }))
  if (sup.held !== undefined) box.append(h('div', { class: 'dim', text: t('eco_held', money(sup.held)) }))
  if (o.watch && (o.created.total || o.removed.total)) {
    const ratio = (o.created.total || 0) / Math.max(1, o.removed.total || 0)
    const state = ratio > o.watch.max ? 'eco_bal_high' : ratio < o.watch.min ? 'eco_bal_low' : 'eco_bal_ok'
    box.append(h('div', { class: 'card' }, h('h3', { text: t('eco_balance') }),
      h('div', { text: t('eco_bal_ratio', '$' + (ratio < 100 ? ratio.toFixed(2) : Math.round(ratio))) }),
      h('div', { class: 'dim', text: t(state, '$' + (state === 'eco_bal_high' ? o.watch.max : o.watch.min), '$' + o.watch.max) })))
  }

  if (autoRes?.ok && autoRes.auto) box.append(autoCard(autoRes.auto))

  const range = h('div', { class: 'row' }, h('h3', { class: 'grow', text: t('eco_graphs') }),
    [[24, 'eco_r24'], [168, 'eco_r7'], [720, 'eco_r30']].map(([n, k]) => h('button', { class: n === hours ? 'btn on' : 'btn', text: t(k), onclick: () => { S.ecoHours = n; render() } })))
  box.append(h('div', { class: 'card' }, range))
  const gs = statsRes?.ok ? statsRes.stats : null
  const wait = h('div', { class: 'dim', text: t('eco_g_wait') })
  const gcard = (title, body) => h('div', { class: 'card' }, h('h3', { text: title }), body)
  if (gs) {
    const fx = gs.flow.map(p => p.t)
    box.append(gcard(t('eco_g_flow'), lineChart(fx, [
      { label: t('eco_created'), color: '#2dd4bf', values: gs.flow.map(p => p.created) },
      { label: t('eco_removed'), color: '#fb923c', values: gs.flow.map(p => p.removed) },
      { label: t('eco_g_net'), color: '#6d8dff', values: gs.flow.map(p => p.created - p.removed) }], gs.bucket)))
    if (gs.history.length >= 2) {
      const hx = gs.history.map(p => p.t)
      box.append(h('div', { class: 'grid c2' },
        gcard(t('eco_g_supply'), lineChart(hx, [
          { label: t('eco_g_total'), color: '#6d8dff', values: gs.history.map(p => p.cash + p.bank) },
          { label: t('eco_g_cash'), color: '#fbbf24', values: gs.history.map(p => p.cash) },
          { label: t('eco_g_bank'), color: '#a78bfa', values: gs.history.map(p => p.bank) },
          { label: t('eco_g_held'), color: '#fb923c', values: gs.history.map(p => p.held || 0) }], 3600)),
        gcard(t('eco_g_treasury'), lineChart(hx, [{ label: t('eco_treasury'), color: '#fbbf24', values: gs.history.map(p => p.treasury) }], 3600))))
    } else box.append(gcard(t('eco_g_supply'), wait))
  }

  const fields = {}
  const field = (key, label, step, hint) => {
    const input = h('input', { type: 'number', step, value: st[key] })
    fields[key] = input
    return h('div', {}, h('div', { class: 'k', text: label }), input, hint && h('div', { class: 'dim', text: hint }))
  }
  const save = async keys => {
    for (const key of keys) {
      const value = Number(fields[key].value)
      if (value === Number(st[key])) continue
      const r = await call('economySet', key, value)
      if (!r.ok) { report(r); return }
      st[key] = value
    }
    toast(t('done'), true)
  }
  box.append(h('div', { class: 'card' }, h('h3', { text: t('eco_prices') }),
    h('div', { class: 'grid c4 mt' }, field('multiplier', t('eco_multiplier'), 0.05, t('eco_mult_hint')), field('cat_shop', t('eco_cat_shop'), 0.05), field('cat_fare', t('eco_cat_fare'), 0.05), field('cat_service', t('eco_cat_service'), 0.05)),
    h('div', { class: 'mt' }, h('button', { class: 'btn primary', text: t('eco_save'), onclick: () => save(['multiplier', 'cat_shop', 'cat_fare', 'cat_service']) }))))
  box.append(h('div', { class: 'card' }, h('h3', { text: t('eco_taxes') }),
    h('div', { class: 'grid c4 mt' }, field('tax_sales', t('eco_tax_sales'), 0.5), field('tax_income', t('eco_tax_income'), 0.5), field('fee_transfer', t('eco_fee_transfer'), 0.5), field('fee_withdraw', t('eco_fee_withdraw'), 0.5)),
    h('div', { class: 'mt' }, h('button', { class: 'btn primary', text: t('eco_save'), onclick: () => save(['tax_sales', 'tax_income', 'fee_transfer', 'fee_withdraw']) }))))

  const payBtn = h('button', { class: 'btn' })
  const drawPay = () => { payBtn.textContent = t(st.payroll >= 1 ? 'eco_payroll_on' : 'eco_payroll_off'); payBtn.className = 'btn ' + (st.payroll >= 1 ? 'green' : 'red') }
  drawPay()
  payBtn.addEventListener('click', async () => {
    const v = st.payroll >= 1 ? 0 : 1
    const r = report(await call('economySet', 'payroll', v))
    if (r.ok) { st.payroll = v; drawPay() }
  })
  box.append(h('div', { class: 'card' }, h('h3', { text: t('eco_payroll') }),
    h('div', { class: 'row' }, payBtn, h('span', { class: 'dim', text: t('eco_payroll_info', st.payrollMode, st.payrollMinutes) }))))

  box.append(h('div', { class: 'card' }, h('h3', { text: t('eco_treasury') }),
    h('div', { class: 'row' }, h('span', { class: 'grow big', text: money(st.treasury) }),
      h('button', { class: 'btn', text: t('eco_adjust'), onclick: () => modal({
        title: t('eco_adjust'), text: t('eco_adjust_hint'), submit: t('confirm'),
        fields: [{ key: 'amount', label: t('amount'), type: 'number', value: 0 }, { key: 'reason', label: t('eco_reason'), value: '' }],
        onSubmit: async v => { const r = await call('economyTreasury', Number(v.amount), v.reason); if (r.ok) { toast(t('done'), true); S.tab === 'economy' && render() } return r },
      }) }))))

  const flows = (title, data) => h('div', { class: 'card' }, h('h3', { text: `${title}: ${money(data.total)}` }),
    data.rows.length ? h('table', {}, h('tr', {}, [t('eco_source'), '', t('eco_total'), t('eco_count')].map(x => h('th', { text: x }))),
      data.rows.map(r => h('tr', {}, h('td', { text: r.reason || r.source || '-' }),
        h('td', { class: 'barcell' }, h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(2, Math.round((r.total / Math.max(1, data.rows[0].total)) * 100))}%` }))),
        h('td', { text: money(r.total) }), h('td', { class: 'dim', text: String(r.count) }))))
      : h('div', { class: 'dim', text: t('eco_none') }))
  box.append(h('div', { class: 'grid c2' }, flows(t('eco_created'), o.created), flows(t('eco_removed'), o.removed)))

  const when = ts => { const d = new Date(Number(ts) * 1000); return isNaN(d) ? '' : d.toLocaleString() }
  box.append(h('div', { class: 'card' }, h('h3', { text: t('eco_recent') }),
    res.recent.length ? h('table', {}, h('tr', {}, [t('eco_when'), t('eco_account'), t('amount'), t('eco_source'), t('eco_reason')].map(x => h('th', { text: x }))),
      res.recent.map(r => h('tr', {}, h('td', { class: 'dim', text: when(r.created) }), h('td', { text: r.account }),
        h('td', { text: (r.kind === 'in' ? '+' : '-') + money(r.amount) }), h('td', { text: r.source || '-' }), h('td', { class: 'dim', text: r.reason || '' }))))
      : h('div', { class: 'dim', text: t('eco_none') })))
}

const acAction = a => h('span', { class: `badge ${a === 'ban' || a === 'kick' ? 'bad' : ''}`, text: ['flag', 'kick', 'ban', 'would_kick', 'would_ban'].includes(a) ? t('ac_a_' + a) : a })
const acShotButton = r => Number(r.shot) ? h('button', { class: 'btn small', text: t('ac_shot'), onclick: () => acShot(r) }) : null

async function acShot(r) {
  const res = await call('anticheatShot', r.id)
  if (!res?.ok || !/^data:image\/[a-z]+;base64,/.test(res.picture)) return toast(errText(res), false)
  if (S.modal) S.modal.close()
  modal({ title: `${t('ac_shot')}: ${r.check_name}, ${fmtTime(r.created)}`, wide: true, custom: h('div', {}, h('img', { class: 'acshot', alt: t('ac_shot'), src: res.picture }), h('div', { class: 'hint', text: t('ac_shot_note') })) })
}

async function acPlayer(id) {
  const res = await call('anticheatPlayer', id)
  if (!res?.ok) return toast(errText(res), false)
  modal({ title: `${t('ac_past')}: ${res.name}`, wide: true, custom: h('table', {}, h('tr', {}, [t('ac_when'), t('ac_check'), t('ac_details'), t('ac_points'), t('ac_action'), ''].map(x => h('th', { text: x }))),
    res.rows.map(r => h('tr', {}, h('td', { class: 'dim', text: fmtTime(r.created) }), h('td', { text: r.check_name }), h('td', { class: 'dim', text: r.details }), h('td', { text: String(r.points) }),
      h('td', {}, acAction(r.action)), h('td', {}, acShotButton(r))))) })
}

async function viewAnticheat(box, token) {
  const res = await call('anticheat')
  if (token !== renderToken) return
  if (!res?.ok) return box.append(h('div', { class: 'card', text: errText(res) }))
  box.append(h('div', { class: 'grid c3' }, stat(t('ac_detections'), String(res.stats.detections), 'anticheat'), stat(t('ac_kicks'), String(res.stats.kicks), 'user'), stat(t('ac_bans'), String(res.stats.bans), 'bans')))
  if (res.stats.logOnly) box.append(h('div', { class: 'card mt' }, h('div', { class: 'row' }, h('span', { class: 'badge bad', text: '! ' + t('ac_log_only') }), h('div', { class: 'grow dim', text: t('ac_log_only_info') }))))
  box.append(h('div', { class: 'dim', text: t('ac_hint') }))
  const strikes = h('div', { class: 'card' }, h('h3', { text: t('ac_strikes') }))
  const drawStrikes = () => {
    strikes.querySelector('.tbl')?.remove()
    strikes.append(res.strikes.length ? h('table', { class: 'tbl mt' }, h('tr', {}, [t('ac_player'), t('ac_points'), ''].map(x => h('th', { text: x }))),
      res.strikes.map(p => h('tr', {}, h('td', { text: `${p.name} (${p.id})` }), h('td', { text: String(p.points) }),
        h('td', {}, h('button', { class: 'btn small', text: t('ac_clear'), onclick: async () => {
          const r = report(await call('anticheatClear', p.id))
          if (r.ok) { res.strikes = res.strikes.filter(x => x.id !== p.id); drawStrikes() }
        } })))))
      : h('div', { class: 'dim tbl', text: t('ac_none') }))
  }
  drawStrikes()
  box.append(strikes)
  const when = ts => { const d = new Date(Number(ts) * 1000); return isNaN(d) ? '' : d.toLocaleString() }
  box.append(h('div', { class: 'card' }, h('h3', { text: t('ac_recent') }),
    res.recent.length ? h('table', { class: 'mt' }, h('tr', {}, [t('ac_when'), t('ac_player'), t('ac_check'), t('ac_details'), t('ac_points'), t('ac_action'), ''].map(x => h('th', { text: x }))),
      res.recent.map(r => h('tr', {}, h('td', { class: 'dim', text: when(r.created) }), h('td', { text: r.name }), h('td', { text: r.check_name }), h('td', { class: 'dim', text: r.details }),
        h('td', { text: String(r.points) }), h('td', {}, acAction(r.action)),
        h('td', {}, r.id ? h('button', { class: 'btn small', text: t('ac_past'), title: r.name, onclick: () => acPlayer(r.id) }) : null, ' ', acShotButton(r)))))
      : h('div', { class: 'dim', text: t('ac_none') })))
}
