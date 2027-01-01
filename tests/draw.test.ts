// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import { parseDraw, parseQualifierList } from '../lib/draw'
import { scorePlayer2027 } from '../lib/scoring'
import { nameKey } from '../lib/names'

const load = (f: string) => fs.readFileSync(`tests/fixtures/${f}.wikitext`, 'utf8')
const find = (d: ReturnType<typeof parseDraw>, name: string) => {
  const p = d.players.find(x => x.key === nameKey(name))
  assert.ok(p, `${name} not found`)
  return p!
}

for (const [f, size] of [['us-open-2026', 128], ['china-open-2026', 96], ['brisbane-2026', 48], ['ningbo-2026', 28]] as const) {
  test(`${f}: ${size} players, ${size - 1} matches, every match counted once`, () => {
    const d = parseDraw(load(f))
    assert.equal(d.players.length, size)
    assert.equal(d.matches.length, size - 1)
    assert.equal(d.players.reduce((s, p) => s + p.wins, 0), size - 1)
    assert.ok(d.finished)
    assert.equal(d.players.filter(p => p.furthest === 'W').length, 1)
    assert.equal(d.players.filter(p => p.stillIn).length, 0)
  })
  test(`${f}: qualifier flags match the page's Qualifiers list (lucky losers excluded)`, () => {
    const text = load(f)
    const d = parseDraw(text)
    const listed = new Set(parseQualifierList(text).map(nameKey))
    const flagged = new Set(d.players.filter(p => p.qualifier).map(p => p.key))
    assert.deepEqual([...flagged].sort(), [...listed].filter(k => d.players.some(p => p.key === k)).sort())
  })
}

test('Slam champion: 7 wins = 33; runner-up 6 wins = 24', () => {
  const d = parseDraw(load('us-open-2026'))
  const w = d.players.find(p => p.furthest === 'W')!
  const f = d.players.find(p => p.furthest === 'F')!
  assert.equal(w.wins, 7)
  assert.equal(scorePlayer2027('GRAND_SLAM', w.wins, w.furthest), 33)
  assert.equal(f.wins, 6)
  assert.equal(scorePlayer2027('GRAND_SLAM', f.wins, f.furthest), 24)
})

test('Slam: out in the semi-final = 18, out in the quarter-final = 12', () => {
  const d = parseDraw(load('us-open-2026'))
  for (const p of d.players.filter(x => x.furthest === 'SF')) assert.equal(scorePlayer2027('GRAND_SLAM', p.wins, p.furthest), 18)
  for (const p of d.players.filter(x => x.furthest === 'QF')) assert.equal(scorePlayer2027('GRAND_SLAM', p.wins, p.furthest), 12)
})

test('500, 48 draw, champion had a bye: 5 wins = 19 (quarter-final not double counted)', () => {
  const p = find(parseDraw(load('brisbane-2026')), 'Aryna Sabalenka')
  assert.deepEqual([p.wins, p.furthest], [5, 'W'])
  assert.equal(scorePlayer2027('WTA_500', p.wins, p.furthest), 19)
})

test('500, 28 draw, champion had a bye: 4 wins = 16', () => {
  const d = parseDraw(load('ningbo-2026'))
  const w = d.players.find(p => p.furthest === 'W')!
  assert.equal(w.wins, 4)
  assert.equal(scorePlayer2027('WTA_500', w.wins, w.furthest), 16)
})

test('500, 28 draw: a seed with a bye who lost her first match scores 0', () => {
  const d = parseDraw(load('ningbo-2026'))
  const losers = d.players.filter(p => p.furthest === 'R2' && p.wins === 0)
  assert.ok(losers.length > 0)
  for (const p of losers) assert.equal(scorePlayer2027('WTA_500', p.wins, p.furthest), 0)
})

test('1000, 96 draw: seeded runner-up with a bye has 5 wins', () => {
  const p = find(parseDraw(load('china-open-2026')), 'Mirra Andreeva')
  assert.deepEqual([p.wins, p.furthest], [5, 'F'])
})

test('WTA Finals: unbeaten champion 5 wins = 27; group wins count', () => {
  const d = parseDraw(load('wta-finals-2026'), { roundRobin: true })
  const w = find(d, 'Mirra Andreeva')
  assert.deepEqual([w.wins, w.furthest], [5, 'W'])
  assert.equal(scorePlayer2027('WTA_FINALS', w.wins, w.furthest), 27)
  assert.deepEqual([find(d, 'Elina Svitolina').wins, find(d, 'Elina Svitolina').furthest], [3, 'F'])
  assert.deepEqual([find(d, 'Marta Kostyuk').wins, find(d, 'Marta Kostyuk').furthest], [0, 'RR'])
  assert.equal(find(d, 'Karolína Muchová').wins, 0) // withdrew, shares a row with her alternate
  assert.equal(d.players.filter(p => p.stillIn).length, 0)
})

test('page text is size-limited', () => {
  assert.throws(() => parseDraw('x'.repeat(1_000_001)))
})
