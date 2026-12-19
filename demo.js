// Invented sample data in the shape loadProject() returns, for trying the page without a token.
const day = n => new Date(Date.now() + n * 864e5).toISOString()
const date = n => day(n).slice(0, 10)
const c = (n, body, login = 'demo') => ({ body, createdAt: day(n), url: null, author: { login } })
let id = 0
const scope = (title, comments = [], extra = {}) => ({ id: `s${++id}`, title, url: null, closed: false, comments, ...extra })

export function demoProject() {
  id = 0
  return {
    title: 'Demo project',
    url: null,
    cycles: [
      { id: 'c1', title: 'Cycle 1', startDate: date(-62), endDate: date(-20) },
      { id: 'c2', title: 'Cycle 2', startDate: date(-18), endDate: date(24) },
    ],
    items: [
      {
        kind: 'Bet', appetite: '🦑 Big', cycleId: 'c2',
        issue: { id: 'b1', number: 12, title: 'New onboarding flow', url: null, createdAt: day(-30) },
        scopes: [
          scope('Sign-up form', [c(-9, '/progress 30 Testing two approaches'), c(-2, '/progress 70 Validation done, styling left')]),
          scope('Welcome email', [c(-4, '/progress 40 Unsure which email service to use')]),
          scope('Analytics events', [], { closed: true, closedAt: day(-3) }),
          scope('Team invites', [c(-1, '/progress 15 Figuring out permissions')]),
          scope('Help page', []),
        ],
      },
      {
        kind: 'Bet', appetite: '🐇 Small', cycleId: 'c2',
        issue: { id: 'b2', number: 15, title: 'Search improvements', url: null, createdAt: day(-25) },
        scopes: [
          scope('Empty states', [c(-6, '/progress 85 Copy reviewed')]),
          scope('Result caching', [c(-5, '/progress 55 Over the hill: approach is clear')]),
          scope('Advanced filters', [], { closed: true, stateReason: 'NOT_PLANNED', closedAt: day(-7) }),
        ],
      },
      {
        kind: 'Bet', appetite: '🐂 Medium', cycleId: 'c1',
        issue: { id: 'b3', number: 8, title: 'Account settings', url: null, createdAt: day(-70) },
        scopes: [scope('Profile page', [], { closed: true, closedAt: day(-30) }), scope('Password reset', [], { closed: true, closedAt: day(-25) })],
      },
      { kind: 'Pitch', appetite: '🐂 Medium', issue: { id: 'p1', title: 'Weekly digest email', url: null, createdAt: day(-3) } },
      { kind: 'Pitch', appetite: null, issue: { id: 'p2', title: 'Dark mode', url: null, createdAt: day(-1) } },
    ],
  }
}
