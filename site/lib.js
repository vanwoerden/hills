// Pure logic for the hill chart: no DOM, no network. Tested in test/lib.test.js.
// Follows the Shape It model: Project items have Kind (Pitch | Bet), Appetite and Cycle;
// a bet's scopes are its tracked issues and the tasks under its "Scope" heading;
// a scope's place on the hill is its latest "/progress N" comment, and 100 once closed.

/** Percentage from one comment, or null when it is not a /progress comment. */
export function parsePercentage(text = '') {
  const m = String(text).match(/^\s*\/progress\s+(\d+)/)
  if (!m) return null
  return Math.max(0, Math.min(100, Number(m[1])))
}

/** The message after "/progress N", on the same line or below it. */
export function parseProgressMessage(text = '') {
  return String(text).replace(/^\s*\/progress\s+\d+[ \t]*/, '').trim()
}

/** Every /progress update in a list of comments, oldest first. */
export function progressHistory(comments = []) {
  return comments
    .map(c => ({ c, percentage: parsePercentage(c.body) }))
    .filter(x => x.percentage !== null)
    .map(({ c, percentage }) => ({
      percentage,
      message: parseProgressMessage(c.body),
      createdAt: c.createdAt,
      author: c.author?.login ?? null,
      url: c.url ?? null,
    }))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
}

/** Where a scope sits: 100 when closed, else its latest /progress, else 0. */
export function scopePercentage(scope) {
  if (scope.closed) return 100
  const h = progressHistory(scope.comments)
  return h.length ? h[h.length - 1].percentage : 0
}

/** The text under a "Scope" heading (## or ###), up to the next heading. */
export function scopeSection(body = '') {
  const lines = String(body).split(/\r?\n/)
  const start = lines.findIndex(l => /^#{2,4}\s*Scope\s*$/i.test(l.trim()))
  if (start === -1) return ''
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(l => /^#{1,4}\s/.test(l.trim()))
  return (end === -1 ? rest : rest.slice(0, end)).join('\n')
}

const ISSUE_REF = /^(?:https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)|(?:([\w.-]+)\/([\w.-]+))?#(\d+))(?:\s|$)/

/**
 * Task-list lines in the Scope section. An item that is an issue reference
 * ("#12", "owner/repo#12" or an issue URL) becomes { ref }, any other becomes a text task.
 */
export function parseScopeTasks(body, defaultRepo) {
  const out = []
  for (const line of scopeSection(body).split('\n')) {
    const m = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+?)\s*$/)
    if (!m) continue
    const closed = m[1].toLowerCase() === 'x'
    const text = m[2]
    const r = text.match(ISSUE_REF)
    if (r) {
      const repo = r[1] ? `${r[1]}/${r[2]}` : r[4] ? `${r[4]}/${r[5]}` : defaultRepo
      out.push({ ref: { repo, number: Number(r[3] ?? r[6]) }, closed })
    } else {
      out.push({ title: text, closed })
    }
  }
  return out
}

export const PALETTE = ['#2f6fdb', '#d9742b', '#1f9d74', '#b14fc4', '#c9a227', '#3aa6c4', '#d1495b', '#6d7a8c']

/**
 * Turn normalized project data into cycles, bets and pitches.
 * input: { cycles: [{ id, title, startDate?, endDate? }], items: [{ kind, appetite, cycleId, issue, scopes }] }
 * issue / scope: { id, number, title, url, closed, stateReason, closedAt, createdAt, comments, text? }
 */
export function buildModel(input) {
  const cycles = [...(input.cycles ?? [])]
  const bets = []
  const pitches = []
  for (const item of input.items ?? []) {
    const base = { ...item.issue, appetite: item.appetite ?? null, cycleId: item.cycleId ?? null }
    if (item.kind === 'Pitch') { pitches.push(base); continue }
    if (item.kind !== 'Bet') continue
    const scopes = (item.scopes ?? []).map((s, i) => {
      const history = s.text ? [] : progressHistory(s.comments)
      return {
        ...s,
        percentage: scopePercentage(s),
        history,
        notPlanned: s.closed && s.stateReason === 'NOT_PLANNED',
        color: PALETTE[i % PALETTE.length],
      }
    })
    const progress = scopes.length ? scopes.reduce((a, s) => a + s.percentage, 0) / scopes.length : 0
    bets.push({ ...base, scopes, progress })
  }
  return { cycles, bets, pitches }
}

/** The cycle running today, else the latest one that started, else the first. */
export function currentCycle(cycles, today = new Date()) {
  const t = today.toISOString().slice(0, 10)
  const dated = cycles.filter(c => c.startDate)
  return dated.find(c => c.startDate <= t && (!c.endDate || t < c.endDate))
    ?? [...dated].reverse().find(c => c.startDate <= t)
    ?? cycles[cycles.length - 1]
    ?? null
}

/** Height of the hill (0..1) at a percentage: a bell that peaks at 50. */
export function hillY(percentage) {
  return Math.sin((Math.PI * percentage) / 100) ** 2
}

/** SVG path of the hill across width w and height h (y grows downwards). */
export function hillPath(w, h, steps = 100) {
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const p = (i / steps) * 100
    d += `${i ? 'L' : 'M'}${((p / 100) * w).toFixed(1)},${(h - hillY(p) * h).toFixed(1)}`
  }
  return d
}

/** Dot positions on the hill; dots within 4 points of each other are stacked upwards. */
export function placeDots(scopes, w, h, r = 9) {
  const sorted = scopes.map((s, i) => ({ s, i })).sort((a, b) => a.s.percentage - b.s.percentage)
  const out = new Array(scopes.length)
  let lastP = -Infinity
  let stack = 0
  for (const { s, i } of sorted) {
    stack = s.percentage - lastP <= 4 ? stack + 1 : 0
    lastP = s.percentage
    out[i] = { x: (s.percentage / 100) * w, y: h - hillY(s.percentage) * h - stack * (r * 2 + 2) }
  }
  return out
}
