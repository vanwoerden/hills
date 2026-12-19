// Reads a GitHub Project (v2) through the GraphQL API, in the browser, with the user's token.
// Normalizes it into the shape buildModel() in lib.js expects.
import { parseScopeTasks } from './lib.js'

const API = 'https://api.github.com/graphql'

async function gql(token, query, variables = {}) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  })
  if (res.status === 401) throw new Error('GitHub refused the token (401). Check it and its scopes.')
  const json = await res.json()
  if (!json.data && json.errors) throw new Error(json.errors.map(e => e.message).join('; '))
  return json
}

const ISSUE_FIELDS = `
  id number title url closed stateReason closedAt createdAt body
  repository { nameWithOwner }
  comments(last: 100) { nodes { body createdAt url author { login } } }`

const SCOPE_FIELDS = `
  id number title url closed stateReason closedAt createdAt
  repository { nameWithOwner }
  comments(last: 100) { nodes { body createdAt url author { login } } }`

const fieldValue = name => `${name.toLowerCase()}: fieldValueByName(name: "${name}") {
  ... on ProjectV2ItemFieldSingleSelectValue { name optionId }
  ... on ProjectV2ItemFieldIterationValue { iterationId title startDate duration }
}`

function projectQuery(ownerType) {
  return `query($owner: String!, $number: Int!, $after: String) {
    ${ownerType}(login: $owner) {
      projectV2(number: $number) {
        title url
        cycle: field(name: "Cycle") {
          __typename
          ... on ProjectV2IterationField { configuration {
            iterations { id title startDate duration }
            completedIterations { id title startDate duration } } }
          ... on ProjectV2SingleSelectField { options { id name } }
        }
        items(first: 100, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes {
            ${fieldValue('Kind')}
            ${fieldValue('Appetite')}
            ${fieldValue('Cycle')}
            content {
              __typename
              ... on Issue { ${ISSUE_FIELDS} }
              ... on DraftIssue { id title body createdAt }
            }
          }
        }
      }
    }
  }`
}

function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function cyclesFrom(field) {
  if (!field) return []
  if (field.__typename === 'ProjectV2IterationField') {
    const all = [...field.configuration.completedIterations, ...field.configuration.iterations]
    return all
      .map(i => ({ id: i.id, title: i.title, startDate: i.startDate, endDate: addDays(i.startDate, i.duration) }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
  }
  return (field.options ?? []).map(o => ({ id: o.id, title: o.name }))
}

function normalizeIssue(c) {
  if (!c) return null
  return {
    id: c.id,
    number: c.number ?? null,
    title: c.title,
    url: c.url ?? null,
    closed: !!c.closed,
    stateReason: c.stateReason ?? null,
    closedAt: c.closedAt ?? null,
    createdAt: c.createdAt ?? null,
    repo: c.repository?.nameWithOwner ?? null,
    body: c.body ?? '',
    comments: c.comments?.nodes ?? [],
  }
}

async function loadScopes(token, bet) {
  const scopes = []
  const seen = new Set()
  const push = s => { if (s && !seen.has(s.id)) { seen.add(s.id); scopes.push(s) } }

  // Sub-issues (GitHub's current way of tracking work under an issue).
  try {
    const r = await gql(token, `query($id: ID!) { node(id: $id) { ... on Issue {
      subIssues(first: 50) { nodes { ${SCOPE_FIELDS} } } } } }`, { id: bet.id })
    for (const n of r.data?.node?.subIssues?.nodes ?? []) push(normalizeIssue(n))
  } catch { /* older API without subIssues: fall back to the task list only */ }

  // Task list under the bet's "Scope" heading: issue references and plain text tasks.
  const tasks = parseScopeTasks(bet.body, bet.repo)
  const refs = tasks.filter(t => t.ref && t.ref.repo)
  if (refs.length) {
    const parts = refs.map((t, i) => {
      const [owner, name] = t.ref.repo.split('/')
      return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
        issue(number: ${t.ref.number}) { ${SCOPE_FIELDS} } }`
    })
    const r = await gql(token, `query { ${parts.join('\n')} }`)
    refs.forEach((_, i) => push(normalizeIssue(r.data?.[`r${i}`]?.issue)))
  }
  tasks.filter(t => !t.ref).forEach((t, i) => push({
    id: `${bet.id}-task-${i}`, title: t.title, closed: t.closed, text: true, comments: [],
  }))
  return scopes
}

/** Load and normalize a project. ownerType is tried as user, then organization. */
export async function loadProject({ token, owner, number, onProgress = () => {} }) {
  let ownerType = null
  let project = null
  const items = []
  for (const type of ['user', 'organization']) {
    let after = null
    try {
      do {
        const r = await gql(token, projectQuery(type), { owner, number: Number(number), after })
        const p = r.data?.[type]?.projectV2
        if (!p) break
        project = p
        ownerType = type
        items.push(...p.items.nodes)
        after = p.items.pageInfo.hasNextPage ? p.items.pageInfo.endCursor : null
      } while (after)
    } catch (e) {
      if (type === 'organization' || /token/.test(e.message)) throw e
    }
    if (project) break
  }
  if (!project) throw new Error(`No project ${number} found for ${owner}, or the token cannot read it.`)

  const normalized = []
  const bets = items.filter(n => n.kind?.name === 'Bet' && n.content?.__typename === 'Issue')
  let done = 0
  for (const n of items) {
    if (!n.content || !['Pitch', 'Bet'].includes(n.kind?.name)) continue
    const issue = normalizeIssue(n.content)
    const entry = {
      kind: n.kind.name,
      appetite: n.appetite?.name ?? null,
      cycleId: n.cycle?.iterationId ?? n.cycle?.optionId ?? null,
      issue,
      scopes: [],
    }
    if (entry.kind === 'Bet' && n.content.__typename === 'Issue') {
      entry.scopes = await loadScopes(token, issue)
      onProgress(++done, bets.length)
    }
    normalized.push(entry)
  }
  return { title: project.title, url: project.url, ownerType, cycles: cyclesFrom(project.cycle), items: normalized }
}
