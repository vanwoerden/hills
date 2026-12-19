import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePercentage, parseProgressMessage, progressHistory, scopePercentage, parseScopeTasks, buildModel, currentCycle, hillY, placeDots } from '../site/lib.js'
import { demoProject } from '../site/demo.js'

test('parsePercentage reads /progress and clamps', () => {
  assert.equal(parsePercentage('/progress 40 still figuring out'), 40)
  assert.equal(parsePercentage('/progress 250'), 100)
  assert.equal(parsePercentage('  /progress 5\n\nnotes'), 5)
  assert.equal(parsePercentage('we are at /progress 40'), null)
  assert.equal(parsePercentage('nice work'), null)
})

test('parseProgressMessage keeps single and multiline messages', () => {
  assert.equal(parseProgressMessage('/progress 40 We have an idea'), 'We have an idea')
  assert.equal(parseProgressMessage('/progress 50\n\n* figured out\n* library chosen'), '* figured out\n* library chosen')
})

test('scope percentage: latest /progress, 100 when closed, 0 without updates', () => {
  const comments = [
    { body: '/progress 60 later', createdAt: '2026-03-02T00:00:00Z' },
    { body: 'unrelated', createdAt: '2026-03-03T00:00:00Z' },
    { body: '/progress 20 earlier', createdAt: '2026-03-01T00:00:00Z' },
  ]
  assert.deepEqual(progressHistory(comments).map((h) => h.percentage), [20, 60])
  assert.equal(scopePercentage({ closed: false, comments }), 60)
  assert.equal(scopePercentage({ closed: true, comments }), 100)
  assert.equal(scopePercentage({ closed: false, comments: [] }), 0)
})

test('parseScopeTasks reads the Scope section of a pitch-template issue', () => {
  const body = [
    '### Problem', 'Plans are 2D.', '- [ ] not a scope',
    '### Scope', '- [ ] #12', '- [x] other/repo#3', '- [ ] https://github.com/a/b/issues/7', '- [ ] Write docs', '* [X] Ship it',
    '### Out of bounds', '- [ ] #99',
  ].join('\n')
  assert.deepEqual(parseScopeTasks(body, 'me/home'), [
    { ref: { repo: 'me/home', number: 12 }, closed: false },
    { ref: { repo: 'other/repo', number: 3 }, closed: true },
    { ref: { repo: 'a/b', number: 7 }, closed: false },
    { title: 'Write docs', closed: false },
    { title: 'Ship it', closed: true },
  ])
  assert.deepEqual(parseScopeTasks('no scope here', 'me/home'), [])
})

test('buildModel splits bets and pitches and averages bet progress', () => {
  const m = buildModel(demoProject())
  assert.equal(m.pitches.length, 2)
  assert.equal(m.bets.length, 3)
  const b = m.bets[0]
  assert.deepEqual(b.scopes.map((s) => s.percentage), [70, 40, 100, 15, 0])
  assert.equal(b.progress, 45)
  assert.equal(m.bets[1].scopes[2].notPlanned, true)
})

test('currentCycle picks the running cycle', () => {
  const cycles = [
    { id: 'a', startDate: '2026-01-01', endDate: '2026-02-12' },
    { id: 'b', startDate: '2026-02-15', endDate: '2026-03-29' },
  ]
  assert.equal(currentCycle(cycles, new Date('2026-03-01')).id, 'b')
  assert.equal(currentCycle(cycles, new Date('2026-02-13')).id, 'a')
  assert.equal(currentCycle([{ id: 'x' }, { id: 'y' }]).id, 'y')
})

test('hill peaks at 50 and stacks nearby dots', () => {
  assert.equal(hillY(0), 0)
  assert.equal(hillY(50), 1)
  assert.ok(Math.abs(hillY(25) - hillY(75)) < 1e-9)
  const dots = placeDots([{ percentage: 30 }, { percentage: 32 }, { percentage: 80 }], 800, 170)
  assert.equal(dots[0].x, 240)
  assert.ok(dots[1].y < dots[0].y - 15)
})
