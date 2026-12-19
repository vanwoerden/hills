import { buildModel, currentCycle, hillPath, placeDots } from './lib.js'
import { loadProject } from './github.js'
import { demoProject } from './demo.js'

const $ = s => document.querySelector(s)
const app = $('#app')
const form = $('#settings')
const KEY = 'hill-chart-settings'
const TOKEN = 'hill-chart-token'

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const fmtDate = d => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const link = (url, text) => (url ? `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(text)}</a>` : esc(text))

let state = { model: null, cycleId: null, title: '' }

// ---------- settings ----------
function readSettings() {
  const params = new URLSearchParams(location.search)
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}')
  return {
    owner: params.get('owner') ?? saved.owner ?? '',
    number: params.get('project') ?? saved.number ?? '',
    token: sessionStorage.getItem(TOKEN) ?? localStorage.getItem(TOKEN) ?? '',
    remember: !!localStorage.getItem(TOKEN),
    demo: params.has('demo'),
  }
}

function fillForm(s) {
  form.owner.value = s.owner
  form.number.value = s.number
  form.token.value = s.token
  form.remember.checked = s.remember
}

$('#settings-toggle').onclick = () => { form.hidden = !form.hidden }
$('#forget').onclick = () => {
  localStorage.removeItem(TOKEN); sessionStorage.removeItem(TOKEN); form.token.value = ''
}
$('#demo').onclick = () => { form.hidden = true; show(demoProject(), 'Demo') }

form.onsubmit = async e => {
  e.preventDefault()
  const owner = form.owner.value.trim()
  const number = form.number.value.trim()
  const token = form.token.value.trim()
  localStorage.setItem(KEY, JSON.stringify({ owner, number }))
  sessionStorage.setItem(TOKEN, token)
  if (form.remember.checked) localStorage.setItem(TOKEN, token); else localStorage.removeItem(TOKEN)
  history.replaceState(null, '', `?owner=${encodeURIComponent(owner)}&project=${encodeURIComponent(number)}`)
  await load({ owner, number, token })
}

async function load({ owner, number, token }) {
  if (!token) { form.hidden = false; app.innerHTML = '<p class="muted">Add a token to load the project.</p>'; return }
  form.hidden = true
  app.innerHTML = '<p class="muted">Loading project…</p>'
  try {
    const data = await loadProject({
      token, owner, number,
      onProgress: (n, total) => { app.innerHTML = `<p class="muted">Loading scopes: bet ${n} of ${total}…</p>` },
    })
    show(data, data.title)
  } catch (err) {
    form.hidden = false
    app.innerHTML = `<p class="error">${esc(err.message)}</p>`
  }
}

// ---------- rendering ----------
function show(data, title) {
  state.model = buildModel(data)
  state.title = title
  state.url = data.url
  const c = currentCycle(state.model.cycles)
  state.cycleId = c?.id ?? null
  render()
}

function render() {
  const { model, cycleId } = state
  $('#project-title').innerHTML = state.title ? `· ${link(state.url, state.title)}` : ''
  if (!model.cycles.length) {
    app.innerHTML = '<p class="error">This project has no Cycle field with cycles in it yet.</p>' + pitchesHtml(model.pitches)
    return
  }
  const cycle = model.cycles.find(c => c.id === cycleId) ?? model.cycles[0]
  const bets = model.bets.filter(b => b.cycleId === cycle.id)
  app.innerHTML = `
    <nav class="cycles">${model.cycles.map(c => `
      <button type="button" data-cycle="${esc(c.id)}" class="${c.id === cycle.id ? '' : 'ghost'}">${esc(c.title)}</button>`).join('')}
    </nav>
    ${cycleHead(cycle, bets)}
    ${bets.length ? bets.map(betHtml).join('') : '<p class="muted">No bets in this cycle.</p>'}
    ${updatesHtml(bets)}
    ${pitchesHtml(model.pitches)}`
  app.querySelectorAll('[data-cycle]').forEach(b => { b.onclick = () => { state.cycleId = b.dataset.cycle; render() } })
}

function cycleHead(cycle, bets) {
  let when = ''
  if (cycle.startDate) {
    const end = new Date(`${cycle.endDate}T00:00:00`)
    const days = Math.ceil((end - new Date()) / 864e5)
    const left = days > 0 ? `${Math.floor(days / 7) ? `${Math.floor(days / 7)} wk ` : ''}${days % 7 ? `${days % 7} d` : ''} left` : 'ended'
    when = `<span class="muted">${fmtDate(cycle.startDate)} – ${fmtDate(new Date(end - 864e5))} · ${left}</span>`
  }
  const avg = bets.length ? Math.round(bets.reduce((a, b) => a + b.progress, 0) / bets.length) : 0
  return `<div class="cycle-head"><h2>${esc(cycle.title)}</h2>${when}<span class="muted">${bets.length} bet${bets.length === 1 ? '' : 's'} · ${avg}% overall</span></div>`
}

function hillSvg(scopes) {
  const W = 800, H = 170, PAD = 24, TOP = 40
  const dots = placeDots(scopes, W, H)
  const circles = scopes.map((s, i) => {
    const { x, y } = dots[i]
    const anchor = x > W - 120 ? 'end' : x < 120 ? 'start' : 'middle'
    const tx = anchor === 'end' ? x + 4 : anchor === 'start' ? x - 4 : x
    return `<a href="${esc(s.url ?? '#')}" target="_blank" rel="noreferrer">
      <title>${esc(s.title)} · ${s.percentage}%</title>
      <circle cx="${x}" cy="${y}" r="9" fill="${s.color}" class="${s.notPlanned ? 'dropped' : ''}"/>
      <text class="label" x="${tx}" y="${y - 14}" text-anchor="${anchor}">${esc(trim(s.title, 28))}</text></a>`
  }).join('')
  return `<svg class="hill" viewBox="${-PAD} ${-TOP} ${W + PAD * 2} ${H + TOP + 34}" role="img" aria-label="Hill chart">
    <line class="base" x1="0" y1="${H}" x2="${W}" y2="${H}"/>
    <line class="mid" x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}"/>
    <path class="curve" d="${hillPath(W, H)}"/>
    <text x="${W / 4}" y="${H + 24}" text-anchor="middle">Figuring things out</text>
    <text x="${(W * 3) / 4}" y="${H + 24}" text-anchor="middle">Making it happen</text>
    ${circles}</svg>`
}

const trim = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

function scopeRow(s) {
  const last = s.history.at(-1)
  const note = s.text ? 'Task in the bet’s scope list'
    : s.notPlanned ? 'Closed as not planned'
    : s.closed ? `Done ${fmtDate(s.closedAt)}`
    : last ? `${trim(last.message || 'Progress update', 120)} · ${fmtDate(last.createdAt)}`
    : 'No /progress update yet'
  return `<tr><td><span class="dot" style="background:${s.color}"></span>${link(s.url, s.title)}
    <div class="note">${esc(note)}</div></td><td class="num">${s.percentage}%</td></tr>`
}

function betHtml(b) {
  return `<section class="bet">
    <div class="bet-head"><h3>${link(b.url, b.title)}</h3>${b.appetite ? `<span class="badge">${esc(b.appetite)}</span>` : ''}
      <span class="pct">${Math.round(b.progress)}%</span></div>
    <div class="bar"><div style="width:${b.progress}%"></div></div>
    ${b.scopes.length ? hillSvg(b.scopes) + `<table class="scopes">${b.scopes.map(scopeRow).join('')}</table>`
      : '<p class="muted">No scopes yet. Add tasks under the bet’s Scope heading, or issues that say “Related to #' + esc(b.number) + '”.</p>'}
  </section>`
}

function updatesHtml(bets) {
  const all = bets.flatMap(b => b.scopes.flatMap(s => s.history.map(h => ({ ...h, scope: s, bet: b }))))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 15)
  if (!all.length) return ''
  return `<h2>Latest updates</h2><ul class="updates">${all.map(u => `<li>
    <span class="dot" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${u.scope.color};margin-right:6px"></span>
    <b>${esc(u.scope.title)}</b> → ${u.percentage}% ${u.message ? `· ${esc(trim(u.message, 200))}` : ''}
    <div class="when">${esc(u.author ?? '')} · ${fmtDate(u.createdAt)} · ${link(u.url, 'comment')} · ${esc(u.bet.title)}</div></li>`).join('')}</ul>`
}

function pitchesHtml(pitches) {
  if (!pitches.length) return ''
  return `<h2>Pitches <span class="muted">${pitches.length}</span></h2><ul class="pitches">${pitches.map(p => `<li>
    ${link(p.url, p.title)} ${p.appetite ? `<span class="badge">${esc(p.appetite)}</span>` : ''}
    <span class="muted">${fmtDate(p.createdAt)}</span></li>`).join('')}</ul>`
}

// ---------- start ----------
const s = readSettings()
fillForm(s)
if (s.demo) show(demoProject(), 'Demo')
else if (s.owner && s.number && s.token) load(s)
else form.hidden = false
