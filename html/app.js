const root = document.getElementById('app')
const S = { labels: {}, d: null, tab: 'dashboard', tools: {}, players: [], sel: null, detail: null, search: '', items: null, itemSearch: '', itemCategory: '', itemCategories: [],
  bans: [], banSearch: '', logs: [], logSearch: '', logPage: 0, logMore: false, resources: [], resSearch: '', timer: null, modal: null, itemNames: null }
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
const report = res => { toast(res.ok ? t('done') : errText(res), !!res.ok); return res }

const fmtTime = u => new Date(u * 1000).toLocaleString()
function fmtUptime(s) {
  const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return `${d ? d + 'd ' : ''}${hh}h ${m}m`
}
const money = n => `$${Number(n || 0).toLocaleString()}`

/* ------------------------------------------------------------------ modal */
function modal({ title, text, fields = [], submit, danger, onSubmit }) {
  const inputs = {}
  const err = h('div', { class: 'err' })
  const body = h('div', { class: 'modal-body' }, text && h('div', { text }))
  for (const f of fields) {
    let input
    if (f.type === 'select') {
      input = h('select', {}, f.options.map(o => h('option', { value: o.value, text: o.label })))
      input.value = f.value ?? f.options[0]?.value ?? ''
      if (f.onChange) input.addEventListener('change', () => f.onChange(input.value, inputs))
    } else if (f.type === 'textarea') {
      input = h('textarea', { rows: f.rows || 4, value: f.value ?? '', placeholder: f.placeholder || '' })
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
  body.append(err)
  const close = () => { overlay.remove(); S.modal = null }
  const ok = h('button', { class: `btn ${danger ? 'red' : 'primary'}`, text: submit || t('confirm'), onclick: async () => {
    const values = {}
    for (const f of fields) values[f.key] = f.type === 'number' ? Number(inputs[f.key].value) : inputs[f.key].value
    ok.disabled = true
    const res = await onSubmit(values)
    ok.disabled = false
    if (res && res.ok === false) err.textContent = errText(res)
    else close()
  } })
  const overlay = h('div', { class: 'overlay', onmousedown: e => { if (e.target === overlay) close() } },
    h('div', { class: 'modal' }, h('div', { class: 'modal-head', text: title }), body,
      h('div', { class: 'modal-foot' }, h('button', { class: 'btn', text: t('cancel'), onclick: close }), ok)))
  S.modal = { close }
  document.getElementById('modal-root').append(overlay)
  const first = body.querySelector('input:not([readonly]), textarea, select')
  if (first) first.focus()
  return { inputs }
}
const confirmBox = (title, text, onYes, danger = true) => modal({ title, text, danger, onSubmit: onYes })

/* ------------------------------------------------------------------ shell */
const TABS = [
  ['dashboard', () => true], ['players', () => can('players')], ['tools', () => true],
  ['items', () => can('items') && S.d.inventory], ['bans', () => can('bans')], ['logs', () => can('logs')], ['server', () => can('serverinfo') || can('resources') || can('announce')],
  ['economy', () => can('economy')], ['anticheat', () => can('anticheat')],
]
// Stroke icons (24x24). Built with createElementNS so no HTML is ever parsed.
const PATHS = {
  dashboard: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  players: ['M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2', 'M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M21 21v-2a4 4 0 0 0-3-3.9', 'M16 3.1a4 4 0 0 1 0 7.8'],
  tools: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z'],
  items: ['M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z', 'M3.3 7 12 12l8.7-5', 'M12 22V12'],
  bans: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M4.9 4.9l14.2 14.2'],
  logs: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h8'],
  server: ['M4 3h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M4 14h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z', 'M7 6.5h.01', 'M7 17.5h.01'],
  economy: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M15 9.5a3 2 0 0 0-3-1.5c-1.7 0-3 .8-3 2s1.3 1.6 3 2 3 .8 3 2-1.3 2-3 2a3 2 0 0 1-3-1.5', 'M12 6v2', 'M12 16v2'],
  anticheat: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M9 12l2 2 4-4'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  box: ['M12 2l9 5v10l-9 5-9-5V7z'],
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
      h('div', { class: 'navs' }, tabs.map(([k]) => h('button', { class: k === S.tab ? 'nav on' : 'nav', onclick: () => { S.tab = k; render() } }, icon(k), h('span', { text: t('tab_' + k) })))),
      h('div', { class: 'me' }, h('div', { class: 'avatar', text: (S.d.self.name || '?').slice(0, 1).toUpperCase() }),
        h('div', { class: 'who' }, h('b', { text: S.d.self.name }), h('span', { class: `badge ${S.d.level >= 2 ? 'admin' : 'mod'}`, text: t(S.d.level >= 2 ? 'level_admin' : 'level_mod') })))),
    h('div', { class: 'main' },
      h('div', { class: 'top' }, h('h2', {}, icon(S.tab, 20), h('span', { text: t('tab_' + S.tab) })), h('button', { class: 'btn icon-btn', title: 'Esc', onclick: () => post('close') }, icon('close', 16))),
      content))
  const views = { dashboard: viewDashboard, players: viewPlayers, tools: viewTools, items: viewItems, bans: viewBans, logs: viewLogs, server: viewServer, economy: viewEconomy, anticheat: viewAnticheat }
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
  listBox.replaceChildren(...rows.map(p => h('div', { class: p.id === S.sel ? 'item on' : 'item', onclick: () => { S.sel = p.id; S.detail = null; renderPlayerList(); renderDetail(); loadDetail(p.id) } },
    h('div', { class: 't' }, h('span', { class: 'pname' }, h('span', { class: 'avatar sm', text: (p.name || '?').slice(0, 1).toUpperCase() }), h('span', { text: p.name }), h('span', { class: 'pid', text: p.id })), p.staff ? h('span', { class: `badge ${p.staff >= 2 ? 'admin' : 'mod'}`, text: t(p.staff >= 2 ? 'level_admin' : 'level_mod') }) : null),
    h('div', { class: 's', text: p.char ? `${p.char.trim()} · ${p.job || ''}` : t('no_character') }))))
  if (!rows.length) listBox.append(h('div', { class: 'empty', text: t('empty') }))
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
    [t('cash'), p.money ? money(p.money.cash) : '-'], [t('bank'), p.money ? money(p.money.bank) : '-'],
    [t('health'), p.dead ? t('dead') : (p.health ?? '-')], [t('coords'), c ? `${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${c.z.toFixed(1)}` : '-'], [t('bucket'), p.bucket],
  ]
  const needs = p.hunger !== undefined ? h('div', { class: 'grid c2 mt' },
    h('div', {}, h('span', { class: 'dim', text: t('hunger') }), meter(p.hunger)), h('div', {}, h('span', { class: 'dim', text: t('thirst') }), meter(p.thirst))) : null
  const self = p.id === S.d.self.id
  const btn = (key, label, fn, cls = '') => can(key) ? h('button', { class: `btn ${cls}`, text: label, onclick: fn }) : null
  const doAct = async (action, data) => { const r = report(await call('act', action, p.id, data || {})); loadDetail(p.id, true); return r }
  const group = (title, ...buttons) => buttons.filter(Boolean).length ? h('div', { class: 'card' }, h('h3', { text: title }), h('div', { class: 'actions' }, buttons)) : null
  detailBox.replaceChildren(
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
    can('players') ? h('div', { class: 'card' }, h('h3', { text: t('identifiers') }), h('div', { class: 'kv', style: 'grid-template-columns:1fr' }, (p.identifiers || []).map(i => h('div', { class: 'v dim', text: i })))) : null)
}

const DURATIONS = [[1, 'dur_1h'], [24, 'dur_1d'], [168, 'dur_7d'], [720, 'dur_30d'], [0, 'dur_perm']]
const durationOptions = () => DURATIONS.map(([v, k]) => ({ value: String(v), label: t(k) }))

function textModal(p, action) {
  modal({ title: `${t('act_' + action)}: ${p.name}`, fields: [{ key: 'text', label: t('text'), max: 200 }],
    onSubmit: async v => report(await call('act', action, p.id, { text: v.text })) })
}
function banModal(p) {
  modal({ title: `${t('act_ban')}: ${p.name}`, danger: true,
    fields: [{ key: 'reason', label: t('reason') }, { key: 'hours', label: t('duration'), type: 'select', options: durationOptions(), value: '0' }],
    onSubmit: async v => { const r = await call('act', 'ban', p.id, { reason: v.reason, hours: Number(v.hours) }); if (r.ok) { report(r); refreshPlayers() } return r } })
}
function jobModal(p) {
  const jobs = S.d.jobs
  const gradeOptions = name => (jobs.find(j => j.name === name)?.grades || []).map(g => ({ value: String(g.grade), label: `${g.grade} - ${g.label}` }))
  const refill = (value, inputs) => inputs.grade.replaceChildren(...gradeOptions(value).map(o => h('option', { value: o.value, text: o.label })))
  const first = p.job_name && jobs.some(j => j.name === p.job_name) ? p.job_name : jobs[0]?.name
  const m = modal({ title: `${t('act_setjob')}: ${p.name}`,
    fields: [{ key: 'mode', label: t('mode'), type: 'select', options: [{ value: 'set', label: t('job_mode_set') }, { value: 'add', label: t('job_mode_add') }, { value: 'remove', label: t('job_mode_remove') }] },
      { key: 'job', label: t('job'), type: 'select', options: jobs.map(j => ({ value: j.name, label: `${j.label} (${j.name})` })), value: first, onChange: refill },
      { key: 'grade', label: t('grade'), type: 'select', options: gradeOptions(first) }],
    onSubmit: async v => { const r = await call('act', 'setjob', p.id, { mode: v.mode, job: v.job, grade: Number(v.grade) }); if (r.ok) { report(r); loadDetail(p.id, true) } return r } })
  m.inputs.grade.value = String(p.grade ?? 0)
}
function moneyModal(p) {
  modal({ title: `${t('act_money')}: ${p.name}`,
    fields: [{ key: 'account', label: t('account'), type: 'select', options: [{ value: 'cash', label: t('cash') }, { value: 'bank', label: t('bank') }] },
      { key: 'mode', label: t('mode'), type: 'select', options: [{ value: 'add', label: t('mode_add') }, { value: 'remove', label: t('mode_remove') }] },
      { key: 'amount', label: t('amount'), type: 'number', min: 1, value: 1000 }],
    onSubmit: async v => { const r = await call('act', 'money', p.id, v); if (r.ok) { report(r); loadDetail(p.id, true) } return r } })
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
      const ta = h('textarea', { value: r.text })
      document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove()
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
  box.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, search), h('button', { class: 'btn primary', text: t('item_new'), onclick: () => itemEditor(null) })), chips, table)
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
      h('tr', {}, ['item_name', 'item_label', 'item_category', 'item_weight', 'item_stack', ''].map(k => h('th', { text: k ? t(k) : '' }))),
      rows.map(i => h('tr', {}, h('td', { text: i.name }), h('td', { text: i.label }), h('td', {}, h('span', { class: i.category ? 'badge' : 'badge dim', text: catLabel(catOf(i)) })), h('td', { text: i.weight }), h('td', { text: i.stack }),
        h('td', { class: 'nowrap' }, h('div', { class: 'row' },
          h('button', { class: 'btn small', text: t('edit'), onclick: () => itemEditor(i) }),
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

const catOf = i => i.category || i.auto || 'misc'
const catLabel = c => { const k = 'cat_' + c; const v = t(k); return v === k ? c : v }

function itemEditor(item) {
  const isNew = !item
  modal({ title: t(isNew ? 'item_new' : 'item_edit'),
    fields: [
      { key: 'name', label: t('item_name'), value: item?.name || '', readonly: !isNew, max: 50 },
      { key: 'label', label: t('item_label'), value: item?.label || '', max: 100 },
      { key: 'weight', label: t('item_weight'), type: 'number', value: item?.weight ?? 100, min: 0 },
      { key: 'stack', label: t('item_stack'), type: 'number', value: item?.stack ?? 10, min: 1 },
      { key: 'category', label: t('item_category'), value: item?.category || '', list: (S.itemCategories || []).map(c => c), listLabel: catLabel, hint: t('item_category_hint') },
      { key: 'description', label: t('item_desc'), value: item?.description || '', max: 1000 },
      { key: 'image', label: t('item_image'), value: item?.image || '', max: 200 },
      { key: 'degrade', label: t('item_degrade'), type: 'number', value: item?.degrade || 0, min: 0 },
      { key: 'advanced', label: t('item_advanced'), type: 'textarea', rows: 9, value: item?.advanced || '', hint: t('item_hint') },
    ],
    onSubmit: async v => {
      const r = await call('itemSave', v.name.trim(), { label: v.label, weight: v.weight, stack: v.stack, category: v.category.trim(), description: v.description, image: v.image, degrade: v.degrade, advanced: v.advanced }, isNew)
      if (r.ok) { report(r); if (S.reloadItems) await S.reloadItems() }
      return r
    } })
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

/* ------------------------------------------------------------------ server */
async function viewServer(box, token) {
  const [info, dens, res] = await Promise.all([can('serverinfo') ? call('serverinfo') : null, can('density') ? call('density') : null, can('resources') ? call('resources') : null])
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
    S.tab = 'dashboard'; S.sel = null; S.detail = null; S.items = null; S.itemNames = null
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

async function viewEconomy(box, token) {
  const hours = S.ecoHours || 24
  const [res, statsRes] = await Promise.all([call('economy', hours), call('economyStats', hours)])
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
          { label: t('eco_g_bank'), color: '#a78bfa', values: gs.history.map(p => p.bank) }], 3600)),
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

async function viewAnticheat(box, token) {
  const res = await call('anticheat')
  if (token !== renderToken) return
  if (!res?.ok) return box.append(h('div', { class: 'card', text: errText(res) }))
  box.append(h('div', { class: 'grid c3' }, stat(t('ac_detections'), String(res.stats.detections), 'anticheat'), stat(t('ac_kicks'), String(res.stats.kicks), 'user'), stat(t('ac_bans'), String(res.stats.bans), 'bans')))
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
    res.recent.length ? h('table', { class: 'mt' }, h('tr', {}, [t('ac_when'), t('ac_player'), t('ac_check'), t('ac_details'), t('ac_points'), t('ac_action')].map(x => h('th', { text: x }))),
      res.recent.map(r => h('tr', {}, h('td', { class: 'dim', text: when(r.created) }), h('td', { text: r.name }), h('td', { text: r.check_name }), h('td', { class: 'dim', text: r.details }),
        h('td', { text: String(r.points) }), h('td', {}, h('span', { class: 'badge', text: r.action })))))
      : h('div', { class: 'dim', text: t('ac_none') })))
}
